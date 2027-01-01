import type { Order, Product, ReturnRequest, SizeOption, UniformRequest } from '../types';
import { getOrderTimestampValue, getVariantStock, variantStockKey } from './commerce';
import type { AffiliatePayoutRequest, AffiliateStat } from './features';
import type { EmployeeCompProfile, LeaveSwapRequest, PayslipRecord } from './hrWorkforce';

export interface AdminNavItemMeta {
  id: string;
  label: string;
  groupLabel?: string;
}

export interface AdminCommandItem {
  id: string;
  kind: 'section' | 'order' | 'product' | 'employee' | 'affiliate';
  title: string;
  subtitle: string;
  badge?: string;
  targetSection: string;
  searchHint?: string;
}

export function buildAdminCommandItems(params: {
  sections: AdminNavItemMeta[];
  orders: Order[];
  products: Product[];
  employees: EmployeeCompProfile[];
  affiliates: AffiliateStat[];
  query: string;
  limit?: number;
  lang?: 'vi' | 'en';
  formatAmount?: (vnd: number) => string;
}): AdminCommandItem[] {
  const {
    sections,
    orders,
    products,
    employees,
    affiliates,
    query,
    limit = 18,
    lang = 'vi',
    formatAmount,
  } = params;
  const isEn = lang === 'en';
  const fmtMoney = (vnd: number) =>
    formatAmount ? formatAmount(vnd) : `${Number(vnd || 0).toLocaleString('vi-VN')}₫`;
  const allowedIds = new Set(sections.map((s) => s.id));
  const q = String(query || '').trim().toLowerCase();
  const matches = (...fields: Array<string | undefined | null>) => {
    if (!q) return true;
    return fields.some((f) => String(f || '').toLowerCase().includes(q));
  };

  const results: AdminCommandItem[] = [];

  for (const sec of sections) {
    if (matches(sec.label, sec.id, sec.groupLabel)) {
      results.push({
        id: `sec:${sec.id}`,
        kind: 'section',
        title: sec.label,
        subtitle: sec.groupLabel
          ? isEn
            ? `Jump to ${sec.groupLabel}`
            : `Chuyển nhanh đến mục ${sec.groupLabel}`
          : isEn
            ? 'Open workspace view'
            : 'Mở màn hình quản trị',
        badge: sec.groupLabel || (isEn ? 'Section' : 'Mục quản trị'),
        targetSection: sec.id,
      });
    }
  }

  if (allowedIds.has('orders') || allowedIds.has('overview')) {
    for (const order of orders) {
      if (
        matches(
          order.orderCode,
          order.customerName,
          order.customerPhone,
          order.waybillCode,
          order.referralCode,
        )
      ) {
        results.push({
          id: `order:${order.id}`,
          kind: 'order',
          title: `#${order.orderCode} · ${order.customerName}`,
          subtitle: `${order.customerPhone} · ${fmtMoney(Number(order.total || 0))}`,
          badge: order.status,
          targetSection: allowedIds.has('orders') ? 'orders' : 'overview',
          searchHint: order.orderCode,
        });
      }
      if (results.length >= limit * 2) break;
    }
  }

  if (allowedIds.has('products')) {
    for (const p of products) {
      if (matches(p.name, p.sku, p.category, p.material)) {
        results.push({
          id: `prod:${p.id}`,
          kind: 'product',
          title: `${p.name} (${p.sku})`,
          subtitle: isEn
            ? `Stock: ${p.stock} · Price ${fmtMoney(Number(p.price || 0))}`
            : `Tồn kho: ${p.stock} · Giá bán ${fmtMoney(Number(p.price || 0))}`,
          badge: isEn ? 'Product' : 'Sản phẩm',
          targetSection: 'products',
          searchHint: p.sku,
        });
      }
    }
  }

  if (allowedIds.has('hr')) {
    for (const emp of employees) {
      if (matches(emp.fullName, emp.email, emp.position, emp.roleTitle)) {
        results.push({
          id: `emp:${emp.id}`,
          kind: 'employee',
          title: emp.fullName,
          subtitle: `${emp.email}${emp.position ? ` · ${emp.position}` : ''}`,
          badge:
            emp.roleTitle === 'owner'
              ? isEn
                ? 'Owner'
                : 'Chủ sở hữu'
              : emp.roleTitle === 'manager'
                ? isEn
                  ? 'Manager'
                  : 'Quản lý'
                : isEn
                  ? 'Staff'
                  : 'Nhân viên',
          targetSection: 'hr',
          searchHint: emp.email,
        });
      }
    }
  }

  if (allowedIds.has('kol')) {
    for (const aff of affiliates) {
      if (matches(aff.code, aff.displayName, aff.email, aff.contactPhone)) {
        results.push({
          id: `aff:${aff.code}`,
          kind: 'affiliate',
          title: `${aff.code} · ${aff.displayName || aff.code}`,
          subtitle: isEn
            ? `${aff.orders || 0} orders · Commission ${fmtMoney(Number(aff.commissionTotal || 0))}`
            : `${aff.orders || 0} đơn · Hoa hồng ${fmtMoney(Number(aff.commissionTotal || 0))}`,
          badge: 'KOL / Affiliate',
          targetSection: 'kol',
          searchHint: aff.code,
        });
      }
    }
  }

  return results.slice(0, limit);
}

