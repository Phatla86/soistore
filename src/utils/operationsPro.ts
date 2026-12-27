import type { AdminExpense, CodRiskLevel, Order, Product, SizeOption } from '../types';
import { computeComboDiscount, getOrderTimestampValue, type ShopPricingConfig } from './commerce';
import { assessCodRisk } from './crm';

export interface GroupOrderParticipantItem {
  id: string;
  name: string;
  phone: string;
  color: string;
  size: SizeOption;
  quantity: number;
  paid: boolean;
  note?: string;
  createdAt: string;
}

export type GroupOrderStatus = 'open' | 'locked' | 'converted' | 'cancelled';

export interface GroupOrderRoom {
  id: string;
  code: string;
  productId: string;
  productName: string;
  productImageUrl: string;
  unitPrice: number;
  colors: string[];
  sizes: SizeOption[];
  organizerName: string;
  organizerPhone: string;
  organizationName: string;
  note: string;
  status: GroupOrderStatus;
  items: GroupOrderParticipantItem[];
  createdAt: string;
  updatedAt: string;
}

export const GROUP_ORDER_STATUS_LABELS: Record<GroupOrderStatus, string> = {
  open: 'Đang mở gom size',
  locked: 'Đã chốt danh sách',
  converted: 'Đã chuyển đơn sỉ',
  cancelled: 'Đã hủy',
};

export function sanitizeGroupCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 24);
}

export function extractGroupCodeFromSearch(search: string): string {
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    const clean = sanitizeGroupCode(params.get('group') || '');
    return clean.length >= 4 ? clean : '';
  } catch {
    return '';
  }
}

export interface GroupOrderSummary {
  totalQty: number;
  rawSubtotal: number;
  discountPct: number;
  discountLabel: string;
  discountAmount: number;
  finalTotal: number;
  unitPriceAfterDiscount: number;
  nextTierQty: number | null;
  nextTierPct: number | null;
  sizeBreakdown: Record<SizeOption, number>;
  participantTotals: Array<
    GroupOrderParticipantItem & {
      unitAfterDiscount: number;
      lineRaw: number;
      lineTotal: number;
    }
  >;
}

