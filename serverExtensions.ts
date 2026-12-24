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
  LOYALTY_REWARD_OPTIONS,
  computeAffiliateAvailableCommission,
  computePreOrderDeposit,
  generateGiftCardCode,
  getPreOrderSizeRemaining,
  normalizeAffiliateCode,
  recomputeAffiliateStatFromOrders,
  type AdminChecklistItem,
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
import { MEMBERSHIP_TIER_PERKS, isBirthdayWindow, normalizePhoneForLookup } from './src/utils/commerce';
import type { LoyaltyTier, SizeOption, Voucher } from './src/types';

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
      'KOL-LINHCHI': {
        code: 'KOL-LINHCHI',
        displayName: 'Linh Chi Minimal',
        contactPhone: '0909***881',
        bankInfo: 'Vietcombank · ****6868',
        commissionRatePct: 10,
        clicks: 128,
        orders: 14,
        revenueTotal: 5460000,
        commissionTotal: 546000,
        commissionPaid: 250000,
        active: true,
        recentOrders: [
          { orderCode: 'SOI-LK9201', orderTotal: 690000, commission: 69000, createdAt: '2026-12-22T10:15:00.000Z' },
          { orderCode: 'SOI-LK9184', orderTotal: 390000, commission: 39000, createdAt: '2026-12-21T16:40:00.000Z' },
        ],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-22T10:15:00.000Z',
      },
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
  fs.mkdirSync(dataDir, { recursive: true });
  const storeFile = path.resolve(dataDir, 'store-extensions.json');
  const base = defaultExtensions();
  const parsed = fs.existsSync(storeFile)
    ? (JSON.parse(fs.readFileSync(storeFile, 'utf8')) as Partial<StoreExtensionsPayload>)
    : {};
  const hasPersistedAffiliates = Boolean(
    parsed.affiliates && typeof parsed.affiliates === 'object' && !Array.isArray(parsed.affiliates),
  );
  return {
    storeFile,
    store: {
      ...base,
      ...parsed,
      affiliates: hasPersistedAffiliates ? { ...parsed.affiliates! } : { ...base.affiliates },
    },
  };
}

