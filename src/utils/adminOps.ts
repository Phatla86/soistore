import type {
  AdminExpense,
  AdminExpenseCategory,
  Order,
  OrderInternalMeta,
  OrderStatus,
  Product,
  SizeOption,
} from '../types';
import { getVariantStock, variantStockKey } from './commerce';

export const EXPENSE_CATEGORY_LABELS: Record<AdminExpenseCategory, string> = {
  ads_facebook: 'Quảng cáo Facebook',
  ads_tiktok: 'Quảng cáo TikTok',
  ads_google: 'Quảng cáo Google',
  packaging: 'Bao bì / Hộp quà',
  shipping_subsidy: 'Hỗ trợ phí ship',
  other: 'Chi phí khác',
};

export const EXPENSE_CATEGORY_LABELS_EN: Record<AdminExpenseCategory, string> = {
  ads_facebook: 'Facebook Ads',
  ads_tiktok: 'TikTok Ads',
  ads_google: 'Google Ads',
  packaging: 'Packaging / Gift Box',
  shipping_subsidy: 'Shipping Subsidy',
  other: 'Other Expenses',
};

export function getExpenseCategoryLabel(
  category: AdminExpenseCategory,
  language: 'vi' | 'en' = 'vi',
): string {
  return language === 'en' ? EXPENSE_CATEGORY_LABELS_EN[category] : EXPENSE_CATEGORY_LABELS[category];
}

export const CUSTOMER_TAG_PRESETS = [
  'Khách VIP',
  'Khách sỉ',
  'Hay bom hàng',
  'Hẹn gọi lại',
  'Cần tư vấn kỹ',
] as const;

export function sanitizeCustomerTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const clean = raw.trim().slice(0, 32);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= 8) break;
  }
  return out;
}

export function getNextOrderStatus(
  status: OrderStatus,
  language: 'vi' | 'en' = 'vi',
): { status: OrderStatus; label: string } | null {
  switch (status) {
    case 'pending':
      return { status: 'confirmed', label: language === 'en' ? 'Confirm →' : 'Xác nhận →' };
    case 'confirmed':
      return { status: 'shipping', label: language === 'en' ? 'Ship →' : 'Giao hàng →' };
    case 'shipping':
      return { status: 'delivered', label: language === 'en' ? 'Deliver →' : 'Hoàn tất →' };
    default:
      return null;
  }
}

export function parseQrOrderPayload(raw: string): { orderCode: string; waybillCode: string } {
  const clean = raw.trim();
  if (!clean) return { orderCode: '', waybillCode: '' };
  if (clean.toUpperCase().startsWith('SOI:')) {
    const parts = clean.slice(4).split('|');
    return {
      orderCode: (parts[0] || '').trim().toUpperCase(),
      waybillCode: (parts[1] || '').trim().toUpperCase(),
    };
  }
  const upper = clean.toUpperCase();
  return { orderCode: upper, waybillCode: upper };
}

export function findOrderByScan(orders: Order[], raw: string): Order | null {
  const { orderCode, waybillCode } = parseQrOrderPayload(raw);
  if (!orderCode && !waybillCode) return null;
  return (
    orders.find((o) => {
      const code = o.orderCode.trim().toUpperCase();
      const waybill = (o.waybillCode || '').trim().toUpperCase();
      return (orderCode && code === orderCode) || (waybillCode && waybill && waybill === waybillCode);
    }) || null
  );
}

export interface LowStockVariantItem {
  productId: string;
  productName: string;
  sku: string;
  color: string;
  size: SizeOption;
  variantKey: string;
  stock: number;
}

export function computePerSizeLowStock(
  products: Product[],
  threshold = 5,
): LowStockVariantItem[] {
  const items: LowStockVariantItem[] = [];
  for (const p of products) {
    if (!p.active) continue;
    for (const c of p.colors) {
      for (const sz of p.sizes) {
        const stock = getVariantStock(p, c.name, sz);
        if (stock <= threshold) {
          items.push({
            productId: p.id,
            productName: p.name,
            sku: p.sku,
            color: c.name,
            size: sz,
            variantKey: variantStockKey(c.name, sz),
            stock,
          });
        }
      }
    }
  }
  return items.sort((a, b) => a.stock - b.stock || a.productName.localeCompare(b.productName, 'vi'));
}

