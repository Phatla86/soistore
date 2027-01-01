import type { CartItem, LoyaltyTier, Order, OrderStatus, PaymentMethod, PaymentStatus, Product, Review, Voucher } from '../types';
import type { AppLanguage } from './localeDetection';
export type { LoyaltyTier } from '../types';

export const FREESHIP_THRESHOLD_VND = 499000;
export const FREE_SHIPPING_THRESHOLD = FREESHIP_THRESHOLD_VND;
export const STANDARD_SHIPPING_FEE = 30000;
export const GIFT_WRAP_FEE = 25000;

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao hàng',
  delivered: 'Đã giao thành công',
  cancelled: 'Đã hủy',
};

export const ORDER_STATUS_LABELS_EN: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipping: 'Shipping',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function formatOrderStatusLabel(status: OrderStatus, lang: AppLanguage = 'vi'): string {
  return lang === 'en' ? ORDER_STATUS_LABELS_EN[status] || status : ORDER_STATUS_LABELS[status] || status;
}

export const CUSTOMER_CANCEL_LOCKED_NOTE =
  'Đơn đã xác nhận — cần hỗ trợ đổi/hủy vui lòng liên hệ shop.';

export function canCustomerCancelOrder(status: string | undefined | null): boolean {
  return String(status || '').trim().toLowerCase() === 'pending';
}

export function shouldShowOrderConfirmedLockNote(status: string | undefined | null): boolean {
  const normalized = String(status || '').trim().toLowerCase();
  return normalized !== '' && normalized !== 'pending' && normalized !== 'cancelled';
}

export const CATEGORY_LABELS = {
  all: 'Tất cả',
  men: 'Nam',
  women: 'Nữ',
  unisex: 'Unisex',
} as const;

export const CATEGORY_LABELS_EN = {
  all: 'All',
  men: 'Men',
  women: 'Women',
  unisex: 'Unisex',
} as const;

export function formatCategoryLabel(category: keyof typeof CATEGORY_LABELS, lang: AppLanguage = 'vi'): string {
  return lang === 'en' ? CATEGORY_LABELS_EN[category] || category : CATEGORY_LABELS[category] || category;
}

export function formatVND(amount: number, lang: AppLanguage = 'vi'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  if (lang === 'en') {
    return `${safe.toLocaleString('en-US')} VND`;
  }
  return `${safe.toLocaleString('vi-VN')}₫`;
}

export const formatCurrency = formatVND;

const COLOR_LABEL_EN_MAP: Record<string, string> = {
  'mặc định': 'Default',
  'mac dinh': 'Default',
  'đen': 'Black',
  'đen tuyền': 'Jet Black',
  'đen khói': 'Charcoal Black',
  'đen wash': 'Washed Black',
  'trắng': 'White',
  'trắng kem': 'Cream White',
  'trắng sữa': 'Off-White',
  'trắng ngà': 'Ivory White',
  'xám': 'Grey',
  'xám tiêu': 'Heather Grey',
  'xám melange': 'Heather Grey',
  'xám khói': 'Slate Grey',
  'xám bạc': 'Silver Grey',
  'xanh navy': 'Navy Blue',
  'xanh đen': 'Dark Navy',
  'xanh rêu': 'Olive Green',
  'xanh dương': 'Cobalt Blue',
  'be': 'Beige',
  'kem': 'Cream',
  'nâu': 'Brown',
  'nâu đất': 'Earth Brown',
  'đỏ đô': 'Burgundy',
  'hồng': 'Pink',
};

export function formatColorLabel(color: string | undefined | null, lang: AppLanguage = 'vi'): string {
  const trimmed = String(color || '').trim();
  if (!trimmed) {
    return lang === 'en' ? 'Default' : 'Mặc định';
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'mặc định' || lower === 'mac dinh') {
    return lang === 'en' ? 'Default' : 'Mặc định';
  }
  if (lang === 'en') {
    return COLOR_LABEL_EN_MAP[lower] || trimmed;
  }
  return trimmed;
}

export function localizeLoyaltyTier(tier: string, lang: AppLanguage = 'vi'): string {
  if (lang !== 'en') return tier;
  const t = tier.trim().toLowerCase();
  if (t === 'kim cương' || t === 'diamond') return 'Diamond';
  if (t === 'vàng' || t === 'gold') return 'Gold';
  if (t === 'bạc' || t === 'silver') return 'Silver';
  if (t === 'thành viên' || t === 'member') return 'Member';
  return tier;
}

export function localizeComboLabel(label: string | undefined | null, lang: AppLanguage = 'vi'): string {
  const raw = String(label || '').trim();
  if (!raw || lang !== 'en') return raw;
  return raw
    .replace(/Combo\s+2\+?\s*áo\s*\((-\d+%)\)/gi, '2-Tee Combo ($1)')
    .replace(/Combo\s+3\+\s*áo\s*\((-\d+%)\)/gi, '3+ Tee Combo ($1)')
    .replace(/Combo\s+từ\s+3\s*áo\s*\((-\d+%)\)/gi, '3+ Tee Combo ($1)')
    .replace(/Combo\s+3\s*áo\s*\((-\d+%)\)/gi, '3-Tee Combo ($1)')
    .replace(/Giá sỉ\s+(\d+\+)\s*áo\s*\((-\d+%)\)/gi, 'Wholesale $1 Tees ($2)')
    .replace(/Ưu đãi hạng\s+(.+)$/i, (_m, tier: string) => `${localizeLoyaltyTier(tier, 'en')} Member Perk`)
    .replace(/\bFreeship\b/g, 'Free Shipping');
}