function writeStoreSnapshotForAffiliate(storeFile: string, store: StoreExtensionsPayload) {
  const tmp = `${storeFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, storeFile);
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
    const nextEntry: AffiliateOrderSnapshot = {
      orderCode,
      referralCode: code,
      orderTotal: orderTotal > 0 ? orderTotal : existingEntries.find((r) => r.orderCode.toUpperCase() === orderCode)?.orderTotal || 0,
      status: input.status ?? 'pending',
      paymentStatus: input.paymentStatus ?? 'unpaid',
      createdAt: input.createdAt || nowIso,
      updatedAt: nowIso,
    };
    const updated = recomputeAffiliateStatFromOrders(curr, [...existingEntries, nextEntry], nowIso);
    store.affiliates[code] = updated;
    writeStoreSnapshotForAffiliate(storeFile, store);
    broadcast({
      type: 'product:updated',
      payload: { extensionSync: 'affiliates', affiliateCode: code },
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
      createdAt: raw.createdAt || nowIso,
      updatedAt: raw.updatedAt || nowIso,
    });
  }

  let updatedAffiliatesCount = 0;
  for (const [code, curr] of Object.entries(store.affiliates)) {
    const bucket = byRef.get(normalizeAffiliateCode(code));
    const matched = bucket ? Array.from(bucket.values()) : [];
    matchedOrdersCount += matched.length;
    store.affiliates[code] = recomputeAffiliateStatFromOrders(curr, matched, nowIso);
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
  ) => Promise<{ ok: boolean; email?: string; error?: string }>;
  getGuestOrders?: () => AffiliateOrderSnapshot[];
}) {
  const { app, ai, dataDir, broadcast, verifyAdminRequest, getGuestOrders } = params;
  fs.mkdirSync(dataDir, { recursive: true });
  const storeFile = path.resolve(dataDir, 'store-extensions.json');
  const affiliateAuthFile = path.resolve(dataDir, 'affiliate-credentials.json');

  interface AffiliateCredentialsStore {
    secret: string;
    passwords: Record<string, string>;
  }

  function loadAffiliateAuth(): AffiliateCredentialsStore {
    try {
      if (fs.existsSync(affiliateAuthFile)) {
        const parsed = JSON.parse(fs.readFileSync(affiliateAuthFile, 'utf8')) as Partial<AffiliateCredentialsStore>;
        if (typeof parsed.secret === 'string' && parsed.secret.length >= 16) {
          return {
            secret: parsed.secret,
            passwords: parsed.passwords && typeof parsed.passwords === 'object' ? { ...parsed.passwords } : {},
          };
        }
      }
    } catch {
      // fall through and regenerate clean secret
    }
    const fresh: AffiliateCredentialsStore = {
      secret: crypto.randomBytes(32).toString('hex'),
      passwords: {},
    };
    saveAffiliateAuth(fresh);
    return fresh;
  }

  function saveAffiliateAuth(authData: AffiliateCredentialsStore) {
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
      hasPassword: Boolean(authPasswords[aff.code.toUpperCase()]),
    };
  }

  function loadStore(): StoreExtensionsPayload {
    try {
      if (!fs.existsSync(storeFile)) return defaultExtensions();
      const parsed = JSON.parse(fs.readFileSync(storeFile, 'utf8')) as Partial<StoreExtensionsPayload>;
      const base = defaultExtensions();
      const hasAffiliates = Boolean(
        parsed.affiliates && typeof parsed.affiliates === 'object' && !Array.isArray(parsed.affiliates),
      );
      return {
        cms: { ...base.cms, ...(parsed.cms || {}) },
        productMedia: parsed.productMedia && typeof parsed.productMedia === 'object' ? parsed.productMedia : {},
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        articles: Array.isArray(parsed.articles) && parsed.articles.length > 0 ? parsed.articles : base.articles,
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
      };
    } catch {
      return defaultExtensions();
    }
  }

  function saveStore(data: StoreExtensionsPayload, reason: string) {
    const tmp = `${storeFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, storeFile);
    broadcast({
      type: 'product:updated',
      payload: { extensionSync: reason },
      timestamp: Date.now(),
    });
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

  app.get('/api/features/admin', (_req, res) => {
    res.json(loadStore());
  });

  // CMS Update
  app.put('/api/features/cms', (req: Request, res: Response) => {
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
      updatedAt: new Date().toISOString(),
    };
    saveStore(store, 'cms');
    res.json({ cms: store.cms });
  });

  // Multi-angle gallery + video URL per product & color
  app.put('/api/features/media/:productId', (req: Request, res: Response) => {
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
    saveStore(store, 'media');
    res.json({ media: entry });
  });

  // Product Q&A
  app.post('/api/features/questions', (req: Request, res: Response) => {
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
    saveStore(store, 'questions');
    res.status(201).json({ question: q });
  });

  app.post('/api/features/questions/:id/reply', (req: Request, res: Response) => {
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
    saveStore(store, 'questions');
    res.json({ question: target });
  });

  app.delete('/api/features/questions/:id', (req: Request, res: Response) => {
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    store.questions = store.questions.filter((q) => q.id !== id);
    saveStore(store, 'questions');
    res.json({ ok: true });
  });

  // Review Helpful votes & Admin Replies
  app.post('/api/features/reviews/:reviewId/helpful', (req: Request, res: Response) => {
    const reviewId = clampStr(req.params.reviewId, 128);
    if (!reviewId) {
      res.status(400).json({ error: 'Thiếu mã đánh giá.' });
      return;
    }
    const store = loadStore();
    const nextCount = (store.reviewMeta.helpfulByReview[reviewId] || 0) + 1;
    store.reviewMeta.helpfulByReview[reviewId] = nextCount;
    saveStore(store, 'reviewMeta');
    res.json({ reviewId, helpfulCount: nextCount });
  });

  app.post('/api/features/reviews/:reviewId/reply', (req: Request, res: Response) => {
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
    saveStore(store, 'reviewMeta');
    res.json({ reviewId, reply: entry });
  });

  // Journal / Blog articles
  app.post('/api/features/articles', (req: Request, res: Response) => {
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
    saveStore(store, 'articles');
    res.status(201).json({ article: art });
  });

  app.delete('/api/features/articles/:id', (req: Request, res: Response) => {
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    store.articles = store.articles.filter((a) => a.id !== id);
    saveStore(store, 'articles');
    res.json({ ok: true });
  });

  // Suppliers & Purchase Orders (PO)
  app.post('/api/features/suppliers', (req: Request, res: Response) => {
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
    saveStore(store, 'suppliers');
    res.status(201).json({ supplier: s });
  });

  app.post('/api/features/purchase-orders', (req: Request, res: Response) => {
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
    saveStore(store, 'purchaseOrders');
    res.status(201).json({ purchaseOrder: po });
  });

  app.patch('/api/features/purchase-orders/:id', (req: Request, res: Response) => {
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
    saveStore(store, 'purchaseOrders');
    res.json({ purchaseOrder: target });
  });

  // POS Walk-in Receipts
  app.post('/api/features/pos', (req: Request, res: Response) => {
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
    saveStore(store, 'posReceipts');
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
    const card: GiftCardRecord = {
      id: `gc-${crypto.randomBytes(4).toString('hex')}`,
      code: generateGiftCardCode(),
      initialAmount: amount,
      balance: amount,
      recipientName: clampStr(b.recipientName, 80) || 'Bạn thân',
      recipientEmail: clampStr(b.recipientEmail, 120),
      senderName: clampStr(b.senderName, 80) || 'SỢI Studio',
      message: clampStr(b.message, 240) || 'Chúc bạn chọn được chiếc áo ưng ý!',
      active: true,
      createdAt: new Date().toISOString(),
    };
    const store = loadStore();
    store.giftCards = [card, ...store.giftCards].slice(0, 300);
    saveStore(store, 'giftCards');
    res.status(201).json({ giftCard: card });
  });

  app.post('/api/features/gift-cards/check', (req: Request, res: Response) => {
    const code = clampStr((req.body as Record<string, unknown>).code, 32).toUpperCase();
    const store = loadStore();
    const found = store.giftCards.find((c) => c.code === code && c.active && c.balance > 0);
    if (!found) {
      res.status(404).json({ error: 'Mã thẻ quà tặng không hợp lệ hoặc đã hết số dư.' });
      return;
    }
    res.json({ giftCard: found });
  });

  app.post('/api/features/gift-cards/redeem', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const code = clampStr(b.code, 32).toUpperCase();
    const useAmount = Math.round(clampNum(b.amount, 0, 1, 10000000));
    const store = loadStore();
    const found = store.giftCards.find((c) => c.code === code && c.active && c.balance > 0);
    if (!found) {
      res.status(404).json({ error: 'Mã thẻ quà tặng không hợp lệ hoặc đã hết số dư.' });
      return;
    }
    const deducted = Math.min(found.balance, useAmount);
    found.balance = Math.max(0, found.balance - deducted);
    found.usedAt = new Date().toISOString();
    if (found.balance === 0) found.active = false;
    saveStore(store, 'giftCards');
    res.json({ deducted, remainingBalance: found.balance });
  });

  // VAT Invoice requests
  app.post('/api/features/vat-invoices', (req: Request, res: Response) => {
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
    saveStore(store, 'vatInvoices');
    res.status(201).json({ vatInvoice: item });
  });

  app.patch('/api/features/vat-invoices/:id', (req: Request, res: Response) => {
    const id = clampStr(req.params.id, 60);
    const store = loadStore();
    const target = store.vatInvoices.find((v) => v.id === id);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy yêu cầu hóa đơn.' });
      return;
    }
    target.status = 'issued';
    saveStore(store, 'vatInvoices');
    res.json({ vatInvoice: target });
  });

  // Loyalty Point Redemption -> Voucher Code
  app.post('/api/features/redeem-points', (req: Request, res: Response) => {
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
    saveStore(store, 'redemptions');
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
  app.post('/api/features/birthday-gift', (req: Request, res: Response) => {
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
    saveStore(store, 'redemptions');
    res.status(201).json({ redemption, voucher: redemptionToVoucher(redemption), alreadyClaimed: false });
  });

  app.get('/api/features/personal-voucher/:code', (req: Request, res: Response) => {
    const code = clampStr(req.params.code, 40).toUpperCase();
    const store = loadStore();
    const found = store.redemptions.find((r) => r.voucherCode.toUpperCase() === code);
    res.json({ voucher: found ? redemptionToVoucher(found) : null });
  });

  // Affiliate / KOL click, registration, conversion, payout & admin management
  app.post('/api/features/affiliate/click', (req: Request, res: Response) => {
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
    saveStore(store, 'affiliates');
    res.json({ affiliate: curr });
  });

  app.post('/api/features/affiliates/register', (req: Request, res: Response) => {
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
    const next: AffiliateStat = existing
      ? {
          ...existing,
          displayName,
          contactPhone: contactPhone || existing.contactPhone || '',
          email: email || existing.email || '',
          bankInfo: bankInfo || existing.bankInfo || '',
          updatedAt: nowIso,
        }
      : {
          code: rawCode,
          displayName,
          contactPhone,
          email,
          bankInfo,
          commissionRatePct,
          clicks: 0,
          orders: 0,
          revenueTotal: 0,
          commissionTotal: 0,
          commissionPaid: 0,
          active: true,
          recentOrders: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
    store.affiliates[rawCode] = next;
    authData.passwords[rawCode] = hashAffiliatePassword(password);
    saveAffiliateAuth(authData);
    saveStore(store, 'affiliates');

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

  app.post('/api/features/affiliates/login', (req: Request, res: Response) => {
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
    const matched =
      store.affiliates[codeCandidate] ||
      Object.values(store.affiliates).find(
        (af) => af.email && af.email.trim().toLowerCase() === emailCandidate,
      );

    if (!matched) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản CTV / KOL với thông tin này.' });
      return;
    }
    const storedHash = authData.passwords[matched.code.toUpperCase()];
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

  app.post('/api/features/affiliates/demo', (_req: Request, res: Response) => {
    const store = loadStore();
    const authData = loadAffiliateAuth();
    const demoCode = 'KOL-LINHCHI';
    const demoAff = store.affiliates[demoCode];
    if (!demoAff || authData.passwords[demoCode]) {
      res.status(403).json({ error: 'Tài khoản mẫu không khả dụng, vui lòng đăng nhập bằng tài khoản của bạn.' });
      return;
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

  app.patch('/api/features/affiliates/profile', (req: Request, res: Response) => {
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
      saveAffiliateAuth(authData);
    }
    aff.updatedAt = new Date().toISOString();
    saveStore(store, 'affiliates');
    const summary = computeAffiliateAvailableCommission(aff, store.payoutRequests, code);
    const payouts = store.payoutRequests.filter((p) => p.affiliateCode.toUpperCase() === code);
    res.json({
      affiliate: decorateAffiliate(aff, authData.passwords),
      summary,
      payouts,
    });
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
      createdAt,
    });
    res.json({ affiliate: aff });
  });

  app.post('/api/features/affiliates/sync-orders', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên để đồng bộ đơn hàng KOL.' });
        return;
      }
    }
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

  app.post('/api/features/affiliates/payout', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const code = clampStr(b.code, 32).toUpperCase();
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
    saveStore(store, 'payoutRequests');
    res.status(201).json({
      payoutRequest: reqItem,
      summary: computeAffiliateAvailableCommission(aff, store.payoutRequests, code),
    });
  });

  app.patch('/api/features/affiliates/:code', (req: Request, res: Response) => {
    const code = clampStr(req.params.code, 32).toUpperCase();
    const b = req.body as Record<string, unknown>;
    const store = loadStore();
    const aff = store.affiliates[code];
    if (!aff) {
      res.status(404).json({ error: 'Không tìm thấy mã CTV.' });
      return;
    }
    if (b.commissionRatePct !== undefined) {
      aff.commissionRatePct = clampNum(b.commissionRatePct, aff.commissionRatePct || 10, 1, 35);
    }
    if (typeof b.active === 'boolean') aff.active = b.active;
    if (typeof b.displayName === 'string' && b.displayName.trim()) aff.displayName = clampStr(b.displayName, 80);
    if (typeof b.bankInfo === 'string') aff.bankInfo = clampStr(b.bankInfo, 160);
    aff.updatedAt = new Date().toISOString();
    saveStore(store, 'affiliates');
    res.json({ affiliate: aff });
  });

  app.delete('/api/features/affiliates/:code', async (req: Request, res: Response) => {
    if (verifyAdminRequest) {
      const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
      if (!check.ok) {
        res.status(401).json({ error: check.error || 'Yêu cầu quyền quản trị viên để xóa tài khoản CTV / KOL.' });
        return;
      }
    }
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
    saveStore(store, 'affiliates');

    const authData = loadAffiliateAuth();
    if (authData.passwords[code]) {
      delete authData.passwords[code];
      saveAffiliateAuth(authData);
    }

    res.json({
      deletedCode: code,
      rejectedPendingPayouts,
      remainingAffiliates: Object.keys(store.affiliates).length,
    });
  });

  app.patch('/api/features/affiliates/payouts/:id', (req: Request, res: Response) => {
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
    const prevStatus = payout.status;
    payout.status = status;
    payout.processedAt = new Date().toISOString();
    const aff = store.affiliates[payout.affiliateCode.toUpperCase()];
    if (aff && prevStatus === 'pending' && status === 'paid') {
      aff.commissionPaid = (aff.commissionPaid || 0) + payout.amount;
      aff.updatedAt = new Date().toISOString();
    }
    saveStore(store, 'payoutRequests');
    res.json({ payoutRequest: payout, affiliate: aff || null });
  });

  // Pre-Order Drops & Reservations
  app.post('/api/features/drops', (req: Request, res: Response) => {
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
    saveStore(store, 'preOrderDrops');
    res.status(201).json({ drop });
  });

  app.patch('/api/features/drops/:id', (req: Request, res: Response) => {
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
    saveStore(store, 'preOrderDrops');
    res.json({ drop: target });
  });

  app.delete('/api/features/drops/:id', (req: Request, res: Response) => {
    const id = clampStr(req.params.id, 64);
    const store = loadStore();
    store.preOrderDrops = store.preOrderDrops.filter((d) => d.id !== id);
    saveStore(store, 'preOrderDrops');
    res.json({ ok: true });
  });

  app.post('/api/features/pre-orders', (req: Request, res: Response) => {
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
    saveStore(store, 'preOrders');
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

  app.patch('/api/features/pre-orders/:id', (req: Request, res: Response) => {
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
    saveStore(store, 'preOrders');
    res.json({ reservation: target, drop: drop || null });
  });

  // Staff Shift KPI log
  app.post('/api/features/shift-kpis', (req: Request, res: Response) => {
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
    saveStore(store, 'shiftKpis');
    res.status(201).json({ shiftKpi: record });
  });

  // Web Push notification opt-in registry
  app.post('/api/features/push-subscribe', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const endpointHint = clampStr(b.endpointHint, 120) || `pwa-${Date.now()}`;
    const store = loadStore();
    if (!store.pushSubscribers.some((s) => s.endpointHint === endpointHint)) {
      store.pushSubscribers = [
        { endpointHint, userId: clampStr(b.userId, 128) || undefined, createdAt: new Date().toISOString() },
        ...store.pushSubscribers,
      ].slice(0, 500);
      saveStore(store, 'push');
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
    saveStore(store, 'adminChecklist');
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
    saveStore(store, 'adminChecklist');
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
    saveStore(store, 'adminChecklist');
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
    saveStore(store, 'adminChecklist');
    res.json({ ok: true, items: store.adminChecklist });
  });
}
