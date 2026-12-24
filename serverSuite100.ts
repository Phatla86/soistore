import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import {
  SUITE_100_FEATURES,
  createDefaultSuite100State,
  recommendSizeFromFitProfile,
  type Suite100State,
  type SuiteGenericRecord,
} from './src/utils/suite100';
import type { SizeOption } from './src/types';

function clampStr(v: unknown, max = 240): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function isSafeMediaUrl(url: string): boolean {
  const s = url.trim();
  if (!s) return true;
  if (s.startsWith('/')) return true;
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const ARRAY_SECTION_KEYS = new Set<keyof Suite100State>([
  'giftProgressTiers',
  'buyXGetYRules',
  'mysteryBoxes',
  'videos',
  'campaigns',
  'shortLinks',
  'polls',
  'ugcGallery',
  'surveys',
  'wallets',
  'fitProfiles',
  'sharedWishlists',
  'backorders',
  'tradeIns',
  'ambassadors',
  'coaSerials',
  'subscriptions',
  'groupBuys',
  'btsPosts',
  'moodboards',
  'abandonedCarts',
  'productionBatches',
  'stocktakes',
  'supplierDebts',
  'fraudRules',
  'binLocations',
  'packagingItems',
  'warehouses',
  'bgradeItems',
  'rtvRecords',
  'courierRoutes',
  'bomEntries',
  'qcLogs',
  'eodCashCloses',
  'fixedCosts',
  'refundApprovals',
  'contracts',
  'assets',
  'disputes',
  'attendanceLogs',
  'tasks',
  'sops',
  'leaveRequests',
  'kpiBonuses',
  'adCampaigns',
  'marketingCalendar',
  'loginLogs',
]);

export function registerSuite100(params: {
  app: Express;
  dataDir: string;
  broadcast: (event: { type: string; payload: Record<string, unknown>; timestamp: number }) => void;
  verifyAdminRequest?: (
    authHeader: unknown,
    adminGateHeader: unknown,
  ) => Promise<{ ok: boolean; email?: string; error?: string }>;
}) {
  const { app, dataDir, broadcast, verifyAdminRequest } = params;
  fs.mkdirSync(dataDir, { recursive: true });
  const filePath = path.resolve(dataDir, 'suite-100.json');

  function loadState(): Suite100State {
    const base = createDefaultSuite100State();
    try {
      if (!fs.existsSync(filePath)) return base;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<Suite100State>;
      return {
        ...base,
        ...parsed,
        enabledFeatures: { ...base.enabledFeatures, ...(parsed.enabledFeatures || {}) },
        settings: { ...base.settings, ...(parsed.settings || {}) },
        rbacMatrix: { ...base.rbacMatrix, ...(parsed.rbacMatrix || {}) },
      };
    } catch {
      return base;
    }
  }

  function saveState(state: Suite100State, reason: string) {
    state.updatedAt = new Date().toISOString();
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
    broadcast({
      type: 'product:updated',
      payload: { suite100Sync: reason },
      timestamp: Date.now(),
    });
  }

  async function requireAdmin(req: Request, res: Response): Promise<boolean> {
    if (!verifyAdminRequest) return true;
    const check = await verifyAdminRequest(req.headers.authorization, req.headers['x-admin-gate-token']);
    if (!check.ok) {
      res.status(401).json({ error: check.error || 'Yêu cầu xác thực quản trị viên.' });
      return false;
    }
    return true;
  }

  // Public storefront state
  app.get('/api/suite/public', (_req: Request, res: Response) => {
    const st = loadState();
    res.json({
      enabledFeatures: st.enabledFeatures,
      settings: {
        maintenanceMode: st.settings.maintenanceMode,
        maintenanceMessage: st.settings.maintenanceMessage,
        socialProofEnabled: st.settings.socialProofEnabled,
        socialProofNames: st.settings.socialProofNames,
        popupEnabled: st.settings.popupEnabled,
        popupTitle: st.settings.popupTitle,
        popupSubtitle: st.settings.popupSubtitle,
        popupCode: st.settings.popupCode,
        happyHourEnabled: st.settings.happyHourEnabled,
        happyHourStart: st.settings.happyHourStart,
        happyHourEnd: st.settings.happyHourEnd,
        happyHourCode: st.settings.happyHourCode,
        paymentIncentivePct: st.settings.paymentIncentivePct,
        bnplEnabled: st.settings.bnplEnabled,
        giftWrapEnabled: st.settings.giftWrapEnabled,
        giftWrapFee: st.settings.giftWrapFee,
        prepayBadgeText: st.settings.prepayBadgeText,
        defaultCurrency: st.settings.defaultCurrency,
        usdRate: st.settings.usdRate,
        jpyRate: st.settings.jpyRate,
        krwRate: st.settings.krwRate,
      },
      giftProgressTiers: st.giftProgressTiers,
      buyXGetYRules: st.buyXGetYRules.filter((r) => r.active),
      mysteryBoxes: st.mysteryBoxes.filter((m) => m.active),
      videos: st.videos,
      campaigns: st.campaigns.filter((c) => c.active),
      polls: st.polls.filter((p) => p.active),
      ugcGallery: st.ugcGallery.filter((u) => u.approved),
      groupBuys: st.groupBuys.filter((g) => g.active),
      btsPosts: st.btsPosts,
      moodboards: st.moodboards,
      updatedAt: st.updatedAt,
    });
  });

  // Branded short link redirect / click counter (#64)
  app.get('/api/suite/short/:slug', (req: Request, res: Response) => {
    const slug = clampStr(req.params.slug, 40).toLowerCase();
    const st = loadState();
    const link = st.shortLinks.find((l) => l.slug.toLowerCase() === slug);
    if (!link) {
      res.status(404).json({ error: 'Không tìm thấy đường dẫn rút gọn.' });
      return;
    }
    link.clicks += 1;
    saveState(st, 'shortLinks');
    res.json({ link });
  });

  // Customer poll vote (#41)
  app.post('/api/suite/polls/:id/vote', (req: Request, res: Response) => {
    const pollId = clampStr(req.params.id, 60);
    const optionId = clampStr((req.body as Record<string, unknown>).optionId, 60);
    const st = loadState();
    const poll = st.polls.find((p) => p.id === pollId);
    if (!poll) {
      res.status(404).json({ error: 'Không tìm thấy khảo sát bình chọn.' });
      return;
    }
    const opt = poll.options.find((o) => o.id === optionId);
    if (!opt) {
      res.status(400).json({ error: 'Lựa chọn không hợp lệ.' });
      return;
    }
    opt.votes += 1;
    saveState(st, 'polls');
    res.json({ poll });
  });

  // Customer UGC submission (#11)
  app.post('/api/suite/ugc', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const authorName = clampStr(b.authorName, 60);
    const productName = clampStr(b.productName, 100);
    const imageUrl = clampStr(b.imageUrl, 500);
    const caption = clampStr(b.caption, 280);
    if (!authorName || !productName || !isSafeMediaUrl(imageUrl)) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ tên, mẫu áo và đường dẫn ảnh hợp lệ.' });
      return;
    }
    const st = loadState();
    const entry = {
      id: `ugc-${crypto.randomBytes(4).toString('hex')}`,
      authorName,
      heightCm: Math.round(clampNum(b.heightCm, 170, 130, 220)),
      weightKg: Math.round(clampNum(b.weightKg, 62, 30, 180)),
      sizeWorn: (['S', 'M', 'L', 'XL', 'XXL'].includes(String(b.sizeWorn)) ? String(b.sizeWorn) : 'L') as SizeOption,
      productName,
      imageUrl,
      caption,
      approved: false,
      voucherCode: `UGC${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      createdAt: new Date().toISOString(),
    };
    st.ugcGallery = [entry, ...st.ugcGallery].slice(0, 200);
    saveState(st, 'ugcGallery');
    res.status(201).json({ entry });
  });

  // NPS / CSAT Survey (#12)
  app.post('/api/suite/surveys', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const orderCode = clampStr(b.orderCode, 40).toUpperCase();
    const customerName = clampStr(b.customerName, 80) || 'Khách hàng';
    const score = Math.round(clampNum(b.score, 10, 1, 10));
    const comment = clampStr(b.comment, 300);
    const st = loadState();
    const entry = {
      id: `nps-${crypto.randomBytes(4).toString('hex')}`,
      orderCode,
      customerName,
      score,
      comment,
      createdAt: new Date().toISOString(),
    };
    st.surveys = [entry, ...st.surveys].slice(0, 500);
    saveState(st, 'surveys');
    res.status(201).json({ entry });
  });

  // Backorder priority queue (#26)
  app.post('/api/suite/backorders', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const customerName = clampStr(b.customerName, 80);
    const contact = clampStr(b.contact, 80);
    const productName = clampStr(b.productName, 120);
    if (!customerName || !contact || !productName) {
      res.status(400).json({ error: 'Vui lòng điền tên, SĐT/email và mẫu áo muốn giữ suất.' });
      return;
    }
    const st = loadState();
    const entry = {
      id: `bo-${crypto.randomBytes(4).toString('hex')}`,
      productId: clampStr(b.productId, 80),
      productName,
      size: (['S', 'M', 'L', 'XL', 'XXL'].includes(String(b.size)) ? String(b.size) : 'L') as SizeOption,
      color: clampStr(b.color, 40) || 'Mặc định',
      customerName,
      contact,
      createdAt: new Date().toISOString(),
    };
    st.backorders = [entry, ...st.backorders].slice(0, 300);
    saveState(st, 'backorders');
    res.status(201).json({ entry });
  });

  // Trade-in recycling (#44)
  app.post('/api/suite/trade-in', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const customerName = clampStr(b.customerName, 80);
    const contact = clampStr(b.contact, 80);
    if (!customerName || !contact) {
      res.status(400).json({ error: 'Vui lòng nhập họ tên và SĐT/Email liên hệ.' });
      return;
    }
    const st = loadState();
    const itemCount = Math.round(clampNum(b.itemCount, 1, 1, 50));
    const entry = {
      id: `ti-${crypto.randomBytes(4).toString('hex')}`,
      customerName,
      contact,
      itemCount,
      condition: clampStr(b.condition, 160) || 'Áo còn nguyên vẹn, giặt sạch',
      status: 'pending' as const,
      voucherCode: `GREEN${Math.min(500, itemCount * 50)}K`,
      createdAt: new Date().toISOString(),
    };
    st.tradeIns = [entry, ...st.tradeIns].slice(0, 200);
    saveState(st, 'tradeIns');
    res.status(201).json({ entry });
  });

  // Student ambassador application (#43)
  app.post('/api/suite/ambassadors', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const fullName = clampStr(b.fullName, 80);
    const school = clampStr(b.school, 120);
    const contact = clampStr(b.contact, 80);
    if (!fullName || !school || !contact) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ họ tên, trường học và liên hệ.' });
      return;
    }
    const st = loadState();
    const code = `UNI-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const entry = {
      id: `amb-${crypto.randomBytes(4).toString('hex')}`,
      fullName,
      school,
      contact,
      socialUrl: clampStr(b.socialUrl, 240),
      referralCode: code,
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    st.ambassadors = [entry, ...st.ambassadors].slice(0, 200);
    saveState(st, 'ambassadors');
    res.status(201).json({ entry });
  });

  // Limited Edition COA verification (#47)
  app.post('/api/suite/coa/verify', (req: Request, res: Response) => {
    const serialCode = clampStr((req.body as Record<string, unknown>).serialCode, 40).toUpperCase();
    if (!serialCode) {
      res.status(400).json({ error: 'Vui lòng nhập mã serial trên tem COA.' });
      return;
    }
    const st = loadState();
    const found = st.coaSerials.find((c) => c.serialCode.toUpperCase() === serialCode);
    if (!found) {
      res.status(404).json({ error: 'Không tìm thấy mã serial chính hãng này trong hệ thống.' });
      return;
    }
    found.verifiedCount += 1;
    saveState(st, 'coaSerials');
    res.json({ coa: found });
  });

  // Group buy join (#38)
  app.post('/api/suite/group-buy/join', (req: Request, res: Response) => {
    const id = clampStr((req.body as Record<string, unknown>).id, 60);
    const st = loadState();
    const room = st.groupBuys.find((g) => g.id === id);
    if (!room) {
      res.status(404).json({ error: 'Không tìm thấy nhóm mua chung.' });
      return;
    }
    if (room.currentMembers < room.targetMembers) {
      room.currentMembers += 1;
      saveState(st, 'groupBuys');
    }
    res.json({ room });
  });

  // Mystery box order reserve (#4)
  app.post('/api/suite/mystery-box/order', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const boxId = clampStr(b.boxId, 60);
    const customerName = clampStr(b.customerName, 80);
    const contact = clampStr(b.contact, 80);
    if (!customerName || !contact) {
      res.status(400).json({ error: 'Vui lòng điền họ tên và SĐT nhận Túi Mù.' });
      return;
    }
    const st = loadState();
    const box = st.mysteryBoxes.find((m) => m.id === boxId);
    if (!box || !box.active || box.remaining <= 0) {
      res.status(400).json({ error: 'Túi mù này hiện đã hết suất.' });
      return;
    }
    box.remaining -= 1;
    const size = (['S', 'M', 'L', 'XL', 'XXL'].includes(String(b.size)) ? String(b.size) : 'L') as SizeOption;
    const bo = {
      id: `mbord-${crypto.randomBytes(4).toString('hex')}`,
      productId: box.id,
      productName: `[TÚI MÙ] ${box.title}`,
      size,
      color: 'Ngẫu nhiên',
      customerName,
      contact,
      createdAt: new Date().toISOString(),
    };
    st.backorders = [bo, ...st.backorders].slice(0, 300);
    saveState(st, 'mysteryBoxes');
    res.status(201).json({ box, reservation: bo });
  });

  // Subscription Basic Pack (#9)
  app.post('/api/suite/subscriptions', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const customerName = clampStr(b.customerName, 80);
    const contact = clampStr(b.contact, 80);
    if (!customerName || !contact) {
      res.status(400).json({ error: 'Vui lòng nhập họ tên và SĐT/Email đăng ký.' });
      return;
    }
    const st = loadState();
    const cadence = b.cadence === 'quarterly' ? 'quarterly' : 'monthly';
    const entry = {
      id: `sub-${crypto.randomBytes(4).toString('hex')}`,
      planName: cadence === 'monthly' ? 'Gói Basic Hàng Tháng (2 áo)' : 'Gói Basic Hàng Quý (4 áo)',
      cadence: cadence as 'monthly' | 'quarterly',
      size: (['S', 'M', 'L', 'XL', 'XXL'].includes(String(b.size)) ? String(b.size) : 'L') as SizeOption,
      colors: clampStr(b.colors, 100) || 'Đen / Trắng Kem',
      price: cadence === 'monthly' ? 449000 : 849000,
      customerName,
      contact,
      active: true,
      createdAt: new Date().toISOString(),
    };
    st.subscriptions = [entry, ...st.subscriptions].slice(0, 200);
    saveState(st, 'subscriptions');
    res.status(201).json({ entry });
  });

  // Fit Profile (#39)
  app.get('/api/suite/fit-profile/:uid', (req: Request, res: Response) => {
    const uid = clampStr(req.params.uid, 80);
    const st = loadState();
    const found = st.fitProfiles.find((f) => f.userId === uid) || null;
    res.json({ profile: found });
  });

  app.post('/api/suite/fit-profile', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const userId = clampStr(b.userId, 80);
    if (!userId) {
      res.status(400).json({ error: 'Thiếu mã tài khoản khách hàng.' });
      return;
    }
    const heightCm = Math.round(clampNum(b.heightCm, 170, 130, 220));
    const weightKg = Math.round(clampNum(b.weightKg, 62, 30, 180));
    const shoulderCm = Math.round(clampNum(b.shoulderCm, 44, 30, 65));
    const fitPref = b.fitPref === 'slim' || b.fitPref === 'oversized' ? b.fitPref : 'regular';
    const recommendedSize = recommendSizeFromFitProfile({ heightCm, weightKg, fitPref });
    const st = loadState();
    const rec = { userId, heightCm, weightKg, shoulderCm, fitPref: fitPref as 'slim' | 'regular' | 'oversized', recommendedSize, updatedAt: new Date().toISOString() };
    const idx = st.fitProfiles.findIndex((f) => f.userId === userId);
    if (idx >= 0) st.fitProfiles[idx] = rec;
    else st.fitProfiles = [rec, ...st.fitProfiles].slice(0, 500);
    saveState(st, 'fitProfiles');
    res.json({ profile: rec });
  });

  // Shareable wishlist (#14)
  app.post('/api/suite/wishlist/share', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const productIds = Array.isArray(b.productIds)
      ? b.productIds.map((x) => clampStr(x, 80)).filter(Boolean).slice(0, 30)
      : [];
    if (productIds.length === 0) {
      res.status(400).json({ error: 'Danh sách yêu thích đang trống.' });
      return;
    }
    const code = `WL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const st = loadState();
    const rec = {
      code,
      ownerName: clampStr(b.ownerName, 60) || 'Bạn bè',
      productIds,
      createdAt: new Date().toISOString(),
    };
    st.sharedWishlists = [rec, ...st.sharedWishlists].slice(0, 300);
    saveState(st, 'sharedWishlists');
    res.status(201).json({ wishlist: rec });
  });

  app.get('/api/suite/wishlist/:code', (req: Request, res: Response) => {
    const code = clampStr(req.params.code, 30).toUpperCase();
    const st = loadState();
    const found = st.sharedWishlists.find((w) => w.code.toUpperCase() === code);
    if (!found) {
      res.status(404).json({ error: 'Không tìm thấy danh sách yêu thích chia sẻ.' });
      return;
    }
    res.json({ wishlist: found });
  });

  // Store credit wallet lookup for customer (#13)
  app.get('/api/suite/wallet/:userKey', (req: Request, res: Response) => {
    const key = clampStr(req.params.userKey, 120).toLowerCase();
    const st = loadState();
    const wallet = st.wallets.find((w) => w.userKey.toLowerCase() === key) || {
      id: '',
      userKey: key,
      displayName: '',
      balance: 0,
      history: [],
    };
    res.json({ wallet });
  });

  // Abandoned cart tracker (#16)
  app.post('/api/suite/abandoned', (req: Request, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const contact = clampStr(b.contact, 120);
    const total = Math.round(clampNum(b.total, 0, 0, 500_000_000));
    if (!contact || total <= 0) {
      res.status(400).json({ error: 'Thiếu thông tin liên hệ hoặc giá trị giỏ.' });
      return;
    }
    const st = loadState();
    const rec: SuiteGenericRecord = {
      id: `ab-${crypto.randomBytes(4).toString('hex')}`,
      contact,
      itemCount: Math.round(clampNum(b.itemCount, 1, 1, 100)),
      total,
      status: 'pending',
      voucherCode: 'BACK5',
      createdAt: new Date().toISOString(),
    };
    st.abandonedCarts = [rec, ...st.abandonedCarts].slice(0, 200);
    saveState(st, 'abandonedCarts');
    res.status(201).json({ record: rec });
  });

  // Admin: full suite state
  app.get('/api/suite/admin', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    res.json(loadState());
  });

  // Admin: update settings
  app.put('/api/suite/admin/settings', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const b = req.body as Partial<Suite100State['settings']>;
    const st = loadState();
    st.settings = { ...st.settings, ...b };
    saveState(st, 'settings');
    res.json({ settings: st.settings });
  });

  // Admin: toggle any of the 100 features
  app.patch('/api/suite/admin/feature/:code', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const code = clampStr(req.params.code, 60);
    const valid = SUITE_100_FEATURES.some((f) => f.code === code);
    if (!valid) {
      res.status(404).json({ error: 'Không tìm thấy mã tính năng.' });
      return;
    }
    const enabled = Boolean((req.body as Record<string, unknown>).enabled);
    const st = loadState();
    st.enabledFeatures[code] = enabled;
    saveState(st, 'enabledFeatures');
    res.json({ code, enabled });
  });

  // Admin: update granular RBAC matrix (#95)
  app.put('/api/suite/admin/rbac', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const matrix = (req.body as Record<string, unknown>).rbacMatrix;
    if (!matrix || typeof matrix !== 'object') {
      res.status(400).json({ error: 'Dữ liệu ma trận phân quyền không hợp lệ.' });
      return;
    }
    const st = loadState();
    st.rbacMatrix = matrix as Suite100State['rbacMatrix'];
    saveState(st, 'rbacMatrix');
    res.json({ rbacMatrix: st.rbacMatrix });
  });

  // Admin: adjust customer store credit wallet (#13)
  app.post('/api/suite/admin/wallet/adjust', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const b = req.body as Record<string, unknown>;
    const userKey = clampStr(b.userKey, 120).toLowerCase();
    const displayName = clampStr(b.displayName, 80) || userKey;
    const amount = Math.round(clampNum(b.amount, 0, -50_000_000, 50_000_000));
    const reason = clampStr(b.reason, 160) || 'Điều chỉnh số dư ví';
    if (!userKey || amount === 0) {
      res.status(400).json({ error: 'Nhập email/SĐT khách và số tiền khác 0.' });
      return;
    }
    const st = loadState();
    let wallet = st.wallets.find((w) => w.userKey.toLowerCase() === userKey);
    if (!wallet) {
      wallet = {
        id: `wl-${crypto.randomBytes(4).toString('hex')}`,
        userKey,
        displayName,
        balance: 0,
        history: [],
      };
      st.wallets.unshift(wallet);
    }
    wallet.balance = Math.max(0, wallet.balance + amount);
    wallet.history = [
      { id: `wh-${crypto.randomBytes(3).toString('hex')}`, amount, reason, createdAt: new Date().toISOString() },
      ...wallet.history,
    ].slice(0, 50);
    saveState(st, 'wallets');
    res.json({ wallet });
  });

  // Admin: generic CRUD for operational lists
  app.post('/api/suite/admin/section/:key', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const key = clampStr(req.params.key, 60) as keyof Suite100State;
    if (!ARRAY_SECTION_KEYS.has(key)) {
      res.status(400).json({ error: 'Mục dữ liệu không hợp lệ.' });
      return;
    }
    const st = loadState();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const record: SuiteGenericRecord = {
      ...body,
      id: clampStr(body.id, 60) || `${key.slice(0, 3)}-${crypto.randomBytes(4).toString('hex')}`,
      createdAt: typeof body.createdAt === 'string' ? body.createdAt : new Date().toISOString(),
    };
    const arr = Array.isArray(st[key]) ? [...(st[key] as unknown[])] : [];
    arr.unshift(record);
    (st as unknown as Record<string, unknown>)[key] = arr.slice(0, 300);
    saveState(st, String(key));
    res.status(201).json({ record });
  });

  app.patch('/api/suite/admin/section/:key/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const key = clampStr(req.params.key, 60) as keyof Suite100State;
    const id = clampStr(req.params.id, 60);
    if (!ARRAY_SECTION_KEYS.has(key)) {
      res.status(400).json({ error: 'Mục dữ liệu không hợp lệ.' });
      return;
    }
    const st = loadState();
    const arr = Array.isArray(st[key]) ? ([...(st[key] as Array<{ id: string; [k: string]: unknown }>)] ) : [];
    const idx = arr.findIndex((item) => item.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi.' });
      return;
    }
    arr[idx] = { ...arr[idx], ...(req.body as Record<string, unknown>), id };
    (st as unknown as Record<string, unknown>)[key] = arr;
    saveState(st, String(key));
    res.json({ record: arr[idx] });
  });

  app.delete('/api/suite/admin/section/:key/:id', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const key = clampStr(req.params.key, 60) as keyof Suite100State;
    const id = clampStr(req.params.id, 60);
    if (!ARRAY_SECTION_KEYS.has(key)) {
      res.status(400).json({ error: 'Mục dữ liệu không hợp lệ.' });
      return;
    }
    const st = loadState();
    const arr = Array.isArray(st[key]) ? (st[key] as Array<{ id: string }>) : [];
    const next = arr.filter((item) => item.id !== id);
    if (next.length === arr.length) {
      res.status(404).json({ error: 'Không tìm thấy bản ghi cần xóa.' });
      return;
    }
    (st as unknown as Record<string, unknown>)[key] = next;
    saveState(st, String(key));
    res.json({ deletedId: id });
  });

  // Admin: Backup & Restore (#97)
  app.get('/api/suite/admin/backup', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    res.json({ exportedAt: new Date().toISOString(), state: loadState() });
  });

  app.post('/api/suite/admin/restore', async (req: Request, res: Response) => {
    if (!(await requireAdmin(req, res))) return;
    const incoming = (req.body as { state?: Partial<Suite100State> }).state;
    if (!incoming || typeof incoming !== 'object') {
      res.status(400).json({ error: 'File sao lưu không hợp lệ.' });
      return;
    }
    const base = createDefaultSuite100State();
    const merged: Suite100State = {
      ...base,
      ...incoming,
      enabledFeatures: { ...base.enabledFeatures, ...(incoming.enabledFeatures || {}) },
      settings: { ...base.settings, ...(incoming.settings || {}) },
      rbacMatrix: { ...base.rbacMatrix, ...(incoming.rbacMatrix || {}) },
      updatedAt: new Date().toISOString(),
    };
    saveState(merged, 'restore');
    res.json({ restored: true, updatedAt: merged.updatedAt });
  });
}
