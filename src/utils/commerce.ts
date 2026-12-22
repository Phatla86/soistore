import type { CartItem, Order, OrderStatus, Product, Review, Voucher } from '../types';

export const FREE_SHIPPING_THRESHOLD = 499000;
export const STANDARD_SHIPPING_FEE = 30000;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao hàng',
  delivered: 'Đã giao thành công',
  cancelled: 'Đã hủy',
};

export const CATEGORY_LABELS = {
  all: 'Tất cả',
  men: 'Nam',
  women: 'Nữ',
  unisex: 'Unisex',
} as const;

export function formatVND(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${safe.toLocaleString('vi-VN')}₫`;
}

export function slugifyCartItemId(productId: string, size: string, color: string): string {
  const clean = `${productId}_${size}_${color}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return clean || 'item';
}

export function calculateSubtotal(items: Array<{ price: number; quantity: number }>): number {
  return items.reduce((sum, item) => {
    const qty = Math.max(0, Math.floor(item.quantity));
    const price = Math.max(0, item.price);
    return sum + price * qty;
  }, 0);
}

export interface VoucherEvaluation {
  valid: boolean;
  reason?: string;
  discount: number;
  shippingDiscount: number;
}

export function evaluateVoucher(
  voucher: Voucher | null | undefined,
  subtotal: number,
  nowMs: number = Date.now(),
): VoucherEvaluation {
  if (!voucher) {
    return { valid: false, reason: 'Mã giảm giá không tồn tại.', discount: 0, shippingDiscount: 0 };
  }
  if (!voucher.active) {
    return { valid: false, reason: 'Mã giảm giá hiện đã tạm ngưng.', discount: 0, shippingDiscount: 0 };
  }
  if (voucher.usedCount >= voucher.usageLimit) {
    return { valid: false, reason: 'Mã giảm giá đã hết lượt sử dụng.', discount: 0, shippingDiscount: 0 };
  }
  const expiresMs = Date.parse(voucher.expiresAt);
  if (Number.isFinite(expiresMs) && expiresMs < nowMs) {
    return { valid: false, reason: 'Mã giảm giá đã hết hạn.', discount: 0, shippingDiscount: 0 };
  }
  if (subtotal < voucher.minOrderAmount) {
    return {
      valid: false,
      reason: `Đơn tối thiểu ${formatVND(voucher.minOrderAmount)} để áp dụng mã ${voucher.code}.`,
      discount: 0,
      shippingDiscount: 0,
    };
  }

  if (voucher.discountType === 'freeship') {
    const shipSave = Math.min(STANDARD_SHIPPING_FEE, voucher.maxDiscountAmount || STANDARD_SHIPPING_FEE);
    return { valid: true, discount: 0, shippingDiscount: shipSave };
  }

  if (voucher.discountType === 'fixed') {
    const save = Math.min(subtotal, voucher.discountValue, voucher.maxDiscountAmount || voucher.discountValue);
    return { valid: true, discount: Math.round(save), shippingDiscount: 0 };
  }

  const rawPercent = (subtotal * voucher.discountValue) / 100;
  const capped = voucher.maxDiscountAmount > 0 ? Math.min(rawPercent, voucher.maxDiscountAmount) : rawPercent;
  return { valid: true, discount: Math.min(subtotal, Math.round(capped)), shippingDiscount: 0 };
}

export function computeComboDiscount(
  items: Array<{ price: number; quantity: number }>,
): { discount: number; label: string; totalQty: number } {
  const totalQty = items.reduce((s, i) => s + Math.max(0, Math.floor(i.quantity)), 0);
  const subtotal = calculateSubtotal(items);
  if (totalQty >= 3 && subtotal > 0) {
    return { discount: Math.round(subtotal * 0.15), label: 'Combo 3+ áo (-15%)', totalQty };
  }
  if (totalQty === 2 && subtotal > 0) {
    return { discount: Math.round(subtotal * 0.1), label: 'Combo 2 áo (-10%)', totalQty };
  }
  return { discount: 0, label: '', totalQty };
}