export interface AdminRealtimeAlert {
  id: string;
  severity: 'high' | 'medium' | 'info';
  title: string;
  detail: string;
  count: number;
  targetSection: string;
}

export function computeAdminRealtimeAlerts(params: {
  orders: Order[];
  returnRequests: ReturnRequest[];
  uniformRequests: UniformRequest[];
  pendingPayouts: AffiliatePayoutRequest[];
  leaveSwapRequests: LeaveSwapRequest[];
  lowStockVariantCount: number;
  allowedSections: string[];
}): AdminRealtimeAlert[] {
  const allowed = new Set(params.allowedSections);
  const alerts: AdminRealtimeAlert[] = [];

  const pendingOrders = params.orders.filter((o) => o.status === 'pending').length;
  if (pendingOrders > 0 && allowed.has('orders')) {
    alerts.push({
      id: 'pending_orders',
      severity: 'high',
      title: `${pendingOrders} đơn hàng chờ xác nhận`,
      detail: 'Cần kiểm tra xác nhận & bàn giao đóng gói sớm.',
      count: pendingOrders,
      targetSection: 'orders',
    });
  }

  const pendingReturns = params.returnRequests.filter((r) => r.status === 'pending').length;
  if (pendingReturns > 0 && allowed.has('returns')) {
    alerts.push({
      id: 'pending_returns',
      severity: 'high',
      title: `${pendingReturns} yêu cầu đổi size / trả hàng`,
      detail: 'Khách đang chờ duyệt phiếu đổi/trả.',
      count: pendingReturns,
      targetSection: 'returns',
    });
  }

  const pendingLeave = params.leaveSwapRequests.filter((r) => r.status === 'pending').length;
  if (pendingLeave > 0 && allowed.has('hr')) {
    alerts.push({
      id: 'pending_leave',
      severity: 'medium',
      title: `${pendingLeave} đơn xin nghỉ / đổi ca`,
      detail: 'Cần duyệt để tự động cập nhật lịch phân ca.',
      count: pendingLeave,
      targetSection: 'hr',
    });
  }

  const pendingPayoutCount = params.pendingPayouts.filter((p) => p.status === 'pending').length;
  if (pendingPayoutCount > 0 && allowed.has('kol')) {
    alerts.push({
      id: 'pending_kol_payouts',
      severity: 'medium',
      title: `${pendingPayoutCount} yêu cầu rút hoa hồng KOL`,
      detail: 'Kiểm tra đối soát và xác nhận chuyển khoản.',
      count: pendingPayoutCount,
      targetSection: 'kol',
    });
  }

  const pendingUniform = params.uniformRequests.filter((u) => u.status === 'pending').length;
  if (pendingUniform > 0 && allowed.has('uniforms')) {
    alerts.push({
      id: 'pending_uniforms',
      severity: 'info',
      title: `${pendingUniform} yêu cầu báo giá đồng phục`,
      detail: 'Khách doanh nghiệp/nhóm đang chờ báo giá.',
      count: pendingUniform,
      targetSection: 'uniforms',
    });
  }

  if (params.lowStockVariantCount > 0 && allowed.has('products')) {
    alerts.push({
      id: 'low_stock',
      severity: 'medium',
      title: `${params.lowStockVariantCount} size/màu sắp hết hàng`,
      detail: 'Xem gợi ý nhập hàng theo tốc độ bán 30 ngày.',
      count: params.lowStockVariantCount,
      targetSection: 'products',
    });
  }

  return alerts;
}