export interface ExpenseTotals {
  adsTotal: number;
  packagingTotal: number;
  shippingSubsidyTotal: number;
  otherTotal: number;
  grandTotal: number;
  byCategory: Record<AdminExpenseCategory, number>;
}

export function computeExpenseTotals(expenses: Pick<AdminExpense, 'category' | 'amount'>[]): ExpenseTotals {
  const byCategory: Record<AdminExpenseCategory, number> = {
    ads_facebook: 0,
    ads_tiktok: 0,
    ads_google: 0,
    packaging: 0,
    shipping_subsidy: 0,
    other: 0,
  };
  for (const ex of expenses) {
    const amt = Number(ex.amount) || 0;
    if (amt <= 0) continue;
    byCategory[ex.category] = (byCategory[ex.category] || 0) + amt;
  }
  const adsTotal = byCategory.ads_facebook + byCategory.ads_tiktok + byCategory.ads_google;
  const packagingTotal = byCategory.packaging;
  const shippingSubsidyTotal = byCategory.shipping_subsidy;
  const otherTotal = byCategory.other;
  return {
    adsTotal,
    packagingTotal,
    shippingSubsidyTotal,
    otherTotal,
    grandTotal: adsTotal + packagingTotal + shippingSubsidyTotal + otherTotal,
    byCategory,
  };
}

export function computeTrueNetProfit(
  netProductRevenue: number,
  totalCogs: number,
  totalExpenses: number,
): { grossProfit: number; totalExpenses: number; trueNetProfit: number; trueMarginPct: number } {
  const grossProfit = netProductRevenue - totalCogs;
  const trueNetProfit = grossProfit - totalExpenses;
  const trueMarginPct =
    netProductRevenue > 0 ? Math.round((trueNetProfit / netProductRevenue) * 1000) / 10 : 0;
  return {
    grossProfit,
    totalExpenses,
    trueNetProfit,
    trueMarginPct,
  };
}

export interface StaffPerformanceRow {
  staffKey: string;
  staffName: string;
  ordersCount: number;
  deliveredCount: number;
  cancelledCount: number;
  itemsSold: number;
  revenue: number;
}

export function computeStaffPerformance(
  orders: Order[],
  metaByOrderId: Record<string, OrderInternalMeta | undefined>,
): StaffPerformanceRow[] {
  const map = new Map<string, StaffPerformanceRow>();
  for (const o of orders) {
    const meta = metaByOrderId[o.id];
    const staffName = meta?.processedByName?.trim() || 'Chưa gắn NV';
    const staffKey = meta?.processedByUid?.trim() || `name:${staffName}`;
    const row = map.get(staffKey) || {
      staffKey,
      staffName,
      ordersCount: 0,
      deliveredCount: 0,
      cancelledCount: 0,
      itemsSold: 0,
      revenue: 0,
    };
    row.ordersCount += 1;
    if (o.status === 'delivered') row.deliveredCount += 1;
    if (o.status === 'cancelled') {
      row.cancelledCount += 1;
    } else {
      row.revenue += o.total;
      row.itemsSold += o.items.reduce((s, i) => s + i.quantity, 0);
    }
    map.set(staffKey, row);
  }
  return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || b.ordersCount - a.ordersCount);
}

export interface DailyDigestInput {
  brandName: string;
  dateLabel: string;
  todayOrdersCount: number;
  todayRevenue: number;
  totalExpenses: number;
  trueNetProfit: number;
  pendingOrdersCount: number;
  highRiskCodCount: number;
  pendingUniformsCount: number;
  lowStockVariantCount: number;
}

