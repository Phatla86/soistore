import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import type { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_ADMIN_CHECKLIST,
  DEFAULT_CMS_SETTINGS,
  DEFAULT_JOURNAL_ARTICLES,
  DEFAULT_PREORDER_DROPS,
  KOL_VERIFIER_ITERATIONS,
  LOYALTY_REWARD_OPTIONS,
  buildKolCodeVerifierSalt,
  buildKolEmailVerifierSalt,
  buildKolLeaderboard,
  computeAffiliateAvailableCommission,
  computePreOrderDeposit,
  generateGiftCardCode,
  getPreOrderSizeRemaining,
  isSelfReferralOrder,
  mergeAffiliatePayoutsForCloudSync,
  mergeAffiliateRecordsForCloudSync,
  normalizeAffiliateCode,
  recomputeAffiliateStatFromOrders,
  type AdminChecklistItem,
  type AffiliateNotification,
  type AffiliateOrderSnapshot,
  type AffiliatePayoutRequest,
  type AffiliateStat,
  type ChecklistCategory,
  type GiftCardRecord,
  type JournalArticle,
  type LoyaltyRedemption,
  type PosReceiptRecord,
  type PreOrderDrop,
  type PreOrderReservation,
  type ProductMediaEntry,
  type ProductQuestion,
  type PurchaseOrderRecord,
  type ShiftKpiRecord,
  type StoreExtensionsPayload,
  type SupplierRecord,
  type VatInvoiceRequest,
} from './src/utils/features';
import { sanitizeKolMediaKitAsset, type KolMediaKitAsset } from './src/utils/upgradeFeatures';
import { MEMBERSHIP_TIER_PERKS, isBirthdayWindow, normalizePhoneForLookup } from './src/utils/commerce';
import {
  sanitizeGroupCode,
  type GroupOrderParticipantItem,
  type GroupOrderRoom,
  type GroupOrderStatus,
} from './src/utils/operationsPro';
import type { GenZThemeId } from './src/utils/genzThemes';
import type { LoyaltyTier, ShopInfo, SizeOption, Voucher } from './src/types';
import {
  buildAbandonedCartEmailContent,
  buildPosTelegramLines,
  resolvePublicStoreUrl,
  type AbandonedCartItemSummary,
  type AbandonedCartRecord,
  type AbandonedCartStatus,
  type LiveOrderHold,
} from './src/utils/growthAutomation';
import {
  getCollectionDocs,
  getServerStateDoc,
  isFirestoreConnected,
  registerFirestoreHydrator,
  setServerStateDoc,
  syncCollectionDocs,
  toFirestoreTimestamp,
} from './serverFirestoreStore';

interface AffiliateVerifierEntry {
  verifierHash?: string;
  emailVerifierHash?: string;
}

interface AffiliateCredentialsStore {
  secret: string;
  passwords: Record<string, string>;
  verifiers: Record<string, AffiliateVerifierEntry>;
  deletedCodes: string[];
}

let sharedExtensionsCache: StoreExtensionsPayload | null = null;
let sharedAffiliateAuthCache: AffiliateCredentialsStore | null = null;
let sharedStoreFile = '';
let sharedAffiliateAuthFile = '';

function normalizeLoadedExtensions(parsed: Partial<StoreExtensionsPayload>): StoreExtensionsPayload {
  const base = defaultExtensions();
  const hasAffiliates = Boolean(
    parsed.affiliates && typeof parsed.affiliates === 'object' && !Array.isArray(parsed.affiliates),
  );
  return {
    cms: { ...base.cms, ...(parsed.cms || {}) },
    productMedia: parsed.productMedia && typeof parsed.productMedia === 'object' ? parsed.productMedia : {},
    questions: Array.isArray(parsed.questions) ? parsed.questions : [],
    articles: Array.isArray(parsed.articles) ? parsed.articles : base.articles,
    suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
    purchaseOrders: Array.isArray(parsed.purchaseOrders) ? parsed.purchaseOrders : [],
    posReceipts: Array.isArray(parsed.posReceipts) ? parsed.posReceipts : [],
    giftCards: Array.isArray(parsed.giftCards) ? parsed.giftCards : [],
    vatInvoices: Array.isArray(parsed.vatInvoices) ? parsed.vatInvoices : [],
    redemptions: Array.isArray(parsed.redemptions) ? parsed.redemptions : [],
    affiliates: hasAffiliates ? parsed.affiliates! : base.affiliates,
    payoutRequests: Array.isArray(parsed.payoutRequests) ? parsed.payoutRequests : [],
    preOrderDrops: Array.isArray(parsed.preOrderDrops) ? parsed.preOrderDrops : base.preOrderDrops,
    preOrderReservations: Array.isArray(parsed.preOrderReservations) ? parsed.preOrderReservations : [],
    shiftKpis: Array.isArray(parsed.shiftKpis) ? parsed.shiftKpis : [],
    reviewMeta: {
      helpfulByReview:
        parsed.reviewMeta && typeof parsed.reviewMeta.helpfulByReview === 'object'
          ? parsed.reviewMeta.helpfulByReview
          : {},
      repliesByReview:
        parsed.reviewMeta && typeof parsed.reviewMeta.repliesByReview === 'object'
          ? parsed.reviewMeta.repliesByReview
          : {},
    },
    pushSubscribers: Array.isArray(parsed.pushSubscribers) ? parsed.pushSubscribers : [],
    adminChecklist: Array.isArray(parsed.adminChecklist) ? parsed.adminChecklist : base.adminChecklist,
    groupOrders: Array.isArray(parsed.groupOrders) ? parsed.groupOrders : [],
    kolMediaKit: Array.isArray(parsed.kolMediaKit) ? parsed.kolMediaKit : base.kolMediaKit,
    liveHolds: Array.isArray(parsed.liveHolds) ? parsed.liveHolds : [],
    abandonedCarts: Array.isArray(parsed.abandonedCarts) ? parsed.abandonedCarts : [],
  };
}

function buildExtensionsRestPayload(data: StoreExtensionsPayload): Record<string, unknown> {
  return {
    cms: data.cms,
    productMedia: data.productMedia,
    questions: data.questions,
    articles: data.articles,
    suppliers: data.suppliers,
    purchaseOrders: data.purchaseOrders,
    posReceipts: data.posReceipts,
    giftCards: data.giftCards,
    vatInvoices: data.vatInvoices,
    redemptions: data.redemptions,
    preOrderDrops: data.preOrderDrops,
    preOrderReservations: data.preOrderReservations,
    shiftKpis: data.shiftKpis,
    reviewMeta: data.reviewMeta,
    pushSubscribers: data.pushSubscribers,
    adminChecklist: data.adminChecklist,
    groupOrders: data.groupOrders,
    liveHolds: data.liveHolds || [],
    abandonedCarts: data.abandonedCarts || [],
  };
}

async function persistExtensionsToFirestore(data: StoreExtensionsPayload, reason: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const nowTs = toFirestoreTimestamp(nowIso);
  const jobs: Array<Promise<unknown>> = [];
  const syncAll = reason === 'init';
  const touchAffiliates =
    syncAll ||
    reason === 'affiliates' ||
    reason.startsWith('affiliate:');
  const touchPayouts = syncAll || reason === 'payoutRequests';
  const touchMediaKit = syncAll || reason === 'kolMediaKit';
  const touchServerState =
    syncAll || (!touchAffiliates && !touchPayouts && !touchMediaKit);

  if (touchAffiliates) {
    const entries = Object.values(data.affiliates || {})
      .filter((a) => a && a.code)
      .map((a) => {
        const code = normalizeAffiliateCode(a.code);
        return {
          id: code,
          data: {
            code,
            displayName: a.displayName || code,
            contactPhone: a.contactPhone || '',
            email: a.email || '',
            bankInfo: a.bankInfo || '',
            baseCommissionRatePct: Number(a.baseCommissionRatePct ?? a.commissionRatePct ?? 10),
            commissionRatePct: Number(a.commissionRatePct ?? 10),
            tierName: a.tierName || '',
            clicks: Number(a.clicks || 0),
            orders: Number(a.orders || 0),
            pendingOrders: Number(a.pendingOrders || 0),
            cancelledOrders: Number(a.cancelledOrders || 0),
            revenueTotal: Number(a.revenueTotal || 0),
            commissionTotal: Number(a.commissionTotal || 0),
            pendingCommissionTotal: Number(a.pendingCommissionTotal || 0),
            holdingCommissionTotal: Number(a.holdingCommissionTotal || 0),
            unlockedCommissionTotal: Number(a.unlockedCommissionTotal || 0),
            commissionPaid: Number(a.commissionPaid || 0),
            active: a.active !== false,
            hasPassword: Boolean(a.hasPassword),
            recentOrders: Array.isArray(a.recentOrders) ? a.recentOrders.slice(0, 50) : [],
            orderLedger: Array.isArray(a.orderLedger) ? a.orderLedger.slice(0, 250) : [],
            notifications: Array.isArray(a.notifications) ? a.notifications.slice(0, 30) : [],
            affiliateCreatedAt: a.createdAt || nowIso,
            affiliateUpdatedAt: a.updatedAt || nowIso,
            createdAt: toFirestoreTimestamp(a.createdAt || nowIso),
            updatedAt: nowTs,
          },
        };
      });
    jobs.push(syncCollectionDocs('affiliates', entries, { pruneRemoved: true }));
  }

  if (touchPayouts) {
    const entries = (data.payoutRequests || [])
      .filter((p) => p && p.id)
      .map((p) => ({
        id: p.id,
        data: {
          id: p.id,
          affiliateCode: p.affiliateCode,
          displayName: p.displayName || p.affiliateCode,
          amount: Number(p.amount || 0),
          bankInfo: p.bankInfo || '',
          note: p.note || '',
          status: p.status || 'pending',
          createdAtIso: p.createdAt || nowIso,
          processedAtIso: p.processedAt || '',
          createdAt: toFirestoreTimestamp(p.createdAt || nowIso),
          updatedAt: nowTs,
        },
      }));
    jobs.push(syncCollectionDocs('affiliatePayouts', entries, { pruneRemoved: true }));
  }

  if (touchMediaKit) {
    const entries = (data.kolMediaKit || [])
      .filter((m) => m && m.id)
      .map((m) => ({
        id: m.id,
        data: {
          id: m.id,
          title: m.title,
          mediaType: m.mediaType || 'image',
          mediaUrl: m.mediaUrl || '',
          productCode: m.productCode || '',
          captionTemplate: m.captionTemplate || '',
          hashtags: m.hashtags || '',
          updatedAtIso: m.updatedAt || nowIso,
          updatedAt: nowTs,
        },
      }));
    jobs.push(syncCollectionDocs('kolMediaKit', entries, { pruneRemoved: true }));
  }

  if (touchServerState) {
    jobs.push(setServerStateDoc('storeExtensions', buildExtensionsRestPayload(data)));
  }

  if (jobs.length > 0) {
    await Promise.all(jobs);
  }
}

async function persistAffiliateAuthToFirestore(authData: AffiliateCredentialsStore): Promise<void> {
  const nowTs = toFirestoreTimestamp(new Date().toISOString());
  const allCodes = new Set<string>([
    ...Object.keys(authData.passwords || {}),
    ...Object.keys(authData.verifiers || {}),
  ]);
  const credEntries = Array.from(allCodes)
    .map((c) => normalizeAffiliateCode(c))
    .filter(Boolean)
    .map((code) => ({
      id: code,
      data: {
        code,
        passwordHash: authData.passwords?.[code] || '',
        verifierHash: authData.verifiers?.[code]?.verifierHash || '',
        emailVerifierHash: authData.verifiers?.[code]?.emailVerifierHash || '',
        sessionSecret: authData.secret,
        updatedAt: nowTs,
      },
    }));

  await Promise.all([
    syncCollectionDocs('affiliateCredentials', credEntries, { pruneRemoved: true }),
    setServerStateDoc('affiliateAuthMeta', {
      secret: authData.secret,
      deletedCodes: authData.deletedCodes || [],
    }),
  ]);
}

function createDemoAffiliate(): AffiliateStat {
  const now = Date.now();
  const twelveDaysAgo = new Date(now - 12 * 86400 * 1000).toISOString();
  const tenDaysAgo = new Date(now - 10 * 86400 * 1000).toISOString();
  const eightDaysAgo = new Date(now - 8 * 86400 * 1000).toISOString();
  const twoDaysAgo = new Date(now - 2 * 86400 * 1000).toISOString();
  const oneHourAgo = new Date(now - 3600 * 1000).toISOString();
  const base: AffiliateStat = {
    code: 'KOL-LINHCHI',
    displayName: 'Linh Chi Minimal',
    contactPhone: '0909888881',
    email: 'linhchi.kol@soistudio.vn',
    bankInfo: 'Vietcombank · ****6868',
    baseCommissionRatePct: 10,
    commissionRatePct: 10,
    clicks: 128,
    orders: 3,
    revenueTotal: 1970000,
    commissionTotal: 197000,
    commissionPaid: 40000,
    active: true,
    notifications: [
      {
        id: 'kol-notif-demo-1',
        title: 'Đơn hàng mới #SOI-LK9205',
        body: 'Đơn 490.000₫ đã ghi nhận qua link KOL-LINHCHI (đang giao).',
        type: 'order',
        createdAt: oneHourAgo,
      },
      {
        id: 'kol-notif-demo-2',
        title: 'Hoa hồng đơn #SOI-LK9184 đã mở khóa',
        body: 'Đơn 390.000₫ đã qua 7 ngày kiểm tra đổi/trả và sẵn sàng rút.',
        type: 'payout',
        createdAt: twoDaysAgo,
      },
    ],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: oneHourAgo,
  };
  return recomputeAffiliateStatFromOrders(
    base,
    [
      {
        orderCode: 'SOI-LK9162',
        referralCode: 'KOL-LINHCHI',
        orderTotal: 890000,
        status: 'delivered',
        paymentStatus: 'paid',
        deliveredAt: twelveDaysAgo,
        createdAt: twelveDaysAgo,
      },
      {
        orderCode: 'SOI-LK9184',
        referralCode: 'KOL-LINHCHI',
        orderTotal: 390000,
        status: 'delivered',
        paymentStatus: 'paid',
        deliveredAt: eightDaysAgo,
        createdAt: tenDaysAgo,
      },
      {
        orderCode: 'SOI-LK9201',
        referralCode: 'KOL-LINHCHI',
        orderTotal: 690000,
        status: 'delivered',
        paymentStatus: 'paid',
        deliveredAt: twoDaysAgo,
        createdAt: twoDaysAgo,
      },
      {
        orderCode: 'SOI-LK9205',
        referralCode: 'KOL-LINHCHI',
        orderTotal: 490000,
        status: 'shipping',
        paymentStatus: 'unpaid',
        createdAt: oneHourAgo,
      },
    ],
    oneHourAgo,
  );
}