export interface SmartReorderSuggestion {
  productId: string;
  sku: string;
  name: string;
  currentStock: number;
  soldInWindow: number;
  dailyVelocity: number;
  daysOfCover: number | null;
  suggestedReorderQty: number;
  urgency: 'critical' | 'warning' | 'healthy';
}

export function computeSmartReorderSuggestions(params: {
  products: Product[];
  orders: Order[];
  lookbackDays?: number;
  targetCoverDays?: number;
  nowMs?: number;
}): SmartReorderSuggestion[] {
  const lookbackDays = Math.max(7, Math.min(90, params.lookbackDays ?? 30));
  const targetCoverDays = Math.max(14, Math.min(90, params.targetCoverDays ?? 30));
  const nowMs = params.nowMs ?? Date.now();
  const cutoffMs = nowMs - lookbackDays * 86_400_000;

  const soldByProduct = new Map<string, number>();
  for (const order of params.orders) {
    if (order.status === 'cancelled') continue;
    const rawTs = getOrderTimestampValue(order);
    if (rawTs > 0 && rawTs < cutoffMs) continue;
    for (const item of order.items || []) {
      const qty = Math.max(0, Number(item.quantity) || 0);
      soldByProduct.set(item.productId, (soldByProduct.get(item.productId) || 0) + qty);
    }
  }

  return params.products
    .filter((p) => p.active !== false)
    .map((p) => {
      const soldInWindow = soldByProduct.get(p.id) || 0;
      const dailyVelocity = Math.round((soldInWindow / lookbackDays) * 100) / 100;
      const currentStock = Math.max(0, Math.floor(Number(p.stock) || 0));
      const daysOfCover =
        dailyVelocity > 0 ? Math.round((currentStock / dailyVelocity) * 10) / 10 : null;
      const targetStock = Math.ceil(dailyVelocity * targetCoverDays);
      const suggestedReorderQty =
        dailyVelocity > 0
          ? Math.max(0, targetStock - currentStock)
          : currentStock <= 8
            ? 20 - currentStock
            : 0;

      const urgency: SmartReorderSuggestion['urgency'] =
        currentStock <= 5 || (daysOfCover !== null && daysOfCover <= 7)
          ? 'critical'
          : suggestedReorderQty > 0 || (daysOfCover !== null && daysOfCover <= 14)
            ? 'warning'
            : 'healthy';

      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        currentStock,
        soldInWindow,
        dailyVelocity,
        daysOfCover,
        suggestedReorderQty,
        urgency,
      };
    })
    .sort((a, b) => {
      const rank = { critical: 0, warning: 1, healthy: 2 };
      if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
      return b.suggestedReorderQty - a.suggestedReorderQty;
    });
}

export interface StocktakeLineResult {
  productId: string;
  sku: string;
  name: string;
  variantKey?: string;
  systemQty: number;
  actualQty: number;
  delta: number;
}