export function formatComboTierLabel(
  combo: { label?: string | null; isWholesale: boolean; totalQty: number; discountPct: number },
  lang: AppLanguage = 'vi',
): string {
  if (combo.discountPct > 0 && !combo.isWholesale) {
    if (combo.totalQty >= 3) {
      return lang === 'en'
        ? `3+ Tee Combo (-${combo.discountPct}%)`
        : `Combo từ 3 áo (-${combo.discountPct}%)`;
    }
    if (combo.totalQty === 2) {
      return lang === 'en'
        ? `2-Tee Combo (-${combo.discountPct}%)`
        : `Combo 2 áo (-${combo.discountPct}%)`;
    }
  }
  return localizeComboLabel(combo.label, lang);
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

export interface ShopPricingConfig {
  shippingFee?: number;
  shippingFeeOverride?: number;
  freeShipThreshold?: number;
  combo2DiscountPct?: number;
  combo3DiscountPct?: number;
  wholesale5DiscountPct?: number;
  wholesale10DiscountPct?: number;
  wholesale20DiscountPct?: number;
  memberTier?: LoyaltyTier;
  memberDiscountPct?: number;
  memberFreeship?: boolean;
  giftWrap?: boolean;
}

export interface VoucherEvalContext {
  userUsageCount?: number;
  cartItems?: Array<{ productId: string; category?: string }>;
}

export function evaluateVoucher(
  voucher: Voucher | null | undefined,
  subtotal: number,
  nowMs: number = Date.now(),
  shippingFeeBase: number = STANDARD_SHIPPING_FEE,
  context?: VoucherEvalContext,
  lang: AppLanguage = 'vi',
): VoucherEvaluation {
  const isEn = lang === 'en';
  if (!voucher) {
    return {
      valid: false,
      reason: isEn ? 'Voucher code not found.' : 'Mã giảm giá không tồn tại.',
      discount: 0,
      shippingDiscount: 0,
    };
  }
  if (!voucher.active) {
    return {
      valid: false,
      reason: isEn ? 'This voucher is currently inactive.' : 'Mã giảm giá hiện đã tạm ngưng.',
      discount: 0,
      shippingDiscount: 0,
    };
  }
  if (voucher.usedCount >= voucher.usageLimit) {
    return {
      valid: false,
      reason: isEn ? 'This voucher has reached its redemption limit.' : 'Mã giảm giá đã hết lượt sử dụng.',
      discount: 0,
      shippingDiscount: 0,
    };
  }
  if (
    voucher.perUserLimit &&
    voucher.perUserLimit > 0 &&
    typeof context?.userUsageCount === 'number' &&
    context.userUsageCount >= voucher.perUserLimit
  ) {
    return {
      valid: false,
      reason: isEn
        ? `Each customer can use code ${voucher.code} up to ${voucher.perUserLimit} time(s).`
        : `Mỗi khách chỉ được dùng mã ${voucher.code} tối đa ${voucher.perUserLimit} lần.`,
      discount: 0,
      shippingDiscount: 0,
    };
  }
  const expiresMs = Date.parse(voucher.expiresAt);
  if (Number.isFinite(expiresMs) && expiresMs < nowMs) {
    return {
      valid: false,
      reason: isEn ? 'This voucher has expired.' : 'Mã giảm giá đã hết hạn.',
      discount: 0,
      shippingDiscount: 0,
    };
  }
  if (context?.cartItems && context.cartItems.length > 0) {
    if (voucher.scopeCategory && voucher.scopeCategory !== 'all') {
      const hasCat = context.cartItems.some((item) => item.category === voucher.scopeCategory);
      if (!hasCat) {
        const catLabel = formatCategoryLabel(voucher.scopeCategory, lang);
        return {
          valid: false,
          reason: isEn
            ? `Code ${voucher.code} applies only to the ${catLabel} category.`
            : `Mã ${voucher.code} chỉ áp dụng cho danh mục ${catLabel}.`,
          discount: 0,
          shippingDiscount: 0,
        };
      }
    }
    if (Array.isArray(voucher.scopeProductIds) && voucher.scopeProductIds.length > 0) {
      const allowedSet = new Set(voucher.scopeProductIds);
      const hasProd = context.cartItems.some((item) => allowedSet.has(item.productId));
      if (!hasProd) {
        return {
          valid: false,
          reason: isEn
            ? `Code ${voucher.code} does not apply to the items in your bag.`
            : `Mã ${voucher.code} không áp dụng cho các sản phẩm đang có trong giỏ.`,
          discount: 0,
          shippingDiscount: 0,
        };
      }
    }
  }
  if (subtotal < voucher.minOrderAmount) {
    return {
      valid: false,
      reason: isEn
        ? `Minimum order of ${formatVND(voucher.minOrderAmount, 'en')} required for code ${voucher.code}.`
        : `Đơn tối thiểu ${formatVND(voucher.minOrderAmount, 'vi')} để áp dụng mã ${voucher.code}.`,
      discount: 0,
      shippingDiscount: 0,
    };
  }

  if (voucher.discountType === 'freeship') {
    const baseShip = Math.max(0, Number.isFinite(shippingFeeBase) ? shippingFeeBase : STANDARD_SHIPPING_FEE);
    const shipSave = Math.min(baseShip, voucher.maxDiscountAmount || baseShip);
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

export interface WholesaleTierInfo {
  minQty: number;
  discountPct: number;
  label: string;
}

export function getWholesaleTiers(pricing?: ShopPricingConfig, lang: AppLanguage = 'vi'): WholesaleTierInfo[] {
  const pct5 = Math.min(60, Math.max(0, pricing?.wholesale5DiscountPct ?? 20));
  const pct10 = Math.min(60, Math.max(0, pricing?.wholesale10DiscountPct ?? 25));
  const pct20 = Math.min(60, Math.max(0, pricing?.wholesale20DiscountPct ?? 30));
  if (lang === 'en') {
    return [
      { minQty: 5, discountPct: pct5, label: `Wholesale 5+ Tees (-${pct5}%)` },
      { minQty: 10, discountPct: pct10, label: `Wholesale 10+ Tees (-${pct10}%)` },
      { minQty: 20, discountPct: pct20, label: `Wholesale 20+ Tees (-${pct20}%)` },
    ];
  }
  return [
    { minQty: 5, discountPct: pct5, label: `Giá sỉ 5+ áo (-${pct5}%)` },
    { minQty: 10, discountPct: pct10, label: `Giá sỉ 10+ áo (-${pct10}%)` },
    { minQty: 20, discountPct: pct20, label: `Giá sỉ 20+ áo (-${pct20}%)` },
  ];
}

export function computeComboDiscount(
  items: Array<{ price: number; quantity: number }>,
  pricing?: ShopPricingConfig,
): {
  discount: number;
  label: string;
  totalQty: number;
  isWholesale: boolean;
  discountPct: number;
  nextTierQty: number | null;
  nextTierPct: number | null;
} {
  const totalQty = items.reduce((s, i) => s + Math.max(0, Math.floor(i.quantity)), 0);
  const subtotal = calculateSubtotal(items);
  const pct2 = Math.min(50, Math.max(0, pricing?.combo2DiscountPct ?? 10));
  const pct3 = Math.min(50, Math.max(0, pricing?.combo3DiscountPct ?? 15));
  const pct5 = Math.min(60, Math.max(0, pricing?.wholesale5DiscountPct ?? 20));
  const pct10 = Math.min(60, Math.max(0, pricing?.wholesale10DiscountPct ?? 25));
  const pct20 = Math.min(60, Math.max(0, pricing?.wholesale20DiscountPct ?? 30));

  const findNextTier = (minQtyExclusive: number, currentPct: number): { qty: number | null; pct: number | null } => {
    const tiers: Array<[number, number]> = [
      [2, pct2],
      [3, pct3],
      [5, pct5],
      [10, pct10],
      [20, pct20],
    ];
    for (const [qty, pct] of tiers) {
      if (qty > minQtyExclusive && pct > currentPct) {
        return { qty, pct };
      }
    }
    return { qty: null, pct: null };
  };

  if (subtotal <= 0 || totalQty <= 0) {
    const next = findNextTier(0, 0);
    return {
      discount: 0,
      label: '',
      totalQty: 0,
      isWholesale: false,
      discountPct: 0,
      nextTierQty: next.qty,
      nextTierPct: next.pct,
    };
  }

  if (totalQty >= 20 && pct20 > 0) {
    return {
      discount: Math.round(subtotal * (pct20 / 100)),
      label: `Giá sỉ 20+ áo (-${pct20}%)`,
      totalQty,
      isWholesale: true,
      discountPct: pct20,
      nextTierQty: null,
      nextTierPct: null,
    };
  }
  if (totalQty >= 10 && pct10 > 0) {
    const next = findNextTier(10, pct10);
    return {
      discount: Math.round(subtotal * (pct10 / 100)),
      label: `Giá sỉ 10+ áo (-${pct10}%)`,
      totalQty,
      isWholesale: true,
      discountPct: pct10,
      nextTierQty: next.qty,
      nextTierPct: next.pct,
    };
  }
  if (totalQty >= 5 && pct5 > 0) {
    const next = findNextTier(5, pct5);
    return {
      discount: Math.round(subtotal * (pct5 / 100)),
      label: `Giá sỉ 5+ áo (-${pct5}%)`,
      totalQty,
      isWholesale: true,
      discountPct: pct5,
      nextTierQty: next.qty,
      nextTierPct: next.pct,
    };
  }
  if (totalQty >= 3 && pct3 > 0) {
    const next = findNextTier(3, pct3);
    return {
      discount: Math.round(subtotal * (pct3 / 100)),
      label: `Combo 3+ áo (-${pct3}%)`,
      totalQty,
      isWholesale: false,
      discountPct: pct3,
      nextTierQty: next.qty,
      nextTierPct: next.pct,
    };
  }
  if (totalQty >= 2 && pct2 > 0) {
    const next = findNextTier(totalQty, pct2);
    return {
      discount: Math.round(subtotal * (pct2 / 100)),
      label: totalQty === 2 ? `Combo 2 áo (-${pct2}%)` : `Combo 2+ áo (-${pct2}%)`,
      totalQty,
      isWholesale: false,
      discountPct: pct2,
      nextTierQty: next.qty,
      nextTierPct: next.pct,
    };
  }
  const next = findNextTier(totalQty, 0);
  return {
    discount: 0,
    label: '',
    totalQty,
    isWholesale: false,
    discountPct: 0,
    nextTierQty: next.qty,
    nextTierPct: next.pct,
  };
}

export interface BestVoucherResult {
  voucher: Voucher | null;
  discount: number;
  shippingDiscount: number;
  totalSavings: number;
}

export function findBestVoucher(
  vouchers: Voucher[],
  subtotal: number,
  nowMs: number = Date.now(),
  effectiveShippingFee: number = STANDARD_SHIPPING_FEE,
): BestVoucherResult {
  if (subtotal <= 0 || !Array.isArray(vouchers) || vouchers.length === 0) {
    return { voucher: null, discount: 0, shippingDiscount: 0, totalSavings: 0 };
  }

  let best: BestVoucherResult = { voucher: null, discount: 0, shippingDiscount: 0, totalSavings: 0 };
  for (const v of vouchers) {
    const ev = evaluateVoucher(v, subtotal, nowMs, effectiveShippingFee);
    if (!ev.valid) continue;
    const totalSavings = ev.discount + ev.shippingDiscount;
    if (totalSavings > best.totalSavings) {
      best = {
        voucher: v,
        discount: ev.discount,
        shippingDiscount: ev.shippingDiscount,
        totalSavings,
      };
    }
  }
  return best;
}

export function calculateOrderTotals(
  items: Array<{ price: number; quantity: number }>,
  voucher: Voucher | null | undefined,
  nowMs: number = Date.now(),
  pricing?: ShopPricingConfig,
): {
  subtotal: number;
  comboDiscount: number;
  wholesaleDiscount: number;
  memberDiscount: number;
  memberTierLabel: string;
  isWholesale: boolean;
  comboLabel: string;
  discount: number;
  shippingFee: number;
  giftFee: number;
  total: number;
  voucherError?: string;
} {
  const subtotal = calculateSubtotal(items);
  if (subtotal <= 0) {
    return {
      subtotal: 0,
      comboDiscount: 0,
      wholesaleDiscount: 0,
      memberDiscount: 0,
      memberTierLabel: '',
      isWholesale: false,
      comboLabel: '',
      discount: 0,
      shippingFee: 0,
      giftFee: 0,
      total: 0,
    };
  }
  const feeCfg = Math.max(
    0,
    pricing?.shippingFeeOverride !== undefined
      ? pricing.shippingFeeOverride
      : pricing?.shippingFee ?? STANDARD_SHIPPING_FEE,
  );
  const freeThreshold = Math.max(0, pricing?.freeShipThreshold ?? FREE_SHIPPING_THRESHOLD);
  const giftFee = pricing?.giftWrap ? GIFT_WRAP_FEE : 0;
  const tier = computeComboDiscount(items, pricing);
  const comboDiscount = tier.isWholesale ? 0 : tier.discount;
  const wholesaleDiscount = tier.isWholesale ? tier.discount : 0;
  const totalTierDiscount = comboDiscount + wholesaleDiscount;
  const memberPct = Math.min(20, Math.max(0, pricing?.memberDiscountPct ?? 0));
  const afterComboSubtotal = Math.max(0, subtotal - totalTierDiscount);
  const memberDiscount = memberPct > 0 ? Math.round(afterComboSubtotal * (memberPct / 100)) : 0;
  const memberTierLabel = pricing?.memberTier ? `Ưu đãi hạng ${pricing.memberTier}` : '';
  const hasTierFreeship = Boolean(pricing?.memberFreeship);
  const baseShipping = hasTierFreeship || (freeThreshold > 0 && subtotal >= freeThreshold) ? 0 : feeCfg;
  if (!voucher) {
    return {
      subtotal,
      comboDiscount,
      wholesaleDiscount,
      memberDiscount,
      memberTierLabel,
      isWholesale: tier.isWholesale,
      comboLabel: tier.label,
      discount: 0,
      shippingFee: baseShipping,
      giftFee,
      total: Math.max(0, subtotal - totalTierDiscount - memberDiscount + baseShipping + giftFee),
    };
  }
  const evaluation = evaluateVoucher(voucher, subtotal, nowMs, baseShipping);
  if (!evaluation.valid) {
    return {
      subtotal,
      comboDiscount,
      wholesaleDiscount,
      memberDiscount,
      memberTierLabel,
      isWholesale: tier.isWholesale,
      comboLabel: tier.label,
      discount: 0,
      shippingFee: baseShipping,
      giftFee,
      total: Math.max(0, subtotal - totalTierDiscount - memberDiscount + baseShipping + giftFee),
      voucherError: evaluation.reason,
    };
  }
  const shippingFee = Math.max(0, baseShipping - evaluation.shippingDiscount);
  const total = Math.max(0, subtotal - totalTierDiscount - memberDiscount - evaluation.discount + shippingFee + giftFee);
  return {
    subtotal,
    comboDiscount,
    wholesaleDiscount,
    memberDiscount,
    memberTierLabel,
    isWholesale: tier.isWholesale,
    comboLabel: tier.label,
    discount: evaluation.discount,
    shippingFee,
    giftFee,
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

export function validateCheckoutForm(
  input: CheckoutFormInput,
  lang: AppLanguage = 'vi',
): CheckoutValidationErrors {
  const isEn = lang === 'en';
  const errors: CheckoutValidationErrors = {};
  const name = input.customerName.trim();
  const phone = input.customerPhone.replace(/\s+/g, '');
  const address = input.shippingAddress.trim();

  if (name.length < 2) {
    errors.customerName = isEn
      ? 'Please enter recipient full name (at least 2 characters).'
      : 'Vui lòng nhập họ tên người nhận (tối thiểu 2 ký tự).';
  }
  if (!/^(0|\+84)[0-9]{8,10}$/.test(phone)) {
    errors.customerPhone = isEn
      ? 'Invalid phone number (e.g. 0912345678).'
      : 'Số điện thoại không hợp lệ (VD: 0912345678).';
  }
  if (address.length < 8) {
    errors.shippingAddress = isEn
      ? 'Please enter your complete shipping address.'
      : 'Vui lòng nhập địa chỉ giao hàng đầy đủ.';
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
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return raw;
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

export interface MembershipTierBenefits {
  tier: LoyaltyTier;
  minSpent: number;
  discountPct: number;
  freeShipAlways: boolean;
  freeShipMinOrder: number | null;
  birthdayGiftAmount: number;
  birthdayMinOrder: number;
  perks: string[];
}

export const MEMBERSHIP_TIER_PERKS: Record<LoyaltyTier, MembershipTierBenefits> = {
  'Thành viên': {
    tier: 'Thành viên',
    minSpent: 0,
    discountPct: 0,
    freeShipAlways: false,
    freeShipMinOrder: null,
    birthdayGiftAmount: 20000,
    birthdayMinOrder: 199000,
    perks: ['Tích điểm 10.000₫ = 1 điểm', 'Quà sinh nhật 20.000₫ tháng sinh'],
  },
  'Bạc': {
    tier: 'Bạc',
    minSpent: 700000,
    discountPct: 3,
    freeShipAlways: false,
    freeShipMinOrder: 199000,
    birthdayGiftAmount: 40000,
    birthdayMinOrder: 199000,
    perks: ['Giảm thêm 3% mọi đơn', 'Freeship đơn từ 199.000₫', 'Quà sinh nhật 40.000₫'],
  },
  'Vàng': {
    tier: 'Vàng',
    minSpent: 2000000,
    discountPct: 5,
    freeShipAlways: true,
    freeShipMinOrder: 0,
    birthdayGiftAmount: 70000,
    birthdayMinOrder: 299000,
    perks: ['Giảm thêm 5% mọi đơn', 'Freeship cố định mọi đơn 0₫', 'Quà sinh nhật 70.000₫'],
  },
  'Kim cương': {
    tier: 'Kim cương',
    minSpent: 5000000,
    discountPct: 8,
    freeShipAlways: true,
    freeShipMinOrder: 0,
    birthdayGiftAmount: 120000,
    birthdayMinOrder: 399000,
    perks: ['Giảm thêm 8% mọi đơn', 'Freeship cố định mọi đơn 0₫', 'Quà sinh nhật 120.000₫ & ưu tiên soạn hàng'],
  },
};

export function getTierBenefits(tier: LoyaltyTier, subtotal = 0): MembershipTierBenefits & { qualifiesForFreeship: boolean } {
  const cfg = MEMBERSHIP_TIER_PERKS[tier] || MEMBERSHIP_TIER_PERKS['Thành viên'];
  const qualifiesForFreeship =
    cfg.freeShipAlways || (cfg.freeShipMinOrder !== null && subtotal >= cfg.freeShipMinOrder);
  return { ...cfg, qualifiesForFreeship };
}

export function isBirthdayWindow(birthDateRaw: string | undefined, now: Date = new Date()): boolean {
  const clean = (birthDateRaw || '').trim();
  if (!clean) return false;
  let month = 0;
  const isoMatch = /^\d{4}-(\d{2})-\d{2}$/.exec(clean);
  if (isoMatch) {
    month = Number(isoMatch[1]);
  } else {
    const shortMatch = /^(\d{2})[-/](\d{2})$/.exec(clean);
    if (shortMatch) {
      const a = Number(shortMatch[1]);
      const b = Number(shortMatch[2]);
      month = b <= 12 && a > 12 ? b : a <= 12 ? a : b;
    }
  }
  if (!Number.isFinite(month) || month < 1 || month > 12) return false;
  return month === now.getMonth() + 1;
}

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

export interface AdminPermissionOption {
  id: string;
  label: string;
  labelEn: string;
  group: 'Bán hàng' | 'Kho & Sản phẩm' | 'Nội dung & Đánh giá' | 'Nhân sự & Hệ thống';
  groupEn: 'Sales' | 'Inventory & Products' | 'Content & Reviews' | 'HR & System';
}

export const ADMIN_PERMISSION_SECTIONS: AdminPermissionOption[] = [
  { id: 'analytics', label: 'Tổng quan & Lãi lỗ', labelEn: 'Overview & P&L', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'orders', label: 'Quản lý đơn hàng', labelEn: 'Order Management', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'pos', label: 'Bán tại quầy (POS)', labelEn: 'Point of Sale (POS)', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'returns', label: 'Đổi size / Trả hàng', labelEn: 'Exchanges & Returns', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'uniforms', label: 'Đặt đồng phục & Sỉ', labelEn: 'Uniforms & Wholesale', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'vouchers', label: 'Voucher & Flash Sale', labelEn: 'Vouchers & Flash Sales', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'gift_cards', label: 'Thẻ quà tặng', labelEn: 'Gift Cards', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'kol', label: 'Quản lý KOL / CTV', labelEn: 'KOL & Affiliates', group: 'Bán hàng', groupEn: 'Sales' },
  { id: 'products', label: 'Sản phẩm & Kho', labelEn: 'Products & Inventory', group: 'Kho & Sản phẩm', groupEn: 'Inventory & Products' },
  { id: 'homepage', label: 'Nội dung trang chủ', labelEn: 'Homepage CMS', group: 'Nội dung & Đánh giá', groupEn: 'Content & Reviews' },
  { id: 'articles', label: 'Bài viết & Tạp chí', labelEn: 'Articles & Journal', group: 'Nội dung & Đánh giá', groupEn: 'Content & Reviews' },
  { id: 'reviews', label: 'Đánh giá sản phẩm', labelEn: 'Product Reviews', group: 'Nội dung & Đánh giá', groupEn: 'Content & Reviews' },
  { id: 'crm', label: 'Khách hàng (CRM)', labelEn: 'Customers (CRM)', group: 'Nội dung & Đánh giá', groupEn: 'Content & Reviews' },
  { id: 'notifications', label: 'Nhắc hàng & ZNS/Email', labelEn: 'Restock & ZNS/Email', group: 'Nội dung & Đánh giá', groupEn: 'Content & Reviews' },
  { id: 'support', label: 'Hội thoại & Tin nhắn nhanh', labelEn: 'Support & Quick Replies', group: 'Nội dung & Đánh giá', groupEn: 'Content & Reviews' },
  { id: 'checklist', label: 'Checklist vận hành', labelEn: 'Operations Checklist', group: 'Nhân sự & Hệ thống', groupEn: 'HR & System' },
  { id: 'hr', label: 'Nhân sự, Lương & Phân quyền', labelEn: 'HR, Payroll & Permissions', group: 'Nhân sự & Hệ thống', groupEn: 'HR & System' },
  { id: 'extensions', label: 'Tiện ích & Workspace', labelEn: 'Extensions & Workspace', group: 'Nhân sự & Hệ thống', groupEn: 'HR & System' },
  { id: 'audit', label: 'Nhật ký quản trị', labelEn: 'Admin Audit Log', group: 'Nhân sự & Hệ thống', groupEn: 'HR & System' },
  { id: 'shop', label: 'Cài đặt shop', labelEn: 'Shop Settings', group: 'Nhân sự & Hệ thống', groupEn: 'HR & System' },
];

export const VALID_PERMISSION_SECTION_IDS = new Set(ADMIN_PERMISSION_SECTIONS.map((s) => s.id));

export const DEFAULT_STAFF_SECTIONS = [
  'orders',
  'pos',
  'returns',
  'crm',
  'uniforms',
  'notifications',
  'support',
  'checklist',
  'hr',
];

export const DEFAULT_MANAGER_SECTIONS = ADMIN_PERMISSION_SECTIONS.map((s) => s.id).filter(
  (id) => id !== 'audit' && id !== 'shop' && id !== 'extensions' && id !== 'homepage',
);

export const ROLE_PERMISSION_PRESETS: Record<
  'cashier' | 'packer' | 'support' | 'manager',
  { label: string; labelEn: string; roleTitle: 'staff' | 'manager'; sections: string[] }
> = {
  cashier: {
    label: 'Thu ngân / Bán hàng',
    labelEn: 'Cashier / Sales',
    roleTitle: 'staff',
    sections: ['orders', 'pos', 'returns', 'vouchers', 'gift_cards', 'crm', 'checklist', 'hr'],
  },
  packer: {
    label: 'Kho / Đóng gói',
    labelEn: 'Warehouse / Packing',
    roleTitle: 'staff',
    sections: ['orders', 'products', 'returns', 'uniforms', 'checklist', 'hr'],
  },
  support: {
    label: 'CSKH / Chăm sóc khách',
    labelEn: 'Customer Support',
    roleTitle: 'staff',
    sections: ['orders', 'returns', 'crm', 'notifications', 'reviews', 'support', 'checklist', 'hr'],
  },
  manager: {
    label: 'Quản lý vận hành',
    labelEn: 'Operations Manager',
    roleTitle: 'manager',
    sections: DEFAULT_MANAGER_SECTIONS,
  },
};

export function normalizeAllowedSections(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    // Map legacy consolidated section aliases cleanly
    if (clean === 'inventory') unique.add('products');
    else if (clean === 'quick_replies') unique.add('support');
    else if (clean === 'kpi' || clean === 'roles') unique.add('hr');
    else if (clean === 'suite100') unique.add('extensions');
    else if (VALID_PERMISSION_SECTION_IDS.has(clean)) unique.add(clean);
  }
  return Array.from(unique);
}

export function canAccessAdminSection(
  roleTitle: 'owner' | 'manager' | 'staff',
  isBootstrapAdmin: boolean,
  section: string,
  customAllowedSections?: string[] | null,
): boolean {
  if (isBootstrapAdmin || roleTitle === 'owner') return true;

  // Normalize consolidated legacy section IDs
  const normalizedSection =
    section === 'inventory'
      ? 'products'
      : section === 'quick_replies'
        ? 'support'
        : section === 'kpi'
          ? 'hr'
          : section === 'suite100'
            ? 'extensions'
            : section;

  if (normalizedSection === 'approvals') {
    return isBootstrapAdmin || roleTitle === 'manager';
  }
  if (normalizedSection === 'homepage') {
    return false;
  }

  // When explicit custom permissions are assigned on the employee profile, enforce them strictly
  if (Array.isArray(customAllowedSections) && customAllowedSections.length > 0) {
    const allowedSet = new Set(normalizeAllowedSections(customAllowedSections) || []);
    // Always keep employee self-service HR accessible so staff can clock in, view shifts/payslips
    if (normalizedSection === 'hr') return true;
    // Keep audit/shop/roles owner-only unless explicitly allowed for manager
    if (normalizedSection === 'roles') return false;
    return allowedSet.has(normalizedSection);
  }

  if (roleTitle === 'manager') {
    // Manager cannot access roles, audit log, edit shop info, homepage CMS, or feature extension tabs
    return (
      normalizedSection !== 'roles' &&
      normalizedSection !== 'audit' &&
      normalizedSection !== 'shop' &&
      normalizedSection !== 'homepage' &&
      normalizedSection !== 'extensions'
    );
  }
  // Default staff permissions
  return (
    normalizedSection === 'orders' ||
    normalizedSection === 'pos' ||
    normalizedSection === 'returns' ||
    normalizedSection === 'crm' ||
    normalizedSection === 'uniforms' ||
    normalizedSection === 'notifications' ||
    normalizedSection === 'support' ||
    normalizedSection === 'checklist' ||
    normalizedSection === 'hr'
  );
}

/**
 * Returns the exact ordered list of AdminPermissionOption section IDs accessible to a user.
 * Shared single source of truth for /staff, /admin, and automated tests.
 */
export function getAllowedAdminSectionIds(
  roleTitle: 'owner' | 'manager' | 'staff',
  isBootstrapAdmin: boolean,
  customAllowedSections?: string[] | null,
): string[] {
  return ADMIN_PERMISSION_SECTIONS.map((s) => s.id).filter((id) =>
    canAccessAdminSection(roleTitle, isBootstrapAdmin, id, customAllowedSections),
  );
}

export interface OrderRestockUpdate {
  productId: string;
  productName: string;
  sku: string;
  addedQty: number;
  newStock: number;
  nextVariantStock?: Record<string, number>;
}

/**
 * Computes stock restoration deltas when a previously deducted order fails delivery or is cancelled.
 * Strictly returns [] if inventory was never deducted (`!order.inventoryApplied`) to prevent phantom stock.
 */
export function computeOrderRestockUpdates(
  order: Pick<Order, 'items' | 'inventoryApplied'> | null | undefined,
  products: Product[],
): OrderRestockUpdate[] {
  if (!order || !order.inventoryApplied || !Array.isArray(order.items) || order.items.length === 0) {
    return [];
  }
  const deltasByProduct = new Map<string, { totalQty: number; variantDeltas: Record<string, number> }>();
  for (const item of order.items) {
    const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
    if (!item.productId || qty <= 0) continue;
    const entry = deltasByProduct.get(item.productId) || { totalQty: 0, variantDeltas: {} };
    entry.totalQty += qty;
    const vk = variantStockKey(item.color || '', item.size || '');
    entry.variantDeltas[vk] = (entry.variantDeltas[vk] || 0) + qty;
    deltasByProduct.set(item.productId, entry);
  }
  const updates: OrderRestockUpdate[] = [];
  for (const [productId, delta] of deltasByProduct.entries()) {
    if (delta.totalQty <= 0) continue;
    const prod = products.find((p) => p.id === productId);
    if (!prod) continue;
    const newStock = Math.max(0, Math.floor((Number(prod.stock) || 0) + delta.totalQty));
    let nextVariantStock: Record<string, number> | undefined;
    if (prod.variantStock && typeof prod.variantStock === 'object' && Object.keys(prod.variantStock).length > 0) {
      nextVariantStock = { ...prod.variantStock };
      for (const [vk, qty] of Object.entries(delta.variantDeltas)) {
        if (vk in nextVariantStock) {
          nextVariantStock[vk] = Math.max(0, Math.floor((Number(nextVariantStock[vk]) || 0) + qty));
        }
      }
    }
    updates.push({
      productId: prod.id,
      productName: prod.name,
      sku: prod.sku,
      addedQty: delta.totalQty,
      newStock,
      ...(nextVariantStock ? { nextVariantStock } : {}),
    });
  }
  return updates;
}

export interface OrderInventoryDelta {
  productId: string;
  productName: string;
  sku: string;
  /** Negative when deducting on sale/confirmation, positive when restoring on cancellation/failure */
  delta: number;
  qtyAbs: number;
  newStock: number;
  nextVariantStock?: Record<string, number>;
}

export interface OrderInventoryTransition {
  action: 'deduct' | 'restore' | 'none';
  nextInventoryApplied: boolean;
  totalUnits: number;
  updates: OrderInventoryDelta[];
}

/**
 * Computes exact inventory mutation for any order status / payment status transition.
 * Guarantees idempotency:
 * - Deducts exactly once when order becomes confirmed / shipping / delivered / paid (unless cancelled).
 * - Restores exactly once when a previously deducted order becomes cancelled.
 * - Never creates phantom stock or double-deducts.
 */
export function computeOrderInventoryTransition(
  order: Pick<Order, 'items' | 'inventoryApplied'> | null | undefined,
  nextStatus: OrderStatus,
  nextPaymentStatus: PaymentStatus,
  products: Product[],
): OrderInventoryTransition {
  const alreadyApplied = Boolean(order?.inventoryApplied);
  if (!order || !Array.isArray(order.items) || order.items.length === 0) {
    return { action: 'none', nextInventoryApplied: alreadyApplied, totalUnits: 0, updates: [] };
  }

  const isDeductTarget =
    nextStatus === 'confirmed' ||
    nextStatus === 'shipping' ||
    nextStatus === 'delivered' ||
    (nextPaymentStatus === 'paid' && nextStatus !== 'cancelled');
  const isRestoreTarget = nextStatus === 'cancelled';

  if (isRestoreTarget && alreadyApplied) {
    const restock = computeOrderRestockUpdates(order, products);
    const totalUnits = restock.reduce((sum, u) => sum + u.addedQty, 0);
    return {
      action: 'restore',
      nextInventoryApplied: false,
      totalUnits,
      updates: restock.map((u) => ({
        productId: u.productId,
        productName: u.productName,
        sku: u.sku,
        delta: u.addedQty,
        qtyAbs: u.addedQty,
        newStock: u.newStock,
        ...(u.nextVariantStock ? { nextVariantStock: u.nextVariantStock } : {}),
      })),
    };
  }

  if (isDeductTarget && !alreadyApplied) {
    const deltasByProduct = new Map<string, { totalQty: number; variantDeltas: Record<string, number> }>();
    for (const item of order.items) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (!item.productId || qty <= 0) continue;
      const entry = deltasByProduct.get(item.productId) || { totalQty: 0, variantDeltas: {} };
      entry.totalQty += qty;
      const vk = variantStockKey(item.color || '', item.size || '');
      entry.variantDeltas[vk] = (entry.variantDeltas[vk] || 0) + qty;
      deltasByProduct.set(item.productId, entry);
    }

    const updates: OrderInventoryDelta[] = [];
    let totalUnits = 0;
    for (const [productId, delta] of deltasByProduct.entries()) {
      if (delta.totalQty <= 0) continue;
      const prod = products.find((p) => p.id === productId);
      if (!prod) continue;
      const newStock = Math.max(0, Math.floor((Number(prod.stock) || 0) - delta.totalQty));
      let nextVariantStock: Record<string, number> | undefined;
      if (prod.variantStock && typeof prod.variantStock === 'object' && Object.keys(prod.variantStock).length > 0) {
        nextVariantStock = { ...prod.variantStock };
        for (const [vk, qty] of Object.entries(delta.variantDeltas)) {
          if (vk in nextVariantStock) {
            nextVariantStock[vk] = Math.max(0, Math.floor((Number(nextVariantStock[vk]) || 0) - qty));
          }
        }
      }
      totalUnits += delta.totalQty;
      updates.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        delta: -delta.totalQty,
        qtyAbs: delta.totalQty,
        newStock,
        ...(nextVariantStock ? { nextVariantStock } : {}),
      });
    }

    return {
      action: 'deduct',
      nextInventoryApplied: true,
      totalUnits,
      updates,
    };
  }

  return { action: 'none', nextInventoryApplied: alreadyApplied, totalUnits: 0, updates: [] };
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

export interface ProductProfitBreakdown {
  productId: string;
  name: string;
  soldQty: number;
  grossRevenue: number;
  cogs: number;
  grossProfit: number;
  marginPct: number;
  unitCostPrice: number;
  missingCost: boolean;
}

export interface ProfitAnalytics {
  grossMerchandiseValue: number;
  totalDiscounts: number;
  netProductRevenue: number;
  totalCogs: number;
  totalShippingCollected: number;
  freeShipSubsidyCost: number;
  netProfit: number;
  profitMarginPct: number;
  ordersWithCostCoveragePct: number;
  productProfits: ProductProfitBreakdown[];
}

export function computeProfitAnalytics(
  orders: Order[],
  products: Product[],
  defaultCarrierCostForFreeShip = 0,
): ProfitAnalytics {
  const productMap = new Map<string, Product>();
  for (const p of products) {
    productMap.set(p.id, p);
  }

  let grossMerchandiseValue = 0;
  let totalDiscounts = 0;
  let totalCogs = 0;
  let totalShippingCollected = 0;
  let freeShipSubsidyCost = 0;
  let validOrdersCount = 0;
  let ordersWithCostCount = 0;

  const prodStats = new Map<
    string,
    {
      productId: string;
      name: string;
      soldQty: number;
      grossRevenue: number;
      cogs: number;
      unitCostPrice: number;
      missingCost: boolean;
    }
  >();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    validOrdersCount += 1;

    const orderDiscounts =
      (order.discount || 0) + (order.comboDiscount || 0) + (order.wholesaleDiscount || 0);
    grossMerchandiseValue += order.subtotal;
    totalDiscounts += orderDiscounts;
    totalShippingCollected += order.shippingFee || 0;
    if ((order.shippingFee || 0) === 0 && defaultCarrierCostForFreeShip > 0) {
      freeShipSubsidyCost += defaultCarrierCostForFreeShip;
    }

    let orderHasAnyCost = false;
    for (const item of order.items) {
      const prod = productMap.get(item.productId);
      const unitCost = Math.max(
        0,
        Math.round(
          typeof item.costPrice === 'number' && item.costPrice > 0
            ? item.costPrice
            : typeof prod?.costPrice === 'number' && prod.costPrice > 0
              ? prod.costPrice
              : 0,
        ),
      );
      if (unitCost > 0) orderHasAnyCost = true;
      const itemCogs = unitCost * Math.max(0, item.quantity);
      const itemGross = item.price * Math.max(0, item.quantity);
      totalCogs += itemCogs;

      const prev = prodStats.get(item.productId) || {
        productId: item.productId,
        name: item.name,
        soldQty: 0,
        grossRevenue: 0,
        cogs: 0,
        unitCostPrice: unitCost,
        missingCost: unitCost === 0,
      };
      prev.soldQty += Math.max(0, item.quantity);
      prev.grossRevenue += itemGross;
      prev.cogs += itemCogs;
      if (unitCost > 0) {
        prev.unitCostPrice = unitCost;
        prev.missingCost = false;
      }
      prodStats.set(item.productId, prev);
    }
    if (orderHasAnyCost) ordersWithCostCount += 1;
  }

  const netProductRevenue = Math.max(0, grossMerchandiseValue - totalDiscounts);
  const netProfit = netProductRevenue - totalCogs - freeShipSubsidyCost;
  const profitMarginPct =
    netProductRevenue > 0 ? Number(((netProfit / netProductRevenue) * 100).toFixed(1)) : 0;

  const productProfits: ProductProfitBreakdown[] = Array.from(prodStats.values())
    .map((entry) => {
      const grossProfit = entry.grossRevenue - entry.cogs;
      const marginPct =
        entry.grossRevenue > 0 ? Number(((grossProfit / entry.grossRevenue) * 100).toFixed(1)) : 0;
      return {
        ...entry,
        grossProfit,
        marginPct,
      };
    })
    .sort((a, b) => b.grossProfit - a.grossProfit);

  return {
    grossMerchandiseValue,
    totalDiscounts,
    netProductRevenue,
    totalCogs,
    totalShippingCollected,
    freeShipSubsidyCost,
    netProfit,
    profitMarginPct,
    ordersWithCostCoveragePct:
      validOrdersCount > 0 ? Math.round((ordersWithCostCount / validOrdersCount) * 100) : 0,
    productProfits,
  };
}

export function recommendCartCrossSell(
  cart: CartItem[],
  products: Product[],
  recentlyViewedIds: string[] = [],
  limit = 3,
): {
  crossSell: Product[];
  recentlyViewed: Product[];
} {
  const inCartProductIds = new Set(cart.map((c) => c.productId));
  const activeProducts = products.filter((p) => p.active !== false && p.stock > 0);

  const notInCart = activeProducts.filter((p) => !inCartProductIds.has(p.id));
  const pool = notInCart.length > 0 ? notInCart : activeProducts;

  const crossSell = [...pool]
    .sort((a, b) => Number(b.featured) - Number(a.featured) || b.ratingAvg - a.ratingAvg || a.price - b.price)
    .slice(0, limit);

  const recentlyViewed = recentlyViewedIds
    .map((id) => activeProducts.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p))
    .slice(0, 4);

  return { crossSell, recentlyViewed };
}

export function buildOrdersCsv(orders: Order[], products: Product[] = []): string {
  const productMap = new Map<string, Product>();
  for (const p of products) productMap.set(p.id, p);

  const header = [
    'Mã đơn',
    'Khách hàng',
    'SĐT',
    'Địa chỉ',
    'Số lượng áo',
    'Tạm tính',
    'Giảm combo/sỉ',
    'Giảm voucher',
    'Phí ship',
    'Tổng tiền',
    'Giá vốn (COGS)',
    'Lãi gộp ước tính',
    'Mã voucher',
    'Thanh toán',
    'Trạng thái TT',
    'Trạng thái đơn',
  ].map(escapeCsvCell).join(',');

  const rows = orders.map((o) => {
    const tierDisc = (o.comboDiscount || 0) + (o.wholesaleDiscount || 0);
    const cogs = o.items.reduce((sum, item) => {
      const unitCost =
        typeof item.costPrice === 'number' && item.costPrice > 0
          ? item.costPrice
          : productMap.get(item.productId)?.costPrice || 0;
      return sum + unitCost * item.quantity;
    }, 0);
    const estProfit = o.status === 'cancelled' ? 0 : Math.max(0, o.subtotal - tierDisc - o.discount) - cogs;
    return [
      o.orderCode,
      o.customerName,
      o.customerPhone,
      o.shippingAddress,
      o.items.reduce((s, i) => s + i.quantity, 0),
      o.subtotal,
      tierDisc,
      o.discount,
      o.shippingFee,
      o.total,
      cogs,
      estProfit,
      o.voucherCode,
      formatPaymentMethodLabel(o.paymentMethod),
      o.paymentStatus,
      ORDER_STATUS_LABELS[o.status],
    ].map(escapeCsvCell).join(',');
  });

  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

export function normalizePhoneForLookup(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('84') && digits.length >= 10) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function findOrdersForLookup(
  orders: Order[],
  criteria: { orderCode?: string; phone?: string },
): Order[] {
  const codeNorm = (criteria.orderCode || '').trim().toUpperCase();
  const phoneNorm = normalizePhoneForLookup(criteria.phone || '');
  if (!codeNorm && !phoneNorm) return [];

  return orders
    .filter((order) => {
      const orderCodeUpper = order.orderCode.trim().toUpperCase();
      const orderPhoneNorm = normalizePhoneForLookup(order.customerPhone);
      const matchesCode =
        !codeNorm ||
        orderCodeUpper === codeNorm ||
        (codeNorm.length >= 4 && orderCodeUpper.endsWith(codeNorm));
      const matchesPhone = !phoneNorm || orderPhoneNorm === phoneNorm;
      return matchesCode && matchesPhone;
    })
    .sort((a, b) => getOrderTimestampMs(b) - getOrderTimestampMs(a));
}

export function maskCustomerName(rawName: string): string {
  const parts = rawName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Khách hàng';
  return parts
    .map((part, idx) => {
      if (idx === parts.length - 1 && parts.length > 1) return part;
      const first = part.slice(0, 1);
      return `${first}${'*'.repeat(Math.min(3, Math.max(1, part.length - 1)))}`;
    })
    .join(' ')
    .slice(0, 60);
}

export function maskPhoneTail(rawPhone: string): string {
  const norm = normalizePhoneForLookup(rawPhone);
  if (!norm) return '***';
  if (norm.length <= 4) return `***${norm}`;
  return `***${norm.slice(-4)}`;
}

export function summarizeOrderItems(items: Array<{ name: string; size: string; quantity: number }>): string {
  const summary = items
    .map((i) => `${i.name} (${i.size}×${i.quantity})`)
    .join(', ');
  return summary.slice(0, 400);
}

export async function computePhoneLookupHash(rawPhone: string): Promise<string> {
  const norm = normalizePhoneForLookup(rawPhone);
  if (!norm || norm.length < 8) return '';
  const data = new TextEncoder().encode(`SOI_LOOKUP_V1:${norm}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getOrderTimestampValue(order: Order): number {
  return getOrderTimestampMs(order);
}

export function formatPaymentMethodLabel(method: PaymentMethod, lang: AppLanguage = 'vi'): string {
  const isEn = lang === 'en';
  switch (method) {
    case 'vietqr':
      return isEn ? 'VietQR (Bank 1)' : 'VietQR (TK 1)';
    case 'bank2':
      return isEn ? 'Bank Transfer (Bank 2)' : 'Chuyển khoản (TK 2)';
    case 'card':
      return isEn ? 'Online Card' : 'Thẻ Online';
    case 'cod':
    default:
      return 'COD';
  }
}