export function calculateOrderTotals(
  items: Array<{ price: number; quantity: number }>,
  voucher: Voucher | null | undefined,
  nowMs: number = Date.now(),
): {
  subtotal: number;
  comboDiscount: number;
  comboLabel: string;
  discount: number;
  shippingFee: number;
  total: number;
  voucherError?: string;
} {
  const subtotal = calculateSubtotal(items);
  if (subtotal <= 0) {
    return { subtotal: 0, comboDiscount: 0, comboLabel: '', discount: 0, shippingFee: 0, total: 0 };
  }
  const combo = computeComboDiscount(items);
  const baseShipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  if (!voucher) {
    return {
      subtotal,
      comboDiscount: combo.discount,
      comboLabel: combo.label,
      discount: 0,
      shippingFee: baseShipping,
      total: Math.max(0, subtotal - combo.discount + baseShipping),
    };
  }
  const evaluation = evaluateVoucher(voucher, subtotal, nowMs);
  if (!evaluation.valid) {
    return {
      subtotal,
      comboDiscount: combo.discount,
      comboLabel: combo.label,
      discount: 0,
      shippingFee: baseShipping,
      total: Math.max(0, subtotal - combo.discount + baseShipping),
      voucherError: evaluation.reason,
    };
  }
  const shippingFee = Math.max(0, baseShipping - evaluation.shippingDiscount);
  const total = Math.max(0, subtotal - combo.discount - evaluation.discount + shippingFee);
  return {
    subtotal,
    comboDiscount: combo.discount,
    comboLabel: combo.label,
    discount: evaluation.discount,
    shippingFee,
    total,
  };
}

export interface CheckoutFormInput {
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
}

export interface CheckoutValidationErrors {
  customerName?: string;
  customerPhone?: string;
  shippingAddress?: string;
}

export function validateCheckoutForm(input: CheckoutFormInput): CheckoutValidationErrors {
  const errors: CheckoutValidationErrors = {};
  const name = input.customerName.trim();
  const phone = input.customerPhone.replace(/\s+/g, '');
  const address = input.shippingAddress.trim();

  if (name.length < 2) {
    errors.customerName = 'Vui lòng nhập họ tên người nhận (tối thiểu 2 ký tự).';
  }
  if (!/^(0|\+84)[0-9]{8,10}$/.test(phone)) {
    errors.customerPhone = 'Số điện thoại không hợp lệ (VD: 0912345678).';
  }
  if (address.length < 8) {
    errors.shippingAddress = 'Vui lòng nhập địa chỉ giao hàng đầy đủ.';
  }
  return errors;
}

export function filterAndSortProducts(
  products: Product[],
  options: { category: 'all' | 'men' | 'women' | 'unisex'; query: string; sort: 'featured' | 'price_asc' | 'price_desc' | 'rating' },
): Product[] {
  const q = options.query.trim().toLowerCase();
  const filtered = products.filter((p) => {
    if (options.category !== 'all' && p.category !== options.category) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.material.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered];
  if (options.sort === 'price_asc') sorted.sort((a, b) => a.price - b.price);
  else if (options.sort === 'price_desc') sorted.sort((a, b) => b.price - a.price);
  else if (options.sort === 'rating') sorted.sort((a, b) => b.ratingAvg - a.ratingAvg);
  else sorted.sort((a, b) => Number(b.featured) - Number(a.featured));
  return sorted;
}

export function computeRatingSummary(reviews: Review[]): {
  avg: number;
  count: number;
  distribution: Record<number, number>;
} {
  const distribution: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const visible = reviews.filter((r) => r.visible);
  if (visible.length === 0) return { avg: 0, count: 0, distribution };
  let sum = 0;
  for (const r of visible) {
    const star = Math.min(5, Math.max(1, Math.round(r.rating)));
    distribution[star] = (distribution[star] || 0) + 1;
    sum += star;
  }
  return { avg: Number((sum / visible.length).toFixed(1)), count: visible.length, distribution };
}

export interface RevenueStats {
  totalRevenue: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  cancelledOrdersCount: number;
  avgOrderValue: number;
  totalItemsSold: number;
  byStatus: Record<OrderStatus, number>;
  dailySeries: Array<{ date: string; revenue: number; orders: number }>;
  categoryRevenue: Array<{ category: string; revenue: number }>;
}

function getOrderTimestampMs(order: Order): number {
  const raw = order.createdAt;
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof (raw as { toMillis: () => number }).toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis();
  }
  if (raw && typeof raw === 'object' && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
    return (raw as { seconds: number }).seconds * 1000;
  }
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return Date.now();
}