export function reconcileStocktakeBatch(
  products: Product[],
  entries: Array<{ productId: string; variantKey?: string; actualQty: number }>,
): {
  lines: StocktakeLineResult[];
  totalVarianceUnits: number;
  changedCount: number;
} {
  const byProduct = new Map(products.map((p) => [p.id, p]));
  const lines: StocktakeLineResult[] = [];
  let totalVarianceUnits = 0;
  let changedCount = 0;

  for (const entry of entries) {
    const prod = byProduct.get(entry.productId);
    if (!prod) continue;
    const actualQty = Math.max(0, Math.floor(Number(entry.actualQty) || 0));
    let systemQty = Math.max(0, Math.floor(Number(prod.stock) || 0));
    if (entry.variantKey) {
      const [color, size] = entry.variantKey.split('__');
      if (color && size) {
        systemQty = getVariantStock(prod, color, size as SizeOption);
      }
    }
    const delta = actualQty - systemQty;
    if (delta !== 0) {
      changedCount += 1;
      totalVarianceUnits += delta;
    }
    lines.push({
      productId: prod.id,
      sku: prod.sku,
      name: prod.name,
      variantKey: entry.variantKey,
      systemQty,
      actualQty,
      delta,
    });
  }

  return { lines, totalVarianceUnits, changedCount };
}

export function matchProductByScanCode(products: Product[], rawCode: string): Product | null {
  const q = String(rawCode || '').trim().toUpperCase();
  if (!q) return null;
  return (
    products.find(
      (p) =>
        p.sku.trim().toUpperCase() === q ||
        p.id.trim().toUpperCase() === q ||
        p.name.trim().toUpperCase().includes(q),
    ) || null
  );
}

export type AutomationTemplateKind =
  | 'shipping_tracking'
  | 'pending_vietqr'
  | 'abandoned_cart'
  | 'birthday_vip';

export function buildCustomerAutomationMessage(params: {
  kind: AutomationTemplateKind;
  brandName: string;
  customerName?: string;
  orderCode?: string;
  waybillCode?: string;
  carrier?: string;
  trackingUrl?: string;
  totalAmount?: number;
  voucherCode?: string;
}): { subject: string; body: string } {
  const brand = (params.brandName || 'SỢI STORE').trim();
  const name = (params.customerName || 'bạn').trim();

  if (params.kind === 'shipping_tracking') {
    const code = params.orderCode || 'SOI-ORDER';
    const waybill = params.waybillCode ? `Mã vận đơn ${params.carrier ? `(${params.carrier.toUpperCase()}) ` : ''}: ${params.waybillCode}. ` : '';
    const link = params.trackingUrl ? `Theo dõi trực tiếp tại: ${params.trackingUrl}` : 'Bạn có thể kiểm tra hành trình trong mục Tra cứu đơn trên website.';
    return {
      subject: `[${brand}] Đơn hàng #${code} đã bàn giao vận chuyển`,
      body: `Chào ${name}, đơn hàng #${code} từ ${brand} đã được đóng gói cẩn thận và bàn giao cho đơn vị vận chuyển. ${waybill}${link}\nCảm ơn ${name} đã ủng hộ ${brand}!`,
    };
  }

  if (params.kind === 'pending_vietqr') {
    const code = params.orderCode || 'SOI-ORDER';
    const amountText = params.totalAmount ? ` (${Number(params.totalAmount).toLocaleString('vi-VN')}₫)` : '';
    return {
      subject: `[${brand}] Nhắc xác nhận thanh toán VietQR đơn #${code}`,
      body: `Chào ${name}, đơn hàng #${code}${amountText} của bạn tại ${brand} vẫn đang giữ áo trong kho và chờ hoàn tất chuyển khoản VietQR. Nếu bạn đã chuyển khoản, vui lòng phản hồi lại kèm ảnh giao dịch để shop ưu tiên xuất kho ngay trong ngày nhé!`,
    };
  }

  if (params.kind === 'abandoned_cart') {
    const promo = params.voucherCode ? ` Nhập mã ${params.voucherCode} ở bước thanh toán để nhận ưu đãi giữ suất nhé.` : '';
    return {
      subject: `[${brand}] Giỏ hàng của ${name} vẫn đang chờ bạn`,
      body: `Chào ${name}, mấy mẫu áo cotton Heavyweight bạn vừa xem hiện còn rất ít size.${promo} Cần tư vấn chọn size theo chiều cao/cân nặng thì nhắn ${brand} hỗ trợ ngay nha!`,
    };
  }

  const bdayCode = params.voucherCode || 'HPBD-VIP';
  return {
    subject: `[${brand}] Chúc mừng sinh nhật ${name} — Quà tặng thành viên`,
    body: `Chúc mừng sinh nhật ${name}! ${brand} gửi tặng bạn mã ưu đãi riêng ${bdayCode} cho đơn hàng tiếp theo trong tháng sinh nhật. Chúc ${name} thật nhiều sức khỏe và luôn tự tin với phong cách riêng!`,
  };
}

