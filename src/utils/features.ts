import type { Order, Product, Review, SizeOption } from '../types';

export interface StoreCmsSettings {
  announcementEnabled: boolean;
  announcementText: string;
  heroTitle: string;
  heroHighlight: string;
  heroSubtitle: string;
  heroBadge: string;
  heroBannerUrl: string;
  dropEnabled: boolean;
  dropTitle: string;
  dropSubtitle: string;
  dropEndsAt: string;
  pickupEnabled: boolean;
  pickupStores: Array<{
    id: string;
    name: string;
    address: string;
    hours: string;
    phone: string;
  }>;
  updatedAt?: string;
}

export interface ProductMediaEntry {
  productId: string;
  gallery: string[];
  videoUrl: string;
  colorGalleries: Record<string, string[]>;
  updatedAt: string;
}

export interface ProductQuestion {
  id: string;
  productId: string;
  productName: string;
  authorName: string;
  question: string;
  answer: string;
  answeredBy: string;
  answeredAt?: string;
  createdAt: string;
}

export interface JournalArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  readTimeMin: number;
  coverImageUrl: string;
  excerpt: string;
  content: string;
  publishedAt: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  phone: string;
  email: string;
  specialty: string;
  note: string;
  createdAt: string;
}

export interface PurchaseOrderRecord {
  id: string;
  poCode: string;
  supplierId: string;
  supplierName: string;
  itemName: string;
  sku: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  status: 'ordered' | 'received' | 'cancelled';
  note: string;
  createdAt: string;
}

export interface PosReceiptRecord {
  id: string;
  receiptCode: string;
  items: Array<{
    productId: string;
    name: string;
    sku: string;
    color: string;
    size: SizeOption;
    quantity: number;
    unitPrice: number;
  }>;
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: 'cash' | 'vietqr' | 'card';
  customerPhone: string;
  note: string;
  cashierName: string;
  createdAt: string;
}

export interface GiftCardRecord {
  id: string;
  code: string;
  initialAmount: number;
  balance: number;
  recipientName: string;
  recipientEmail: string;
  senderName: string;
  message: string;
  active: boolean;
  createdAt: string;
  usedAt?: string;
}

export interface VatInvoiceRequest {
  id: string;
  orderCode: string;
  companyName: string;
  taxCode: string;
  companyAddress: string;
  invoiceEmail: string;
  amount: number;
  status: 'pending' | 'issued';
  createdAt: string;
}

export interface LoyaltyRedemption {
  id: string;
  userId: string;
  userEmail: string;
  rewardId: string;
  rewardTitle: string;
  pointsSpent: number;
  voucherCode: string;
  discountAmount: number;
  minOrderAmount: number;
  createdAt: string;
}

export interface RewardOption {
  id: string;
  title: string;
  description: string;
  pointsCost: number;
  discountAmount: number;
  minOrderAmount: number;
}

export type AffiliateOrderOutcome = 'earned' | 'pending' | 'cancelled';

export interface AffiliateConversionItem {
  orderCode: string;
  orderTotal: number;
  commission: number;
  commissionRatePct?: number;
  status?: string;
  paymentStatus?: string;
  outcome?: AffiliateOrderOutcome;
  createdAt: string;
  updatedAt?: string;
}