export function computeRevenueStats(orders: Order[], products: Product[]): RevenueStats {
  const byStatus: Record<OrderStatus, number> = {
    pending: 0,
    confirmed: 0,
    shipping: 0,
    delivered: 0,
    cancelled: 0,
  };
  const productCat = new Map<string, string>();
  for (const p of products) {
    productCat.set(p.id, CATEGORY_LABELS[p.category]);
  }

  let totalRevenue = 0;
  let validRevenueOrders = 0;
  let totalItemsSold = 0;
  const dailyMap = new Map<string, { revenue: number; orders: number }>();
  const catMap = new Map<string, number>();

  for (const order of orders) {
    byStatus[order.status] = (byStatus[order.status] || 0) + 1;
    if (order.status === 'cancelled') continue;

    totalRevenue += order.total;
    validRevenueOrders += 1;
    const d = new Date(getOrderTimestampMs(order));
    const key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
    const existing = dailyMap.get(key) || { revenue: 0, orders: 0 };
    dailyMap.set(key, { revenue: existing.revenue + order.total, orders: existing.orders + 1 });

    for (const item of order.items) {
      totalItemsSold += item.quantity;
      const cat = productCat.get(item.productId) || 'Khác';
      catMap.set(cat, (catMap.get(cat) || 0) + item.price * item.quantity);
    }
  }

  const dailySeries = Array.from(dailyMap.entries())
    .map(([date, vals]) => ({ date, revenue: vals.revenue, orders: vals.orders }))
    .slice(-10);

  const categoryRevenue = Array.from(catMap.entries()).map(([category, revenue]) => ({
    category,
    revenue,
  }));

  return {
    totalRevenue,
    paidOrdersCount: validRevenueOrders,
    pendingOrdersCount: byStatus.pending,
    cancelledOrdersCount: byStatus.cancelled,
    avgOrderValue: validRevenueOrders > 0 ? Math.round(totalRevenue / validRevenueOrders) : 0,
    totalItemsSold,
    byStatus,
    dailySeries,
    categoryRevenue,
  };
}

export function generateOrderCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `SOI-${suffix}`;
}

export function countCartQuantity(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + Math.max(0, item.quantity), 0);
}

export function isSafeImageUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return value.length <= 500;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && value.length <= 500;
  } catch {
    return false;
  }
}

export function variantStockKey(colorName: string, size: string): string {
  return `${colorName.trim()}__${size.trim()}`;
}

export function getVariantStock(product: Product, colorName: string, size: string): number {
  if (product.variantStock && typeof product.variantStock === 'object') {
    const key = variantStockKey(colorName, size);
    if (key in product.variantStock) {
      return Math.max(0, Math.floor(product.variantStock[key]));
    }
  }
  return Math.max(0, Math.floor(product.stock));
}

export function recommendSize(
  heightCm: number,
  weightKg: number,
  fit: string,
  availableSizes: string[] = ['S', 'M', 'L', 'XL'],
): { size: string; note: string } {
  const h = Math.min(210, Math.max(140, heightCm));
  const w = Math.min(130, Math.max(35, weightKg));
  const fitLower = fit.toLowerCase();

  let score = (w - 48) / 9 + (h - 158) / 14;
  if (fitLower.includes('boxy') || fitLower.includes('drop')) score -= 0.35;
  if (fitLower.includes('baby') || fitLower.includes('fitted')) score += 0.45;

  let desired = 'M';
  if (score < 0.8) desired = 'S';
  else if (score < 1.9) desired = 'M';
  else if (score < 3.0) desired = 'L';
  else if (score < 4.1) desired = 'XL';
  else desired = 'XXL';

  const order = ['S', 'M', 'L', 'XL', 'XXL'];
  const picked = availableSizes.includes(desired)
    ? desired
    : availableSizes.reduce((best, cur) => {
        const diffCur = Math.abs(order.indexOf(cur) - order.indexOf(desired));
        const diffBest = Math.abs(order.indexOf(best) - order.indexOf(desired));
        return diffCur < diffBest ? cur : best;
      }, availableSizes[0] || 'M');

  const note = fitLower.includes('boxy') || fitLower.includes('drop')
    ? 'Phom rộng hiện đại — chọn đúng size gợi ý để đứng dáng, lùi 1 size nếu thích gọn hơn.'
    : fitLower.includes('baby') || fitLower.includes('fitted')
      ? 'Phom ôm nhẹ — chọn tăng 1 size nếu bạn muốn mặc thoải mái hơn.'
      : 'Phom cơ bản dễ mặc cho đi học, đi làm và vận động hàng ngày.';

  return { size: picked, note };
}

export type LoyaltyTier = 'Thành viên' | 'Bạc' | 'Vàng' | 'Kim cương';