function defaultExtensions(): StoreExtensionsPayload {
  return {
    cms: { ...DEFAULT_CMS_SETTINGS, pickupStores: [...DEFAULT_CMS_SETTINGS.pickupStores] },
    productMedia: {},
    questions: [],
    articles: [...DEFAULT_JOURNAL_ARTICLES],
    suppliers: [],
    purchaseOrders: [],
    posReceipts: [],
    giftCards: [],
    vatInvoices: [],
    redemptions: [],
    affiliates: {
      'KOL-LINHCHI': createDemoAffiliate(),
    },
    payoutRequests: [],
    preOrderDrops: DEFAULT_PREORDER_DROPS.map((d) => ({
      ...d,
      colors: [...d.colors],
      sizeQuotas: { ...d.sizeQuotas },
      sizeReserved: { ...d.sizeReserved },
    })),
    preOrderReservations: [],
    shiftKpis: [],
    reviewMeta: { helpfulByReview: {}, repliesByReview: {} },
    pushSubscribers: [],
    adminChecklist: DEFAULT_ADMIN_CHECKLIST.map((item) => ({ ...item })),
    groupOrders: [],
    kolMediaKit: [
      {
        id: 'mk-heavy-boxy-01',
        title: 'Lookbook Boxy Heavyweight 280GSM — Ảnh Studio',
        mediaType: 'image',
        mediaUrl: '/assets/hero_tshirt_campaign.jpg',
        productCode: 'SOI-280',
        captionTemplate:
          'Áo thun Heavyweight Boxy 280GSM từ SỢI Studio — vải cotton chải kỹ dày đứng form, cổ bo dệt khít không bai giãn sau nhiều lần giặt. Nhắn link bên dưới để chọn đúng size của bạn nhé!',
        hashtags: '#SOIStudio #BoxyTee #Cotton280GSM #OOTDVietnam',
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
      {
        id: 'mk-combo-3-02',
        title: 'Kịch bản Reels / TikTok Phối 3 Áo Trơn Basic',
        mediaType: 'pack',
        mediaUrl: '',
        productCode: 'COMBO-3',
        captionTemplate:
          '3 ngày phối 3 outfit tối giản chỉ với combo áo thun trơn Heavyweight của SỢI Studio. Đang có ưu đãi Combo 2–3 áo + freeship tại link bio!',
        hashtags: '#MinimalStyle #OutfitOfTheDay #SOIStudio #ThoiTrangToiGian',
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    ],
    liveHolds: [],
    abandonedCarts: [],
  };
}

function clampStr(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function isSafeUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return true;
  if (val.startsWith('/') && !val.startsWith('//')) return val.length <= 500;
  try {
    const u = new URL(val);
    return (u.protocol === 'https:' || u.protocol === 'http:') && val.length <= 500;
  } catch {
    return false;
  }
}

export function redemptionToVoucher(r: LoyaltyRedemption): Voucher {
  const isFreeship = r.rewardId === 'rw-freeship';
  const createdMs = Date.parse(r.createdAt) || Date.now();
  return {
    id: r.id,
    code: r.voucherCode.toUpperCase(),
    title: r.rewardTitle || 'Voucher ưu đãi thành viên',
    description:
      r.pointsSpent > 0
        ? `Đổi từ ${r.pointsSpent} điểm thành viên`
        : 'Quà tặng thành viên SỢI Studio',
    discountType: isFreeship ? 'freeship' : 'fixed',
    discountValue: r.discountAmount,
    minOrderAmount: r.minOrderAmount,
    maxDiscountAmount: r.discountAmount,
    usageLimit: 100,
    usedCount: 0,
    active: true,
    expiresAt: new Date(createdMs + 90 * 86400 * 1000).toISOString().slice(0, 10),
  };
}

export function resolvePersonalVoucherFromDisk(dataDir: string, rawCode: string): Voucher | null {
  const clean = rawCode.trim().toUpperCase();
  if (!clean) return null;
  try {
    if (sharedExtensionsCache) {
      const list = Array.isArray(sharedExtensionsCache.redemptions) ? sharedExtensionsCache.redemptions : [];
      const found = list.find((r) => r.voucherCode?.toUpperCase() === clean);
      return found ? redemptionToVoucher(found) : null;
    }
    const storeFile = path.resolve(dataDir, 'store-extensions.json');
    if (!fs.existsSync(storeFile)) return null;
    const parsed = JSON.parse(fs.readFileSync(storeFile, 'utf8')) as Partial<StoreExtensionsPayload>;
    const list = Array.isArray(parsed.redemptions) ? parsed.redemptions : [];
    const found = list.find((r) => r.voucherCode?.toUpperCase() === clean);
    return found ? redemptionToVoucher(found) : null;
  } catch {
    return null;
  }
}

function loadStoreSnapshotForAffiliate(dataDir: string): {
  storeFile: string;
  store: StoreExtensionsPayload;
} {
  const storeFile = sharedStoreFile || path.resolve(dataDir, 'store-extensions.json');
  if (sharedExtensionsCache) {
    return { storeFile, store: sharedExtensionsCache };
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const parsed = fs.existsSync(storeFile)
    ? (JSON.parse(fs.readFileSync(storeFile, 'utf8')) as Partial<StoreExtensionsPayload>)
    : {};
  const normalized = normalizeLoadedExtensions(parsed);
  sharedExtensionsCache = normalized;
  return { storeFile, store: normalized };
}

function writeStoreSnapshotForAffiliate(storeFile: string, store: StoreExtensionsPayload) {
  sharedExtensionsCache = store;
  if (isFirestoreConnected()) {
    void persistExtensionsToFirestore(store, 'affiliates');
    return;
  }
  fs.mkdirSync(path.dirname(storeFile), { recursive: true });
  const tmp = `${storeFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, storeFile);
}

function appendKolNotification(
  stat: AffiliateStat,
  notif: Omit<AffiliateNotification, 'id' | 'createdAt'>,
  nowIso: string = new Date().toISOString(),
): AffiliateNotification[] {
  const entry: AffiliateNotification = {
    id: `kol-notif-${crypto.randomBytes(4).toString('hex')}`,
    title: notif.title,
    body: notif.body,
    type: notif.type,
    createdAt: nowIso,
    read: false,
  };
  const prev = Array.isArray(stat.notifications) ? stat.notifications : [];
  return [entry, ...prev].slice(0, 30);
}

function getAffiliateLedgerEntries(curr: AffiliateStat): AffiliateOrderSnapshot[] {
  const source = Array.isArray(curr.orderLedger) && curr.orderLedger.length > 0
    ? curr.orderLedger
    : Array.isArray(curr.recentOrders)
      ? curr.recentOrders
      : [];
  return source.map((item) => ({
    orderCode: item.orderCode,
    referralCode: curr.code,
    orderTotal: item.orderTotal,
    commissionRatePct: item.commissionRatePct,
    status: item.status ?? 'pending',
    paymentStatus: item.paymentStatus ?? 'unpaid',
    customerPhone: item.customerPhone,
    customerEmail: item.customerEmail,
    deliveredAt: item.deliveredAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  }));
}

export function recordAffiliateConversionInDisk(
  dataDir: string,
  broadcast: (event: { type: string; payload: Record<string, unknown>; timestamp: number }) => void,
  input: {
    code: string;
    orderCode: string;
    orderTotal: number;
    status?: string;
    paymentStatus?: string;
    customerPhone?: string;
    customerEmail?: string;
    deliveredAt?: string;
    createdAt?: string;
  },
): AffiliateStat | null {
  const code = normalizeAffiliateCode(input.code);
  const orderCode = input.orderCode.trim().toUpperCase().slice(0, 40);
  const orderTotal = Math.max(0, Math.round(Number(input.orderTotal) || 0));
  if (!code || !orderCode) return null;
  try {
    const { storeFile, store } = loadStoreSnapshotForAffiliate(dataDir);
    const curr = store.affiliates[code];
    if (!curr) return null;
    const existingEntries = getAffiliateLedgerEntries(curr);
    const alreadyExists = existingEntries.some((r) => r.orderCode.trim().toUpperCase() === orderCode);
    if (!alreadyExists && (curr.active === false || orderTotal <= 0)) {
      return null;
    }
    const nowIso = new Date().toISOString();
    const resolvedStatus = input.status ?? 'pending';
    const resolvedDeliveredAt =
      input.deliveredAt ?? (resolvedStatus === 'delivered' ? input.createdAt || nowIso : undefined);
    const nextEntry: AffiliateOrderSnapshot = {
      orderCode,
      referralCode: code,
      orderTotal: orderTotal > 0 ? orderTotal : existingEntries.find((r) => r.orderCode.toUpperCase() === orderCode)?.orderTotal || 0,
      status: resolvedStatus,
      paymentStatus: input.paymentStatus ?? 'unpaid',
      customerPhone: input.customerPhone,
      customerEmail: input.customerEmail,
      deliveredAt: resolvedDeliveredAt,
      createdAt: input.createdAt || nowIso,
      updatedAt: nowIso,
    };
    const updated = recomputeAffiliateStatFromOrders(curr, [...existingEntries, nextEntry], nowIso);
    const selfCheck = isSelfReferralOrder(curr, input.customerPhone, input.customerEmail);
    const notifTitle = selfCheck.isSelfReferral
      ? `Chặn đơn tự giới thiệu #${orderCode}`
      : `Đơn hàng mới qua link giới thiệu #${orderCode}`;
    const notifBody = selfCheck.isSelfReferral
      ? `Đơn #${orderCode} trùng SĐT/Email với tài khoản KOL nên hoa hồng được ghi nhận 0₫.`
      : `Đơn hàng #${orderCode} (${orderTotal.toLocaleString('vi-VN')}₫) đã được ghi nhận (${updated.commissionRatePct || 10}% · giữ 7 ngày sau giao).`;
    if (!alreadyExists || selfCheck.isSelfReferral) {
      updated.notifications = appendKolNotification(
        updated,
        {
          title: notifTitle,
          body: notifBody,
          type: selfCheck.isSelfReferral ? 'self_referral' : 'order',
        },
        nowIso,
      );
    }
    store.affiliates[code] = updated;
    writeStoreSnapshotForAffiliate(storeFile, store);
    broadcast({
      type: 'product:updated',
      payload: { extensionSync: 'affiliates', affiliateCode: code },
      timestamp: Date.now(),
    });
    broadcast({
      type: 'kol:notification',
      payload: {
        recipient: code,
        title: notifTitle,
        body: notifBody,
      },
      timestamp: Date.now(),
    });
    return updated;
  } catch {
    return null;
  }
}

export function syncAffiliateOrderStatusInDisk(
  dataDir: string,
  broadcast: (event: { type: string; payload: Record<string, unknown>; timestamp: number }) => void,
  input: {
    orderCode: string;
    referralCode?: string;
    orderTotal?: number;
    status: string;
    paymentStatus?: string;
    customerPhone?: string;
    customerEmail?: string;
    deliveredAt?: string;
    createdAt?: string;
  },
): AffiliateStat[] {
  const orderCode = String(input.orderCode || '').trim().toUpperCase().slice(0, 40);
  const referralCode = normalizeAffiliateCode(input.referralCode || '');
  if (!orderCode) return [];
  try {
    const { storeFile, store } = loadStoreSnapshotForAffiliate(dataDir);
    const nowIso = new Date().toISOString();
    const touched: AffiliateStat[] = [];
    let changed = false;

    for (const [code, curr] of Object.entries(store.affiliates)) {
      const entries = getAffiliateLedgerEntries(curr);
      const found = entries.find((e) => e.orderCode.trim().toUpperCase() === orderCode);
      const shouldAttach = Boolean(referralCode && code === referralCode);
      if (!found && !shouldAttach) continue;

      const orderTotal = Math.max(
        0,
        Math.round(Number(input.orderTotal ?? found?.orderTotal) || 0),
      );
      if (!found && (curr.active === false || orderTotal <= 0)) continue;

      const updated = recomputeAffiliateStatFromOrders(
        curr,
        [
          ...entries,
          {
            orderCode,
            referralCode: code,
            orderTotal,
            status: input.status,
            paymentStatus: input.paymentStatus ?? found?.paymentStatus ?? 'unpaid',
            customerPhone: input.customerPhone ?? found?.customerPhone,
            customerEmail: input.customerEmail ?? found?.customerEmail,
            deliveredAt: input.deliveredAt ?? (input.status === 'delivered' ? nowIso : found?.deliveredAt),
            createdAt: input.createdAt || found?.createdAt || nowIso,
            updatedAt: nowIso,
          },
        ],
        nowIso,
      );
      store.affiliates[code] = updated;
      touched.push(updated);
      changed = true;
    }

    if (changed) {
      writeStoreSnapshotForAffiliate(storeFile, store);
      broadcast({
        type: 'product:updated',
        payload: { extensionSync: 'affiliates', orderCode },
        timestamp: Date.now(),
      });
    }
    return touched;
  } catch {
    return [];
  }
}

export function reconcileAffiliatesFromOrdersInDisk(
  dataDir: string,
  broadcast: (event: { type: string; payload: Record<string, unknown>; timestamp: number }) => void,
  orders: AffiliateOrderSnapshot[],
): { affiliates: Record<string, AffiliateStat>; matchedOrdersCount: number; updatedAffiliatesCount: number } {
  const { storeFile, store } = loadStoreSnapshotForAffiliate(dataDir);
  const nowIso = new Date().toISOString();

  // Group strictly by each order's referralCode and deduplicate by orderCode
  const byRef = new Map<string, Map<string, AffiliateOrderSnapshot>>();
  let matchedOrdersCount = 0;

  for (const raw of orders) {
    const orderCode = String(raw.orderCode || '').trim().toUpperCase().slice(0, 40);
    const refCode = normalizeAffiliateCode(raw.referralCode || '');
    if (!orderCode || !refCode) continue;
    let bucket = byRef.get(refCode);
    if (!bucket) {
      bucket = new Map();
      byRef.set(refCode, bucket);
    }
    bucket.set(orderCode, {
      orderCode,
      referralCode: refCode,
      orderTotal: Math.max(0, Math.round(Number(raw.orderTotal) || 0)),
      status: raw.status || 'pending',
      paymentStatus: raw.paymentStatus || 'unpaid',
      customerPhone: raw.customerPhone,
      customerEmail: raw.customerEmail,
      deliveredAt:
        raw.deliveredAt ||
        (String(raw.status || '').toLowerCase() === 'delivered' ? raw.updatedAt || raw.createdAt || nowIso : undefined),
      createdAt: raw.createdAt || nowIso,
      updatedAt: raw.updatedAt || nowIso,
    });
  }

  let updatedAffiliatesCount = 0;
  for (const [code, curr] of Object.entries(store.affiliates)) {
    const bucket = byRef.get(normalizeAffiliateCode(code));
    const matched = bucket ? Array.from(bucket.values()) : [];
    matchedOrdersCount += matched.length;
    const prevUnlocked = Math.max(0, Number(curr.unlockedCommissionTotal) || 0);
    const nextStat = recomputeAffiliateStatFromOrders(curr, matched, nowIso);
    const nextUnlocked = Math.max(0, Number(nextStat.unlockedCommissionTotal) || 0);
    if (nextUnlocked > prevUnlocked) {
      const deltaUnlocked = nextUnlocked - prevUnlocked;
      const existingNotifs = Array.isArray(nextStat.notifications) ? [...nextStat.notifications] : [];
      existingNotifs.unshift({
        id: `kol-unlock-${Date.now()}-${code}`,
        title: `Đã mở khóa +${deltaUnlocked.toLocaleString('vi-VN')}₫ hoa hồng`,
        body: `Hoa hồng từ đơn đã qua 7 ngày đổi/trả đã mở khóa. Tổng đã mở khóa hiện tại: ${nextUnlocked.toLocaleString('vi-VN')}₫ — sẵn sàng tạo lệnh rút tiền.`,
        type: 'payout',
        createdAt: nowIso,
      });
      nextStat.notifications = existingNotifs.slice(0, 30);
    }
    store.affiliates[code] = nextStat;
    updatedAffiliatesCount += 1;
  }

  writeStoreSnapshotForAffiliate(storeFile, store);
  broadcast({
    type: 'product:updated',
    payload: { extensionSync: 'affiliates', reconciled: true },
    timestamp: Date.now(),
  });
  return {
    affiliates: store.affiliates,
    matchedOrdersCount,
    updatedAffiliatesCount,
  };
}

export function registerStoreExtensions(params: {
  app: Express;
  ai: GoogleGenAI;
  dataDir: string;
  broadcast: (event: { type: string; payload: Record<string, unknown>; timestamp: number }) => void;
  verifyAdminRequest?: (
    authHeader: unknown,
    adminGateHeader: unknown,
  ) => Promise<{
    ok: boolean;
    email?: string;
    roleTitle?: 'owner' | 'manager' | 'staff';
    allowedSections?: string[] | null;
    error?: string;
  }>;
  getGuestOrders?: () => AffiliateOrderSnapshot[];
  getShopInfo?: () => Promise<ShopInfo>;
  notifyShopAlert?: (
    kind: 'new_order' | 'payment_paid' | 'return_request' | 'daily_digest' | 'cod_risk' | 'low_stock' | 'test',
    title: string,
    lines: string[],
  ) => Promise<void>;
  dispatchAbandonedEmail?: (payload: {
    recipientPhone: string;
    recipientEmail: string;
    recipientName: string;
    subject: string;
    message: string;
  }) => Promise<{ deliveryMode: 'live' | 'recorded' }>;
}) {
  const {
    app,
    ai,
    dataDir,
    broadcast,
    verifyAdminRequest,
    getGuestOrders,
    getShopInfo,
    notifyShopAlert,
    dispatchAbandonedEmail,
  } = params;
  fs.mkdirSync(dataDir, { recursive: true });
  const storeFile = path.resolve(dataDir, 'store-extensions.json');
  const affiliateAuthFile = path.resolve(dataDir, 'affiliate-credentials.json');
  sharedStoreFile = storeFile;
  sharedAffiliateAuthFile = affiliateAuthFile;

  function readLocalStoreFallback(): StoreExtensionsPayload {
    try {
      if (!fs.existsSync(storeFile)) return defaultExtensions();
      const parsed = JSON.parse(fs.readFileSync(storeFile, 'utf8')) as Partial<StoreExtensionsPayload>;
      return normalizeLoadedExtensions(parsed);
    } catch {
      return defaultExtensions();
    }
  }

  function readLocalAffiliateAuthFallback(): AffiliateCredentialsStore {
    try {
      if (fs.existsSync(affiliateAuthFile)) {
        const parsed = JSON.parse(fs.readFileSync(affiliateAuthFile, 'utf8')) as Partial<AffiliateCredentialsStore>;
        if (typeof parsed.secret === 'string' && parsed.secret.length >= 16) {
          return {
            secret: parsed.secret,
            passwords: parsed.passwords && typeof parsed.passwords === 'object' ? { ...parsed.passwords } : {},
            verifiers: parsed.verifiers && typeof parsed.verifiers === 'object' ? { ...parsed.verifiers } : {},
            deletedCodes: Array.isArray(parsed.deletedCodes)
              ? Array.from(new Set(parsed.deletedCodes.map((c) => normalizeAffiliateCode(String(c))).filter(Boolean)))
              : [],
          };
        }
      }
    } catch {
      // fall through
    }
    return {
      secret: crypto.randomBytes(32).toString('hex'),
      passwords: {},
      verifiers: {},
      deletedCodes: [],
    };
  }

  sharedExtensionsCache = readLocalStoreFallback();
  sharedAffiliateAuthCache = readLocalAffiliateAuthFallback();

  registerFirestoreHydrator('storeExtensions', async () => {
    if (!isFirestoreConnected()) return;
    const [
      remoteState,
      affiliateDocs,
      payoutDocs,
      mediaKitDocs,
      credDocs,
      authMeta,
    ] = await Promise.all([
      getServerStateDoc<Partial<StoreExtensionsPayload>>('storeExtensions'),
      getCollectionDocs<Record<string, unknown>>('affiliates', 500),
      getCollectionDocs<Record<string, unknown>>('affiliatePayouts', 500),
      getCollectionDocs<Record<string, unknown>>('kolMediaKit', 200),
      getCollectionDocs<Record<string, unknown>>('affiliateCredentials', 500),
      getServerStateDoc<{ secret?: string; deletedCodes?: string[] }>('affiliateAuthMeta'),
    ]);

    const current = sharedExtensionsCache || defaultExtensions();
    const mergedRaw: Partial<StoreExtensionsPayload> = {
      ...current,
      ...(remoteState && typeof remoteState === 'object' ? remoteState : {}),
    };

    if (affiliateDocs.length > 0) {
      const affMap: Record<string, AffiliateStat> = {};
      for (const docItem of affiliateDocs) {
        const d = docItem.data || {};
        const code = normalizeAffiliateCode(String(d.code || docItem.id || ''));
        if (!code) continue;
        affMap[code] = {
          ...(d as unknown as AffiliateStat),
          code,
          createdAt: String(d.affiliateCreatedAt || d.createdAt || new Date().toISOString()),
          updatedAt: String(d.affiliateUpdatedAt || d.updatedAt || new Date().toISOString()),
        };
      }
      mergedRaw.affiliates = affMap;
    }

    if (payoutDocs.length > 0) {
      mergedRaw.payoutRequests = payoutDocs
        .map((docItem) => {
          const d = docItem.data || {};
          return {
            id: String(d.id || docItem.id),
            affiliateCode: String(d.affiliateCode || ''),
            displayName: String(d.displayName || ''),
            amount: Number(d.amount || 0),
            bankInfo: String(d.bankInfo || ''),
            note: String(d.note || ''),
            status: (d.status as AffiliatePayoutRequest['status']) || 'pending',
            createdAt: String(d.createdAtIso || d.createdAt || new Date().toISOString()),
            processedAt: d.processedAtIso ? String(d.processedAtIso) : undefined,
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }

    if (mediaKitDocs.length > 0) {
      mergedRaw.kolMediaKit = mediaKitDocs
        .map((docItem) =>
          sanitizeKolMediaKitAsset({
            ...(docItem.data || {}),
            id: String((docItem.data || {}).id || docItem.id),
            updatedAt: String((docItem.data || {}).updatedAtIso || (docItem.data || {}).updatedAt || new Date().toISOString()),
          }),
        )
        .filter((x): x is KolMediaKitAsset => Boolean(x));
    }

    sharedExtensionsCache = normalizeLoadedExtensions(mergedRaw);

    // Hydrate affiliate auth credentials & session secret
    const currentAuth = sharedAffiliateAuthCache || readLocalAffiliateAuthFallback();
    let nextSecret = currentAuth.secret;
    if (authMeta && typeof authMeta.secret === 'string' && authMeta.secret.length >= 16) {
      nextSecret = authMeta.secret;
    } else {
      const secretFromCred = credDocs.find(
        (d) => typeof d.data?.sessionSecret === 'string' && String(d.data.sessionSecret).length >= 16,
      );
      if (secretFromCred) nextSecret = String(secretFromCred.data.sessionSecret);
    }

    const nextPasswords: Record<string, string> = { ...currentAuth.passwords };
    const nextVerifiers: Record<string, AffiliateVerifierEntry> = { ...currentAuth.verifiers };
    for (const c of credDocs) {
      const d = c.data || {};
      const code = normalizeAffiliateCode(String(d.code || c.id || ''));
      if (!code) continue;
      if (typeof d.passwordHash === 'string' && d.passwordHash) {
        nextPasswords[code] = d.passwordHash;
      }
      const vh = typeof d.verifierHash === 'string' ? d.verifierHash : '';
      const evh = typeof d.emailVerifierHash === 'string' ? d.emailVerifierHash : '';
      if (vh || evh) {
        nextVerifiers[code] = {
          ...(vh ? { verifierHash: vh } : {}),
          ...(evh ? { emailVerifierHash: evh } : {}),
        };
      }
    }
    const nextDeletedCodes =
      authMeta && Array.isArray(authMeta.deletedCodes)
        ? Array.from(new Set(authMeta.deletedCodes.map((c) => normalizeAffiliateCode(String(c))).filter(Boolean)))
        : currentAuth.deletedCodes;

    sharedAffiliateAuthCache = {
      secret: nextSecret,
      passwords: nextPasswords,
      verifiers: nextVerifiers,
      deletedCodes: nextDeletedCodes,
    };

    if (!remoteState && affiliateDocs.length === 0) {
      await persistExtensionsToFirestore(sharedExtensionsCache, 'init');
    }
    if (!authMeta && credDocs.length === 0) {
      await persistAffiliateAuthToFirestore(sharedAffiliateAuthCache);
    }
  });

  function readFirebaseProjectTarget(): { projectId: string; dbId: string } {
    const candidates = [
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
      path.resolve(dataDir, '..', 'firebase-applet-config.json'),
    ];
    for (const p of candidates) {
      try {
        if (!fs.existsSync(p)) continue;
        const cfg = JSON.parse(fs.readFileSync(p, 'utf8')) as {
          projectId?: string;
          firestoreDatabaseId?: string;
        };
        const projectId = typeof cfg.projectId === 'string' ? cfg.projectId.trim() : '';
        const dbId =
          typeof cfg.firestoreDatabaseId === 'string' && cfg.firestoreDatabaseId.trim()
            ? cfg.firestoreDatabaseId.trim()
            : 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7';
        if (projectId) return { projectId, dbId };
      } catch {
        // try next
      }
    }
    return {
      projectId: '',
      dbId: 'ai-studio-e96c9445-480e-40aa-a2d9-a490ff3bbde7',
    };
  }

  function computeKolVerifierHashServer(salt: string, password: string): string {
    const derived = crypto.pbkdf2Sync(password, salt, KOL_VERIFIER_ITERATIONS, 32, 'sha256');
    return crypto.createHash('sha256').update(derived).digest('hex');
  }

  function setVerifiersForAffiliate(
    authData: AffiliateCredentialsStore,
    code: string,
    email: string,
    password: string,
  ) {
    const normCode = normalizeAffiliateCode(code);
    if (!normCode || !password) return;
    const cleanEmail = String(email || '').trim().toLowerCase();
    authData.verifiers[normCode] = {
      verifierHash: computeKolVerifierHashServer(buildKolCodeVerifierSalt(normCode), password),
      ...(cleanEmail
        ? { emailVerifierHash: computeKolVerifierHashServer(buildKolEmailVerifierSalt(cleanEmail), password) }
        : {}),
    };
  }

  async function lookupAffiliatePublicAuthFromFirestore(
    rawIdentifier: string,
    password: string,
  ): Promise<{ affiliate: AffiliateStat; verifierHash: string } | null> {
    const { projectId, dbId } = readFirebaseProjectTarget();
    if (!projectId || !password) return null;

    const candidates: string[] = [];
    const trimmed = rawIdentifier.trim();
    if (trimmed.includes('@')) {
      candidates.push(computeKolVerifierHashServer(buildKolEmailVerifierSalt(trimmed), password));
    }
    const normCode = normalizeAffiliateCode(trimmed);
    if (normCode.length >= 3) {
      candidates.push(computeKolVerifierHashServer(buildKolCodeVerifierSalt(normCode), password));
    }
    if (!trimmed.includes('@') && trimmed.includes('.')) {
      candidates.push(computeKolVerifierHashServer(buildKolEmailVerifierSalt(trimmed), password));
    }

    for (const vHash of candidates) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/affiliatePublicAuth/${encodeURIComponent(vHash)}`;
        const resp = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
        if (!resp.ok) continue;
        const json = (await resp.json().catch(() => ({}))) as {
          fields?: Record<string, { stringValue?: string; integerValue?: string | number; doubleValue?: number; booleanValue?: boolean }>;
        };
        const f = json.fields;
        if (!f) continue;
        const docHash = String(f.verifierHash?.stringValue || '');
        const code = normalizeAffiliateCode(String(f.code?.stringValue || ''));
        if (docHash !== vHash || !code) continue;
        const num = (k: string, fb = 0) => {
          const rawVal = f[k]?.integerValue ?? f[k]?.doubleValue;
          const n = Number(rawVal);
          return Number.isFinite(n) ? n : fb;
        };
        const nowIso = new Date().toISOString();
        const recovered: AffiliateStat = {
          code,
          displayName: String(f.displayName?.stringValue || code),
          contactPhone: '',
          email: trimmed.includes('@') ? trimmed.toLowerCase() : '',
          bankInfo: '',
          tierName: String(f.tierName?.stringValue || 'Đồng'),
          baseCommissionRatePct: num('baseCommissionRatePct', num('commissionRatePct', 10)),
          commissionRatePct: num('commissionRatePct', 10),
          clicks: num('clicks', 0),
          orders: num('orders', 0),
          pendingOrders: num('pendingOrders', 0),
          cancelledOrders: num('cancelledOrders', 0),
          revenueTotal: num('revenueTotal', 0),
          commissionTotal: num('commissionTotal', 0),
          pendingCommissionTotal: num('pendingCommissionTotal', 0),
          holdingCommissionTotal: num('holdingCommissionTotal', 0),
          unlockedCommissionTotal: num('unlockedCommissionTotal', 0),
          commissionPaid: num('commissionPaid', 0),
          active: typeof f.active?.booleanValue === 'boolean' ? f.active.booleanValue : true,
          hasPassword: true,
          recentOrders: [],
          orderLedger: [],
          notifications: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        return { affiliate: recovered, verifierHash: vHash };
      } catch {
        clearTimeout(timer);
      }
    }
    return null;
  }

  function loadAffiliateAuth(): AffiliateCredentialsStore {
    if (!sharedAffiliateAuthCache) {
      sharedAffiliateAuthCache = readLocalAffiliateAuthFallback();
    }
    return sharedAffiliateAuthCache;
  }

  async function saveAffiliateAuth(authData: AffiliateCredentialsStore): Promise<void> {
    sharedAffiliateAuthCache = authData;
    if (isFirestoreConnected()) {
      await persistAffiliateAuthToFirestore(authData);
      return;
    }
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = `${affiliateAuthFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(authData, null, 2), 'utf8');
    fs.renameSync(tmp, affiliateAuthFile);
  }

  function hashAffiliatePassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 32).toString('hex');
    return `${salt}:${derived}`;
  }

  function verifyAffiliatePassword(password: string, stored: string): boolean {
    const [salt, hex] = stored.split(':');
    if (!salt || !hex) return false;
    try {
      const expected = Buffer.from(hex, 'hex');
      const actual = crypto.scryptSync(password, salt, 32);
      return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    } catch {
      return false;
    }
  }

  function signAffiliateToken(code: string): string {
    const { secret } = loadAffiliateAuth();
    const payload = Buffer.from(
      JSON.stringify({ code: code.toUpperCase(), exp: Date.now() + 7 * 86400 * 1000 }),
      'utf8',
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyAffiliateToken(token: string | undefined): string | null {
    if (!token || !token.includes('.')) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    try {
      const { secret } = loadAffiliateAuth();
      const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
      const sigBuf = Buffer.from(sig);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        code?: string;
        exp?: number;
      };
      if (!decoded.code || !decoded.exp || Date.now() > decoded.exp) return null;
      return normalizeAffiliateCode(decoded.code);
    } catch {
      return null;
    }
  }

  function readBearerAffiliateCode(req: Request): string | null {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) return null;
    return verifyAffiliateToken(authHeader.slice(7).trim());
  }

  function decorateAffiliate(aff: AffiliateStat, authPasswords: Record<string, string>): AffiliateStat {
    return {
      ...aff,
      hasPassword: Boolean(authPasswords[aff.code.toUpperCase()] || aff.hasPassword),
    };
  }

  async function requireKolAdmin(req: Request, res: Response): Promise<boolean> {
    if (!verifyAdminRequest) return true;
    const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!check.ok) {
      res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
      return false;
    }
    if (
      check.roleTitle === 'staff' &&
      check.email !== 'admin-gate' &&
      Array.isArray(check.allowedSections) &&
      !check.allowedSections.includes('kol')
    ) {
      res.status(403).json({ error: 'Tài khoản nhân sự chưa được cấp quyền quản lý mục KOL / CTV.' });
      return false;
    }
    return true;
  }

  function loadStore(): StoreExtensionsPayload {
    if (!sharedExtensionsCache) {
      sharedExtensionsCache = readLocalStoreFallback();
    }
    return sharedExtensionsCache;
  }

  async function saveStore(data: StoreExtensionsPayload, reason: string): Promise<void> {
    sharedExtensionsCache = data;
    if (isFirestoreConnected()) {
      await persistExtensionsToFirestore(data, reason);
    } else {
      fs.mkdirSync(dataDir, { recursive: true });
      const tmp = `${storeFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tmp, storeFile);
    }
    broadcast({
      type: 'product:updated',
      payload: { extensionSync: reason },
      timestamp: Date.now(),
    });
  }

  async function requireAdmin(req: Request, res: Response): Promise<boolean> {
    if (!verifyAdminRequest) return true;
    const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!check.ok) {
      res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
      return false;
    }
    return true;
  }

  // Public storefront subset + admin overview
  app.get('/api/features/state', (_req, res) => {
    const store = loadStore();
    res.json({
      cms: store.cms,
      productMedia: store.productMedia,
      questions: store.questions,
      articles: store.articles,
      reviewMeta: store.reviewMeta,
      rewardOptions: LOYALTY_REWARD_OPTIONS,
      drops: store.preOrderDrops.filter((d) => d.active),
    });
  });

  app.get('/api/features/admin', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    res.json(loadStore());
  });

  // CMS Update
  app.put('/api/features/cms', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const b = req.body as Record<string, unknown>;
    const store = loadStore();
    const banner = clampStr(b.heroBannerUrl, 500);
    if (!isSafeUrl(banner)) {
      res.status(400).json({ error: 'Đường dẫn ảnh banner không hợp lệ.' });
      return;
    }
    const rawStores = Array.isArray(b.pickupStores) ? b.pickupStores.slice(0, 8) : store.cms.pickupStores;
    const pickupStores = rawStores
      .map((s, idx) => {
        const obj = (s || {}) as Record<string, unknown>;
        const name = clampStr(obj.name, 80);
        const address = clampStr(obj.address, 240);
        if (!name || !address) return null;
        return {
          id: clampStr(obj.id, 60) || `pickup-${idx + 1}`,
          name,
          address,
          hours: clampStr(obj.hours, 100) || '09:00 – 21:30',
          phone: clampStr(obj.phone, 30),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    const rawTheme = clampStr(b.defaultGenzTheme, 20);
    const validThemes: GenZThemeId[] = ['y2k', 'editorial', 'social', 'vintage', 'varsity'];
    const defaultGenzTheme: GenZThemeId = validThemes.includes(rawTheme as GenZThemeId)
      ? (rawTheme as GenZThemeId)
      : (store.cms.defaultGenzTheme || 'y2k');
    const showThemeSwitcher =
      typeof b.showThemeSwitcher === 'boolean'
        ? b.showThemeSwitcher
        : store.cms.showThemeSwitcher !== false;

    store.cms = {
      announcementEnabled: Boolean(b.announcementEnabled),
      announcementText: clampStr(b.announcementText, 240),
      heroTitle: clampStr(b.heroTitle, 120) || DEFAULT_CMS_SETTINGS.heroTitle,
      heroHighlight: clampStr(b.heroHighlight, 60) || DEFAULT_CMS_SETTINGS.heroHighlight,
      heroSubtitle: clampStr(b.heroSubtitle, 320) || DEFAULT_CMS_SETTINGS.heroSubtitle,
      heroBadge: clampStr(b.heroBadge, 80) || DEFAULT_CMS_SETTINGS.heroBadge,
      heroBannerUrl: banner,
      dropEnabled: Boolean(b.dropEnabled),
      dropTitle: clampStr(b.dropTitle, 120) || DEFAULT_CMS_SETTINGS.dropTitle,
      dropSubtitle: clampStr(b.dropSubtitle, 240),
      dropEndsAt: clampStr(b.dropEndsAt, 60) || DEFAULT_CMS_SETTINGS.dropEndsAt,
      pickupEnabled: Boolean(b.pickupEnabled),
      pickupStores: pickupStores.length > 0 ? pickupStores : DEFAULT_CMS_SETTINGS.pickupStores,
      defaultGenzTheme,
      showThemeSwitcher,
      updatedAt: new Date().toISOString(),
    };
    await saveStore(store, 'cms');
    res.json({ cms: store.cms });
  });

  // Multi-angle gallery + video URL per product & color
  app.put('/api/features/media/:productId', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const productId = clampStr(req.params.productId, 128);
    if (!/^[a-zA-Z0-9_-]+$/.test(productId)) {
      res.status(400).json({ error: 'Mã sản phẩm không hợp lệ.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const gallery = Array.isArray(b.gallery)
      ? b.gallery.map((u) => clampStr(u, 500)).filter((u) => u && isSafeUrl(u)).slice(0, 8)
      : [];
    const videoUrl = clampStr(b.videoUrl, 500);
    if (!isSafeUrl(videoUrl)) {
      res.status(400).json({ error: 'Đường dẫn video không hợp lệ.' });
      return;
    }
    const colorGalleries: Record<string, string[]> = {};
    if (b.colorGalleries && typeof b.colorGalleries === 'object') {
      for (const [colorName, urls] of Object.entries(b.colorGalleries as Record<string, unknown>)) {
        const cleanColor = clampStr(colorName, 40);
        if (!cleanColor || !Array.isArray(urls)) continue;
        colorGalleries[cleanColor] = urls
          .map((u) => clampStr(u, 500))
          .filter((u) => u && isSafeUrl(u))
          .slice(0, 6);
      }
    }
    const entry: ProductMediaEntry = {
      productId,
      gallery,
      videoUrl,
      colorGalleries,
      updatedAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.productMedia[productId] = entry;
    await saveStore(store, 'media');
    res.json({ media: entry });
  });

  // Product Q&A
  app.post('/api/features/questions', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const productId = clampStr(b.productId, 128);
    const productName = clampStr(b.productName, 120);
    const authorName = clampStr(b.authorName, 60) || 'Khách hàng';
    const question = clampStr(b.question, 400);
    if (!productId || question.length < 5) {
      res.status(400).json({ error: 'Vui lòng nhập câu hỏi ít nhất 5 ký tự.' });
      return;
    }
    const q: ProductQuestion = {
      id: `q-${crypto.randomBytes(5).toString('hex')}`,
      productId,
      productName: productName || productId,
      authorName,
      question,
      answer: '',
      answeredBy: '',
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.questions = [q, ...store.questions].slice(0, 200);
    await saveStore(store, 'questions');
    res.status(201).json({ question: q });
  });

  app.post('/api/features/questions/:id/reply', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const b = req.body as Record<string, unknown>;
    const answer = clampStr(b.answer, 600);
    const answeredBy = clampStr(b.answeredBy, 60) || 'SỢI Studio';
    if (!answer) {
      res.status(400).json({ error: 'Vui lòng nhập câu trả lời.' });
      return;
    }
    const store = loadStore();
    const target = store.questions.find((q) => q.id === id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
      return;
    }
    target.answer = answer;
    target.answeredBy = answeredBy;
    target.answeredAt = new Date().toISOString();
    await saveStore(store, 'questions');
    res.json({ question: target });
  });

  app.delete('/api/features/questions/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    store.questions = store.questions.filter((q) => q.id !== id);
    await saveStore(store, 'questions');
    res.json({ ok: true });
  });

  // Review Helpful votes & Admin Replies
  app.post('/api/features/reviews/:reviewId/helpful', async (req: Request, res: Response) => {
    const reviewId = clampStr(req.params.reviewId, 128);
    if (!reviewId) {
      res.status(400).json({ error: 'Thiếu mã đánh giá.' });
      return;
    }
    const store = loadStore();
    const nextCount = (store.reviewMeta.helpfulByReview[reviewId] || 0) + 1;
    store.reviewMeta.helpfulByReview[reviewId] = nextCount;
    await saveStore(store, 'reviewMeta');
    res.json({ reviewId, helpfulCount: nextCount });
  });

  app.post('/api/features/reviews/:reviewId/reply', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const reviewId = clampStr(req.params.reviewId, 128);
    const b = req.body as Record<string, unknown>;
    const text = clampStr(b.text, 500);
    const repliedBy = clampStr(b.repliedBy, 60) || 'SỢI Studio';
    if (!reviewId || !text) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung phản hồi.' });
      return;
    }
    const store = loadStore();
    const entry = { text, repliedBy, repliedAt: new Date().toISOString() };
    store.reviewMeta.repliesByReview[reviewId] = entry;
    await saveStore(store, 'reviewMeta');
    res.json({ reviewId, reply: entry });
  });

  // Journal / Blog articles
  app.post('/api/features/articles', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị để đăng bài viết.' });
        return;
      }
    }
    const b = req.body as Record<string, unknown>;
    const title = clampStr(b.title, 160);
    const content = clampStr(b.content, 5000);
    const coverImageUrl = clampStr(b.coverImageUrl, 500);
    if (!title || !content) {
      res.status(400).json({ error: 'Vui lòng nhập tiêu đề và nội dung bài viết.' });
      return;
    }
    if (!isSafeUrl(coverImageUrl)) {
      res.status(400).json({ error: 'Đường dẫn ảnh bìa không hợp lệ.' });
      return;
    }
    const art: JournalArticle = {
      id: `art-${crypto.randomBytes(5).toString('hex')}`,
      slug: title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60),
      title,
      category: clampStr(b.category, 40) || 'Phối đồ',
      readTimeMin: clampNum(b.readTimeMin, 3, 1, 30),
      coverImageUrl,
      excerpt: clampStr(b.excerpt, 280) || content.slice(0, 140),
      content,
      publishedAt: new Date().toISOString().slice(0, 10),
    };
    const store = loadStore();
    store.articles = [art, ...store.articles].slice(0, 50);
    await saveStore(store, 'articles');
    res.status(201).json({ article: art });
  });

  app.delete('/api/features/articles/:id', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị để xóa bài viết.' });
        return;
      }
    }
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    store.articles = store.articles.filter((a) => a.id !== id);
    await saveStore(store, 'articles');
    res.json({ ok: true });
  });

  // Suppliers & Purchase Orders (PO)
  app.post('/api/features/suppliers', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const b = req.body as Record<string, unknown>;
    const name = clampStr(b.name, 120);
    if (!name) {
      res.status(400).json({ error: 'Vui lòng nhập tên nhà cung cấp.' });
      return;
    }
    const s: SupplierRecord = {
      id: `sup-${crypto.randomBytes(4).toString('hex')}`,
      name,
      phone: clampStr(b.phone, 30),
      email: clampStr(b.email, 120),
      specialty: clampStr(b.specialty, 120) || 'Vải cotton & xưởng may',
      note: clampStr(b.note, 300),
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.suppliers = [s, ...store.suppliers].slice(0, 100);
    await saveStore(store, 'suppliers');
    res.status(201).json({ supplier: s });
  });

  app.post('/api/features/purchase-orders', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const b = req.body as Record<string, unknown>;
    const itemName = clampStr(b.itemName, 140);
    const quantity = Math.floor(clampNum(b.quantity, 0, 1, 100000));
    const unitCost = Math.round(clampNum(b.unitCost, 0, 0, 50000000));
    if (!itemName || quantity <= 0) {
      res.status(400).json({ error: 'Vui lòng nhập tên hàng và số lượng hợp lệ.' });
      return;
    }
    const po: PurchaseOrderRecord = {
      id: `po-${crypto.randomBytes(4).toString('hex')}`,
      poCode: `PO-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      supplierId: clampStr(b.supplierId, 60),
      supplierName: clampStr(b.supplierName, 120) || 'Nhà cung cấp lẻ',
      itemName,
      sku: clampStr(b.sku, 40) || 'SOI-RAW',
      quantity,
      unitCost,
      totalCost: quantity * unitCost,
      status: 'ordered',
      note: clampStr(b.note, 300),
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.purchaseOrders = [po, ...store.purchaseOrders].slice(0, 200);
    await saveStore(store, 'purchaseOrders');
    res.status(201).json({ purchaseOrder: po });
  });

  app.patch('/api/features/purchase-orders/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 60);
    const status = clampStr((req.body as Record<string, unknown>).status, 20);
    if (!['ordered', 'received', 'cancelled'].includes(status)) {
      res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
      return;
    }
    const store = loadStore();
    const target = store.purchaseOrders.find((p) => p.id === id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy đơn nhập hàng.' });
      return;
    }
    target.status = status as PurchaseOrderRecord['status'];
    await saveStore(store, 'purchaseOrders');
    res.json({ purchaseOrder: target });
  });

  // POS Walk-in Receipts
  app.post('/api/features/pos', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền thu ngân / quản trị.' });
        return;
      }
    }
    const b = req.body as Record<string, unknown>;
    const rawItems = Array.isArray(b.items) ? b.items : [];
    const items = rawItems
      .map((i) => {
        const obj = (i || {}) as Record<string, unknown>;
        const qty = Math.floor(clampNum(obj.quantity, 0, 1, 500));
        const unitPrice = Math.round(clampNum(obj.unitPrice, 0, 1000, 50000000));
        const sizeRaw = clampStr(obj.size, 6).toUpperCase();
        const size = (['S', 'M', 'L', 'XL', 'XXL'].includes(sizeRaw) ? sizeRaw : 'M') as PosReceiptRecord['items'][number]['size'];
        return {
          productId: clampStr(obj.productId, 128),
          name: clampStr(obj.name, 120),
          sku: clampStr(obj.sku, 40),
          color: clampStr(obj.color, 40) || 'Mặc định',
          size,
          quantity: qty,
          unitPrice,
        };
      })
      .filter((i) => i.name && i.quantity > 0);
    if (items.length === 0) {
      res.status(400).json({ error: 'Vui lòng chọn ít nhất 1 sản phẩm để thanh toán tại quầy.' });
      return;
    }
    const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const discount = Math.min(subtotal, Math.round(clampNum(b.discount, 0, 0, subtotal)));
    const pm = clampStr(b.paymentMethod, 20);
    const receipt: PosReceiptRecord = {
      id: `pos-${crypto.randomBytes(4).toString('hex')}`,
      receiptCode: `POS-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      items,
      subtotal,
      discount,
      total: Math.max(0, subtotal - discount),
      paymentMethod: pm === 'vietqr' || pm === 'card' ? pm : 'cash',
      customerPhone: clampStr(b.customerPhone, 20),
      note: clampStr(b.note, 240),
      cashierName: clampStr(b.cashierName, 60) || 'Thu ngân',
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.posReceipts = [receipt, ...store.posReceipts].slice(0, 300);
    await saveStore(store, 'posReceipts');
    if (notifyShopAlert) {
      void notifyShopAlert(
        'new_order',
        `🧾 Đơn bán tại quầy POS: ${receipt.receiptCode}`,
        buildPosTelegramLines(receipt),
      ).catch((err) => {
        console.warn('[POS Telegram] Lỗi gửi thông báo đơn POS:', err instanceof Error ? err.message : err);
      });
    }
    res.status(201).json({ receipt });
  });

  // Gift Cards (admin-only issue; public check + redeem at checkout)
  app.post('/api/features/gift-cards', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Chỉ quản trị viên mới được phát hành thẻ quà tặng.' });
        return;
      }
    }
    const b = req.body as Record<string, unknown>;
    const amount = Math.round(clampNum(b.amount, 0, 50000, 10000000));
    if (amount < 50000) {
      res.status(400).json({ error: 'Mệnh giá thẻ quà tặng tối thiểu 50.000₫.' });
      return;
    }
    const expiresAtRaw = clampStr(b.expiresAt, 40);
    const parsedExpiry = expiresAtRaw ? new Date(expiresAtRaw) : null;
    const expiresAt =
      parsedExpiry && !Number.isNaN(parsedExpiry.getTime()) ? parsedExpiry.toISOString() : undefined;
    const card: GiftCardRecord = {
      id: `gc-${crypto.randomBytes(4).toString('hex')}`,
      code: generateGiftCardCode(),
      initialAmount: amount,
      balance: amount,
      recipientName: clampStr(b.recipientName, 80) || 'Bạn thân',
      recipientEmail: clampStr(b.recipientEmail, 120),
      senderName: clampStr(b.senderName, 80) || 'SỢI STORE',
      message: clampStr(b.message, 240) || 'Chúc bạn chọn được chiếc áo ưng ý!',
      active: true,
      locked: false,
      expiresAt,
      history: [],
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.giftCards = [card, ...store.giftCards].slice(0, 300);
    await saveStore(store, 'giftCards');
    res.status(201).json({ giftCard: card });
  });

  app.patch('/api/features/gift-cards/:id/lock', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Chỉ quản trị viên mới được khóa/mở khóa thẻ.' });
        return;
      }
    }
    const id = clampStr(req.params.id, 64);
    const locked = Boolean((req.body as Record<string, unknown>)?.locked);
    const store = loadStore();
    const found = store.giftCards.find((c) => c.id === id);
    if (!found) {
      res.status(404).json({ error: 'Không tìm thấy thẻ quà tặng.' });
      return;
    }
    found.locked = locked;
    await saveStore(store, 'giftCards');
    res.json({ giftCard: found });
  });

  app.post('/api/features/gift-cards/check', (req: Request, res: Response) => {
    const code = clampStr((req.body as Record<string, unknown>).code, 32).toUpperCase();
    const store = loadStore();
    const found = store.giftCards.find((c) => c.code === code);
    if (!found || !found.active || found.balance <= 0) {
      res.status(404).json({ error: 'Mã thẻ quà tặng không hợp lệ hoặc đã hết số dư.' });
      return;
    }
    if (found.locked) {
      res.status(400).json({ error: 'Thẻ quà tặng này hiện đang bị khóa.' });
      return;
    }
    if (found.expiresAt && new Date(found.expiresAt).getTime() < Date.now()) {
      res.status(400).json({ error: 'Thẻ quà tặng này đã hết hạn sử dụng.' });
      return;
    }
    const { recipientEmail: _omitEmail, ...safeCard } = found;
    res.json({ giftCard: { ...safeCard, recipientEmail: '' } });
  });

  app.post('/api/features/gift-cards/redeem', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const code = clampStr(b.code, 32).toUpperCase();
    const useAmount = Math.round(clampNum(b.amount, 0, 1, 10000000));
    const note = clampStr(b.note, 160) || 'Thanh toán đơn hàng';
    const store = loadStore();
    const found = store.giftCards.find((c) => c.code === code);
    if (!found || !found.active || found.balance <= 0) {
      res.status(404).json({ error: 'Mã thẻ quà tặng không hợp lệ hoặc đã hết số dư.' });
      return;
    }
    if (found.locked) {
      res.status(400).json({ error: 'Thẻ quà tặng đang bị khóa, không thể trừ tiền.' });
      return;
    }
    if (found.expiresAt && new Date(found.expiresAt).getTime() < Date.now()) {
      res.status(400).json({ error: 'Thẻ quà tặng đã hết hạn sử dụng.' });
      return;
    }
    const deducted = Math.min(found.balance, useAmount);
    found.balance = Math.max(0, found.balance - deducted);
    const nowIso = new Date().toISOString();
    found.usedAt = nowIso;
    if (!Array.isArray(found.history)) found.history = [];
    found.history.unshift({
      id: `gch-${crypto.randomBytes(3).toString('hex')}`,
      amount: deducted,
      balanceAfter: found.balance,
      note,
      createdAt: nowIso,
    });
    found.history = found.history.slice(0, 50);
    if (found.balance === 0) found.active = false;
    await saveStore(store, 'giftCards');
    res.json({ deducted, remainingBalance: found.balance, giftCard: found });
  });

  // VAT Invoice requests
  app.post('/api/features/vat-invoices', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const orderCode = clampStr(b.orderCode, 40).toUpperCase();
    const companyName = clampStr(b.companyName, 160);
    const taxCode = clampStr(b.taxCode, 32);
    if (!orderCode || !companyName || !taxCode) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ mã đơn, tên công ty và MST.' });
      return;
    }
    const item: VatInvoiceRequest = {
      id: `vat-${crypto.randomBytes(4).toString('hex')}`,
      orderCode,
      companyName,
      taxCode,
      companyAddress: clampStr(b.companyAddress, 260),
      invoiceEmail: clampStr(b.invoiceEmail, 120),
      amount: Math.round(clampNum(b.amount, 0, 0, 500000000)),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.vatInvoices = [item, ...store.vatInvoices].slice(0, 300);
    await saveStore(store, 'vatInvoices');
    res.status(201).json({ vatInvoice: item });
  });

  app.patch('/api/features/vat-invoices/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 60);
    const store = loadStore();
    const target = store.vatInvoices.find((v) => v.id === id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu hóa đơn.' });
      return;
    }
    target.status = 'issued';
    await saveStore(store, 'vatInvoices');
    res.json({ vatInvoice: target });
  });

  // Loyalty Point Redemption -> Voucher Code
  app.post('/api/features/redeem-points', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const userId = clampStr(b.userId, 128);
    const rewardId = clampStr(b.rewardId, 40);
    const availablePoints = Math.floor(clampNum(b.availablePoints, 0, 0, 1000000));
    const reward = LOYALTY_REWARD_OPTIONS.find((r) => r.id === rewardId);
    if (!userId || !reward) {
      res.status(400).json({ error: 'Gói đổi điểm không hợp lệ.' });
      return;
    }
    const store = loadStore();
    const alreadySpent = store.redemptions
      .filter((r) => r.userId === userId)
      .reduce((sum, r) => sum + r.pointsSpent, 0);
    if (availablePoints - alreadySpent < reward.pointsCost) {
      res.status(400).json({ error: 'Bạn chưa đủ điểm thưởng để đổi gói này.' });
      return;
    }
    const code = `SOIRW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const redemption: LoyaltyRedemption = {
      id: `rd-${crypto.randomBytes(4).toString('hex')}`,
      userId,
      userEmail: clampStr(b.userEmail, 120),
      rewardId: reward.id,
      rewardTitle: reward.title,
      pointsSpent: reward.pointsCost,
      voucherCode: code,
      discountAmount: reward.discountAmount,
      minOrderAmount: reward.minOrderAmount,
      createdAt: new Date().toISOString(),
    };
    store.redemptions = [redemption, ...store.redemptions].slice(0, 500);
    await saveStore(store, 'redemptions');
    res.status(201).json({ redemption });
  });

  app.get('/api/features/redemptions/:userId', (req: Request, res: Response) => {
    const userId = clampStr(req.params.userId, 128);
    const store = loadStore();
    const list = store.redemptions.filter((r) => r.userId === userId);
    const totalSpent = list.reduce((s, r) => s + r.pointsSpent, 0);
    const personalVouchers = list.map((r) => redemptionToVoucher(r));
    res.json({ redemptions: list, totalSpent, personalVouchers });
  });

  // Birthday gift claim (1 per calendar year during customer's birth month)
  app.post('/api/features/birthday-gift', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const userId = clampStr(b.userId, 128);
    const birthDate = clampStr(b.birthDate, 20);
    const rawTier = clampStr(b.tier, 24) as LoyaltyTier;
    const validTier: LoyaltyTier =
      rawTier === 'Bạc' || rawTier === 'Vàng' || rawTier === 'Kim cương' ? rawTier : 'Thành viên';
    if (!userId || !birthDate) {
      res.status(400).json({ error: 'Vui lòng cập nhật ngày sinh để nhận quà sinh nhật.' });
      return;
    }
    if (!isBirthdayWindow(birthDate)) {
      res.status(400).json({ error: 'Mã quà sinh nhật tự động mở vào đúng tháng sinh nhật của bạn.' });
      return;
    }
    const year = new Date().getFullYear();
    const rewardId = `birthday-${year}`;
    const store = loadStore();
    const existing = store.redemptions.find((r) => r.userId === userId && r.rewardId === rewardId);
    if (existing) {
      res.json({ redemption: existing, voucher: redemptionToVoucher(existing), alreadyClaimed: true });
      return;
    }
    const perks = MEMBERSHIP_TIER_PERKS[validTier];
    const code = `SOIBD-${String(year).slice(-2)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const redemption: LoyaltyRedemption = {
      id: `rd-${crypto.randomBytes(4).toString('hex')}`,
      userId,
      userEmail: clampStr(b.userEmail, 120),
      rewardId,
      rewardTitle: `Quà sinh nhật hạng ${validTier} ${year}`,
      pointsSpent: 0,
      voucherCode: code,
      discountAmount: perks.birthdayGiftAmount,
      minOrderAmount: perks.birthdayMinOrder,
      createdAt: new Date().toISOString(),
    };
    store.redemptions = [redemption, ...store.redemptions].slice(0, 500);
    await saveStore(store, 'redemptions');
    res.status(201).json({ redemption, voucher: redemptionToVoucher(redemption), alreadyClaimed: false });
  });

  app.get('/api/features/personal-voucher/:code', (req: Request, res: Response) => {
    const code = clampStr(req.params.code, 40).toUpperCase();
    const store = loadStore();
    const found = store.redemptions.find((r) => r.voucherCode.toUpperCase() === code);
    res.json({ voucher: found ? redemptionToVoucher(found) : null });
  });

  // Affiliate / KOL click, registration, conversion, payout & admin management
  app.post('/api/features/affiliate/click', async (req: Request, res: Response) => {
    const code = normalizeAffiliateCode(typeof (req.body as Record<string, unknown>).code === 'string' ? (req.body as Record<string, unknown>).code as string : '');
    if (!code) {
      res.status(400).json({ error: 'Thiếu mã giới thiệu.' });
      return;
    }
    const store = loadStore();
    const curr = store.affiliates[code];
    if (!curr) {
      res.status(404).json({ error: 'Mã cộng tác viên không tồn tại hoặc đã ngừng hoạt động.' });
      return;
    }
    if (curr.active === false) {
      res.json({ affiliate: curr, ignored: true });
      return;
    }
    const nowIso = new Date().toISOString();
    curr.clicks += 1;
    curr.updatedAt = nowIso;
    store.affiliates[code] = curr;
    await saveStore(store, 'affiliates');
    res.json({ affiliate: curr });
  });

  app.post('/api/features/affiliates/register', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const rawCode = normalizeAffiliateCode(typeof b.code === 'string' ? b.code : '');
    const displayName = clampStr(b.displayName, 80);
    const contactPhone = clampStr(b.contactPhone, 20);
    const email = clampStr(b.email, 120).toLowerCase();
    const bankInfo = clampStr(b.bankInfo, 160);
    const password = typeof b.password === 'string' ? b.password : '';
    const commissionRatePct = clampNum(b.commissionRatePct, 10, 1, 35);

    if (!rawCode || rawCode.length < 3) {
      res.status(400).json({ error: 'Mã cộng tác viên cần ít nhất 3 ký tự (chữ in hoa, số hoặc gạch ngang).' });
      return;
    }
    if (!displayName || displayName.length < 2) {
      res.status(400).json({ error: 'Vui lòng nhập tên hiển thị cộng tác viên / KOL (tối thiểu 2 ký tự).' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Mật khẩu tài khoản CTV / KOL cần tối thiểu 6 ký tự.' });
      return;
    }

    const store = loadStore();
    const authData = loadAffiliateAuth();
    const existing = store.affiliates[rawCode];
    if (existing && authData.passwords[rawCode]) {
      res.status(409).json({ error: `Mã "${rawCode}" đã có tài khoản. Vui lòng đăng nhập hoặc chọn mã khác.` });
      return;
    }
    if (email) {
      const emailTaken = Object.values(store.affiliates).some(
        (af) => af.code !== rawCode && (af.email || '').trim().toLowerCase() === email && authData.passwords[af.code],
      );
      if (emailTaken) {
        res.status(409).json({ error: 'Email này đã được dùng cho một tài khoản CTV / KOL khác.' });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const resolvedEmail = email || existing?.email || '';
    const next: AffiliateStat = existing
      ? {
          ...existing,
          displayName,
          contactPhone: contactPhone || existing.contactPhone || '',
          email: resolvedEmail,
          bankInfo: bankInfo || existing.bankInfo || '',
          hasPassword: true,
          updatedAt: nowIso,
        }
      : {
          code: rawCode,
          displayName,
          contactPhone,
          email: resolvedEmail,
          bankInfo,
          baseCommissionRatePct: commissionRatePct,
          commissionRatePct,
          tierName: 'Đồng',
          clicks: 0,
          orders: 0,
          revenueTotal: 0,
          commissionTotal: 0,
          commissionPaid: 0,
          active: true,
          hasPassword: true,
          recentOrders: [],
          orderLedger: [],
          notifications: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
    store.affiliates[rawCode] = next;
    authData.passwords[rawCode] = hashAffiliatePassword(password);
    setVerifiersForAffiliate(authData, rawCode, resolvedEmail, password);
    authData.deletedCodes = authData.deletedCodes.filter((c) => c !== rawCode);
    await saveAffiliateAuth(authData);
    await saveStore(store, 'affiliates');

    const summary = computeAffiliateAvailableCommission(next, store.payoutRequests, rawCode);
    const payouts = store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === rawCode);
    const token = signAffiliateToken(rawCode);
    res.status(existing ? 200 : 201).json({
      affiliate: decorateAffiliate(next, authData.passwords),
      summary,
      payouts,
      token,
    });
  });

  app.post('/api/features/affiliates/login', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const rawIdentifier = clampStr(b.identifier ?? b.code, 120);
    const password = typeof b.password === 'string' ? b.password : '';
    if (!rawIdentifier || !password) {
      res.status(400).json({ error: 'Vui lòng nhập mã CTV/KOL (hoặc email) và mật khẩu.' });
      return;
    }

    const store = loadStore();
    const authData = loadAffiliateAuth();
    const codeCandidate = normalizeAffiliateCode(rawIdentifier);
    const emailCandidate = rawIdentifier.trim().toLowerCase();
    let matched =
      store.affiliates[codeCandidate] ||
      Object.values(store.affiliates).find(
        (af) => af.email && af.email.trim().toLowerCase() === emailCandidate,
      );

    let storedHash = matched ? authData.passwords[matched.code.toUpperCase()] : undefined;

    // Post-rebuild cloud recovery: verify exact PBKDF2-SHA256 verifier hash against Firestore /affiliatePublicAuth/{verifierHash}
    if (!matched || !storedHash) {
      const recovered = await lookupAffiliatePublicAuthFromFirestore(rawIdentifier, password);
      if (recovered && !authData.deletedCodes.includes(recovered.affiliate.code)) {
        const recCode = recovered.affiliate.code;
        const baseLocal = store.affiliates[recCode];
        const hydrated: AffiliateStat = baseLocal
          ? {
              ...baseLocal,
              ...recovered.affiliate,
              contactPhone: baseLocal.contactPhone || '',
              email: baseLocal.email || recovered.affiliate.email || '',
              bankInfo: baseLocal.bankInfo || '',
              recentOrders: Array.isArray(baseLocal.recentOrders) ? baseLocal.recentOrders : [],
              orderLedger: Array.isArray(baseLocal.orderLedger) ? baseLocal.orderLedger : [],
              notifications: Array.isArray(baseLocal.notifications) ? baseLocal.notifications : [],
              hasPassword: true,
            }
          : recovered.affiliate;

        store.affiliates[recCode] = hydrated;
        authData.passwords[recCode] = hashAffiliatePassword(password);
        setVerifiersForAffiliate(authData, recCode, hydrated.email || '', password);
        await saveAffiliateAuth(authData);
        await saveStore(store, 'affiliates');

        matched = hydrated;
        storedHash = authData.passwords[recCode];
      }
    }

    if (!matched) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản CTV / KOL với thông tin này.' });
      return;
    }
    if (!storedHash) {
      res.status(403).json({
        error: `Mã ${matched.code} chưa thiết lập mật khẩu. Vui lòng dùng mục "Tạo tài khoản CTV / KOL" để kích hoạt mật khẩu riêng.`,
      });
      return;
    }
    if (!verifyAffiliatePassword(password, storedHash)) {
      res.status(401).json({ error: 'Mật khẩu CTV / KOL chưa chính xác.' });
      return;
    }
    if (matched.active === false) {
      res.status(403).json({ error: 'Tài khoản CTV / KOL này hiện đang bị tạm khóa.' });
      return;
    }

    const summary = computeAffiliateAvailableCommission(matched, store.payoutRequests, matched.code);
    const payouts = store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === matched.code.toUpperCase());
    const token = signAffiliateToken(matched.code);
    res.json({
      affiliate: decorateAffiliate(matched, authData.passwords),
      summary,
      payouts,
      token,
    });
  });

  app.post('/api/features/affiliates/demo', async (_req: Request, res: Response) => {
    const store = loadStore();
    const authData = loadAffiliateAuth();
    const demoCode = 'KOL-LINHCHI';
    if (authData.passwords[demoCode] || authData.deletedCodes.includes(demoCode)) {
      res.status(403).json({ error: 'Tài khoản mẫu không khả dụng, vui lòng đăng nhập bằng tài khoản của bạn.' });
      return;
    }
    let demoAff = store.affiliates[demoCode];
    if (!demoAff) {
      demoAff = createDemoAffiliate();
      store.affiliates[demoCode] = demoAff;
      await saveStore(store, 'affiliate:demo-seed');
    } else if (
      (demoAff.commissionPaid || 0) > (demoAff.unlockedCommissionTotal ?? 0) &&
      (demoAff.orders || 0) <= 2 &&
      store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === demoCode).length === 0
    ) {
      demoAff = createDemoAffiliate();
      store.affiliates[demoCode] = demoAff;
      await saveStore(store, 'affiliate:demo-upgrade');
    }
    const summary = computeAffiliateAvailableCommission(demoAff, store.payoutRequests, demoCode);
    const payouts = store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === demoCode);
    const token = signAffiliateToken(demoCode);
    res.json({
      affiliate: decorateAffiliate(demoAff, authData.passwords),
      summary,
      payouts,
      token,
    });
  });

  app.get('/api/features/affiliates/session', (req: Request, res: Response) => {
    const code = readBearerAffiliateCode(req);
    if (!code) {
      res.status(401).json({ error: 'Phiên đăng nhập CTV / KOL đã hết hạn.' });
      return;
    }
    const store = loadStore();
    const authData = loadAffiliateAuth();
    const aff = store.affiliates[code];
    if (!aff) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản CTV / KOL.' });
      return;
    }
    const summary = computeAffiliateAvailableCommission(aff, store.payoutRequests, code);
    const payouts = store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === code);
    res.json({
      affiliate: decorateAffiliate(aff, authData.passwords),
      summary,
      payouts,
    });
  });

  app.patch('/api/features/affiliates/profile', async (req: Request, res: Response) => {
    const code = readBearerAffiliateCode(req);
    if (!code) {
      res.status(401).json({ error: 'Vui lòng đăng nhập lại tài khoản CTV / KOL.' });
      return;
    }
    const store = loadStore();
    const authData = loadAffiliateAuth();
    const aff = store.affiliates[code];
    if (!aff) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản CTV / KOL.' });
      return;
    }
    const b = req.body as Record<string, unknown>;
    const prevEmail = (aff.email || '').trim().toLowerCase();
    if (typeof b.displayName === 'string' && b.displayName.trim().length >= 2) {
      aff.displayName = clampStr(b.displayName, 80);
    }
    if (typeof b.contactPhone === 'string') aff.contactPhone = clampStr(b.contactPhone, 20);
    if (typeof b.email === 'string') aff.email = clampStr(b.email, 120).toLowerCase();
    if (typeof b.bankInfo === 'string') aff.bankInfo = clampStr(b.bankInfo, 160);
    if (typeof b.newPassword === 'string' && b.newPassword.length > 0) {
      if (b.newPassword.length < 6) {
        res.status(400).json({ error: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
        return;
      }
      authData.passwords[code] = hashAffiliatePassword(b.newPassword);
      setVerifiersForAffiliate(authData, code, aff.email || '', b.newPassword);
      await saveAffiliateAuth(authData);
    } else if ((aff.email || '').trim().toLowerCase() !== prevEmail && authData.verifiers[code]?.emailVerifierHash) {
      authData.verifiers[code] = {
        verifierHash: authData.verifiers[code]?.verifierHash,
      };
      await saveAffiliateAuth(authData);
    }
    aff.updatedAt = new Date().toISOString();
    await saveStore(store, 'affiliates');
    const summary = computeAffiliateAvailableCommission(aff, store.payoutRequests, code);
    const payouts = store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === code);
    res.json({
      affiliate: decorateAffiliate(aff, authData.passwords),
      summary,
      payouts,
    });
  });

  app.get('/api/features/affiliates', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const store = loadStore();
    const authData = loadAffiliateAuth();
    const decorated: Record<string, AffiliateStat> = {};
    for (const [k, v] of Object.entries(store.affiliates)) {
      decorated[k] = decorateAffiliate(v, authData.passwords);
    }
    res.json({
      affiliates: decorated,
      payoutRequests: store.payoutRequests,
    });
  });

  app.get('/api/features/affiliates/cloud-export', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const store = loadStore();
    const authData = loadAffiliateAuth();
    const decorated: Record<string, AffiliateStat> = {};
    for (const [k, v] of Object.entries(store.affiliates)) {
      decorated[k] = decorateAffiliate(v, authData.passwords);
    }
    res.json({
      affiliates: decorated,
      passwords: authData.passwords,
      verifiers: authData.verifiers,
      payoutRequests: store.payoutRequests,
      sessionSecret: authData.secret,
      deletedCodes: authData.deletedCodes,
    });
  });

  app.post('/api/features/affiliates/sync-from-cloud', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const b = (req.body || {}) as {
      affiliates?: Record<string, AffiliateStat>;
      credentials?: Record<
        string,
        {
          passwordHash?: string;
          verifierHash?: string;
          emailVerifierHash?: string;
        }
      >;
      payoutRequests?: AffiliatePayoutRequest[];
      sessionSecret?: string;
      deletedCodes?: string[];
    };

    const store = loadStore();
    const authData = loadAffiliateAuth();
    const hadAnyPasswordsLocally = Object.keys(authData.passwords).length > 0;

    const mergedDeleted = Array.from(
      new Set([
        ...authData.deletedCodes,
        ...(Array.isArray(b.deletedCodes)
          ? b.deletedCodes.map((c) => normalizeAffiliateCode(String(c))).filter(Boolean)
          : []),
      ]),
    );
    authData.deletedCodes = mergedDeleted;
    const deletedSet = new Set(mergedDeleted);

    const cloudAffiliatesRaw = b.affiliates && typeof b.affiliates === 'object' ? b.affiliates : {};
    const decoratedLocal: Record<string, AffiliateStat> = {};
    for (const [k, v] of Object.entries(store.affiliates)) {
      decoratedLocal[k] = decorateAffiliate(v, authData.passwords);
    }

    const mergedAffiliates = mergeAffiliateRecordsForCloudSync(
      cloudAffiliatesRaw,
      decoratedLocal,
      mergedDeleted,
    );

    const incomingCreds = b.credentials && typeof b.credentials === 'object' ? b.credentials : {};
    for (const [rawCode, cred] of Object.entries(incomingCreds)) {
      const code = normalizeAffiliateCode(rawCode);
      if (!code || code === 'SESSION_KEY' || deletedSet.has(code) || !cred) continue;
      if (typeof cred.passwordHash === 'string' && cred.passwordHash.includes(':') && !authData.passwords[code]) {
        authData.passwords[code] = cred.passwordHash;
      }
      if (cred.verifierHash || cred.emailVerifierHash) {
        const prevVer = authData.verifiers[code] || {};
        authData.verifiers[code] = {
          verifierHash: prevVer.verifierHash || cred.verifierHash,
          emailVerifierHash: prevVer.emailVerifierHash || cred.emailVerifierHash,
        };
      }
      if (mergedAffiliates[code] && authData.passwords[code]) {
        mergedAffiliates[code].hasPassword = true;
      }
    }

    for (const delCode of deletedSet) {
      delete mergedAffiliates[delCode];
      delete authData.passwords[delCode];
      delete authData.verifiers[delCode];
    }

    if (
      typeof b.sessionSecret === 'string' &&
      /^[a-fA-F0-9]{32,128}$/.test(b.sessionSecret.trim()) &&
      !hadAnyPasswordsLocally
    ) {
      authData.secret = b.sessionSecret.trim();
    }

    const cloudPayouts = Array.isArray(b.payoutRequests) ? b.payoutRequests : [];
    const mergedPayouts = mergeAffiliatePayoutsForCloudSync(cloudPayouts, store.payoutRequests);

    store.affiliates = mergedAffiliates;
    store.payoutRequests = mergedPayouts;
    await saveAffiliateAuth(authData);
    await saveStore(store, 'affiliates');

    const responseAffiliates: Record<string, AffiliateStat> = {};
    for (const [k, v] of Object.entries(store.affiliates)) {
      responseAffiliates[k] = decorateAffiliate(v, authData.passwords);
    }
    res.json({
      ok: true,
      affiliates: responseAffiliates,
      payoutRequests: store.payoutRequests,
      passwords: authData.passwords,
      verifiers: authData.verifiers,
      sessionSecret: authData.secret,
      deletedCodes: authData.deletedCodes,
    });
  });

  app.post('/api/features/affiliates', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const b = req.body as Record<string, unknown>;
    const rawCode = normalizeAffiliateCode(typeof b.code === 'string' ? b.code : '');
    const displayName = clampStr(b.displayName, 80);
    const contactPhone = clampStr(b.contactPhone, 20);
    const email = clampStr(b.email, 120).toLowerCase();
    const bankInfo = clampStr(b.bankInfo, 160);
    const password = typeof b.password === 'string' ? b.password : '';
    const commissionRatePct = clampNum(b.commissionRatePct, 10, 1, 35);
    if (!rawCode || rawCode.length < 3) {
      res.status(400).json({ error: 'Mã KOL cần ít nhất 3 ký tự.' });
      return;
    }
    if (!displayName) {
      res.status(400).json({ error: 'Vui lòng nhập tên KOL / CTV.' });
      return;
    }
    if (password && password.length < 6) {
      res.status(400).json({ error: 'Mật khẩu tài khoản CTV / KOL cần tối thiểu 6 ký tự.' });
      return;
    }
    const store = loadStore();
    if (store.affiliates[rawCode]) {
      res.status(409).json({ error: `Mã "${rawCode}" đã tồn tại.` });
      return;
    }
    const nowIso = new Date().toISOString();
    const created: AffiliateStat = {
      code: rawCode,
      displayName,
      contactPhone,
      email,
      bankInfo,
      baseCommissionRatePct: commissionRatePct,
      commissionRatePct,
      tierName: 'Đồng',
      clicks: 0,
      orders: 0,
      revenueTotal: 0,
      commissionTotal: 0,
      commissionPaid: 0,
      active: true,
      hasPassword: Boolean(password),
      recentOrders: [],
      orderLedger: [],
      notifications: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const authData = loadAffiliateAuth();
    authData.deletedCodes = authData.deletedCodes.filter((c) => c !== rawCode);
    if (password) {
      authData.passwords[rawCode] = hashAffiliatePassword(password);
      setVerifiersForAffiliate(authData, rawCode, email, password);
    }
    await saveAffiliateAuth(authData);
    store.affiliates[rawCode] = created;
    await saveStore(store, 'affiliates');
    res.status(201).json({
      affiliate: decorateAffiliate(created, authData.passwords),
      passwordHash: authData.passwords[rawCode] || '',
      verifiers: authData.verifiers[rawCode] || null,
    });
  });

  app.get('/api/features/affiliates/leaderboard', (_req: Request, res: Response) => {
    const store = loadStore();
    const leaderboard = buildKolLeaderboard(Object.values(store.affiliates)).slice(0, 20);
    res.json({ leaderboard });
  });

  app.get('/api/features/affiliates/:code', (req: Request, res: Response) => {
    const code = normalizeAffiliateCode(String(req.params.code || ''));
    const store = loadStore();
    const authData = loadAffiliateAuth();
    const aff = store.affiliates[code];
    if (!aff) {
      res.status(404).json({ error: 'Chưa tìm thấy mã cộng tác viên này.' });
      return;
    }
    const authedCode = readBearerAffiliateCode(req);
    if (authData.passwords[code] && authedCode !== code) {
      res.status(401).json({ error: 'Tài khoản này yêu cầu đăng nhập bằng mật khẩu để xem số liệu.' });
      return;
    }
    const summary = computeAffiliateAvailableCommission(aff, store.payoutRequests, code);
    const payouts = store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === code);
    res.json({ affiliate: decorateAffiliate(aff, authData.passwords), summary, payouts });
  });

  app.post('/api/features/affiliates/conversion', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const code = normalizeAffiliateCode(clampStr(b.code, 32));
    const orderCode = clampStr(b.orderCode, 40).toUpperCase();
    const orderTotal = Math.round(clampNum(b.orderTotal, 0, 0, 500000000));
    const status = clampStr(b.status, 24) || 'pending';
    const paymentStatus = clampStr(b.paymentStatus, 24) || 'unpaid';
    const customerPhone = clampStr(b.customerPhone, 30) || undefined;
    const customerEmail = clampStr(b.customerEmail, 120) || undefined;
    const deliveredAt = clampStr(b.deliveredAt, 40) || undefined;
    const createdAt = clampStr(b.createdAt, 40) || undefined;
    if (!orderCode) {
      res.status(400).json({ error: 'Thiếu mã đơn hàng.' });
      return;
    }
    if (!code) {
      const touched = syncAffiliateOrderStatusInDisk(dataDir, broadcast, {
        orderCode,
        orderTotal: orderTotal > 0 ? orderTotal : undefined,
        status,
        paymentStatus,
        customerPhone,
        customerEmail,
        deliveredAt,
        createdAt,
      });
      res.json({ affiliate: touched[0] || null, updatedCount: touched.length });
      return;
    }
    const aff = recordAffiliateConversionInDisk(dataDir, broadcast, {
      code,
      orderCode,
      orderTotal,
      status,
      paymentStatus,
      customerPhone,
      customerEmail,
      deliveredAt,
      createdAt,
    });
    res.json({ affiliate: aff });
  });

  app.post('/api/features/affiliates/sync-orders', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const b = req.body as { orders?: unknown };
    const incomingRaw = Array.isArray(b.orders) ? b.orders : [];
    const incoming: AffiliateOrderSnapshot[] = incomingRaw.slice(0, 5000).map((item) => {
      const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        orderCode: clampStr(o.orderCode, 40).toUpperCase(),
        referralCode: clampStr(o.referralCode, 32).toUpperCase(),
        orderTotal: Math.round(clampNum(o.orderTotal ?? o.total, 0, 0, 500000000)),
        status: clampStr(o.status, 24) || 'pending',
        paymentStatus: clampStr(o.paymentStatus, 24) || 'unpaid',
        customerPhone: clampStr(o.customerPhone, 30) || undefined,
        customerEmail: clampStr(o.customerEmail, 120) || undefined,
        deliveredAt: clampStr(o.deliveredAt, 40) || undefined,
        createdAt: clampStr(o.createdAt, 40) || undefined,
      };
    });
    const serverGuests = getGuestOrders ? getGuestOrders() : [];
    const result = reconcileAffiliatesFromOrdersInDisk(dataDir, broadcast, [...incoming, ...serverGuests]);
    const authData = loadAffiliateAuth();
    const decorated: Record<string, AffiliateStat> = {};
    for (const [k, v] of Object.entries(result.affiliates)) {
      decorated[k] = decorateAffiliate(v, authData.passwords);
    }
    res.json({
      ok: true,
      affiliates: decorated,
      matchedOrdersCount: result.matchedOrdersCount,
      updatedAffiliatesCount: result.updatedAffiliatesCount,
    });
  });

  app.post('/api/features/affiliates/payout', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const code = clampStr(b.code, 32).toUpperCase();
    const authedCode = readBearerAffiliateCode(req);
    if (!authedCode || authedCode !== code) {
      if (!(await requireKolAdmin(req, res))) return;
    }
    const bankInfo = clampStr(b.bankInfo, 160);
    const amount = Math.round(clampNum(b.amount, 0, 50000, 500000000));
    const note = clampStr(b.note, 200);
    const store = loadStore();
    const aff = store.affiliates[code];
    if (!aff) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản CTV / KOL.' });
      return;
    }
    if (aff.active === false) {
      res.status(403).json({ error: 'Tài khoản CTV / KOL đang bị tạm khóa.' });
      return;
    }
    const summary = computeAffiliateAvailableCommission(aff, store.payoutRequests, code);
    if (amount < 50000) {
      res.status(400).json({ error: 'Số tiền rút tối thiểu 50.000₫.' });
      return;
    }
    if (amount > summary.available) {
      res.status(400).json({ error: `Số dư khả dụng chỉ còn ${summary.available.toLocaleString('vi-VN')}₫.` });
      return;
    }
    if (!bankInfo && !aff.bankInfo) {
      res.status(400).json({ error: 'Vui lòng nhập thông tin tài khoản ngân hàng nhận hoa hồng.' });
      return;
    }
    const reqItem: AffiliatePayoutRequest = {
      id: `pay-${crypto.randomBytes(4).toString('hex')}`,
      affiliateCode: code,
      displayName: aff.displayName || code,
      amount,
      bankInfo: bankInfo || aff.bankInfo || '',
      note,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    if (bankInfo) {
      aff.bankInfo = bankInfo;
      aff.updatedAt = new Date().toISOString();
    }
    store.payoutRequests = [reqItem, ...store.payoutRequests].slice(0, 300);
    await saveStore(store, 'payoutRequests');
    res.status(201).json({
      payoutRequest: reqItem,
      summary: computeAffiliateAvailableCommission(aff, store.payoutRequests, code),
    });
  });

  app.patch('/api/features/affiliates/:code', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const code = clampStr(req.params.code, 32).toUpperCase();
    const b = req.body as Record<string, unknown>;
    const store = loadStore();
    const authData = loadAffiliateAuth();
    let aff = store.affiliates[code];
    if (!aff) {
      res.status(404).json({ error: 'Không tìm thấy mã CTV.' });
      return;
    }
    const prevEmail = (aff.email || '').trim().toLowerCase();
    if (b.commissionRatePct !== undefined) {
      const newBaseRate = clampNum(b.commissionRatePct, aff.baseCommissionRatePct ?? aff.commissionRatePct ?? 10, 1, 35);
      aff.baseCommissionRatePct = newBaseRate;
      aff.commissionRatePct = newBaseRate;
    }
    if (typeof b.active === 'boolean') aff.active = b.active;
    if (typeof b.displayName === 'string' && b.displayName.trim()) aff.displayName = clampStr(b.displayName, 80);
    if (typeof b.contactPhone === 'string') aff.contactPhone = clampStr(b.contactPhone, 20);
    if (typeof b.email === 'string') aff.email = clampStr(b.email, 120).toLowerCase();
    if (typeof b.bankInfo === 'string') aff.bankInfo = clampStr(b.bankInfo, 160);

    const newPw = typeof b.newPassword === 'string' ? b.newPassword : '';
    if (newPw) {
      if (newPw.length < 6) {
        res.status(400).json({ error: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
        return;
      }
      authData.passwords[code] = hashAffiliatePassword(newPw);
      setVerifiersForAffiliate(authData, code, aff.email || '', newPw);
      await saveAffiliateAuth(authData);
    } else if ((aff.email || '').trim().toLowerCase() !== prevEmail && authData.verifiers[code]?.emailVerifierHash) {
      authData.verifiers[code] = {
        verifierHash: authData.verifiers[code]?.verifierHash,
      };
      await saveAffiliateAuth(authData);
    }

    const nowIso = new Date().toISOString();
    const existingEntries = getAffiliateLedgerEntries(aff).map((entry) => ({
      ...entry,
      commissionRatePct: b.commissionRatePct !== undefined ? undefined : entry.commissionRatePct,
    }));
    aff = recomputeAffiliateStatFromOrders(aff, existingEntries, nowIso);
    store.affiliates[code] = aff;
    await saveStore(store, 'affiliates');
    res.json({ affiliate: decorateAffiliate(aff, authData.passwords) });
  });

  app.delete('/api/features/affiliates/:code', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const code = normalizeAffiliateCode(String(req.params.code || ''));
    if (!code) {
      res.status(400).json({ error: 'Mã CTV / KOL không hợp lệ.' });
      return;
    }
    const store = loadStore();
    if (!store.affiliates[code]) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản CTV / KOL này.' });
      return;
    }
    const nowIso = new Date().toISOString();
    let rejectedPendingPayouts = 0;
    store.payoutRequests = store.payoutRequests.map((p) => {
      if (p.affiliateCode.toUpperCase() === code && p.status === 'pending') {
        rejectedPendingPayouts += 1;
        return {
          ...p,
          status: 'rejected',
          processedAt: nowIso,
          note: p.note ? `${p.note} · Tài khoản đã bị xóa` : 'Tài khoản đã bị xóa bởi quản trị viên',
        };
      }
      return p;
    });
    delete store.affiliates[code];
    await saveStore(store, 'affiliates');

    const authData = loadAffiliateAuth();
    const oldVerifiers = authData.verifiers[code] ? { ...authData.verifiers[code] } : null;
    delete authData.passwords[code];
    delete authData.verifiers[code];
    if (!authData.deletedCodes.includes(code)) {
      authData.deletedCodes.push(code);
    }
    await saveAffiliateAuth(authData);

    res.json({
      deletedCode: code,
      deletedVerifiers: oldVerifiers,
      rejectedPendingPayouts,
      remainingAffiliates: Object.keys(store.affiliates).length,
    });
  });

  app.patch('/api/features/affiliates/payouts/:id', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const id = clampStr(req.params.id, 60);
    const status = clampStr((req.body as Record<string, unknown>).status, 20);
    if (status !== 'paid' && status !== 'rejected') {
      res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
      return;
    }
    const store = loadStore();
    const payout = store.payoutRequests.find((p) => p.id === id);
    if (!payout) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu rút hoa hồng.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const prevStatus = payout.status;
    payout.status = status;
    payout.processedAt = nowIso;
    const aff = store.affiliates[payout.affiliateCode.toUpperCase()];
    if (aff && prevStatus === 'pending' && status === 'paid') {
      aff.commissionPaid = (aff.commissionPaid || 0) + payout.amount;
      aff.updatedAt = nowIso;
      const title = 'Đã chuyển khoản hoa hồng thành công';
      const body = `Yêu cầu rút hoa hồng ${payout.amount.toLocaleString('vi-VN')}₫ của bạn đã được chuyển khoản vào tài khoản ngân hàng. Vui lòng kiểm tra biến động số dư.`;
      aff.notifications = appendKolNotification(aff, { title, body, type: 'payout' }, nowIso);
      broadcast({
        type: 'kol:notification',
        payload: {
          recipient: payout.affiliateCode,
          title,
          body,
        },
        timestamp: Date.now(),
      });
    } else if (aff && prevStatus === 'pending' && status === 'rejected') {
      const title = 'Yêu cầu rút hoa hồng bị từ chối';
      const body = `Yêu cầu rút ${payout.amount.toLocaleString('vi-VN')}₫ không được duyệt. Vui lòng kiểm tra lại thông tin tài khoản hoặc số dư khả dụng.`;
      aff.notifications = appendKolNotification(aff, { title, body, type: 'payout' }, nowIso);
    }
    await saveStore(store, 'payoutRequests');
    res.json({ payoutRequest: payout, affiliate: aff || null });
  });

  // KOL Media Kit & Caption Templates (with Firestore REST recovery on rebuild)
  app.get('/api/features/kol-media-kit', async (_req: Request, res: Response) => {
    const store = loadStore();
    let items = Array.isArray(store.kolMediaKit) ? store.kolMediaKit : [];
    const onlyStarters =
      items.length <= 2 &&
      items.every((it) => it.id === 'mk-heavy-boxy-01' || it.id === 'mk-combo-3-02');
    if (onlyStarters) {
      const { projectId, dbId } = readFirebaseProjectTarget();
      if (projectId) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        try {
          const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/kolMediaKit?pageSize=100`;
          const resp = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
          if (resp.ok) {
            const json = (await resp.json().catch(() => ({}))) as {
              documents?: Array<{ fields?: Record<string, { stringValue?: string }> }>;
            };
            const cloudList: KolMediaKitAsset[] = [];
            for (const docItem of json.documents || []) {
              const f = docItem.fields;
              if (!f) continue;
              const asset = sanitizeKolMediaKitAsset({
                id: f.id?.stringValue,
                title: f.title?.stringValue,
                mediaType: (f.mediaType?.stringValue as KolMediaKitAsset['mediaType']) || 'image',
                mediaUrl: f.mediaUrl?.stringValue || '',
                productCode: f.productCode?.stringValue || '',
                captionTemplate: f.captionTemplate?.stringValue || '',
                hashtags: f.hashtags?.stringValue || '',
                updatedAt: f.updatedAtIso?.stringValue || new Date().toISOString(),
              });
              if (asset) cloudList.push(asset);
            }
            if (cloudList.length > 0) {
              const byId = new Map(items.map((x) => [x.id, x]));
              for (const c of cloudList) byId.set(c.id, c);
              items = Array.from(byId.values()).sort(
                (a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0),
              );
              store.kolMediaKit = items;
              await saveStore(store, 'kolMediaKit');
            }
          }
        } catch {
          clearTimeout(timer);
        }
      }
    }
    res.json({ items });
  });

  app.post('/api/features/kol-media-kit', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const b = req.body as Partial<KolMediaKitAsset>;
    const asset = sanitizeKolMediaKitAsset({
      ...b,
      updatedAt: new Date().toISOString(),
    });
    if (!asset) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tiêu đề và nội dung caption mẫu.' });
      return;
    }
    const store = loadStore();
    const list = Array.isArray(store.kolMediaKit) ? [...store.kolMediaKit] : [];
    const idx = list.findIndex((x) => x.id === asset.id);
    if (idx >= 0) {
      list[idx] = asset;
    } else {
      list.unshift(asset);
    }
    store.kolMediaKit = list.slice(0, 100);
    await saveStore(store, 'kolMediaKit');
    res.json({ item: asset, items: store.kolMediaKit });
  });

  app.delete('/api/features/kol-media-kit/:id', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    const list = Array.isArray(store.kolMediaKit) ? store.kolMediaKit : [];
    store.kolMediaKit = list.filter((x) => x.id !== id);
    await saveStore(store, 'kolMediaKit');
    res.json({ ok: true, items: store.kolMediaKit });
  });

  app.post('/api/features/kol-media-kit/sync-from-cloud', async (req: Request, res: Response) => {
    if (!(await requireKolAdmin(req, res))) return;
    const b = req.body as { items?: Array<Partial<KolMediaKitAsset>> };
    const store = loadStore();
    const localList = Array.isArray(store.kolMediaKit) ? store.kolMediaKit : [];
    const byId = new Map<string, KolMediaKitAsset>();
    for (const item of [...localList, ...(Array.isArray(b.items) ? b.items : [])]) {
      const clean = sanitizeKolMediaKitAsset(item);
      if (!clean) continue;
      const prev = byId.get(clean.id);
      if (!prev || (Date.parse(clean.updatedAt) || 0) >= (Date.parse(prev.updatedAt) || 0)) {
        byId.set(clean.id, clean);
      }
    }
    store.kolMediaKit = Array.from(byId.values())
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
      .slice(0, 100);
    await saveStore(store, 'kolMediaKit');
    res.json({ items: store.kolMediaKit });
  });

  // Pre-Order Drops & Reservations
  app.post('/api/features/drops', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const b = req.body as Record<string, unknown>;
    const title = clampStr(b.title, 120);
    const imageUrl = clampStr(b.imageUrl, 500);
    if (!title) {
      res.status(400).json({ error: 'Vui lòng nhập tên đợt Pre-Order Drop.' });
      return;
    }
    if (!isSafeUrl(imageUrl)) {
      res.status(400).json({ error: 'Đường dẫn ảnh không hợp lệ.' });
      return;
    }
    const sizes: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];
    const rawQuotas = (b.sizeQuotas && typeof b.sizeQuotas === 'object' ? b.sizeQuotas : {}) as Record<string, unknown>;
    const sizeQuotas = sizes.reduce((acc, s) => {
      acc[s] = Math.floor(clampNum(rawQuotas[s], 15, 0, 1000));
      return acc;
    }, {} as Record<SizeOption, number>);
    const retailPrice = Math.round(clampNum(b.retailPrice, 369000, 10000, 50000000));
    const depositAmount = Math.round(clampNum(b.depositAmount, 150000, 0, retailPrice));
    const rawColors = Array.isArray(b.colors)
      ? b.colors.map((c) => clampStr(c, 40)).filter(Boolean).slice(0, 8)
      : typeof b.colors === 'string'
        ? b.colors.split(',').map((c) => c.trim().slice(0, 40)).filter(Boolean).slice(0, 8)
        : [];
    const drop: PreOrderDrop = {
      id: clampStr(b.id, 64) || `drop-${crypto.randomBytes(4).toString('hex')}`,
      slug: title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60),
      title,
      subtitle: clampStr(b.subtitle, 320),
      imageUrl,
      material: clampStr(b.material, 100) || '100% Cotton Chải Kỹ 300GSM',
      fit: clampStr(b.fit, 80) || 'Boxy Drop Shoulder',
      colors: rawColors.length > 0 ? rawColors : ['Đen Than', 'Trắng Ngà'],
      retailPrice,
      depositAmount,
      releaseAt: clampStr(b.releaseAt, 60) || new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
      estimatedShipDate: clampStr(b.estimatedShipDate, 80) || 'Sau 7 ngày mở bán',
      sizeQuotas,
      sizeReserved: { S: 0, M: 0, L: 0, XL: 0, XXL: 0 },
      active: b.active !== false,
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    const idx = store.preOrderDrops.findIndex((d) => d.id === drop.id);
    if (idx >= 0) {
      drop.sizeReserved = { ...store.preOrderDrops[idx].sizeReserved };
      drop.createdAt = store.preOrderDrops[idx].createdAt;
      store.preOrderDrops[idx] = drop;
    } else {
      store.preOrderDrops = [drop, ...store.preOrderDrops].slice(0, 30);
    }
    await saveStore(store, 'preOrderDrops');
    res.status(201).json({ drop });
  });

  app.patch('/api/features/drops/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const b = req.body as Record<string, unknown>;
    const store = loadStore();
    const target = store.preOrderDrops.find((d) => d.id === id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy đợt Pre-Order.' });
      return;
    }
    if (typeof b.active === 'boolean') target.active = b.active;
    if (typeof b.title === 'string' && b.title.trim()) target.title = clampStr(b.title, 120);
    if (typeof b.releaseAt === 'string' && b.releaseAt.trim()) target.releaseAt = clampStr(b.releaseAt, 60);
    if (typeof b.estimatedShipDate === 'string' && b.estimatedShipDate.trim()) {
      target.estimatedShipDate = clampStr(b.estimatedShipDate, 80);
    }
    if (b.retailPrice !== undefined) target.retailPrice = Math.round(clampNum(b.retailPrice, target.retailPrice, 10000, 50000000));
    if (b.depositAmount !== undefined) {
      target.depositAmount = Math.round(clampNum(b.depositAmount, target.depositAmount, 0, target.retailPrice));
    }
    if (b.sizeQuotas && typeof b.sizeQuotas === 'object') {
      const rq = b.sizeQuotas as Record<string, unknown>;
      for (const s of ['S', 'M', 'L', 'XL', 'XXL'] as SizeOption[]) {
        if (rq[s] !== undefined) target.sizeQuotas[s] = Math.floor(clampNum(rq[s], target.sizeQuotas[s], 0, 1000));
      }
    }
    await saveStore(store, 'preOrderDrops');
    res.json({ drop: target });
  });

  app.delete('/api/features/drops/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    store.preOrderDrops = store.preOrderDrops.filter((d) => d.id !== id);
    await saveStore(store, 'preOrderDrops');
    res.json({ ok: true });
  });

  app.post('/api/features/pre-orders', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const dropId = clampStr(b.dropId, 64);
    const color = clampStr(b.color, 40) || 'Mặc định';
    const sizeRaw = clampStr(b.size, 6).toUpperCase();
    const size: SizeOption = (['S', 'M', 'L', 'XL', 'XXL'].includes(sizeRaw) ? sizeRaw : 'M') as SizeOption;
    const quantity = Math.floor(clampNum(b.quantity, 1, 1, 10));
    const customerName = clampStr(b.customerName, 80);
    const customerPhone = clampStr(b.customerPhone, 20).replace(/\s+/g, '');
    const customerEmail = clampStr(b.customerEmail, 120);
    const paymentMethod = b.paymentMethod === 'hold_cod' ? 'hold_cod' : 'deposit_vietqr';
    if (customerName.length < 2 || !/^(0|\+84)[0-9]{8,10}$/.test(customerPhone)) {
      res.status(400).json({ error: 'Vui lòng nhập họ tên và số điện thoại hợp lệ.' });
      return;
    }
    const store = loadStore();
    const drop = store.preOrderDrops.find((d) => d.id === dropId && d.active);
    if (!drop) {
      res.status(404).json({ error: 'Đợt Pre-Order này không tồn tại hoặc đã đóng giữ suất.' });
      return;
    }
    const remaining = getPreOrderSizeRemaining(drop, size);
    if (remaining < quantity) {
      res.status(400).json({ error: `Size ${size} chỉ còn ${remaining} suất trong đợt này.` });
      return;
    }
    drop.sizeReserved[size] = (drop.sizeReserved[size] || 0) + quantity;
    const calc = computePreOrderDeposit(
      drop.retailPrice,
      paymentMethod === 'hold_cod' ? 0 : drop.depositAmount,
      quantity,
    );
    const reservation: PreOrderReservation = {
      id: `po-drop-${crypto.randomBytes(4).toString('hex')}`,
      reservationCode: `DROP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      dropId: drop.id,
      dropTitle: drop.title,
      color,
      size,
      quantity,
      unitPrice: drop.retailPrice,
      depositPerUnit: paymentMethod === 'hold_cod' ? 0 : drop.depositAmount,
      depositTotal: calc.depositTotal,
      remainingTotal: calc.remainingTotal,
      paymentMethod,
      status: 'reserved',
      customerName,
      customerPhone,
      customerEmail,
      note: clampStr(b.note, 240),
      createdAt: new Date().toISOString(),
    };
    store.preOrderReservations = [reservation, ...store.preOrderReservations].slice(0, 500);
    await saveStore(store, 'preOrders');
    res.status(201).json({ reservation, drop });
  });

  app.get('/api/features/pre-orders/lookup', (req: Request, res: Response) => {
    const codeNorm = clampStr(req.query.code, 40).toUpperCase();
    const phoneNorm = normalizePhoneForLookup(clampStr(req.query.phone, 24));
    if (!codeNorm && phoneNorm.length < 8) {
      res.json({ items: [] });
      return;
    }
    const store = loadStore();
    const items = store.preOrderReservations
      .filter((r) => {
        const matchCode = !codeNorm || r.reservationCode.toUpperCase() === codeNorm;
        const matchPhone = !phoneNorm || normalizePhoneForLookup(r.customerPhone) === phoneNorm;
        return matchCode && matchPhone;
      })
      .slice(0, 15)
      .map((r) => ({
        ...r,
        customerPhone: `***${normalizePhoneForLookup(r.customerPhone).slice(-4)}`,
      }));
    res.json({ items });
  });

  app.patch('/api/features/pre-orders/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const status = clampStr((req.body as Record<string, unknown>).status, 24);
    if (!['reserved', 'deposit_paid', 'fulfilled', 'cancelled'].includes(status)) {
      res.status(400).json({ error: 'Trạng thái giữ chỗ không hợp lệ.' });
      return;
    }
    const store = loadStore();
    const target = store.preOrderReservations.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy phiếu giữ chỗ Pre-Order.' });
      return;
    }
    const prevStatus = target.status;
    const drop = store.preOrderDrops.find((d) => d.id === target.dropId);
    if (drop) {
      if (prevStatus !== 'cancelled' && status === 'cancelled') {
        drop.sizeReserved[target.size] = Math.max(0, (drop.sizeReserved[target.size] || 0) - target.quantity);
      } else if (prevStatus === 'cancelled' && status !== 'cancelled') {
        drop.sizeReserved[target.size] = (drop.sizeReserved[target.size] || 0) + target.quantity;
      }
    }
    target.status = status as PreOrderReservation['status'];
    await saveStore(store, 'preOrders');
    res.json({ reservation: target, drop: drop || null });
  });

  // Staff Shift KPI log
  app.post('/api/features/shift-kpis', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
        return;
      }
    }
    const b = req.body as Record<string, unknown>;
    const staffName = clampStr(b.staffName, 80);
    if (!staffName) {
      res.status(400).json({ error: 'Vui lòng nhập tên nhân viên.' });
      return;
    }
    const shiftRaw = clampStr(b.shift, 20);
    const record: ShiftKpiRecord = {
      id: `kpi-${crypto.randomBytes(4).toString('hex')}`,
      staffName,
      date: clampStr(b.date, 20) || new Date().toISOString().slice(0, 10),
      shift: shiftRaw === 'afternoon' || shiftRaw === 'evening' ? shiftRaw : 'morning',
      ordersHandled: Math.floor(clampNum(b.ordersHandled, 0, 0, 5000)),
      revenueClosed: Math.round(clampNum(b.revenueClosed, 0, 0, 5000000000)),
      chatsAnswered: Math.floor(clampNum(b.chatsAnswered, 0, 0, 5000)),
      note: clampStr(b.note, 240),
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.shiftKpis = [record, ...store.shiftKpis].slice(0, 300);
    await saveStore(store, 'shiftKpis');
    res.status(201).json({ shiftKpi: record });
  });

  // Web Push notification opt-in registry
  app.post('/api/features/push-subscribe', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const endpointHint = clampStr(b.endpointHint, 120) || `pwa-${Date.now()}`;
    const store = loadStore();
    if (!store.pushSubscribers.some((s) => s.endpointHint === endpointHint)) {
      store.pushSubscribers = [
        { endpointHint, userId: clampStr(b.userId, 128) || undefined, createdAt: new Date().toISOString() },
        ...store.pushSubscribers,
      ].slice(0, 500);
      await saveStore(store, 'push');
    }
    res.status(201).json({ ok: true, count: store.pushSubscribers.length });
  });

  // ─── NEW GEMINI AI ENDPOINTS (gemini-helium, server-side only) ───
  app.post('/api/ai/review-summary', async (req: Request, res: Response) => {
    const b = req.body as { productName?: unknown; reviews?: unknown };
    const productName = clampStr(b.productName, 120);
    const reviews = Array.isArray(b.reviews) ? b.reviews.slice(0, 30) : [];
    if (reviews.length === 0) {
      res.status(400).json({ error: 'Chưa có đánh giá nào để tóm tắt.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Tính năng AI chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY).' });
      return;
    }
    const textDump = reviews
      .map((r) => {
        const obj = (r || {}) as Record<string, unknown>;
        return `[${obj.rating || 5} sao | Size ${obj.sizePurchased || 'M'}]: ${clampStr(obj.comment, 300)}`;
      })
      .join('\n');
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Sản phẩm: ${productName}\nĐánh giá khách hàng:\n${textDump}`,
        system_instruction:
          'Hãy tóm tắt trung thực đánh giá khách hàng bằng tiếng Việt ngắn gọn: pros (3 ưu điểm ngắn), watchouts (1-2 lưu ý nếu có), sizeAdvice (1 câu gợi ý chọn size), headline (1 câu tổng kết).',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              pros: { type: 'array', items: { type: 'string' } },
              watchouts: { type: 'array', items: { type: 'string' } },
              sizeAdvice: { type: 'string' },
            },
            required: ['headline', 'pros', 'watchouts', 'sizeAdvice'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa phản hồi được.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Lỗi tóm tắt đánh giá.' });
    }
  });

  app.post('/api/ai/size-advisor', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const heightCm = clampNum(b.heightCm, 170, 130, 220);
    const weightKg = clampNum(b.weightKg, 62, 30, 150);
    const preference = clampStr(b.preference, 30) || 'vừa vặn';
    const fit = clampStr(b.fit, 60) || 'Boxy Unisex';
    const availableSizes = Array.isArray(b.availableSizes) ? b.availableSizes.join(', ') : 'S, M, L, XL';
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Tính năng AI chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY).' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Chiều cao: ${heightCm}cm, Cân nặng: ${weightKg}kg, Sở thích mặc: ${preference}, Phom áo: ${fit}, Size còn: ${availableSizes}. Số đo thêm: ${clampStr(b.note, 160)}`,
        system_instruction:
          'Bạn là stylist tư vấn size áo thun chuyên nghiệp của SỢI Studio. Chọn đúng 1 size tốt nhất từ danh sách size còn (recommendedSize), giải thích ngắn gọn 2 câu tiếng Việt (reason), và gợi ý độ dài/độ rộng vai (fitNote).',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              recommendedSize: { type: 'string' },
              reason: { type: 'string' },
              fitNote: { type: 'string' },
            },
            required: ['recommendedSize', 'reason', 'fitNote'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa phản hồi được.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Lỗi tư vấn size.' });
    }
  });

  app.post('/api/ai/visual-search', async (req: Request, res: Response) => {
    const b = req.body as { dataUrl?: unknown; catalog?: unknown };
    const dataUrl = typeof b.dataUrl === 'string' ? b.dataUrl.trim() : '';
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Vui lòng tải ảnh JPG, PNG hoặc WebP hợp lệ.' });
      return;
    }
    if (match[2].length > 5_000_000) {
      res.status(400).json({ error: 'Dung lượng ảnh quá lớn.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Tính năng AI chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY).' });
      return;
    }
    const catalogStr = typeof b.catalog === 'string' ? b.catalog.slice(0, 2000) : '';
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: 'image',
            mime_type: match[1] === 'image/jpg' ? 'image/jpeg' : match[1],
            data: match[2],
          },
          {
            type: 'text',
            text: `Mô tả ngắn chiếc áo trong ảnh (màu, phom, phong cách) và chọn tối đa 3 productId phù hợp nhất từ danh sách shop:\n${catalogStr}`,
          },
        ],
        system_instruction:
          'Bạn là chuyên gia tìm kiếm thời trang bằng hình ảnh. Trả về JSON tiếng Việt gồm detectedStyle (mô tả 1 câu), keywords (mảng 3-5 từ khóa tiếng Việt không dấu hoặc có dấu), matchedProductIds (mảng productId khớp nhất từ danh sách đã cung cấp).',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              detectedStyle: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' } },
              matchedProductIds: { type: 'array', items: { type: 'string' } },
            },
            required: ['detectedStyle', 'keywords', 'matchedProductIds'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa phân tích được ảnh.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Lỗi tìm kiếm bằng hình ảnh.' });
    }
  });

  app.post('/api/ai/admin-insights', async (req: Request, res: Response) => {
    const b = req.body as { question?: unknown; metricsSummary?: unknown };
    const question = clampStr(b.question, 300);
    const metricsSummary = typeof b.metricsSummary === 'string' ? b.metricsSummary.slice(0, 3000) : '';
    if (!question) {
      res.status(400).json({ error: 'Vui lòng nhập câu hỏi quản trị.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Tính năng AI chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY).' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Câu hỏi của chủ shop: ${question}\n\nSố liệu cửa hàng hiện tại:\n${metricsSummary}`,
        system_instruction:
          'Bạn là chuyên gia phân tích vận hành thương mại điện tử cho SỢI Studio. Trả lời trực tiếp bằng tiếng Việt dựa đúng số liệu đã cung cấp: answer (2-4 câu phân tích rõ số), actions (3 hành động cụ thể nên làm tuần này).',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              actions: { type: 'array', items: { type: 'string' } },
            },
            required: ['answer', 'actions'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa phân tích được số liệu.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Lỗi trợ lý báo cáo AI.' });
    }
  });

  app.post('/api/ai/print-concept', async (req: Request, res: Response) => {
    const b = req.body as { idea?: unknown; shirtColor?: unknown };
    const idea = clampStr(b.idea, 240);
    if (!idea) {
      res.status(400).json({ error: 'Vui lòng nhập ý tưởng hình in.' });
      return;
    }
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: 'Tính năng AI chưa sẵn sàng (chưa cấu hình GEMINI_API_KEY).' });
      return;
    }
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Ý tưởng in lên áo thun: ${idea}. Màu nền áo: ${clampStr(b.shirtColor, 40) || 'Đen'}`,
        system_instruction:
          'Bạn là giám đốc sáng tạo áo thun tối giản. Đề xuất slogan in ngắn gọn (slogan: 2-5 từ tinh tế), màu chữ tương phản hex hợp lệ (textColorHex), phong cách typography (styleNote), và 1 icon SVG đơn sắc nhỏ tối giản (svgMarkup dùng viewBox="0 0 64 64", chỉ dùng path/circle/rect/line đơn giản, KHÔNG script/style/event).',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              slogan: { type: 'string' },
              textColorHex: { type: 'string' },
              styleNote: { type: 'string' },
              svgMarkup: { type: 'string' },
            },
            required: ['slogan', 'textColorHex', 'styleNote', 'svgMarkup'],
          },
        },
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'AI chưa tạo được ý tưởng.' });
        return;
      }
      res.json(JSON.parse(raw));
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Lỗi gợi ý thiết kế AI.' });
    }
  });

  // ─── Admin Operational Checklist API ───
  function ensureChecklist(store: StoreExtensionsPayload): AdminChecklistItem[] {
    if (!Array.isArray(store.adminChecklist)) {
      store.adminChecklist = DEFAULT_ADMIN_CHECKLIST.map((i) => ({ ...i }));
    }
    return store.adminChecklist;
  }

  function validChecklistCategory(raw: unknown): ChecklistCategory {
    if (raw === 'orders' || raw === 'inventory' || raw === 'support' || raw === 'finance' || raw === 'other') {
      return raw;
    }
    return 'other';
  }

  app.get('/api/admin/checklist', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
        return;
      }
    }
    const store = loadStore();
    res.json({ items: ensureChecklist(store) });
  });

  app.post('/api/admin/checklist', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
        return;
      }
    }
    const b = req.body as Record<string, unknown>;
    const title = clampStr(b.title, 180);
    if (!title) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung đầu việc.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const item: AdminChecklistItem = {
      id: `chk-${crypto.randomBytes(4).toString('hex')}`,
      title,
      category: validChecklistCategory(b.category),
      note: clampStr(b.note, 300),
      recurring: b.recurring !== false,
      completed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const store = loadStore();
    store.adminChecklist = [item, ...ensureChecklist(store)].slice(0, 120);
    await saveStore(store, 'adminChecklist');
    res.status(201).json({ item, items: store.adminChecklist });
  });

  app.post('/api/admin/checklist/reset', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
        return;
      }
    }
    const nowIso = new Date().toISOString();
    const store = loadStore();
    store.adminChecklist = ensureChecklist(store).map((item) =>
      item.recurring
        ? { ...item, completed: false, completedBy: undefined, completedAt: undefined, updatedAt: nowIso }
        : item,
    );
    await saveStore(store, 'adminChecklist');
    res.json({ items: store.adminChecklist });
  });

  app.patch('/api/admin/checklist/:id', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
        return;
      }
    }
    const id = clampStr(req.params.id, 64);
    const b = req.body as Record<string, unknown>;
    const store = loadStore();
    const list = ensureChecklist(store);
    const idx = list.findIndex((i) => i.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Không tìm thấy đầu việc checklist.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const curr = list[idx];
    const nextCompleted = typeof b.completed === 'boolean' ? b.completed : curr.completed;
    const updated: AdminChecklistItem = {
      ...curr,
      title: typeof b.title === 'string' && b.title.trim() ? clampStr(b.title, 180) : curr.title,
      note: typeof b.note === 'string' ? clampStr(b.note, 300) : curr.note,
      category: b.category !== undefined ? validChecklistCategory(b.category) : curr.category,
      recurring: typeof b.recurring === 'boolean' ? b.recurring : curr.recurring,
      completed: nextCompleted,
      completedBy: nextCompleted ? (clampStr(b.actorName, 80) || curr.completedBy || 'Quản trị viên') : undefined,
      completedAt: nextCompleted ? (curr.completed ? curr.completedAt || nowIso : nowIso) : undefined,
      updatedAt: nowIso,
    };
    list[idx] = updated;
    store.adminChecklist = list;
    await saveStore(store, 'adminChecklist');
    res.json({ item: updated, items: store.adminChecklist });
  });

  app.delete('/api/admin/checklist/:id', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên.' });
        return;
      }
    }
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    const list = ensureChecklist(store);
    const next = list.filter((i) => i.id !== id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'Không tìm thấy đầu việc checklist.' });
      return;
    }
    store.adminChecklist = next;
    await saveStore(store, 'adminChecklist');
    res.json({ ok: true, items: store.adminChecklist });
  });

  // ─── Group Orders / Mua chung chia size API ───
  function ensureGroupOrders(store: StoreExtensionsPayload): GroupOrderRoom[] {
    if (!Array.isArray(store.groupOrders)) store.groupOrders = [];
    return store.groupOrders;
  }

  function validGroupSize(raw: unknown): SizeOption {
    const s = clampStr(raw, 6).toUpperCase();
    return (['S', 'M', 'L', 'XL', 'XXL'].includes(s) ? s : 'M') as SizeOption;
  }

  app.get('/api/features/group-orders', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const store = loadStore();
    res.json({ groupOrders: ensureGroupOrders(store) });
  });

  app.post('/api/features/group-orders', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const productId = clampStr(b.productId, 128);
    const productName = clampStr(b.productName, 140);
    const organizerName = clampStr(b.organizerName, 80);
    const organizerPhone = normalizePhoneForLookup(clampStr(b.organizerPhone, 24));
    const unitPrice = Math.round(clampNum(b.unitPrice, 0, 1000, 50_000_000));
    if (!productId || !productName || !organizerName || organizerPhone.length < 9 || unitPrice <= 0) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ sản phẩm, tên trưởng nhóm và số điện thoại hợp lệ.' });
      return;
    }
    const productImageUrl = clampStr(b.productImageUrl, 500);
    if (productImageUrl && !isSafeUrl(productImageUrl)) {
      res.status(400).json({ error: 'Ảnh sản phẩm không hợp lệ.' });
      return;
    }
    const colors = Array.isArray(b.colors)
      ? b.colors.map((c) => clampStr(c, 40)).filter(Boolean).slice(0, 12)
      : ['Đen'];
    const sizes = Array.isArray(b.sizes)
      ? b.sizes.map((s) => validGroupSize(s)).slice(0, 5)
      : (['S', 'M', 'L', 'XL'] as SizeOption[]);
    const nowIso = new Date().toISOString();
    const store = loadStore();
    const list = ensureGroupOrders(store);
    let code = `GRP-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    while (list.some((r) => r.code === code)) {
      code = `GRP-${crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4)}`;
    }
    const items: GroupOrderParticipantItem[] = [];
    if (b.includeOrganizerItem !== false) {
      items.push({
        id: `gi-${crypto.randomBytes(4).toString('hex')}`,
        name: organizerName,
        phone: organizerPhone,
        color: clampStr(b.initialColor, 40) || colors[0] || 'Mặc định',
        size: validGroupSize(b.initialSize),
        quantity: Math.floor(clampNum(b.initialQuantity, 1, 1, 50)),
        paid: false,
        note: clampStr(b.initialNote, 160),
        createdAt: nowIso,
      });
    }
    const room: GroupOrderRoom = {
      id: `gr-${crypto.randomBytes(5).toString('hex')}`,
      code,
      productId,
      productName,
      productImageUrl,
      unitPrice,
      colors: colors.length > 0 ? colors : ['Mặc định'],
      sizes: sizes.length > 0 ? Array.from(new Set(sizes)) : ['S', 'M', 'L', 'XL'],
      organizerName,
      organizerPhone,
      organizationName: clampStr(b.organizationName, 120) || 'Nhóm bạn / Lớp',
      note: clampStr(b.note, 300),
      status: 'open',
      items,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.groupOrders = [room, ...list].slice(0, 150);
    await saveStore(store, 'groupOrders');
    res.status(201).json({ room });
  });

  app.get('/api/features/group-orders/:code', (req: Request, res: Response) => {
    const code = sanitizeGroupCode(clampStr(req.params.code, 30));
    if (!code) {
      res.status(400).json({ error: 'Mã nhóm không hợp lệ.' });
      return;
    }
    const store = loadStore();
    const room = ensureGroupOrders(store).find((r) => r.code === code);
    if (!room) {
      res.status(404).json({ error: 'Không tìm thấy phòng mua chung này.' });
      return;
    }
    res.json({ room });
  });

  app.post('/api/features/group-orders/:code/join', async (req: Request, res: Response) => {
    const code = sanitizeGroupCode(clampStr(req.params.code, 30));
    const b = req.body as Record<string, unknown>;
    const name = clampStr(b.name, 80);
    const phone = normalizePhoneForLookup(clampStr(b.phone, 24));
    const quantity = Math.floor(clampNum(b.quantity, 1, 1, 50));
    if (!name || phone.length < 9) {
      res.status(400).json({ error: 'Vui lòng nhập tên và số điện thoại hợp lệ.' });
      return;
    }
    const store = loadStore();
    const list = ensureGroupOrders(store);
    const room = list.find((r) => r.code === code);
    if (!room) {
      res.status(404).json({ error: 'Không tìm thấy phòng mua chung.' });
      return;
    }
    if (room.status !== 'open') {
      res.status(400).json({ error: 'Phòng mua chung này đã chốt danh sách, không thể thêm người mới.' });
      return;
    }
    if (room.items.length >= 100) {
      res.status(400).json({ error: 'Phòng mua chung đã đạt tối đa 100 thành viên.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const entry: GroupOrderParticipantItem = {
      id: `gi-${crypto.randomBytes(4).toString('hex')}`,
      name,
      phone,
      color: clampStr(b.color, 40) || room.colors[0] || 'Mặc định',
      size: validGroupSize(b.size),
      quantity,
      paid: false,
      note: clampStr(b.note, 160),
      createdAt: nowIso,
    };
    room.items = [...room.items, entry];
    room.updatedAt = nowIso;
    await saveStore(store, 'groupOrders');
    res.status(201).json({ room, item: entry });
  });

  app.delete('/api/features/group-orders/:code/items/:itemId', async (req: Request, res: Response) => {
    const code = sanitizeGroupCode(clampStr(req.params.code, 30));
    const itemId = clampStr(req.params.itemId, 64);
    const phoneCheck = normalizePhoneForLookup(clampStr(req.query.phone || (req.body as Record<string, unknown>)?.phone, 24));
    const store = loadStore();
    const room = ensureGroupOrders(store).find((r) => r.code === code);
    if (!room) {
      res.status(404).json({ error: 'Không tìm thấy phòng mua chung.' });
      return;
    }
    const target = room.items.find((i) => i.id === itemId);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy mục đăng ký.' });
      return;
    }
    const isAdminOk = verifyAdminRequest
      ? (await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token'])).ok
      : true;
    const isPhoneMatch = phoneCheck && (phoneCheck === target.phone || phoneCheck === room.organizerPhone);
    if (!isAdminOk && !isPhoneMatch) {
      res.status(403).json({ error: 'Chỉ trưởng nhóm, chính chủ số điện thoại hoặc quản trị viên mới được xóa.' });
      return;
    }
    room.items = room.items.filter((i) => i.id !== itemId);
    room.updatedAt = new Date().toISOString();
    await saveStore(store, 'groupOrders');
    res.json({ room });
  });

  app.patch('/api/features/group-orders/:code', async (req: Request, res: Response) => {
    const code = sanitizeGroupCode(clampStr(req.params.code, 30));
    const b = req.body as Record<string, unknown>;
    const store = loadStore();
    const room = ensureGroupOrders(store).find((r) => r.code === code);
    if (!room) {
      res.status(404).json({ error: 'Không tìm thấy phòng mua chung.' });
      return;
    }
    const isAdminOk = verifyAdminRequest
      ? (await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token'])).ok
      : true;
    const organizerPhone = normalizePhoneForLookup(clampStr(b.organizerPhone, 24));
    const isOrganizer = organizerPhone && organizerPhone === room.organizerPhone;

    if (b.togglePaidItemId) {
      if (!isAdminOk && !isOrganizer) {
        res.status(403).json({ error: 'Chỉ trưởng nhóm hoặc quản trị viên mới đánh dấu đã chuyển khoản.' });
        return;
      }
      const itemId = clampStr(b.togglePaidItemId, 64);
      const item = room.items.find((i) => i.id === itemId);
      if (item) item.paid = typeof b.paid === 'boolean' ? b.paid : !item.paid;
    }

    if (b.status !== undefined) {
      const nextStatus = clampStr(b.status, 20) as GroupOrderStatus;
      if (!['open', 'locked', 'converted', 'cancelled'].includes(nextStatus)) {
        res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
        return;
      }
      if (!isAdminOk && !(isOrganizer && (nextStatus === 'open' || nextStatus === 'locked'))) {
        res.status(403).json({ error: 'Chỉ quản trị viên mới được đổi trạng thái này.' });
        return;
      }
      room.status = nextStatus;
    }

    room.updatedAt = new Date().toISOString();
    await saveStore(store, 'groupOrders');
    res.json({ room });
  });

  // =========================================================================
  // LIVESTREAM QUICK ORDER HOLDS (15-MINUTE INVENTORY HOLD)
  // =========================================================================
  function ensureLiveHolds(store: StoreExtensionsPayload): LiveOrderHold[] {
    if (!Array.isArray(store.liveHolds)) store.liveHolds = [];
    const nowMs = Date.now();
    let changed = false;
    for (const h of store.liveHolds) {
      if (h.status === 'holding' && Date.parse(h.expiresAt) <= nowMs) {
        h.status = 'expired';
        changed = true;
      }
    }
    if (changed) void saveStore(store, 'liveHolds');
    return store.liveHolds;
  }

  app.get('/api/features/live-holds', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const store = loadStore();
    const holds = ensureLiveHolds(store);
    res.json({ holds });
  });

  app.post('/api/features/live-holds', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const b = req.body as Record<string, unknown>;
    const productId = clampStr(b.productId, 80);
    const sku = clampStr(b.sku, 40).toUpperCase();
    const productName = clampStr(b.productName, 160);
    const color = clampStr(b.color, 60) || 'Mặc định';
    const rawSize = clampStr(b.size, 8).toUpperCase();
    const size = (['S', 'M', 'L', 'XL', 'XXL'].includes(rawSize) ? rawSize : 'M') as SizeOption;
    const quantity = Math.max(1, Math.min(20, Math.round(Number(b.quantity) || 1)));
    const unitPrice = Math.max(0, Math.round(Number(b.unitPrice) || 0));
    const customerPhone = normalizePhoneForLookup(clampStr(b.customerPhone, 24));
    const customerName = clampStr(b.customerName, 80) || 'Khách Live';
    const createdBy = clampStr(b.createdBy, 80) || 'Admin';

    if (!productId || !sku || !productName || !/^0\d{8,10}$/.test(customerPhone)) {
      res.status(400).json({ error: 'Thiếu SKU, sản phẩm hoặc SĐT khách hàng hợp lệ.' });
      return;
    }

    const store = loadStore();
    const holds = ensureLiveHolds(store);
    const now = Date.now();
    const holdCode = `LIVE-${String(now).slice(-4)}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
    const hold: LiveOrderHold = {
      id: `lh-${now}-${crypto.randomBytes(2).toString('hex')}`,
      holdCode,
      productId,
      sku,
      productName,
      color,
      size,
      quantity,
      unitPrice,
      totalAmount: unitPrice * quantity,
      customerPhone,
      customerName,
      status: 'holding',
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 15 * 60 * 1000).toISOString(),
      inventoryRestored: false,
      createdBy,
    };

    holds.unshift(hold);
    if (holds.length > 200) holds.length = 200;
    await saveStore(store, 'liveHolds');
    res.status(201).json({ hold, holds });
  });

  app.patch('/api/features/live-holds/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const b = req.body as Record<string, unknown>;
    const action = clampStr(b.action, 24);
    const store = loadStore();
    const holds = ensureLiveHolds(store);
    const hold = holds.find((h) => h.id === id);
    if (!hold) {
      res.status(404).json({ error: 'Không tìm thấy đơn giữ kho Live.' });
      return;
    }

    let needsRestock = false;

    if (action === 'confirm') {
      if (hold.status === 'cancelled') {
        res.status(400).json({ error: 'Đơn này đã hủy trước đó.' });
        return;
      }
      if (hold.status !== 'confirmed') {
        const nowIso = new Date().toISOString();
        const receiptCode = `POS-LIVE-${hold.holdCode.replace(/^LIVE-/, '')}`;
        hold.status = 'confirmed';
        hold.confirmedAt = nowIso;
        hold.receiptCode = receiptCode;
        const receipt: PosReceiptRecord = {
          id: `pos-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          receiptCode,
          customerPhone: hold.customerPhone,
          items: [
            {
              productId: hold.productId,
              name: hold.productName,
              sku: hold.sku,
              color: hold.color,
              size: hold.size,
              quantity: hold.quantity,
              unitPrice: hold.unitPrice,
            },
          ],
          subtotal: hold.totalAmount,
          discount: 0,
          total: hold.totalAmount,
          paymentMethod: 'vietqr',
          note: `Chốt đơn Livestream #${hold.holdCode}${hold.customerName ? ` — ${hold.customerName}` : ''}`,
          cashierName: hold.createdBy || 'Live Host',
          createdAt: nowIso,
        };
        store.posReceipts.unshift(receipt);
        if (store.posReceipts.length > 300) store.posReceipts.length = 300;
        await saveStore(store, 'liveHolds');
        if (notifyShopAlert) {
          void notifyShopAlert(
            'new_order',
            `🧾 Đơn bán tại quầy POS (Livestream): ${receipt.receiptCode}`,
            buildPosTelegramLines(receipt),
          ).catch((err) => {
            console.warn('[Live POS Telegram] Lỗi gửi thông báo đơn Live:', err instanceof Error ? err.message : err);
          });
        }
      }
    } else if (action === 'cancel' || action === 'expire') {
      if (hold.status === 'confirmed') {
        res.status(400).json({ error: 'Đơn đã xác nhận CK không thể hủy giữ chỗ.' });
        return;
      }
      needsRestock = !hold.inventoryRestored;
      hold.status = action === 'expire' ? 'expired' : 'cancelled';
      hold.cancelledAt = new Date().toISOString();
      hold.inventoryRestored = true;
      await saveStore(store, 'liveHolds');
    } else if (action === 'mark_restored') {
      needsRestock = !hold.inventoryRestored;
      hold.inventoryRestored = true;
      await saveStore(store, 'liveHolds');
    } else {
      res.status(400).json({ error: 'Hành động không hợp lệ.' });
      return;
    }

    res.json({ hold, holds, needsRestock });
  });

  // =========================================================================
  // ABANDONED CART RECOVERY
  // =========================================================================
  function ensureAbandonedCarts(store: StoreExtensionsPayload): AbandonedCartRecord[] {
    if (!Array.isArray(store.abandonedCarts)) store.abandonedCarts = [];
    return store.abandonedCarts;
  }

  app.post('/api/features/abandoned-carts', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const sessionKey = clampStr(b.sessionKey, 64) || `sess-${Date.now()}`;
    const customerName = clampStr(b.customerName, 80) || 'Khách ghé thăm';
    const customerPhone = normalizePhoneForLookup(clampStr(b.customerPhone, 24));
    const customerEmail = clampStr(b.customerEmail, 160).toLowerCase();
    const hasValidPhone = /^0\d{8,10}$/.test(customerPhone);
    const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) && customerEmail !== 'guest@soistudio.vn';

    if (!hasValidPhone && !hasValidEmail) {
      res.status(400).json({ error: 'Cần có SĐT hoặc Email hợp lệ.' });
      return;
    }

    const rawItems = Array.isArray(b.items) ? b.items.slice(0, 20) : [];
    const items: AbandonedCartItemSummary[] = rawItems
      .map((raw) => {
        const it = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        const rawSize = clampStr(it.size, 8).toUpperCase();
        const size = (['S', 'M', 'L', 'XL', 'XXL'].includes(rawSize) ? rawSize : 'L') as SizeOption;
        return {
          productId: clampStr(it.productId, 80),
          name: clampStr(it.name, 140),
          sku: clampStr(it.sku, 40) || undefined,
          color: clampStr(it.color, 50) || 'Mặc định',
          size,
          quantity: Math.max(1, Math.min(50, Math.round(Number(it.quantity) || 1))),
          price: Math.max(0, Math.round(Number(it.price) || 0)),
        };
      })
      .filter((it) => it.productId && it.name);

    if (items.length === 0) {
      res.status(400).json({ error: 'Giỏ hàng trống.' });
      return;
    }

    const subtotal = Math.max(0, Math.round(Number(b.subtotal) || items.reduce((s, i) => s + i.price * i.quantity, 0)));
    const total = Math.max(0, Math.round(Number(b.total) || subtotal));
    const nowIso = new Date().toISOString();

    const store = loadStore();
    const list = ensureAbandonedCarts(store);
    const existing = list.find(
      (c) =>
        c.status !== 'recovered' &&
        (c.sessionKey === sessionKey ||
          (hasValidPhone && c.customerPhone === customerPhone) ||
          (hasValidEmail && c.customerEmail === customerEmail)),
    );

    if (existing) {
      existing.customerName = customerName || existing.customerName;
      if (hasValidPhone) existing.customerPhone = customerPhone;
      if (hasValidEmail) existing.customerEmail = customerEmail;
      existing.items = items;
      existing.subtotal = subtotal;
      existing.total = total;
      existing.updatedAt = nowIso;
      if (existing.status === 'dismissed') existing.status = 'abandoned';
      await saveStore(store, 'abandonedCarts');
      res.json({ ok: true, id: existing.id });
      return;
    }

    const created: AbandonedCartRecord = {
      id: `abc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      sessionKey,
      customerName,
      customerPhone: hasValidPhone ? customerPhone : '',
      customerEmail: hasValidEmail ? customerEmail : '',
      items,
      subtotal,
      total,
      status: 'abandoned',
      reminderCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    list.unshift(created);
    if (list.length > 200) list.length = 200;
    await saveStore(store, 'abandonedCarts');
    res.status(201).json({ ok: true, id: created.id });
  });

  app.post('/api/features/abandoned-carts/convert', async (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const sessionKey = clampStr(b.sessionKey, 64);
    const phone = normalizePhoneForLookup(clampStr(b.customerPhone, 24));
    const email = clampStr(b.customerEmail, 160).toLowerCase();
    const orderCode = clampStr(b.orderCode, 32);

    const store = loadStore();
    const list = ensureAbandonedCarts(store);
    let updated = 0;
    for (const c of list) {
      if (c.status === 'recovered') continue;
      const matches =
        (sessionKey && c.sessionKey === sessionKey) ||
        (phone.length >= 9 && c.customerPhone === phone) ||
        (email && email.includes('@') && c.customerEmail === email);
      if (matches) {
        c.status = 'recovered';
        if (orderCode) c.recoveredOrderCode = orderCode;
        c.updatedAt = new Date().toISOString();
        updated += 1;
      }
    }
    if (updated > 0) await saveStore(store, 'abandonedCarts');
    res.json({ ok: true, updated });
  });

  app.get('/api/features/abandoned-carts', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const store = loadStore();
    res.json({ carts: ensureAbandonedCarts(store) });
  });

  app.post('/api/features/abandoned-carts/:id/send-email', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const b = req.body as Record<string, unknown>;
    const voucherCode = clampStr(b.voucherCode, 32).toUpperCase();
    const store = loadStore();
    const list = ensureAbandonedCarts(store);
    const cart = list.find((c) => c.id === id);
    if (!cart) {
      res.status(404).json({ error: 'Không tìm thấy giỏ hàng bỏ quên.' });
      return;
    }
    if (!cart.customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cart.customerEmail)) {
      res.status(400).json({ error: 'Khách này chưa để lại địa chỉ Email. Hãy dùng nút sao chép tin nhắn Zalo.' });
      return;
    }

    const shopInfo = getShopInfo ? await getShopInfo() : ({ brandName: 'SỢI STORE', hotline: '' } as ShopInfo);
    const origin = resolvePublicStoreUrl(process.env.APP_URL);
    const emailPayload = buildAbandonedCartEmailContent(cart, shopInfo, voucherCode, origin);

    let deliveryMode: 'live' | 'recorded' = 'recorded';
    if (dispatchAbandonedEmail) {
      const result = await dispatchAbandonedEmail({
        recipientPhone: cart.customerPhone,
        recipientEmail: cart.customerEmail,
        recipientName: cart.customerName,
        subject: emailPayload.subject,
        message: emailPayload.text,
      });
      deliveryMode = result.deliveryMode;
    }

    cart.status = 'reminded';
    cart.reminderCount = (cart.reminderCount || 0) + 1;
    cart.lastVoucherCode = voucherCode || cart.lastVoucherCode;
    cart.lastRemindedAt = new Date().toISOString();
    await saveStore(store, 'abandonedCarts');
    res.json({ ok: true, cart, deliveryMode });
  });

  app.patch('/api/features/abandoned-carts/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const id = clampStr(req.params.id, 64);
    const b = req.body as Record<string, unknown>;
    const nextStatus = clampStr(b.status, 20) as AbandonedCartStatus;
    const voucherCode = clampStr(b.voucherCode, 32).toUpperCase();
    if (!['abandoned', 'reminded', 'recovered', 'dismissed'].includes(nextStatus)) {
      res.status(400).json({ error: 'Trạng thái không hợp lệ.' });
      return;
    }
    const store = loadStore();
    const list = ensureAbandonedCarts(store);
    const cart = list.find((c) => c.id === id);
    if (!cart) {
      res.status(404).json({ error: 'Không tìm thấy giỏ hàng bỏ quên.' });
      return;
    }
    cart.status = nextStatus;
    if (nextStatus === 'reminded') {
      cart.reminderCount = (cart.reminderCount || 0) + 1;
      cart.lastRemindedAt = new Date().toISOString();
      if (voucherCode) cart.lastVoucherCode = voucherCode;
    }
    await saveStore(store, 'abandonedCarts');
    res.json({ ok: true, cart });
  });
}