export function buildDailyDigestText(
  input: DailyDigestInput,
  language: 'vi' | 'en' = 'vi',
): string {
  const fmt = (n: number) => `${Math.round(n).toLocaleString('vi-VN')}đ`;
  if (language === 'en') {
    return [
      `[${input.brandName}] DAILY SUMMARY — ${input.dateLabel}`,
      `• New orders today: ${input.todayOrdersCount}`,
      `• Today revenue: ${fmt(input.todayRevenue)}`,
      `• Total expenses (Ads/Packaging/Other): ${fmt(input.totalExpenses)}`,
      `• Net profit: ${fmt(input.trueNetProfit)}`,
      `• Pending confirmation: ${input.pendingOrdersCount}`,
      `• High-risk COD alerts: ${input.highRiskCodCount}`,
      `• Uniform quote requests pending: ${input.pendingUniformsCount}`,
      `• Low-stock variants: ${input.lowStockVariantCount}`,
    ].join('\n');
  }
  return [
    `[${input.brandName}] BÁO CÁO NHANH NGÀY ${input.dateLabel}`,
    `• Đơn mới hôm nay: ${input.todayOrdersCount} đơn`,
    `• Doanh thu hôm nay: ${fmt(input.todayRevenue)}`,
    `• Tổng chi phí (Ads/Bao bì/Khác): ${fmt(input.totalExpenses)}`,
    `• Lợi nhuận ròng thực tế: ${fmt(input.trueNetProfit)}`,
    `• Đơn chờ xác nhận: ${input.pendingOrdersCount}`,
    `• Cảnh báo COD rủi ro cao: ${input.highRiskCodCount}`,
    `• Yêu cầu đồng phục chờ báo giá: ${input.pendingUniformsCount}`,
    `• Biến thể màu/size sắp hết hàng: ${input.lowStockVariantCount}`,
  ].join('\n');
}

export interface InventoryVelocityItem {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  unitCost: number;
  capitalTied: number;
  sold30d: number;
  daysCover: number;
  tier: 'fast' | 'steady' | 'slow';
}

export interface InventoryVelocityReport {
  items: InventoryVelocityItem[];
  totalStockUnits: number;
  totalCapitalTied: number;
  slowStockCapital: number;
  fastCount: number;
  slowCount: number;
}

function getOrderMsForVelocity(order: Order): number {
  const raw = order.createdAt as unknown;
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof raw === 'object' && raw !== null) {
    const rec = raw as { toMillis?: () => number; seconds?: number };
    if (typeof rec.toMillis === 'function') return rec.toMillis();
    if (typeof rec.seconds === 'number') return rec.seconds * 1000;
  }
  return 0;
}

export function computeInventoryVelocityAnalytics(
  products: Product[],
  orders: Order[],
  nowMs = Date.now(),
): InventoryVelocityReport {
  const cutoffMs = nowMs - 30 * 86_400_000;
  const soldByProduct = new Map<string, number>();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const ms = getOrderMsForVelocity(order);
    if (ms > 0 && ms < cutoffMs) continue;
    for (const item of order.items || []) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (!item.productId || qty <= 0) continue;
      soldByProduct.set(item.productId, (soldByProduct.get(item.productId) || 0) + qty);
    }
  }

  let totalStockUnits = 0;
  let totalCapitalTied = 0;
  let slowStockCapital = 0;
  let fastCount = 0;
  let slowCount = 0;

  const items: InventoryVelocityItem[] = products
    .filter((p) => p.active)
    .map((p) => {
      const stock = Math.max(0, Math.round(Number(p.stock) || 0));
      const unitCost =
        Number(p.costPrice) > 0
          ? Math.round(Number(p.costPrice))
          : Math.round(Math.max(0, Number(p.price) || 0) * 0.45);
      const capitalTied = stock * unitCost;
      const sold30d = soldByProduct.get(p.id) || 0;
      const dailyRate = sold30d / 30;
      const daysCover =
        sold30d > 0 ? Math.max(1, Math.round(stock / dailyRate)) : stock > 0 ? 999 : 0;

      let tier: 'fast' | 'steady' | 'slow' = 'steady';
      if (sold30d > 0 && daysCover <= 14) {
        tier = 'fast';
        fastCount += 1;
      } else if (stock >= 5 && (sold30d === 0 || daysCover >= 45)) {
        tier = 'slow';
        slowCount += 1;
        slowStockCapital += capitalTied;
      }

      totalStockUnits += stock;
      totalCapitalTied += capitalTied;

      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        stock,
        unitCost,
        capitalTied,
        sold30d,
        daysCover,
        tier,
      };
    })
    .sort((a, b) => {
      const rank = { slow: 0, fast: 1, steady: 2 };
      if (rank[a.tier] !== rank[b.tier]) return rank[a.tier] - rank[b.tier];
      return b.capitalTied - a.capitalTied;
    });

  return {
    items,
    totalStockUnits,
    totalCapitalTied,
    slowStockCapital,
    fastCount,
    slowCount,
  };
}