export function computeLoyaltyStatus(orders: Order[], bonusPoints = 0): {
  totalSpent: number;
  points: number;
  tier: LoyaltyTier;
  nextTier: LoyaltyTier | null;
  remainingForNext: number;
  progressPct: number;
} {
  const totalSpent = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.total, 0);
  const points = Math.floor(totalSpent / 10000) + Math.max(0, Math.floor(bonusPoints));

  if (totalSpent >= 5000000) {
    return { totalSpent, points, tier: 'Kim cương', nextTier: null, remainingForNext: 0, progressPct: 100 };
  }
  if (totalSpent >= 2000000) {
    return {
      totalSpent,
      points,
      tier: 'Vàng',
      nextTier: 'Kim cương',
      remainingForNext: 5000000 - totalSpent,
      progressPct: Math.min(100, Math.round(((totalSpent - 2000000) / 3000000) * 100)),
    };
  }
  if (totalSpent >= 700000) {
    return {
      totalSpent,
      points,
      tier: 'Bạc',
      nextTier: 'Vàng',
      remainingForNext: 2000000 - totalSpent,
      progressPct: Math.min(100, Math.round(((totalSpent - 700000) / 1300000) * 100)),
    };
  }
  return {
    totalSpent,
    points,
    tier: 'Thành viên',
    nextTier: 'Bạc',
    remainingForNext: 700000 - totalSpent,
    progressPct: Math.min(100, Math.round((totalSpent / 700000) * 100)),
  };
}

export function generateReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const part = clean.slice(0, 6).padEnd(6, 'X');
  return `SOI-REF-${part}`;
}

export function canAccessAdminSection(
  roleTitle: 'owner' | 'manager' | 'staff',
  isBootstrapAdmin: boolean,
  section: string,
): boolean {
  if (isBootstrapAdmin || roleTitle === 'owner') return true;
  if (roleTitle === 'manager') return section !== 'roles';
  // staff: focused on fulfillment, returns, and live customer support
  return section === 'orders' || section === 'returns' || section === 'support';
}

export interface ExtendedAnalytics {
  cancellationRate: number;
  topProducts: Array<{ productId: string; name: string; quantity: number; revenue: number }>;
  loyalCustomers: Array<{ customerKey: string; name: string; phone: string; ordersCount: number; spent: number }>;
}

export function computeExtendedAnalytics(orders: Order[]): ExtendedAnalytics {
  const totalOrders = orders.length;
  const cancelledCount = orders.filter((o) => o.status === 'cancelled').length;
  const cancellationRate = totalOrders > 0 ? Number(((cancelledCount / totalOrders) * 100).toFixed(1)) : 0;

  const prodMap = new Map<string, { productId: string; name: string; quantity: number; revenue: number }>();
  const custMap = new Map<string, { customerKey: string; name: string; phone: string; ordersCount: number; spent: number }>();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    for (const item of order.items) {
      const prev = prodMap.get(item.productId) || {
        productId: item.productId,
        name: item.name,
        quantity: 0,
        revenue: 0,
      };
      prev.quantity += item.quantity;
      prev.revenue += item.price * item.quantity;
      prodMap.set(item.productId, prev);
    }

    const cKey = order.userId || order.customerPhone;
    const cPrev = custMap.get(cKey) || {
      customerKey: cKey,
      name: order.customerName,
      phone: order.customerPhone,
      ordersCount: 0,
      spent: 0,
    };
    cPrev.ordersCount += 1;
    cPrev.spent += order.total;
    custMap.set(cKey, cPrev);
  }

  return {
    cancellationRate,
    topProducts: Array.from(prodMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 5),
    loyalCustomers: Array.from(custMap.values()).sort((a, b) => b.spent - a.spent).slice(0, 5),
  };
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildOrdersCsv(orders: Order[]): string {
  const header = [
    'Mã đơn',
    'Khách hàng',
    'SĐT',
    'Địa chỉ',
    'Số lượng áo',
    'Tạm tính',
    'Giảm giá',
    'Phí ship',
    'Tổng tiền',
    'Mã voucher',
    'Thanh toán',
    'Trạng thái TT',
    'Trạng thái đơn',
  ].map(escapeCsvCell).join(',');

  const rows = orders.map((o) =>
    [
      o.orderCode,
      o.customerName,
      o.customerPhone,
      o.shippingAddress,
      o.items.reduce((s, i) => s + i.quantity, 0),
      o.subtotal,
      o.discount,
      o.shippingFee,
      o.total,
      o.voucherCode,
      o.paymentMethod.toUpperCase(),
      o.paymentStatus,
      ORDER_STATUS_LABELS[o.status],
    ].map(escapeCsvCell).join(','),
  );

  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}