export interface MonthlyAccountingSummary {
  monthPrefix: string;
  webOrdersCount: number;
  posOrdersCount: number;
  grossRevenue: number;
  cogsTotal: number;
  operatingExpenses: number;
  kolCommissionApproved: number;
  staffPayrollTotal: number;
  netProfit: number;
  netMarginPct: number;
}

export function computeMonthlyAccountingSummary(params: {
  monthPrefix: string;
  orders: Order[];
  products: Product[];
  posReceipts?: Array<{ total: number; createdAt?: string }>;
  expenses: Array<{ date?: string; amount: number }>;
  affiliatePayouts: AffiliatePayoutRequest[];
  payslips: PayslipRecord[];
}): MonthlyAccountingSummary {
  const month = (params.monthPrefix || new Date().toISOString().slice(0, 7)).slice(0, 7);
  const prodCost = new Map(params.products.map((p) => [p.id, Math.max(0, Number(p.costPrice) || 0)]));

  const monthOrders = params.orders.filter((o) => {
    if (o.status === 'cancelled') return false;
    const ts = getOrderTimestampValue(o);
    const iso = ts > 0 ? new Date(ts).toISOString() : '';
    return iso.startsWith(month);
  });

  const webRevenue = monthOrders.reduce((s, o) => s + Math.max(0, Number(o.total) || 0), 0);
  const cogsTotal = monthOrders.reduce(
    (s, o) =>
      s +
      (o.items || []).reduce(
        (is, it) => is + (prodCost.get(it.productId) || 0) * Math.max(0, Number(it.quantity) || 0),
        0,
      ),
    0,
  );

  const monthPos = (params.posReceipts || []).filter((r) => String(r.createdAt || '').startsWith(month));
  const posRevenue = monthPos.reduce((s, r) => s + Math.max(0, Number(r.total) || 0), 0);
  const grossRevenue = webRevenue + posRevenue;

  const operatingExpenses = params.expenses
    .filter((e) => String(e.date || '').startsWith(month))
    .reduce((s, e) => s + Math.max(0, Number(e.amount) || 0), 0);

  const kolCommissionApproved = params.affiliatePayouts
    .filter((p) => p.status === 'paid' && String(p.processedAt || p.createdAt || '').startsWith(month))
    .reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0);

  const staffPayrollTotal = params.payslips
    .filter((ps) => String(ps.month || '').startsWith(month))
    .reduce((s, ps) => s + Math.max(0, Number(ps.netPay) || 0), 0);

  const netProfit = grossRevenue - cogsTotal - operatingExpenses - kolCommissionApproved - staffPayrollTotal;
  const netMarginPct = grossRevenue > 0 ? Math.round((netProfit / grossRevenue) * 1000) / 10 : 0;

  return {
    monthPrefix: month,
    webOrdersCount: monthOrders.length,
    posOrdersCount: monthPos.length,
    grossRevenue,
    cogsTotal,
    operatingExpenses,
    kolCommissionApproved,
    staffPayrollTotal,
    netProfit,
    netMarginPct,
  };
}