export interface SizeRestockForecastItem {
  productId: string;
  sku: string;
  productName: string;
  size: SizeOption;
  stock: number;
  soldWindow: number;
  dailyVelocity: number;
  daysLeft: number;
  urgency: 'critical' | 'soon' | 'ok';
  suggestedReorderQty: number;
}

export function computeSizeRestockForecast(
  products: Product[],
  orders: Order[],
  nowMs = Date.now(),
  windowDays = 14,
  targetCoverDays = 21,
): SizeRestockForecastItem[] {
  const safeWindow = Math.max(1, Math.min(90, Math.floor(windowDays)));
  const safeCover = Math.max(safeWindow, Math.min(120, Math.floor(targetCoverDays)));
  const cutoffMs = nowMs - safeWindow * 86_400_000;
  const soldByProdSize = new Map<string, number>();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const ms = getOrderMsForVelocity(order);
    if (ms > 0 && ms < cutoffMs) continue;
    for (const item of order.items || []) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (!item.productId || !item.size || qty <= 0) continue;
      const key = `${item.productId}::${item.size}`;
      soldByProdSize.set(key, (soldByProdSize.get(key) || 0) + qty);
    }
  }

  const out: SizeRestockForecastItem[] = [];
  for (const p of products) {
    if (!p.active) continue;
    for (const sz of p.sizes) {
      let stock = 0;
      for (const c of p.colors) {
        stock += getVariantStock(p, c.name, sz);
      }
      const soldWindow = soldByProdSize.get(`${p.id}::${sz}`) || 0;
      const dailyVelocity = Math.round((soldWindow / safeWindow) * 100) / 100;
      const daysLeft =
        soldWindow > 0 ? Math.round(stock / (soldWindow / safeWindow)) : stock > 0 ? 999 : 0;
      const targetUnits = soldWindow > 0 ? Math.ceil((soldWindow / safeWindow) * safeCover) : 0;
      const suggestedReorderQty = Math.max(0, targetUnits - stock);

      let urgency: 'critical' | 'soon' | 'ok' = 'ok';
      if ((soldWindow > 0 && daysLeft <= 5) || (stock === 0 && soldWindow > 0)) {
        urgency = 'critical';
      } else if (soldWindow > 0 && daysLeft <= 12) {
        urgency = 'soon';
      } else if (stock === 0) {
        urgency = 'soon';
      }

      if (urgency !== 'ok' || soldWindow > 0) {
        out.push({
          productId: p.id,
          sku: p.sku,
          productName: p.name,
          size: sz,
          stock,
          soldWindow,
          dailyVelocity,
          daysLeft,
          urgency,
          suggestedReorderQty,
        });
      }
    }
  }

  const rank = { critical: 0, soon: 1, ok: 2 };
  return out.sort(
    (a, b) =>
      rank[a.urgency] - rank[b.urgency] ||
      a.daysLeft - b.daysLeft ||
      b.soldWindow - a.soldWindow,
  );
}

export interface DuplicatePhoneStats {
  totalCount: number;
  openCodCount: number;
  cancelledCount: number;
  isDuplicateRisk: boolean;
}

export function computeDuplicatePhoneOrdersMap(
  orders: Pick<Order, 'customerPhone' | 'paymentMethod' | 'status'>[],
): Record<string, DuplicatePhoneStats> {
  const map: Record<string, DuplicatePhoneStats> = {};
  for (const o of orders) {
    const cleanPhone = (o.customerPhone || '').replace(/\D+/g, '');
    const normalized = cleanPhone.startsWith('84') && cleanPhone.length >= 10
      ? `0${cleanPhone.slice(2)}`
      : cleanPhone;
    if (normalized.length < 8) continue;
    const entry = map[normalized] || {
      totalCount: 0,
      openCodCount: 0,
      cancelledCount: 0,
      isDuplicateRisk: false,
    };
    entry.totalCount += 1;
    if (
      o.paymentMethod === 'cod' &&
      (o.status === 'pending' || o.status === 'confirmed' || o.status === 'shipping')
    ) {
      entry.openCodCount += 1;
    }
    if (o.status === 'cancelled') {
      entry.cancelledCount += 1;
    }
    entry.isDuplicateRisk = entry.openCodCount >= 2 || entry.cancelledCount >= 2;
    map[normalized] = entry;
  }
  return map;
}

