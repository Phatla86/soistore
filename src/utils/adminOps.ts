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
): { status: OrderStatus; label: string } | null {
  switch (status) {
    case 'pending':
      return { status: 'confirmed', label: 'Xác nhận →' };
    case 'confirmed':
      return { status: 'shipping', label: 'Giao hàng →' };
    case 'shipping':
      return { status: 'delivered', label: 'Hoàn tất →' };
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

export function buildDailyDigestText(input: DailyDigestInput): string {
  const fmt = (n: number) => `${Math.round(n).toLocaleString('vi-VN')}đ`;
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