export function computeGroupOrderSummary(
  room: Pick<GroupOrderRoom, 'unitPrice' | 'items'>,
  pricing?: ShopPricingConfig,
): GroupOrderSummary {
  const unitPrice = Math.max(0, Math.round(Number(room.unitPrice) || 0));
  const safeItems = Array.isArray(room.items) ? room.items : [];
  const sizeBreakdown: Record<SizeOption, number> = { S: 0, M: 0, L: 0, XL: 0, XXL: 0 };

  const discountResult = computeComboDiscount(
    safeItems.map((it) => ({
      price: unitPrice,
      quantity: Math.max(0, Math.floor(Number(it.quantity) || 0)),
    })),
    pricing,
  );

  const rawSubtotal = unitPrice * discountResult.totalQty;
  const discountPct = Math.min(60, Math.max(0, discountResult.discountPct));
  const unitPriceAfterDiscount = Math.round(unitPrice * (1 - discountPct / 100));

  const participantTotals = safeItems.map((it) => {
    const qty = Math.max(1, Math.floor(Number(it.quantity) || 1));
    if (it.size in sizeBreakdown) {
      sizeBreakdown[it.size] += qty;
    }
    const lineRaw = unitPrice * qty;
    const lineTotal = unitPriceAfterDiscount * qty;
    return {
      ...it,
      quantity: qty,
      unitAfterDiscount: unitPriceAfterDiscount,
      lineRaw,
      lineTotal,
    };
  });

  const finalTotal = participantTotals.reduce((s, p) => s + p.lineTotal, 0);
  const discountAmount = Math.max(0, rawSubtotal - finalTotal);

  return {
    totalQty: discountResult.totalQty,
    rawSubtotal,
    discountPct,
    discountLabel: discountResult.label,
    discountAmount,
    finalTotal,
    unitPriceAfterDiscount,
    nextTierQty: discountResult.nextTierQty,
    nextTierPct: discountResult.nextTierPct,
    sizeBreakdown,
    participantTotals,
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildGroupOrderCsv(room: GroupOrderRoom, pricing?: ShopPricingConfig): string {
  const summary = computeGroupOrderSummary(room, pricing);
  const header = [
    'Mã nhóm',
    'Sản phẩm',
    'Thành viên',
    'SĐT',
    'Màu sắc',
    'Size',
    'Số lượng',
    'Đơn giá sau giảm',
    'Cần đóng (VNĐ)',
    'Trạng thái thanh toán',
    'Ghi chú',
  ]
    .map(escapeCsvCell)
    .join(',');

  const rows = summary.participantTotals.map((p) =>
    [
      room.code,
      room.productName,
      p.name,
      p.phone,
      p.color,
      p.size,
      p.quantity,
      p.unitAfterDiscount,
      p.lineTotal,
      p.paid ? 'Đã chuyển khoản' : 'Chưa đóng',
      p.note || '',
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  const summaryRow = [
    room.code,
    `TỔNG (${summary.discountLabel || 'Giá lẻ'})`,
    `${summary.participantTotals.length} người`,
    '',
    `S:${summary.sizeBreakdown.S} M:${summary.sizeBreakdown.M} L:${summary.sizeBreakdown.L} XL:${summary.sizeBreakdown.XL} XXL:${summary.sizeBreakdown.XXL}`,
    '',
    summary.totalQty,
    summary.unitPriceAfterDiscount,
    summary.finalTotal,
    '',
    '',
  ]
    .map(escapeCsvCell)
    .join(',');

  return `\uFEFF${[header, ...rows, summaryRow].join('\r\n')}`;
}

export interface EnhancedCodRisk {
  level: CodRiskLevel;
  score: number;
  reasons: string[];
  requiresCallConfirm: boolean;
}

export function computeEnhancedCodRisk(
  allOrders: Order[],
  targetOrder: Order,
): EnhancedCodRisk {
  if (targetOrder.paymentMethod !== 'cod') {
    return { level: 'low', score: 0, reasons: [], requiresCallConfirm: false };
  }

  const base = assessCodRisk(allOrders, targetOrder.customerPhone, 'cod', targetOrder.id);
  const reasons = [...base.reasons];
  let score = 0;

  if (base.cancelledOrders >= 2) score += 60;
  else if (base.cancelledOrders === 1) score += 25;

  if (base.openCodOrdersCount >= 2) score += 45;
  else if (base.openCodOrdersCount === 1) score += 20;

  const total = Math.max(0, Number(targetOrder.total) || 0);
  if (total >= 1_500_000) {
    score += 35;
    reasons.push(`Đơn COD giá trị cao (${Math.round(total).toLocaleString('vi-VN')}₫).`);
  } else if (total >= 1_000_000) {
    score += 20;
    reasons.push(`Đơn COD trên 1.000.000₫ cần xác nhận lại.`);
  }

  const addr = (targetOrder.shippingAddress || '').trim();
  const hasDigit = /\d/.test(addr);
  const hasAreaWord = /(phường|p\.|xã|quận|q\.|huyện|thị trấn|tp|tỉnh|đường|số)/i.test(addr);
  if (addr.length < 18 || (!hasDigit && !hasAreaWord)) {
    score += 25;
    reasons.push('Địa chỉ giao có thể thiếu số nhà hoặc phường/quận.');
  }

  if (base.totalOrders === 0 && total >= 600_000) {
    score += 15;
    reasons.push('Khách mới đặt COD lần đầu giá trị khá cao.');
  }

  let level: CodRiskLevel = 'low';
  if (score >= 55 || base.level === 'high') {
    level = 'high';
  } else if (score >= 25 || base.level === 'medium') {
    level = 'medium';
  }

  const requiresCallConfirm =
    targetOrder.status === 'pending' && (level === 'high' || level === 'medium');

  return { level, score, reasons, requiresCallConfirm };
}

export interface ProductNetProfitRow {
  productId: string;
  sku: string;
  productName: string;
  unitsSold: number;
  returnedOrCancelledUnits: number;
  grossRevenue: number;
  allocatedDiscount: number;
  cogs: number;
  allocatedExpenses: number;
  estimatedCommission: number;
  netProfit: number;
  netMarginPct: number;
  status: 'healthy' | 'thin' | 'loss';
}

export function computePerProductNetProfit(
  products: Product[],
  orders: Order[],
  expenses: Pick<AdminExpense, 'amount'>[],
  defaultKolCommissionPct = 10,
): ProductNetProfitRow[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const totalExpenses = expenses.reduce((s, e) => s + Math.max(0, Number(e.amount) || 0), 0);

  const map = new Map<
    string,
    {
      productId: string;
      sku: string;
      productName: string;
      unitsSold: number;
      returnedOrCancelledUnits: number;
      grossRevenue: number;
      allocatedDiscount: number;
      cogs: number;
      estimatedCommission: number;
    }
  >();

  let totalGrossRevenueAll = 0;

  for (const order of orders) {
    const items = Array.isArray(order.items) ? order.items : [];
    const orderSubtotal = Math.max(
      1,
      Number(order.subtotal) || items.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0),
    );
    const totalOrderDiscount =
      Math.max(0, Number(order.discount) || 0) +
      Math.max(0, Number(order.comboDiscount) || 0) +
      Math.max(0, Number(order.wholesaleDiscount) || 0) +
      Math.max(0, Number(order.memberDiscount) || 0);
    const hasReferral = Boolean((order.referralCode || '').trim());

    for (const item of items) {
      const qty = Math.max(0, Math.floor(Number(item.quantity) || 0));
      if (!item.productId || qty <= 0) continue;
      const prod = byId.get(item.productId);
      const row = map.get(item.productId) || {
        productId: item.productId,
        sku: prod?.sku || '—',
        productName: prod?.name || item.name || 'Sản phẩm',
        unitsSold: 0,
        returnedOrCancelledUnits: 0,
        grossRevenue: 0,
        allocatedDiscount: 0,
        cogs: 0,
        estimatedCommission: 0,
      };

      if (order.status === 'cancelled') {
        row.returnedOrCancelledUnits += qty;
        map.set(item.productId, row);
        continue;
      }

      const unitPrice = Math.max(0, Number(item.price) || 0);
      const lineGross = unitPrice * qty;
      const share = lineGross / orderSubtotal;
      const lineDiscount = totalOrderDiscount * share;
      const unitCost =
        Number(item.costPrice) > 0
          ? Number(item.costPrice)
          : Number(prod?.costPrice) > 0
            ? Number(prod?.costPrice)
            : Math.round(unitPrice * 0.45);
      const lineCogs = unitCost * qty;
      const lineNetBeforeExp = Math.max(0, lineGross - lineDiscount);
      const lineComm = hasReferral
        ? Math.round(lineNetBeforeExp * (Math.max(0, defaultKolCommissionPct) / 100))
        : 0;

      row.unitsSold += qty;
      row.grossRevenue += lineGross;
      row.allocatedDiscount += lineDiscount;
      row.cogs += lineCogs;
      row.estimatedCommission += lineComm;
      totalGrossRevenueAll += lineGross;
      map.set(item.productId, row);
    }
  }

  return Array.from(map.values())
    .map((r) => {
      const share = totalGrossRevenueAll > 0 ? r.grossRevenue / totalGrossRevenueAll : 0;
      const allocatedExpenses = Math.round(totalExpenses * share);
      const netRevenue = r.grossRevenue - r.allocatedDiscount;
      const netProfit = Math.round(netRevenue - r.cogs - allocatedExpenses - r.estimatedCommission);
      const netMarginPct = netRevenue > 0 ? Math.round((netProfit / netRevenue) * 1000) / 10 : 0;
      const status: 'healthy' | 'thin' | 'loss' =
        netProfit < 0 ? 'loss' : netMarginPct < 12 ? 'thin' : 'healthy';

      return {
        productId: r.productId,
        sku: r.sku,
        productName: r.productName,
        unitsSold: r.unitsSold,
        returnedOrCancelledUnits: r.returnedOrCancelledUnits,
        grossRevenue: Math.round(r.grossRevenue),
        allocatedDiscount: Math.round(r.allocatedDiscount),
        cogs: Math.round(r.cogs),
        allocatedExpenses,
        estimatedCommission: Math.round(r.estimatedCommission),
        netProfit,
        netMarginPct,
        status,
      };
    })
    .sort((a, b) => b.netProfit - a.netProfit);
}

export interface PostPurchaseFollowUpItem {
  orderId: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  daysSinceDelivered: number;
  message: string;
  mailtoHref: string;
  zaloHref: string;
}

export function computePostPurchaseFollowUps(
  orders: Order[],
  brandName: string,
  nowMs = Date.now(),
  minDays = 3,
  maxDays = 30,
): PostPurchaseFollowUpItem[] {
  const safeBrand = brandName || 'SỢI STORE';
  const out: PostPurchaseFollowUpItem[] = [];

  for (const order of orders) {
    if (order.status !== 'delivered') continue;
    const rawUpdated = order.updatedAt ?? order.createdAt;
    let ms = getOrderTimestampValue({ ...order, createdAt: rawUpdated } as Order);
    if (!ms) ms = getOrderTimestampValue(order);
    if (!ms) continue;

    const days = Math.floor((nowMs - ms) / 86_400_000);
    if (days < minDays || days > maxDays) continue;

    const phoneDigits = (order.customerPhone || '').replace(/\D/g, '');
    const normPhone = phoneDigits.startsWith('84') ? `0${phoneDigits.slice(2)}` : phoneDigits;
    const zaloHref = /^0[0-9]{8,10}$/.test(normPhone) ? `https://zalo.me/${normPhone}` : '';

    const message = `Chào ${order.customerName}, cảm ơn bạn đã nhận đơn ${order.orderCode} từ ${safeBrand}! Áo mặc có vừa form và đúng ý không ạ? Nếu cần đổi size miễn phí hoặc gửi đánh giá nhận điểm thưởng lần mua sau, nhắn lại shop hỗ trợ ngay nhé.`;
    const email = (order.customerEmail || '').trim();
    const mailtoHref = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ? `mailto:${email}?subject=${encodeURIComponent(`[${safeBrand}] Hỏi thăm đơn ${order.orderCode} & quà tặng lần sau`)}&body=${encodeURIComponent(message)}`
      : '';

    out.push({
      orderId: order.id,
      orderCode: order.orderCode,
      customerName: order.customerName,
      customerPhone: normPhone || order.customerPhone,
      customerEmail: email,
      daysSinceDelivered: days,
      message,
      mailtoHref,
      zaloHref,
    });
  }

  return out.sort((a, b) => a.daysSinceDelivered - b.daysSinceDelivered);
}

export interface DeadStockItem {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  capitalTied: number;
  daysWithoutSale: number;
  suggestedDiscountPct: number;
}

export function computeDeadStockItems(
  products: Product[],
  orders: Order[],
  nowMs = Date.now(),
  staleDays = 30,
): DeadStockItem[] {
  const lastSaleByProd = new Map<string, number>();

  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const ms = getOrderTimestampValue(order);
    if (!ms) continue;
    for (const item of order.items || []) {
      const prev = lastSaleByProd.get(item.productId) || 0;
      if (ms > prev) lastSaleByProd.set(item.productId, ms);
    }
  }

  const out: DeadStockItem[] = [];
  for (const p of products) {
    if (!p.active) continue;
    const stock = Math.max(0, Math.round(Number(p.stock) || 0));
    if (stock < 5) continue;

    const lastSale = lastSaleByProd.get(p.id) || 0;
    const createdMs = getOrderTimestampValue({ createdAt: p.createdAt } as Order);
    const refMs = lastSale || createdMs;
    const daysWithoutSale = refMs > 0 ? Math.max(0, Math.floor((nowMs - refMs) / 86_400_000)) : staleDays + 1;

    if (daysWithoutSale >= staleDays) {
      const unitCost =
        Number(p.costPrice) > 0 ? Number(p.costPrice) : Math.round((Number(p.price) || 0) * 0.45);
      const suggestedDiscountPct = daysWithoutSale >= 60 ? 30 : daysWithoutSale >= 45 ? 25 : 15;
      out.push({
        productId: p.id,
        sku: p.sku,
        name: p.name,
        stock,
        capitalTied: Math.round(stock * unitCost),
        daysWithoutSale,
        suggestedDiscountPct,
      });
    }
  }

  return out.sort((a, b) => b.capitalTied - a.capitalTied || b.daysWithoutSale - a.daysWithoutSale);
}

export function buildPackingProofUrl(origin: string, orderCode: string): string {
  const base = (origin || '').replace(/\/+$/, '');
  const code = encodeURIComponent((orderCode || '').trim().toUpperCase());
  return `${base}/staff?scan=${code}`;
}