export function buildMonthlyAccountingCsv(summary: MonthlyAccountingSummary, brandName = 'SỢI STORE'): string {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    '\uFEFF' + esc(`BÁO CÁO P&L KẾ TOÁN THÁNG ${summary.monthPrefix} - ${brandName}`),
    [esc('Hạng mục'), esc('Số lượng / Ghi chú'), esc('Số tiền (VNĐ)')].join(','),
    [esc('Doanh thu hợp lệ (Web + POS)'), esc(`${summary.webOrdersCount} đơn web + ${summary.posOrdersCount} đơn POS`), esc(summary.grossRevenue)].join(','),
    [esc('Giá vốn hàng bán (COGS)'), esc('Tính theo giá nhập sản phẩm'), esc(-summary.cogsTotal)].join(','),
    [esc('Chi phí vận hành / Ads / Bao bì'), esc('Chi phí ghi nhận trong tháng'), esc(-summary.operatingExpenses)].join(','),
    [esc('Hoa hồng KOL/CTV đã duyệt chi'), esc('Các lệnh rút đã thanh toán'), esc(-summary.kolCommissionApproved)].join(','),
    [esc('Quỹ lương & thưởng KPI nhân sự'), esc('Phiếu lương kỳ tháng'), esc(-summary.staffPayrollTotal)].join(','),
    [esc('LỢI NHUẬN RÒNG THỰC TẾ'), esc(`Biên lãi ròng ${summary.netMarginPct}%`), esc(summary.netProfit)].join(','),
  ];
  return lines.join('\r\n');
}

export function suggestAlternativeSizes(
  product: Product,
  selectedColor: string,
  selectedSize: SizeOption,
): {
  sameColorSizes: Array<{ size: SizeOption; stock: number }>;
  otherColorsWithSelectedSize: Array<{ color: string; stock: number }>;
} {
  const sameColorSizes = (product.sizes || [])
    .filter((sz) => sz !== selectedSize)
    .map((sz) => ({ size: sz, stock: getVariantStock(product, selectedColor, sz) }))
    .filter((x) => x.stock > 0);

  const otherColorsWithSelectedSize = (product.colors || [])
    .filter((c) => c.name !== selectedColor)
    .map((c) => ({ color: c.name, stock: getVariantStock(product, c.name, selectedSize) }))
    .filter((x) => x.stock > 0);

  return { sameColorSizes, otherColorsWithSelectedSize };
}

export interface KolMediaKitAsset {
  id: string;
  title: string;
  mediaType: 'image' | 'video' | 'pack';
  mediaUrl: string;
  productCode?: string;
  captionTemplate: string;
  hashtags: string;
  updatedAt: string;
}

export function sanitizeKolMediaKitAsset(raw: Partial<KolMediaKitAsset>, fallbackId?: string): KolMediaKitAsset | null {
  const title = String(raw.title || '').trim().slice(0, 120);
  const captionTemplate = String(raw.captionTemplate || '').trim().slice(0, 1200);
  if (!title || !captionTemplate) return null;
  const id = String(raw.id || fallbackId || `mk-${Date.now()}`).trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  if (!id) return null;
  const mediaType: KolMediaKitAsset['mediaType'] =
    raw.mediaType === 'video' || raw.mediaType === 'pack' ? raw.mediaType : 'image';
  const mediaUrl = String(raw.mediaUrl || '').trim().slice(0, 500);
  const productCode = String(raw.productCode || '').trim().toUpperCase().slice(0, 40);
  const hashtags = String(raw.hashtags || '').trim().slice(0, 240);
  return {
    id,
    title,
    mediaType,
    mediaUrl,
    ...(productCode ? { productCode } : {}),
    captionTemplate,
    hashtags,
    updatedAt: String(raw.updatedAt || new Date().toISOString()).slice(0, 40),
  };
}

export { variantStockKey };