export interface AffiliateOrderSnapshot {
  orderCode: string;
  referralCode?: string;
  orderTotal: number;
  commissionRatePct?: number;
  status?: string;
  paymentStatus?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AffiliateStat {
  code: string;
  displayName?: string;
  contactPhone?: string;
  email?: string;
  bankInfo?: string;
  hasPassword?: boolean;
  commissionRatePct?: number;
  clicks: number;
  orders: number;
  pendingOrders?: number;
  cancelledOrders?: number;
  totalReferredOrders?: number;
  revenueTotal?: number;
  pendingRevenueTotal?: number;
  commissionTotal: number;
  pendingCommissionTotal?: number;
  commissionPaid?: number;
  active?: boolean;
  recentOrders?: AffiliateConversionItem[];
  orderLedger?: AffiliateConversionItem[];
  createdAt?: string;
  updatedAt: string;
}

export type ChecklistCategory = 'orders' | 'inventory' | 'support' | 'finance' | 'other';

export interface AdminChecklistItem {
  id: string;
  title: string;
  category: ChecklistCategory;
  note?: string;
  recurring: boolean;
  completed: boolean;
  completedBy?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AffiliatePayoutRequest {
  id: string;
  affiliateCode: string;
  displayName: string;
  amount: number;
  bankInfo: string;
  note: string;
  status: 'pending' | 'paid' | 'rejected';
  createdAt: string;
  processedAt?: string;
}

export interface PreOrderDrop {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  material: string;
  fit: string;
  colors: string[];
  retailPrice: number;
  depositAmount: number;
  releaseAt: string;
  estimatedShipDate: string;
  sizeQuotas: Record<SizeOption, number>;
  sizeReserved: Record<SizeOption, number>;
  active: boolean;
  createdAt: string;
}

export interface PreOrderReservation {
  id: string;
  reservationCode: string;
  dropId: string;
  dropTitle: string;
  color: string;
  size: SizeOption;
  quantity: number;
  unitPrice: number;
  depositPerUnit: number;
  depositTotal: number;
  remainingTotal: number;
  paymentMethod: 'deposit_vietqr' | 'hold_cod';
  status: 'reserved' | 'deposit_paid' | 'fulfilled' | 'cancelled';
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  note: string;
  createdAt: string;
}

export interface ShiftKpiRecord {
  id: string;
  staffName: string;
  date: string;
  shift: 'morning' | 'afternoon' | 'evening';
  ordersHandled: number;
  revenueClosed: number;
  chatsAnswered: number;
  note: string;
  createdAt: string;
}

export interface ReviewMetaMap {
  helpfulByReview: Record<string, number>;
  repliesByReview: Record<string, { text: string; repliedBy: string; repliedAt: string }>;
}

export interface StoreExtensionsPayload {
  cms: StoreCmsSettings;
  productMedia: Record<string, ProductMediaEntry>;
  questions: ProductQuestion[];
  articles: JournalArticle[];
  suppliers: SupplierRecord[];
  purchaseOrders: PurchaseOrderRecord[];
  posReceipts: PosReceiptRecord[];
  giftCards: GiftCardRecord[];
  vatInvoices: VatInvoiceRequest[];
  redemptions: LoyaltyRedemption[];
  affiliates: Record<string, AffiliateStat>;
  payoutRequests: AffiliatePayoutRequest[];
  preOrderDrops: PreOrderDrop[];
  preOrderReservations: PreOrderReservation[];
  shiftKpis: ShiftKpiRecord[];
  reviewMeta: ReviewMetaMap;
  pushSubscribers: Array<{ endpointHint: string; userId?: string; createdAt: string }>;
  adminChecklist?: AdminChecklistItem[];
}

export const LOYALTY_REWARD_OPTIONS: RewardOption[] = [
  {
    id: 'rw-20k',
    title: 'Voucher giảm 20.000₫',
    description: 'Áp dụng cho đơn từ 199.000₫',
    pointsCost: 100,
    discountAmount: 20000,
    minOrderAmount: 199000,
  },
  {
    id: 'rw-50k',
    title: 'Voucher giảm 50.000₫',
    description: 'Áp dụng cho đơn từ 399.000₫',
    pointsCost: 220,
    discountAmount: 50000,
    minOrderAmount: 399000,
  },
  {
    id: 'rw-100k',
    title: 'Voucher giảm 100.000₫',
    description: 'Áp dụng cho đơn từ 699.000₫',
    pointsCost: 400,
    discountAmount: 100000,
    minOrderAmount: 699000,
  },
  {
    id: 'rw-freeship',
    title: 'Miễn phí vận chuyển',
    description: 'Tối đa 35.000₫ cho mọi đơn hàng',
    pointsCost: 80,
    discountAmount: 35000,
    minOrderAmount: 0,
  },
];

export const DEFAULT_CMS_SETTINGS: StoreCmsSettings = {
  announcementEnabled: false,
  announcementText: 'Miễn phí vận chuyển đơn từ 499.000₫ · Đổi size miễn phí trong 30 ngày toàn quốc',
  heroTitle: 'Phom áo đứng dáng cho nhịp sống',
  heroHighlight: 'tối giản.',
  heroSubtitle:
    'Thiết kế unisex, nam và nữ từ sợi cotton chải kỹ dày dặn. Đồng bộ giỏ hàng và đơn mua tức thì trên mọi thiết bị.',
  heroBadge: 'Bộ sưu tập thu đông · Cotton 280GSM',
  heroBannerUrl: '',
  dropEnabled: false,
  dropTitle: 'Heavyweight Capsule — Đợt 04',
  dropSubtitle: 'Số lượng giới hạn 150 áo Cotton 280GSM nhuộm khoáng tự nhiên. Đặt trước để giữ size.',
  dropEndsAt: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
  pickupEnabled: true,
  pickupStores: [
    {
      id: 'pickup-hcm-1',
      name: 'SỢI Studio — Quận 1',
      address: '142 Nguyễn Trãi, P. Bến Thành, Q.1, TP. Hồ Chí Minh',
      hours: '09:00 – 21:30 (T2 – CN)',
      phone: '0901 234 567',
    },
    {
      id: 'pickup-hn-1',
      name: 'SỢI Studio — Hoàn Kiếm',
      address: '56 Hàng Bông, Q. Hoàn Kiếm, Hà Nội',
      hours: '09:30 – 21:00 (T2 – CN)',
      phone: '0902 345 678',
    },
  ],
};

export const DEFAULT_JOURNAL_ARTICLES: JournalArticle[] = [
  {
    id: 'art-gsm-guide',
    slug: 'phan-biet-cotton-250gsm-va-280gsm',
    title: 'Phân biệt Cotton 250GSM và 280GSM: Chọn độ dày nào cho thời tiết Việt Nam?',
    category: 'Chất liệu',
    readTimeMin: 4,
    coverImageUrl: '',
    excerpt: 'Định lượng GSM quyết định độ đứng phom, độ thoáng và khả năng chống lộ của một chiếc áo thun trơn tối giản.',
    content:
      'GSM (Grams per Square Meter) là trọng lượng vải tính trên 1 mét vuông. Với áo thun hằng ngày tại khí hậu nóng ẩm Việt Nam:\n\n• 220–250GSM: Nhẹ, thoáng khí nhanh, phù hợp mặc trong sơ mi/blazer hoặc đi làm cả ngày.\n• 260–280GSM (Heavyweight): Bề mặt dệt chặt, tay áo và vai đứng dáng rõ rệt, ít nhăn, không lộ nội y khi mặc màu sáng.\n\nTại SỢI Studio, các dòng Boxy Unisex ưu tiên cotton chải kỹ 280GSM đã xử lý co rút để cổ bo dệt khít giữ dáng qua nhiều lần giặt.',
    publishedAt: '2026-12-01',
  },
  {
    id: 'art-boxy-styling',
    slug: '3-cach-phoi-ao-thun-boxy-minimal',
    title: '3 công thức phối áo thun Boxy tối giản đi học, đi làm và cà phê cuối tuần',
    category: 'Phối đồ',
    readTimeMin: 3,
    coverImageUrl: '',
    excerpt: 'Tận dụng tỉ lệ thân ngắn vừa – vai thả nhẹ để tôn dáng dù phối cùng quần âu, denim hay short kaki.',
    content:
      '1. Smart Casual đi làm: Áo thun trắng ngà 250GSM sơ vin hờ cùng quần âu ống đứng xám than, khoác thêm blazer dáng suông.\n\n2. Urban Minimal cuối tuần: Áo thun Boxy đen 280GSM phối quần cargo hoặc denim xanh nhạt, đi kèm sneaker trắng tối giản.\n\n3. Couple Tone-sur-Tone: Nam chọn xám đá (Slate), nữ chọn baby tee hoặc boxy cùng bảng màu trung tính để ăn ý mà vẫn giữ cá tính riêng.',
    publishedAt: '2026-12-08',
  },
  {
    id: 'art-care-guide',
    slug: 'bi-quyet-giat-ao-thun-cotton-khong-gian-co',
    title: '5 mẹo giặt & bảo quản áo thun cotton không bị giãn cổ, xù lông sau 1 năm',
    category: 'Bảo quản',
    readTimeMin: 3,
    coverImageUrl: '',
    excerpt: 'Chỉ cần thay đổi cách phơi và nhiệt độ nước giặt, chiếc áo cotton yêu thích có thể bền đẹp gấp đôi.',
    content:
      '• Luôn lộn trái áo trước khi cho vào máy giặt để hạn chế ma sát mặt vải.\n• Chọn chế độ giặt nhẹ với nước lạnh dưới 30°C và không dùng chất tẩy mạnh.\n• Không vắt xoắn cổ áo bằng tay quá mạnh.\n• Khi phơi, gập đôi thân áo vắt ngang dây hoặc dùng móc vai bản rộng thay vì treo móc nhựa nhọn làm chảy vai.\n• Ưu tiên sấy gió tự nhiên và tránh nắng gắt trực tiếp trên áo màu đen/navy.',
    publishedAt: '2026-12-15',
  },
];

export const TRENDING_SEARCH_KEYWORDS = [
  '280GSM',
  'Boxy',
  'Unisex',
  'Đen',
  'Trắng',
  'Cotton',
];

export function stripViAccents(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .trim();
}

export function extractGsmFromMaterial(material: string): number | null {
  const m = /(\d{3})\s*gsm/i.exec(material || '');
  return m ? Number(m[1]) : null;
}

export function smartMatchProduct(product: Product, query: string): boolean {
  const q = stripViAccents(query);
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  const haystack = stripViAccents(
    [
      product.name,
      product.sku,
      product.description,
      product.material,
      product.fit,
      product.category === 'men' ? 'nam men' : product.category === 'women' ? 'nu women' : 'unisex cap doi',
      ...product.colors.map((c) => c.name),
      ...product.sizes,
    ].join(' '),
  );
  return tokens.every((tok) => haystack.includes(tok));
}

export interface ComparisonRow {
  label: string;
  values: string[];
}

export function buildComparisonRows(products: Product[]): ComparisonRow[] {
  return [
    {
      label: 'Giá bán',
      values: products.map((p) => `${p.price.toLocaleString('vi-VN')}₫`),
    },
    {
      label: 'Danh mục',
      values: products.map((p) => (p.category === 'men' ? 'Nam' : p.category === 'women' ? 'Nữ' : 'Unisex')),
    },
    {
      label: 'Phom dáng',
      values: products.map((p) => p.fit || 'Tiêu chuẩn'),
    },
    {
      label: 'Chất liệu',
      values: products.map((p) => p.material || 'Cotton'),
    },
    {
      label: 'Định lượng vải',
      values: products.map((p) => {
        const gsm = extractGsmFromMaterial(p.material);
        return gsm ? `${gsm}GSM` : 'Tiêu chuẩn';
      }),
    },
    {
      label: 'Số màu',
      values: products.map((p) => `${p.colors.length} màu (${p.colors.map((c) => c.name).slice(0, 3).join(', ')})`),
    },
    {
      label: 'Size có sẵn',
      values: products.map((p) => p.sizes.join(', ')),
    },
    {
      label: 'Đánh giá',
      values: products.map((p) => `${p.ratingAvg}/5 (${p.ratingCount} lượt)`),
    },
    {
      label: 'Tồn kho',
      values: products.map((p) => (p.stock > 0 ? `Còn ${p.stock} áo` : 'Tạm hết')),
    },
  ];
}

export function generateGiftCardCode(seed?: number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rand = seed !== undefined
    ? (() => {
        let s = Math.abs(Math.floor(seed)) || 12345;
        return () => {
          s = (s * 1664525 + 1013904223) % 4294967296;
          return s / 4294967296;
        };
      })()
    : Math.random;
  let part1 = '';
  let part2 = '';
  for (let i = 0; i < 4; i += 1) {
    part1 += chars[Math.floor(rand() * chars.length)];
    part2 += chars[Math.floor(rand() * chars.length)];
  }
  return `GIFT-${part1}-${part2}`;
}

export function computeCheckinBonus(streakDays: number): number {
  const day = Math.max(1, Math.min(7, Math.floor(streakDays)));
  if (day >= 7) return 30;
  if (day >= 5) return 15;
  if (day >= 3) return 10;
  return 5;
}

export function computeDropCountdown(endsAtIso: string, nowMs: number): {
  active: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
} {
  const endMs = Date.parse(endsAtIso || '');
  if (!Number.isFinite(endMs) || endMs <= nowMs) {
    return { active: false, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const diffSec = Math.floor((endMs - nowMs) / 1000);
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  return { active: true, days, hours, minutes, seconds };
}

export function analyzeDeadStock(
  products: Product[],
  orders: Order[],
  thresholdDays = 60,
  nowMs = Date.now(),
): Array<{ product: Product; unitsSoldRecent: number; totalStock: number; recommendedAction: string }> {
  const cutoff = nowMs - thresholdDays * 86400 * 1000;
  const soldMap = new Map<string, number>();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const rawTs = order.createdAt;
    let ms = 0;
    if (typeof rawTs === 'number') ms = rawTs;
    else if (typeof rawTs === 'string') ms = Date.parse(rawTs) || 0;
    else if (rawTs && typeof rawTs === 'object' && 'toMillis' in rawTs && typeof (rawTs as { toMillis: () => number }).toMillis === 'function') {
      ms = (rawTs as { toMillis: () => number }).toMillis();
    }
    if (ms > 0 && ms < cutoff) continue;
    for (const item of order.items || []) {
      soldMap.set(item.productId, (soldMap.get(item.productId) || 0) + (Number(item.quantity) || 0));
    }
  }

  return products
    .filter((p) => p.active && p.stock > 0)
    .map((product) => {
      const unitsSoldRecent = soldMap.get(product.id) || 0;
      const ratio = product.stock > 0 ? unitsSoldRecent / product.stock : 0;
      const recommendedAction =
        unitsSoldRecent === 0
          ? 'Tạo Combo xả kho hoặc Flash Sale -15%'
          : ratio < 0.15
            ? 'Gợi ý mua kèm trong giỏ hàng'
            : 'Tốc độ bán ổn định';
      return { product, unitsSoldRecent, totalStock: product.stock, recommendedAction };
    })
    .filter((row) => row.unitsSoldRecent === 0 || row.totalStock >= row.unitsSoldRecent * 6)
    .sort((a, b) => a.unitsSoldRecent - b.unitsSoldRecent || b.totalStock - a.totalStock);
}

export function computeCohortMetrics(orders: Order[]): {
  uniqueCustomers: number;
  repeatCustomers: number;
  repeatRatePct: number;
  averageOrderValue: number;
  cancelledRatePct: number;
} {
  const validOrders = orders.filter((o) => o.status !== 'cancelled');
  const countByPhone = new Map<string, number>();
  let revenue = 0;

  for (const o of validOrders) {
    const key = (o.customerPhone || o.customerEmail || o.userId || '').replace(/\D+/g, '') || o.userId || o.id;
    countByPhone.set(key, (countByPhone.get(key) || 0) + 1);
    revenue += Number(o.total) || 0;
  }

  const uniqueCustomers = countByPhone.size;
  const repeatCustomers = Array.from(countByPhone.values()).filter((c) => c >= 2).length;
  const repeatRatePct = uniqueCustomers > 0 ? Math.round((repeatCustomers / uniqueCustomers) * 100) : 0;
  const averageOrderValue = validOrders.length > 0 ? Math.round(revenue / validOrders.length) : 0;
  const cancelledRatePct =
    orders.length > 0 ? Math.round(((orders.length - validOrders.length) / orders.length) * 100) : 0;

  return {
    uniqueCustomers,
    repeatCustomers,
    repeatRatePct,
    averageOrderValue,
    cancelledRatePct,
  };
}

function csvSafeCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildProductsCsv(products: Product[]): string {
  const headers = ['sku', 'name', 'category', 'price', 'costPrice', 'compareAtPrice', 'fit', 'material', 'stock', 'sizes', 'colors', 'imageUrl', 'description'];
  const lines = [headers.join(',')];
  for (const p of products) {
    lines.push(
      [
        p.sku,
        p.name,
        p.category,
        p.price,
        p.costPrice || 0,
        p.compareAtPrice || 0,
        p.fit,
        p.material,
        p.stock,
        p.sizes.join('|'),
        p.colors.map((c) => `${c.name}:${c.hex}`).join('|'),
        p.imageUrl,
        p.description,
      ]
        .map(csvSafeCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

export function parseProductsCsv(rawCsv: string): Array<Partial<Product>> {
  const clean = rawCsv.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.toLowerCase().trim());
  const idx = (name: string) => header.indexOf(name.toLowerCase());
  const validSizes = new Set<SizeOption>(['S', 'M', 'L', 'XL', 'XXL']);

  return rows.slice(1).map((cols) => {
    const get = (k: string) => {
      const i = idx(k);
      return i >= 0 ? (cols[i] || '').replace(/^'/, '').trim() : '';
    };
    const catRaw = get('category').toLowerCase();
    const category: Product['category'] = catRaw === 'men' || catRaw === 'women' ? catRaw : 'unisex';
    const sizesRaw = get('sizes')
      .split('|')
      .map((s) => s.trim().toUpperCase() as SizeOption)
      .filter((s) => validSizes.has(s));
    const colorsRaw = get('colors')
      .split('|')
      .map((entry) => {
        const [name, hex] = entry.split(':');
        return {
          name: (name || 'Mặc định').trim(),
          hex: /^#[0-9a-fA-F]{6}$/.test((hex || '').trim()) ? hex.trim() : '#141413',
        };
      })
      .filter((c) => c.name);
    return {
      sku: get('sku') || 'SOI-CSV',
      name: get('name'),
      category,
      price: Math.max(1000, Number(get('price')) || 250000),
      costPrice: Math.max(0, Number(get('costPrice')) || 0),
      compareAtPrice: Math.max(0, Number(get('compareAtPrice')) || 0),
      fit: get('fit') || 'Boxy Unisex',
      material: get('material') || '100% Cotton 280GSM',
      stock: Math.max(0, Math.floor(Number(get('stock')) || 10)),
      sizes: (sizesRaw.length > 0 ? sizesRaw : ['S', 'M', 'L', 'XL']) as SizeOption[],
      colors: colorsRaw.length > 0 ? colorsRaw : [{ name: 'Đen', hex: '#141413' }],
      imageUrl: get('imageUrl'),
      description: get('description') || 'Áo thun cotton chất lượng cao từ SỢI Studio.',
    };
  }).filter((p) => Boolean(p.name));
}

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPrintableOrderHtml(
  order: Order,
  brandName: string,
  shopAddress: string,
  hotline: string,
  mode: 'a6' | 'k80',
): string {
  const isK80 = mode === 'k80';
  const itemsHtml = order.items
    .map(
      (i) =>
        `<tr><td>${escapeHtml(i.name)} <br><small>${escapeHtml(i.color)} · Size ${escapeHtml(i.size)}</small></td><td style="text-align:center">${i.quantity}</td><td style="text-align:right">${(i.price * i.quantity).toLocaleString('vi-VN')}₫</td></tr>`,
    )
    .join('');

  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Phiếu ${escapeHtml(order.orderCode)}</title><style>
  body{font-family:system-ui,-apple-system,sans-serif;margin:0;padding:${isK80 ? '10px' : '18px'};color:#141413;width:${isK80 ? '280px' : '380px'}}
  h2{margin:0 0 4px;font-size:${isK80 ? '16px' : '20px'}}
  .meta{font-size:11px;color:#52525b;margin-bottom:10px}
  .box{border:1px dashed #141413;padding:8px;margin:8px 0;font-size:12px}
  table{width:100%;border-collapse:collapse;font-size:11px;margin:8px 0}
  th,td{border-bottom:1px solid #e4e4e0;padding:5px 2px;vertical-align:top}
  .total{font-size:14px;font-weight:700;text-align:right;margin-top:8px}
  .cod{font-size:15px;font-weight:800;border:2px solid #141413;padding:6px;text-align:center;margin-top:8px}
  @media print{@page{margin:4mm}}
  </style></head><body>
  <h2>${escapeHtml(brandName)}</h2>
  <div class="meta">${escapeHtml(shopAddress)} · ĐT: ${escapeHtml(hotline)}</div>
  <div class="box"><strong>Mã đơn:</strong> ${escapeHtml(order.orderCode)}<br>
  <strong>Người nhận:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerPhone)})<br>
  <strong>Địa chỉ:</strong> ${escapeHtml(order.shippingAddress)}
  ${order.waybillCode ? `<br><strong>Mã vận đơn:</strong> ${escapeHtml(order.waybillCode)}` : ''}</div>
  <table><thead><tr><th style="text-align:left">Sản phẩm</th><th>SL</th><th style="text-align:right">Tiền</th></tr></thead><tbody>${itemsHtml}</tbody></table>
  <div class="total">Tổng: ${order.total.toLocaleString('vi-VN')}₫</div>
  <div class="cod">${order.paymentMethod === 'cod' && order.paymentStatus !== 'paid' ? `THU HỘ (COD): ${order.total.toLocaleString('vi-VN')}₫` : 'ĐÃ THANH TOÁN / KHÔNG THU HỘ'}</div>
  <div class="meta" style="margin-top:10px;text-align:center">Cảm ơn bạn đã mua sắm tại ${escapeHtml(brandName)}!</div>
  </body></html>`;
}

export function computeReviewQuickSummary(reviews: Review[]): {
  hasPhotoCount: number;
  bySize: Record<string, number>;
  avgRating: number;
} {
  const bySize: Record<string, number> = {};
  let hasPhotoCount = 0;
  let sum = 0;
  for (const r of reviews) {
    if (r.imageUrl) hasPhotoCount += 1;
    bySize[r.sizePurchased] = (bySize[r.sizePurchased] || 0) + 1;
    sum += Number(r.rating) || 0;
  }
  return {
    hasPhotoCount,
    bySize,
    avgRating: reviews.length > 0 ? Math.round((sum / reviews.length) * 10) / 10 : 0,
  };
}

export const DEFAULT_PREORDER_DROPS: PreOrderDrop[] = [
  {
    id: 'drop-heavy-04',
    slug: 'heavyweight-mineral-drop-04',
    title: 'Heavyweight Capsule 300GSM — Đợt 04',
    subtitle: 'Phiên bản dệt đặc biệt nhuộm khoáng tự nhiên, xử lý enzyme chống xù. Nhận giữ suất giới hạn từng size trước ngày mở bán.',
    imageUrl: '',
    material: '100% Cotton Chải Kỹ 300GSM',
    fit: 'Boxy Drop Shoulder',
    colors: ['Than Khoáng', 'Kem Gạo', 'Xanh Rêu Trầm'],
    retailPrice: 389000,
    depositAmount: 150000,
    releaseAt: new Date(Date.now() + 7 * 86400 * 1000).toISOString(),
    estimatedShipDate: 'Sau 7 ngày mở bán',
    sizeQuotas: { S: 15, M: 30, L: 30, XL: 20, XXL: 10 },
    sizeReserved: { S: 6, M: 14, L: 19, XL: 8, XXL: 3 },
    active: true,
    createdAt: '2026-12-20T00:00:00.000Z',
  },
];

export function getPreOrderSizeRemaining(drop: PreOrderDrop, size: SizeOption): number {
  const quota = Math.max(0, Math.floor(Number(drop.sizeQuotas?.[size] || 0)));
  const reserved = Math.max(0, Math.floor(Number(drop.sizeReserved?.[size] || 0)));
  return Math.max(0, quota - reserved);
}

export function computePreOrderDeposit(retailPrice: number, depositAmount: number, quantity: number): {
  qty: number;
  retailTotal: number;
  depositTotal: number;
  remainingTotal: number;
} {
  const qty = Math.max(1, Math.min(20, Math.floor(quantity || 1)));
  const price = Math.max(0, Math.round(retailPrice));
  const dep = Math.min(price, Math.max(0, Math.round(depositAmount)));
  const retailTotal = price * qty;
  const depositTotal = dep * qty;
  return {
    qty,
    retailTotal,
    depositTotal,
    remainingTotal: Math.max(0, retailTotal - depositTotal),
  };
}

export function computeAffiliateAvailableCommission(
  stat: Pick<AffiliateStat, 'commissionTotal' | 'commissionPaid'>,
  payouts: AffiliatePayoutRequest[] = [],
  code?: string,
): { earned: number; paid: number; pending: number; available: number } {
  const earned = Math.max(0, Math.round(Number(stat.commissionTotal) || 0));
  const paid = Math.max(0, Math.round(Number(stat.commissionPaid) || 0));
  const targetCode = (code || '').trim().toUpperCase();
  const pending = payouts
    .filter((p) => p.status === 'pending' && (!targetCode || p.affiliateCode.toUpperCase() === targetCode))
    .reduce((sum, p) => sum + Math.max(0, Math.round(Number(p.amount) || 0)), 0);
  return {
    earned,
    paid,
    pending,
    available: Math.max(0, earned - paid - pending),
  };
}

export function normalizeAffiliateCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function canDeleteStaffMember(
  member: { uid: string; email: string },
  currentUser: { uid?: string | null; email?: string | null; isBootstrapAdmin: boolean },
  bootstrapEmail: string,
): { allowed: boolean; reason?: string } {
  if (!currentUser.isBootstrapAdmin) {
    return { allowed: false, reason: 'Chỉ chủ sở hữu hệ thống mới được xóa tài khoản nhân viên.' };
  }
  const targetUid = (member.uid || '').trim();
  const currentUid = (currentUser.uid || '').trim();
  if (!targetUid) {
    return { allowed: false, reason: 'Thiếu mã UID nhân viên.' };
  }
  if (currentUid && targetUid === currentUid) {
    return { allowed: false, reason: 'Không thể tự xóa tài khoản quản trị đang đăng nhập.' };
  }
  const targetEmail = (member.email || '').trim().toLowerCase();
  const ownerEmail = (bootstrapEmail || '').trim().toLowerCase();
  if (ownerEmail && targetEmail === ownerEmail) {
    return { allowed: false, reason: 'Không thể xóa tài khoản chủ sở hữu hệ thống.' };
  }
  return { allowed: true };
}

export function classifyAffiliateOrderOutcome(
  status?: string,
  paymentStatus?: string,
): AffiliateOrderOutcome {
  const s = String(status || '').trim().toLowerCase();
  const p = String(paymentStatus || '').trim().toLowerCase();
  if (s === 'cancelled' || s === 'canceled' || s === 'failed' || p === 'refunded') {
    return 'cancelled';
  }
  if (s === 'delivered') {
    return 'earned';
  }
  return 'pending';
}

export function recomputeAffiliateStatFromOrders(
  stat: AffiliateStat,
  entries: AffiliateOrderSnapshot[],
  nowIso: string = new Date().toISOString(),
): AffiliateStat {
  const defaultRate = Math.min(35, Math.max(1, Number(stat.commissionRatePct) || 10));
  const byOrderCode = new Map<string, AffiliateOrderSnapshot>();

  for (const raw of entries) {
    const orderCode = String(raw.orderCode || '').trim().toUpperCase().slice(0, 40);
    if (!orderCode) continue;
    const prev = byOrderCode.get(orderCode);
    const orderTotal = Math.max(0, Math.round(Number(raw.orderTotal ?? prev?.orderTotal) || 0));
    byOrderCode.set(orderCode, {
      orderCode,
      referralCode: raw.referralCode ?? prev?.referralCode,
      orderTotal,
      commissionRatePct: raw.commissionRatePct ?? prev?.commissionRatePct,
      status: raw.status !== undefined ? raw.status : prev?.status,
      paymentStatus: raw.paymentStatus !== undefined ? raw.paymentStatus : prev?.paymentStatus,
      createdAt: raw.createdAt || prev?.createdAt || nowIso,
      updatedAt: raw.updatedAt || nowIso,
    });
  }

  let orders = 0;
  let pendingOrders = 0;
  let cancelledOrders = 0;
  let revenueTotal = 0;
  let pendingRevenueTotal = 0;
  let commissionTotal = 0;
  let pendingCommissionTotal = 0;

  const ledger: AffiliateConversionItem[] = Array.from(byOrderCode.values())
    .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0))
    .map((entry) => {
      const rate = Math.min(35, Math.max(1, Number(entry.commissionRatePct ?? defaultRate) || defaultRate));
      const outcome = classifyAffiliateOrderOutcome(entry.status, entry.paymentStatus);
      const commission = outcome === 'cancelled' ? 0 : Math.round((entry.orderTotal * rate) / 100);
      if (outcome === 'earned') {
        orders += 1;
        revenueTotal += entry.orderTotal;
        commissionTotal += commission;
      } else if (outcome === 'pending') {
        pendingOrders += 1;
        pendingRevenueTotal += entry.orderTotal;
        pendingCommissionTotal += commission;
      } else {
        cancelledOrders += 1;
      }
      return {
        orderCode: entry.orderCode,
        orderTotal: entry.orderTotal,
        commission,
        commissionRatePct: rate,
        status: entry.status || (outcome === 'earned' ? 'delivered' : outcome === 'cancelled' ? 'cancelled' : 'pending'),
        paymentStatus: entry.paymentStatus || 'unpaid',
        outcome,
        createdAt: entry.createdAt || nowIso,
        updatedAt: entry.updatedAt || nowIso,
      };
    });

  return {
    ...stat,
    commissionRatePct: defaultRate,
    orders,
    pendingOrders,
    cancelledOrders,
    totalReferredOrders: ledger.length,
    revenueTotal,
    pendingRevenueTotal,
    commissionTotal,
    pendingCommissionTotal,
    orderLedger: ledger,
    recentOrders: ledger.slice(0, 50),
    updatedAt: nowIso,
  };
}

export const DEFAULT_ADMIN_CHECKLIST: AdminChecklistItem[] = [
  {
    id: 'chk-confirm-orders',
    title: 'Xác nhận đơn hàng mới & kiểm tra thông tin giao nhận',
    category: 'orders',
    note: 'Ưu tiên đơn VietQR đã thanh toán và đơn hỏa tốc.',
    recurring: true,
    completed: false,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  },
  {
    id: 'chk-pack-proof',
    title: 'Đóng gói, tạo mã vận đơn & chụp ảnh xác nhận đóng hàng',
    category: 'orders',
    note: 'Dán đúng phiếu A6/K80 và đính kèm ảnh đóng gói.',
    recurring: true,
    completed: false,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  },
  {
    id: 'chk-failed-restock',
    title: 'Rà soát đơn giao không thành công / hủy & xác nhận hoàn kho',
    category: 'inventory',
    note: 'Bấm "Giao thất bại" để tự động cộng lại tồn kho & về 0₫ hoa hồng KOL.',
    recurring: true,
    completed: false,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  },
  {
    id: 'chk-low-stock',
    title: 'Kiểm tra các mẫu / size sắp hết hàng dưới ngưỡng cảnh báo',
    category: 'inventory',
    note: 'Lên kế hoạch nhập hàng hoặc báo xưởng may.',
    recurring: true,
    completed: false,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  },
  {
    id: 'chk-support-chat',
    title: 'Trả lời hết tin nhắn CSKH, Q&A sản phẩm và yêu cầu đổi size',
    category: 'support',
    note: 'Đảm bảo không để sót tin nhắn khách chờ quá 30 phút.',
    recurring: true,
    completed: false,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  },
  {
    id: 'chk-kol-sync',
    title: 'Đồng bộ đơn hàng KOL/CTV & duyệt yêu cầu rút hoa hồng đủ điều kiện',
    category: 'finance',
    note: 'Chỉ duyệt hoa hồng từ đơn đã giao thành công, không hoàn tiền.',
    recurring: true,
    completed: false,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  },
  {
    id: 'chk-eod-revenue',
    title: 'Đối soát chuyển khoản VietQR & chốt báo cáo doanh thu cuối ngày',
    category: 'finance',
    note: 'Xuất CSV đơn hàng hoặc gửi báo cáo chốt ca.',
    recurring: true,
    completed: false,
    createdAt: '2026-12-24T00:00:00.000Z',
    updatedAt: '2026-12-24T00:00:00.000Z',
  },
];

export function computeChecklistProgress(items: AdminChecklistItem[]): {
  total: number;
  done: number;
  remaining: number;
  pct: number;
} {
  const total = items.length;
  const done = items.filter((i) => i.completed).length;
  const remaining = Math.max(0, total - done);
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, remaining, pct };
}



