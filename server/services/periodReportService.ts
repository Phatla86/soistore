import type { AdminExpense, Order, Product, ReturnRequest, ShopInfo } from '../../src/types';
import { computePerSizeLowStock, type LowStockVariantItem } from '../../src/utils/adminOps';
import type { PosReceiptRecord } from '../../src/utils/features';
import {
  buildRealEmployeeIndex,
  DEFAULT_OT_HOURLY_RATE,
  isDemoHrEmail,
  isDemoHrEmployee,
  isHrSeedRecordId,
  isRecordMatchingRealEmployee,
  type OtRequestRecord,
} from '../../src/utils/hrWorkforce';
import {
  getAdminFirestore,
  getAuthoritativeShopInfo,
  getCollectionDocs,
  isFirestoreConnected,
} from '../repositories/firestoreRepository';
import { guestOrdersStore, guestReturnRequestsStore } from '../repositories/orderRepository';
import {
  DAILY_REPORT_CHANNEL_TIMEOUT_MS,
  DAILY_SUMMARY_SEND_HOUR,
  DAILY_SUMMARY_SEND_MINUTE,
  DEFAULT_REPORT_EMAIL,
  getDailySummaryState,
  getVietnamDateParts,
  isValidReportEmail,
  persistReportStatePatch,
  resolveReportTriggerType,
  toTimestampMs,
  type DailySummaryStateDoc,
  type ReportTriggerType,
} from './dailySummaryService';
import { getExtensionsPosReceipts, getHrRangeData } from './dailySummarySources';
import {
  DEFAULT_DEPARTMENT_SENDERS,
  escapeHtmlText,
  formatSafeFromHeader,
  resolveDepartmentSender,
  sendTransactionalEmail,
} from './emailService';
import { dispatchShopAlert } from './telegramService';

export type PeriodReportScope = 'weekly' | 'monthly';

export const REPORT_BRAND_LOGO_URL = 'https://soistore.id.vn/assets/branding/icon-vintage.png';
export const INTERNAL_REPORT_SENDER_NAME = 'SỢI STORE · Nội bộ';
export const INTERNAL_REPORT_FROM_EMAIL = DEFAULT_DEPARTMENT_SENDERS.hr.fromEmail;
const PERIOD_LOCK_TTL_MS = 90_000;

export function resolveInternalReportEmailSender(): {
  department: 'hr';
  fromName: string;
  fromEmail: string;
  fromHeader: string;
  replyTo: string;
} {
  const hrSender = resolveDepartmentSender('hr');
  return {
    department: 'hr',
    fromName: INTERNAL_REPORT_SENDER_NAME,
    fromEmail: hrSender.fromEmail,
    fromHeader: formatSafeFromHeader(INTERNAL_REPORT_SENDER_NAME, hrSender.fromEmail),
    replyTo: hrSender.replyTo,
  };
}

export interface PeriodRangeInfo {
  scope: PeriodReportScope;
  key: string; // YYYY-Www or YYYY-MM
  startYmd: string;
  endYmd: string;
  displayStart: string; // DD/MM/YYYY
  displayEnd: string; // DD/MM/YYYY
  displayRange: string; // DD/MM - DD/MM/YYYY
  subjectLabel: string; // Tuần (DD/MM - DD/MM/YYYY) or Tháng MM/YYYY
  headingLabel: string;
  prevKey: string;
  prevStartYmd: string;
  prevEndYmd: string;
}

export interface TopSellingProductItem {
  productId: string;
  name: string;
  quantity: number;
  revenue: number;
}

export interface PeriodReportMetrics {
  scope: PeriodReportScope;
  range: PeriodRangeInfo;
  hasPreviousData: boolean;
  previousRevenue: number;
  previousOrdersCount: number;
  previousAov: number;
  onlineCompletedOrders: number;
  onlineValidOrders: number;
  onlineTotalOrders: number;
  onlineRevenue: number;
  posCompletedOrders: number;
  posTotalOrders: number;
  posRevenue: number;
  completedOrdersCount: number;
  validOrdersCount: number;
  totalOrdersCount: number;
  cancelledOrdersCount: number;
  totalRevenue: number;
  aov: number;
  revenueChangePct: number | null;
  ordersChangePct: number | null;
  aovChangePct: number | null;
  estimatedCogs: number;
  totalExpenses: number;
  approvedOtHours: number;
  approvedOtCount: number;
  approvedOtCost: number;
  estimatedNetProfit: number;
  pendingOrdersCount: number;
  pendingReturnsCount: number;
  topProducts: TopSellingProductItem[];
  lowStockCount: number;
  lowStockItems: LowStockVariantItem[];
}

export interface ChannelDeliveryStatus {
  ok: boolean;
  skipped?: boolean;
  provider?: string;
  recipient?: string;
  error?: string;
}

export interface PeriodReportDelivery {
  telegram: ChannelDeliveryStatus;
  email: ChannelDeliveryStatus;
  partial: boolean;
}

export interface PeriodReportRunResult {
  ok: boolean;
  scope: PeriodReportScope;
  sent: boolean;
  skipped: boolean;
  skippedDuplicate: boolean;
  skippedReason?: 'disabled' | 'not_due' | 'already_sent_scheduled' | 'in_flight';
  triggerType: ReportTriggerType;
  periodKey: string;
  displayRange: string;
  warning?: string;
  reason?: string;
  delivery?: PeriodReportDelivery;
  metrics: PeriodReportMetrics;
  telegramText: string;
  emailSubject: string;
  state: DailySummaryStateDoc;
}

function parseYmdParts(ymd: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) {
    const vn = getVietnamDateParts();
    return parseYmdParts(vn.dateYmd);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function formatYmdUtc(utcDate: Date): string {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const { year, month, day } = parseYmdParts(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatYmdUtc(dt);
}

export function formatDisplayDate(ymd: string): string {
  const { year, month, day } = parseYmdParts(ymd);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

function formatShortDayMonth(ymd: string): string {
  const { month, day } = parseYmdParts(ymd);
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

/** Returns 0 = Sunday, 1 = Monday, ..., 6 = Saturday in strict VN calendar. */
export function getVietnamWeekday(input: Date | string | number = new Date()): number {
  const ymd = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? input
    : getVietnamDateParts(input).dateYmd;
  const { year, month, day } = parseYmdParts(ymd);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function isSundayInVietnam(now: Date | string | number = new Date()): boolean {
  return getVietnamWeekday(now) === 0;
}

export function isLastDayOfMonthInVietnam(now: Date | string | number = new Date()): boolean {
  const ymd = typeof now === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(now)
    ? now
    : getVietnamDateParts(now).dateYmd;
  const tomorrowYmd = addDaysYmd(ymd, 1);
  return tomorrowYmd.endsWith('-01');
}

function computeIsoWeekKey(ymd: string): string {
  const { year, month, day } = parseYmdParts(ymd);
  const target = new Date(Date.UTC(year, month - 1, day));
  const dayNr = (target.getUTCDay() + 6) % 7; // Mon=0 ... Sun=6
  target.setUTCDate(target.getUTCDate() - dayNr + 3); // Thursday in current ISO week
  const isoYear = target.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
  const firstThursdayDayNr = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstThursdayDayNr + 3);
  const weekNo = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function getIsoWeekRangeInfo(input: Date | string | number = new Date()): PeriodRangeInfo {
  const ymd = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? input
    : getVietnamDateParts(input).dateYmd;
  const weekday = getVietnamWeekday(ymd); // 0=Sun..6=Sat
  const offsetFromMonday = weekday === 0 ? 6 : weekday - 1;
  const startYmd = addDaysYmd(ymd, -offsetFromMonday);
  const endYmd = addDaysYmd(startYmd, 6);
  const prevStartYmd = addDaysYmd(startYmd, -7);
  const prevEndYmd = addDaysYmd(startYmd, -1);
  const key = computeIsoWeekKey(startYmd);
  const prevKey = computeIsoWeekKey(prevStartYmd);
  const displayRange = `${formatShortDayMonth(startYmd)} - ${formatDisplayDate(endYmd)}`;

  return {
    scope: 'weekly',
    key,
    startYmd,
    endYmd,
    displayStart: formatDisplayDate(startYmd),
    displayEnd: formatDisplayDate(endYmd),
    displayRange,
    subjectLabel: `Tuần (${displayRange})`,
    headingLabel: `Báo cáo doanh thu Tuần (${displayRange})`,
    prevKey,
    prevStartYmd,
    prevEndYmd,
  };
}

export function getMonthRangeInfo(input: Date | string | number = new Date()): PeriodRangeInfo {
  const ymd = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? input
    : getVietnamDateParts(input).dateYmd;
  const { year, month } = parseYmdParts(ymd);
  const mm = String(month).padStart(2, '0');
  const lastDayDate = new Date(Date.UTC(year, month, 0));
  const startYmd = `${year}-${mm}-01`;
  const endYmd = formatYmdUtc(lastDayDate);
  const prevMonthLastDate = new Date(Date.UTC(year, month - 1, 0));
  const prevYear = prevMonthLastDate.getUTCFullYear();
  const prevMonth = String(prevMonthLastDate.getUTCMonth() + 1).padStart(2, '0');
  const prevStartYmd = `${prevYear}-${prevMonth}-01`;
  const prevEndYmd = formatYmdUtc(prevMonthLastDate);
  const key = `${year}-${mm}`;
  const prevKey = `${prevYear}-${prevMonth}`;
  const displayRange = `${formatShortDayMonth(startYmd)} - ${formatDisplayDate(endYmd)}`;

  return {
    scope: 'monthly',
    key,
    startYmd,
    endYmd,
    displayStart: formatDisplayDate(startYmd),
    displayEnd: formatDisplayDate(endYmd),
    displayRange,
    subjectLabel: `Tháng ${mm}/${year}`,
    headingLabel: `Báo cáo doanh thu Tháng ${mm}/${year}`,
    prevKey,
    prevStartYmd,
    prevEndYmd,
  };
}

export function getPeriodRangeInfo(
  scope: PeriodReportScope,
  input: Date | string | number = new Date(),
): PeriodRangeInfo {
  return scope === 'weekly' ? getIsoWeekRangeInfo(input) : getMonthRangeInfo(input);
}

export function isWithinVietnamDateRange(
  rawTimestamp: unknown,
  startYmd: string,
  endYmd: string,
): boolean {
  const ms = toTimestampMs(rawTimestamp);
  if (ms <= 0) return false;
  const ymd = getVietnamDateParts(ms).dateYmd;
  return ymd >= startYmd && ymd <= endYmd;
}

function hasReachedScheduledTime(
  vnHour: number,
  vnMinute: number,
  targetHour: number,
  targetMinute: number,
): boolean {
  return vnHour > targetHour || (vnHour === targetHour && vnMinute >= targetMinute);
}

export function shouldSendWeeklyReport(params: {
  enabled: boolean;
  now?: Date;
  lastWeeklySentKey?: string | null;
  targetHour?: number;
  targetMinute?: number;
}): boolean {
  if (!params.enabled) return false;
  const now = params.now || new Date();
  const vn = getVietnamDateParts(now);
  const targetHour = params.targetHour ?? DAILY_SUMMARY_SEND_HOUR;
  const targetMinute = params.targetMinute ?? DAILY_SUMMARY_SEND_MINUTE;
  if (!isSundayInVietnam(vn.dateYmd)) return false;
  if (!hasReachedScheduledTime(vn.hour, vn.minute, targetHour, targetMinute)) return false;
  const range = getIsoWeekRangeInfo(vn.dateYmd);
  return (params.lastWeeklySentKey || '').trim() !== range.key;
}

export function shouldSendMonthlyReport(params: {
  enabled: boolean;
  now?: Date;
  lastMonthlySentKey?: string | null;
  targetHour?: number;
  targetMinute?: number;
}): boolean {
  if (!params.enabled) return false;
  const now = params.now || new Date();
  const vn = getVietnamDateParts(now);
  const targetHour = params.targetHour ?? DAILY_SUMMARY_SEND_HOUR;
  const targetMinute = params.targetMinute ?? DAILY_SUMMARY_SEND_MINUTE;
  if (!isLastDayOfMonthInVietnam(vn.dateYmd)) return false;
  if (!hasReachedScheduledTime(vn.hour, vn.minute, targetHour, targetMinute)) return false;
  const range = getMonthRangeInfo(vn.dateYmd);
  return (params.lastMonthlySentKey || '').trim() !== range.key;
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous <= 0) return null;
  const pct = ((current - previous) / previous) * 100;
  return Math.round(pct * 10) / 10;
}

export function formatDeltaLabel(pct: number | null): string {
  if (pct === null) return 'Chưa có kỳ trước';
  if (pct > 0) return `+${pct.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
  if (pct < 0) return `${pct.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
  return '0%';
}

function fmtVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString('vi-VN')}₫`;
}

function fmtHours(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/\.0+$/, '');
}

function sanitizeConciseError(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw ?? 'Lỗi không xác định khi gửi báo cáo.');
  return text.replace(/\s+/g, ' ').trim().slice(0, 240);
}

function summarizeRevenueForRange(params: {
  startYmd: string;
  endYmd: string;
  orders: Order[];
  posReceipts: PosReceiptRecord[];
  costByProductId: Map<string, number>;
}): {
  onlineCompletedOrders: number;
  onlineValidOrders: number;
  onlineTotalOrders: number;
  onlineRevenue: number;
  onlineCogs: number;
  posCompletedOrders: number;
  posTotalOrders: number;
  posRevenue: number;
  posCogs: number;
  cancelledOrdersCount: number;
  productStats: Map<string, TopSellingProductItem>;
} {
  const { startYmd, endYmd, orders, posReceipts, costByProductId } = params;
  let onlineCompletedOrders = 0;
  let onlineValidOrders = 0;
  let onlineTotalOrders = 0;
  let onlineRevenue = 0;
  let onlineCogs = 0;
  let cancelledOrdersCount = 0;
  const productStats = new Map<string, TopSellingProductItem>();

  const addProductStat = (productId: string, name: string, quantity: number, revenue: number) => {
    if (quantity <= 0) return;
    const key = (productId || name || '').trim().toLowerCase();
    if (!key) return;
    const existing = productStats.get(key);
    if (existing) {
      existing.quantity += quantity;
      existing.revenue += revenue;
      if (!existing.name && name) existing.name = name;
    } else {
      productStats.set(key, {
        productId: productId || key,
        name: name.trim() || 'Sản phẩm',
        quantity,
        revenue,
      });
    }
  };

  for (const o of orders) {
    if (!isWithinVietnamDateRange(o.createdAt, startYmd, endYmd)) continue;
    onlineTotalOrders += 1;
    if (o.status === 'cancelled') {
      cancelledOrdersCount += 1;
      continue;
    }
    onlineValidOrders += 1;
    if (o.status === 'delivered') onlineCompletedOrders += 1;
    onlineRevenue += Math.max(0, Math.round(Number(o.total) || 0));

    for (const item of o.items ?? []) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      if (qty <= 0) continue;
      const unitPrice = Math.max(0, Math.round(Number(item.price) || 0));
      const fallbackCost = Math.round(unitPrice * 0.45);
      const itemCost =
        typeof item.costPrice === 'number' && Number.isFinite(item.costPrice) && item.costPrice > 0
          ? Math.round(item.costPrice)
          : (costByProductId.get(item.productId) ?? fallbackCost);
      onlineCogs += itemCost * qty;
      addProductStat(item.productId, item.name || 'Sản phẩm', qty, unitPrice * qty);
    }
  }

  let posCompletedOrders = 0;
  let posTotalOrders = 0;
  let posRevenue = 0;
  let posCogs = 0;

  for (const r of posReceipts) {
    if (!isWithinVietnamDateRange(r.createdAt, startYmd, endYmd)) continue;
    posTotalOrders += 1;
    posCompletedOrders += 1;
    posRevenue += Math.max(0, Math.round(Number(r.total) || 0));

    for (const item of r.items ?? []) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      if (qty <= 0) continue;
      const unitPrice = Math.max(0, Math.round(Number(item.unitPrice) || 0));
      const fallbackCost = Math.round(unitPrice * 0.45);
      const unitCost = costByProductId.get(item.productId) ?? fallbackCost;
      posCogs += unitCost * qty;
      addProductStat(item.productId, item.name || 'Sản phẩm POS', qty, unitPrice * qty);
    }
  }

  return {
    onlineCompletedOrders,
    onlineValidOrders,
    onlineTotalOrders,
    onlineRevenue,
    onlineCogs,
    posCompletedOrders,
    posTotalOrders,
    posRevenue,
    posCogs,
    cancelledOrdersCount,
    productStats,
  };
}

export function aggregatePeriodReportMetrics(params: {
  range: PeriodRangeInfo;
  orders: Order[];
  posReceipts: PosReceiptRecord[];
  returnRequests: ReturnRequest[];
  products: Product[];
  expenses?: AdminExpense[];
  otRequests: OtRequestRecord[];
  activeEmployees?: Array<{ id?: string; email?: string; fullName?: string; active?: boolean }>;
}): PeriodReportMetrics {
  const {
    range,
    orders,
    posReceipts,
    returnRequests,
    products,
    expenses = [],
    otRequests,
    activeEmployees,
  } = params;

  const costByProductId = new Map<string, number>();
  for (const p of products) {
    if (!p?.id) continue;
    const unitCost =
      typeof p.costPrice === 'number' && Number.isFinite(p.costPrice) && p.costPrice > 0
        ? Math.round(p.costPrice)
        : Math.round(Math.max(0, Number(p.price) || 0) * 0.45);
    costByProductId.set(p.id, unitCost);
  }

  const current = summarizeRevenueForRange({
    startYmd: range.startYmd,
    endYmd: range.endYmd,
    orders,
    posReceipts,
    costByProductId,
  });

  const previous = summarizeRevenueForRange({
    startYmd: range.prevStartYmd,
    endYmd: range.prevEndYmd,
    orders,
    posReceipts,
    costByProductId,
  });

  const totalRevenue = current.onlineRevenue + current.posRevenue;
  const completedOrdersCount = current.onlineCompletedOrders + current.posCompletedOrders;
  const validOrdersCount = current.onlineValidOrders + current.posTotalOrders;
  const totalOrdersCount = current.onlineTotalOrders + current.posTotalOrders;
  const aov = validOrdersCount > 0 ? Math.round(totalRevenue / validOrdersCount) : 0;

  const previousRevenue = previous.onlineRevenue + previous.posRevenue;
  const previousOrdersCount = previous.onlineValidOrders + previous.posTotalOrders;
  const previousAov = previousOrdersCount > 0 ? Math.round(previousRevenue / previousOrdersCount) : 0;
  const hasPreviousData = previousOrdersCount > 0 || previousRevenue > 0;

  let totalExpenses = 0;
  for (const ex of expenses) {
    const expDate = typeof ex.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(ex.date)
      ? ex.date.slice(0, 10)
      : null;
    const inRange = expDate
      ? expDate >= range.startYmd && expDate <= range.endYmd
      : isWithinVietnamDateRange(ex.createdAt, range.startYmd, range.endYmd);
    if (!inRange) continue;
    const amt = Number(ex.amount) || 0;
    if (amt > 0) totalExpenses += Math.round(amt);
  }

  const realIndex = Array.isArray(activeEmployees) ? buildRealEmployeeIndex(activeEmployees) : null;
  const isRealHrRecord = (rec: {
    id?: string;
    employeeId?: string;
    employeeEmail?: string;
    employeeName?: string;
  }): boolean => {
    if (isHrSeedRecordId(rec.id)) return false;
    if (isDemoHrEmail(rec.employeeEmail)) return false;
    if (isDemoHrEmployee({ id: rec.employeeId, email: rec.employeeEmail, fullName: rec.employeeName })) {
      return false;
    }
    if (realIndex) {
      return isRecordMatchingRealEmployee(rec, realIndex);
    }
    return true;
  };

  let approvedOtHours = 0;
  let approvedOtCount = 0;
  let approvedOtCost = 0;
  for (const ot of otRequests) {
    if (ot.status !== 'approved') continue;
    if (!ot.date || ot.date < range.startYmd || ot.date > range.endYmd) continue;
    if (!isRealHrRecord(ot)) continue;
    const hours = Math.max(0, Number(ot.hours) || 0);
    if (hours <= 0) continue;
    const hourlyRate =
      typeof ot.ratePerHour === 'number' && Number.isFinite(ot.ratePerHour) && ot.ratePerHour > 0
        ? Math.round(ot.ratePerHour)
        : DEFAULT_OT_HOURLY_RATE;
    approvedOtHours += hours;
    approvedOtCount += 1;
    approvedOtCost += Math.round(hours * hourlyRate);
  }
  approvedOtHours = Math.round(approvedOtHours * 100) / 100;

  const estimatedCogs = current.onlineCogs + current.posCogs;
  const estimatedNetProfit = totalRevenue - estimatedCogs - totalExpenses - approvedOtCost;

  const pendingOrdersCount = orders.filter((o) => o.status === 'pending').length;
  const pendingReturnsCount = returnRequests.filter((r) => r.status === 'pending').length;

  const topProducts = Array.from(current.productStats.values())
    .sort((a, b) => (b.revenue !== a.revenue ? b.revenue - a.revenue : b.quantity - a.quantity))
    .slice(0, 5);

  const lowStockItems = computePerSizeLowStock(products, 5);

  return {
    scope: range.scope,
    range,
    hasPreviousData,
    previousRevenue,
    previousOrdersCount,
    previousAov,
    onlineCompletedOrders: current.onlineCompletedOrders,
    onlineValidOrders: current.onlineValidOrders,
    onlineTotalOrders: current.onlineTotalOrders,
    onlineRevenue: current.onlineRevenue,
    posCompletedOrders: current.posCompletedOrders,
    posTotalOrders: current.posTotalOrders,
    posRevenue: current.posRevenue,
    completedOrdersCount,
    validOrdersCount,
    totalOrdersCount,
    cancelledOrdersCount: current.cancelledOrdersCount,
    totalRevenue,
    aov,
    revenueChangePct: hasPreviousData ? computeDeltaPct(totalRevenue, previousRevenue) : null,
    ordersChangePct: hasPreviousData ? computeDeltaPct(validOrdersCount, previousOrdersCount) : null,
    aovChangePct: hasPreviousData ? computeDeltaPct(aov, previousAov) : null,
    estimatedCogs,
    totalExpenses,
    approvedOtHours,
    approvedOtCount,
    approvedOtCost,
    estimatedNetProfit,
    pendingOrdersCount,
    pendingReturnsCount,
    topProducts,
    lowStockCount: lowStockItems.length,
    lowStockItems,
  };
}

export function buildPeriodReportEmailSubject(
  metrics: PeriodReportMetrics,
  brandName = 'SỢI STORE',
): string {
  const cleanBrand = (brandName || 'SỢI STORE').trim();
  return `[${cleanBrand}] Báo cáo doanh thu ${metrics.range.subjectLabel}`;
}

export function formatPeriodReportTelegram(
  metrics: PeriodReportMetrics,
  brandName = 'SỢI STORE',
): { title: string; lines: string[]; fullText: string } {
  const title = metrics.scope === 'weekly'
    ? `BAO CAO DOANH THU TUAN (${metrics.range.displayRange})`
    : `BAO CAO DOANH THU THANG ${metrics.range.key.slice(5)}/${metrics.range.key.slice(0, 4)}`;

  const revenueSection = [
    `━━ DOANH THU & HIỆU SUẤT ━━`,
    `• Tổng doanh thu: ${fmtVnd(metrics.totalRevenue)} (${formatDeltaLabel(metrics.revenueChangePct)} so với kỳ trước)`,
    `  ├ Online: ${fmtVnd(metrics.onlineRevenue)} (${metrics.onlineCompletedOrders}/${metrics.onlineTotalOrders} đơn hoàn thành)`,
    `  └ POS: ${fmtVnd(metrics.posRevenue)} (${metrics.posCompletedOrders}/${metrics.posTotalOrders} hóa đơn)`,
    `• Tổng đơn hoàn thành / tổng đơn: ${metrics.completedOrdersCount}/${metrics.totalOrdersCount} đơn`,
    `• Giá trị đơn TB (AOV): ${fmtVnd(metrics.aov)} (${formatDeltaLabel(metrics.aovChangePct)})`,
    `• Lãi ròng ước tính: ${fmtVnd(metrics.estimatedNetProfit)}`,
  ];

  const opsSection = [
    `━━ CHI PHÍ & OT ĐÃ DUYỆT ━━`,
    `• Giá vốn ước tính (COGS): ${fmtVnd(metrics.estimatedCogs)}`,
    ...(metrics.totalExpenses > 0 ? [`• Chi phí vận hành: ${fmtVnd(metrics.totalExpenses)}`] : []),
    `• OT đã duyệt: ${fmtHours(metrics.approvedOtHours)} giờ (${metrics.approvedOtCount} phiếu) · ${fmtVnd(metrics.approvedOtCost)}`,
    `• Đang chờ xử lý: ${metrics.pendingOrdersCount} đơn | ${metrics.pendingReturnsCount} yêu cầu đổi trả`,
  ];

  const topSection = [`━━ TOP 5 SẢN PHẨM BÁN CHẠY ━━`];
  if (metrics.topProducts.length === 0) {
    topSection.push(`• Chưa phát sinh đơn bán trong kỳ.`);
  } else {
    metrics.topProducts.forEach((p, idx) => {
      topSection.push(`${idx + 1}. ${p.name} — SL: ${p.quantity} | ${fmtVnd(p.revenue)}`);
    });
  }

  const stockSection = [`━━ CẢNH BÁO TỒN KHO (≤ 5) ━━`];
  if (metrics.lowStockItems.length === 0) {
    stockSection.push(`• Tất cả các size đều còn đủ hàng (> 5).`);
  } else {
    const preview = metrics.lowStockItems.slice(0, 8);
    for (const item of preview) {
      stockSection.push(`• ${item.productName} (${item.color} / ${item.size}): còn ${item.stock}`);
    }
    if (metrics.lowStockItems.length > preview.length) {
      stockSection.push(`• ... và ${metrics.lowStockItems.length - preview.length} size khác sắp hết.`);
    }
  }

  const heading = metrics.scope === 'weekly'
    ? `BÁO CÁO DOANH THU TUẦN (${metrics.range.displayRange})`
    : `BÁO CÁO DOANH THU THÁNG ${metrics.range.key.slice(5)}/${metrics.range.key.slice(0, 4)}`;

  const cleanLines = [...revenueSection, '', ...opsSection, '', ...topSection, '', ...stockSection];
  return {
    title: heading || title,
    lines: cleanLines,
    fullText: [`[${brandName}] ${heading}`, ...cleanLines].join('\n'),
  };
}

function renderDeltaBadgeHtml(pct: number | null): string {
  if (pct === null) {
    return `<span style="font-size:11px;color:#64748b;">Chưa có kỳ trước</span>`;
  }
  const color = pct > 0 ? '#047857' : pct < 0 ? '#b91c1c' : '#475569';
  const label = formatDeltaLabel(pct);
  return `<span style="font-size:11px;font-weight:600;color:${color};font-variant-numeric:tabular-nums;">${escapeHtmlText(label)} so với kỳ trước</span>`;
}

export function buildPeriodReportEmailContent(
  metrics: PeriodReportMetrics,
  shopInfo: Partial<ShopInfo>,
): { subject: string; text: string; html: string } {
  const brand = (shopInfo.brandName || 'SỢI STORE').trim();
  const safeBrand = escapeHtmlText(brand);
  const subject = buildPeriodReportEmailSubject(metrics, brand);
  const periodText = metrics.range.subjectLabel;
  const periodDateRange = metrics.range.displayRange;

  const topProductsRows = metrics.topProducts.length > 0
    ? metrics.topProducts
        .map(
          (item, index) => `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#64748b;font-variant-numeric:tabular-nums;width:32px;">${index + 1}</td>
            <td style="padding:10px 8px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;">${escapeHtmlText(item.name)}</td>
            <td align="right" style="padding:10px 10px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;white-space:nowrap;">${item.quantity}</td>
            <td align="right" style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;font-variant-numeric:tabular-nums;white-space:nowrap;">${escapeHtmlText(fmtVnd(item.revenue))}</td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="4" style="padding:14px 12px;font-size:13px;color:#64748b;text-align:center;">Chưa có dữ liệu sản phẩm bán ra trong kỳ.</td></tr>`;

  const lowStockPreview = metrics.lowStockItems.slice(0, 15);
  const lowStockRows = lowStockPreview.length > 0
    ? lowStockPreview
        .map(
          (item) => `
          <tr>
            <td style="padding:9px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#0f172a;">${escapeHtmlText(item.productName)}</td>
            <td style="padding:9px 8px;border-bottom:1px solid #f1f5f9;font-size:12px;color:#475569;white-space:nowrap;">${escapeHtmlText(item.color)} / ${escapeHtmlText(item.size)}</td>
            <td align="right" style="padding:9px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:700;color:${item.stock <= 0 ? '#b91c1c' : '#b45309'};font-variant-numeric:tabular-nums;white-space:nowrap;">${item.stock}</td>
          </tr>`,
        )
        .join('')
    : `<tr><td colspan="3" style="padding:14px 12px;font-size:13px;color:#047857;text-align:center;">Tất cả các size đều còn đủ hàng (&gt; 5).</td></tr>`;

  const extraLowStockNote = metrics.lowStockItems.length > lowStockPreview.length
    ? `<p style="margin:8px 0 0;font-size:12px;color:#64748b;">Và ${metrics.lowStockItems.length - lowStockPreview.length} biến thể size khác đang ở mức tồn thấp (≤ 5).</p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtmlText(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:620px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:20px 24px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" width="48" style="width:48px;padding-right:12px;">
                    <img src="${REPORT_BRAND_LOGO_URL}" alt="${safeBrand}" width="40" height="40" style="display:block;width:40px;height:40px;border-radius:8px;border:1px solid #e2e8f0;" />
                  </td>
                  <td valign="middle">
                    <div style="font-size:11px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#64748b;">${safeBrand} · Báo cáo quản trị</div>
                    <div style="font-size:18px;font-weight:700;color:#0f172a;margin-top:2px;line-height:1.3;">Báo cáo doanh thu ${escapeHtmlText(periodText)}</div>
                    <div style="font-size:12px;color:#64748b;margin-top:2px;font-variant-numeric:tabular-nums;">Kỳ thống kê: ${escapeHtmlText(periodDateRange)} (GMT+7)</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;border-spacing:0;">
                <tr>
                  <td width="50%" valign="top" style="padding:0 6px 12px 0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;">
                      <tr>
                        <td style="padding:12px 14px;">
                          <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Tổng doanh thu</div>
                          <div style="margin-top:4px;font-size:18px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtmlText(fmtVnd(metrics.totalRevenue))}</div>
                          <div style="margin-top:3px;">${renderDeltaBadgeHtml(metrics.revenueChangePct)}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td width="50%" valign="top" style="padding:0 0 12px 6px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;">
                      <tr>
                        <td style="padding:12px 14px;">
                          <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Đơn hoàn thành / Tổng</div>
                          <div style="margin-top:4px;font-size:18px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${metrics.completedOrdersCount} / ${metrics.totalOrdersCount}</div>
                          <div style="margin-top:3px;">${renderDeltaBadgeHtml(metrics.ordersChangePct)}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td width="50%" valign="top" style="padding:0 6px 0 0;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;">
                      <tr>
                        <td style="padding:12px 14px;">
                          <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Giá trị đơn TB (AOV)</div>
                          <div style="margin-top:4px;font-size:18px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtmlText(fmtVnd(metrics.aov))}</div>
                          <div style="margin-top:3px;">${renderDeltaBadgeHtml(metrics.aovChangePct)}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td width="50%" valign="top" style="padding:0 0 0 6px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;">
                      <tr>
                        <td style="padding:12px 14px;">
                          <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;color:#64748b;">Lãi ròng ước tính</div>
                          <div style="margin-top:4px;font-size:18px;font-weight:700;color:${metrics.estimatedNetProfit >= 0 ? '#047857' : '#b91c1c'};font-variant-numeric:tabular-nums;">${escapeHtmlText(fmtVnd(metrics.estimatedNetProfit))}</div>
                          <div style="margin-top:3px;font-size:11px;color:#64748b;font-variant-numeric:tabular-nums;">OT duyệt: ${escapeHtmlText(fmtHours(metrics.approvedOtHours))}h (${escapeHtmlText(fmtVnd(metrics.approvedOtCost))})</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <div style="margin-top:22px;font-size:13px;font-weight:700;color:#0f172a;letter-spacing:0.2px;">Phân bổ doanh thu Online và POS</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;overflow:hidden;">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th align="left" style="padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Kênh bán</th>
                    <th align="right" style="padding:9px 10px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Hoàn thành / Tổng</th>
                    <th align="right" style="padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Doanh thu</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;">Online (Web)</td>
                    <td align="right" style="padding:10px 10px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">${metrics.onlineCompletedOrders} / ${metrics.onlineTotalOrders}</td>
                    <td align="right" style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtmlText(fmtVnd(metrics.onlineRevenue))}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;">POS tại cửa hàng</td>
                    <td align="right" style="padding:10px 10px;border-bottom:1px solid #f1f5f9;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">${metrics.posCompletedOrders} / ${metrics.posTotalOrders}</td>
                    <td align="right" style="padding:10px 12px;border-bottom:1px solid #f1f5f9;font-size:13px;font-weight:600;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtmlText(fmtVnd(metrics.posRevenue))}</td>
                  </tr>
                  <tr style="background:#f8fafc;">
                    <td style="padding:10px 12px;font-size:13px;font-weight:700;color:#0f172a;">Tổng cộng</td>
                    <td align="right" style="padding:10px 10px;font-size:13px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${metrics.completedOrdersCount} / ${metrics.totalOrdersCount}</td>
                    <td align="right" style="padding:10px 12px;font-size:13px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtmlText(fmtVnd(metrics.totalRevenue))}</td>
                  </tr>
                </tbody>
              </table>

              <div style="margin-top:16px;padding:12px 14px;border:1px solid #e2e8f0;border-radius:8px;background:#ffffff;font-size:12px;line-height:1.65;color:#334155;font-variant-numeric:tabular-nums;">
                <strong>Chi tiết chi phí ước tính:</strong>
                COGS: ${escapeHtmlText(fmtVnd(metrics.estimatedCogs))} &nbsp;·&nbsp;
                Chi phí vận hành: ${escapeHtmlText(fmtVnd(metrics.totalExpenses))} &nbsp;·&nbsp;
                OT đã duyệt: ${escapeHtmlText(fmtHours(metrics.approvedOtHours))} giờ (${metrics.approvedOtCount} phiếu, ${escapeHtmlText(fmtVnd(metrics.approvedOtCost))})
                <br />
                <strong>Tồn đọng hiện tại:</strong> ${metrics.pendingOrdersCount} đơn chờ duyệt &nbsp;·&nbsp; ${metrics.pendingReturnsCount} yêu cầu đổi trả chờ duyệt
              </div>

              <div style="margin-top:22px;font-size:13px;font-weight:700;color:#0f172a;letter-spacing:0.2px;">Top 5 sản phẩm bán chạy</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;overflow:hidden;">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th align="left" style="padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">#</th>
                    <th align="left" style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Sản phẩm</th>
                    <th align="right" style="padding:9px 10px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">SL</th>
                    <th align="right" style="padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Doanh thu</th>
                  </tr>
                </thead>
                <tbody>
                  ${topProductsRows}
                </tbody>
              </table>

              <div style="margin-top:22px;font-size:13px;font-weight:700;color:#0f172a;letter-spacing:0.2px;">Cảnh báo tồn kho thấp (≤ 5 theo size)</div>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;border:1px solid #e2e8f0;border-radius:8px;border-collapse:collapse;overflow:hidden;">
                <thead>
                  <tr style="background:#f8fafc;">
                    <th align="left" style="padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Sản phẩm</th>
                    <th align="left" style="padding:9px 8px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Màu / Size</th>
                    <th align="right" style="padding:9px 12px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:600;text-transform:uppercase;color:#64748b;">Còn lại</th>
                  </tr>
                </thead>
                <tbody>
                  ${lowStockRows}
                </tbody>
              </table>
              ${extraLowStockNote}
            </td>
          </tr>

          <tr>
            <td style="padding:14px 24px;border-top:1px solid #e2e8f0;background:#f8fafc;font-size:11px;color:#64748b;line-height:1.5;">
              Email báo cáo tự động từ hệ thống quản trị ${safeBrand}. Mọi số liệu được tổng hợp trực tiếp từ đơn hàng Online, hóa đơn POS, chi phí vận hành, tồn kho và OT đã duyệt theo múi giờ Việt Nam (Asia/Ho_Chi_Minh).
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const plainText = formatPeriodReportTelegram(metrics, brand).fullText;
  return { subject, text: plainText, html };
}

export async function computeLivePeriodReport(
  scope: PeriodReportScope,
  now = new Date(),
): Promise<{
  metrics: PeriodReportMetrics;
  telegram: { title: string; lines: string[]; fullText: string };
  email: { subject: string; text: string; html: string };
  shopInfo: ShopInfo;
}> {
  const range = getPeriodRangeInfo(scope, now);
  const shopInfo = await getAuthoritativeShopInfo();

  const orderMap = new Map<string, Order>();
  for (const g of guestOrdersStore) {
    if (g.order?.id) orderMap.set(g.order.id, g.order);
  }
  const returnMap = new Map<string, ReturnRequest>();
  for (const r of guestReturnRequestsStore) {
    if (r?.id) returnMap.set(r.id, r);
  }

  let products: Product[] = [];
  let expenses: AdminExpense[] = [];

  if (isFirestoreConnected()) {
    const orderLimit = scope === 'monthly' ? 2000 : 1000;
    const [fsOrders, fsReturns, fsProducts, fsExpenses] = await Promise.all([
      getCollectionDocs<Order>('orders', orderLimit),
      getCollectionDocs<ReturnRequest>('returnRequests', 500),
      getCollectionDocs<Product>('products', 500),
      getCollectionDocs<AdminExpense>('expenses', 500),
    ]);
    for (const entry of fsOrders) {
      const o = { ...entry.data, id: entry.data.id || entry.id };
      if (o.id) orderMap.set(o.id, o);
    }
    for (const entry of fsReturns) {
      const r = { ...entry.data, id: entry.data.id || entry.id };
      if (r.id) returnMap.set(r.id, r);
    }
    products = fsProducts.map((d) => ({ ...d.data, id: d.data.id || d.id }));
    expenses = fsExpenses.map((d) => ({ ...d.data, id: d.data.id || d.id }));
  }

  const posReceipts = getExtensionsPosReceipts();
  const hrRange = getHrRangeData(range.startYmd, range.endYmd);

  const metrics = aggregatePeriodReportMetrics({
    range,
    orders: Array.from(orderMap.values()),
    posReceipts,
    returnRequests: Array.from(returnMap.values()),
    products,
    expenses,
    otRequests: hrRange.otRequests,
    activeEmployees: hrRange.activeEmployees,
  });

  const brandName = shopInfo.brandName || 'SỢI STORE';
  const telegram = formatPeriodReportTelegram(metrics, brandName);
  const email = buildPeriodReportEmailContent(metrics, shopInfo);

  return { metrics, telegram, email, shopInfo };
}

const inFlightScheduledPeriodPromises: Record<PeriodReportScope, Promise<PeriodReportRunResult> | null> = {
  weekly: null,
  monthly: null,
};

const fallbackPeriodLocks = new Map<
  string,
  { status: 'in_flight' | 'completed' | 'failed'; inFlightUntilMs: number }
>();

function getScheduledPeriodLockKey(scope: PeriodReportScope, periodKey: string): string {
  return scope === 'weekly' ? `scheduledWeeklySent_${periodKey}` : `scheduledMonthlySent_${periodKey}`;
}

function withPeriodChannelTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timeout (${timeoutMs}ms)`)), timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    task.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

async function tryAcquireScheduledPeriodLock(
  scope: PeriodReportScope,
  periodKey: string,
  actor: string,
): Promise<
  | {
      acquired: true;
      markCompleted: (delivery: PeriodReportDelivery) => Promise<void>;
      markFailed: (error: string, delivery?: PeriodReportDelivery) => Promise<void>;
    }
  | { acquired: false; reason: 'already_sent_scheduled' | 'in_flight' }
> {
  const lockKey = getScheduledPeriodLockKey(scope, periodKey);
  const nowMs = Date.now();
  const db = getAdminFirestore();
  if (!db || !isFirestoreConnected()) {
    const existing = fallbackPeriodLocks.get(lockKey);
    if (existing?.status === 'completed') {
      return { acquired: false, reason: 'already_sent_scheduled' };
    }
    if (existing?.status === 'in_flight' && existing.inFlightUntilMs > nowMs) {
      return { acquired: false, reason: 'in_flight' };
    }
    fallbackPeriodLocks.set(lockKey, { status: 'in_flight', inFlightUntilMs: nowMs + PERIOD_LOCK_TTL_MS });
    return {
      acquired: true,
      markCompleted: async () => {
        fallbackPeriodLocks.set(lockKey, { status: 'completed', inFlightUntilMs: 0 });
      },
      markFailed: async () => {
        fallbackPeriodLocks.set(lockKey, { status: 'failed', inFlightUntilMs: 0 });
      },
    };
  }

  const ref = db.collection('serverState').doc(lockKey);
  try {
    const lockResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists ? (snap.data() as Record<string, unknown> | undefined) : undefined;
      if (data?.status === 'completed') {
        return { acquired: false as const, reason: 'already_sent_scheduled' as const };
      }
      if (
        data?.status === 'in_flight' &&
        typeof data?.inFlightUntilMs === 'number' &&
        data.inFlightUntilMs > nowMs
      ) {
        return { acquired: false as const, reason: 'in_flight' as const };
      }
      tx.set(
        ref,
        {
          lockKey,
          scope,
          periodKey,
          status: 'in_flight',
          startedAtMs: nowMs,
          inFlightUntilMs: nowMs + PERIOD_LOCK_TTL_MS,
          actor,
          error: null,
          updatedAt: new Date(nowMs).toISOString(),
        },
        { merge: true },
      );
      return { acquired: true as const };
    });

    if (!lockResult.acquired) return lockResult;
    return {
      acquired: true,
      markCompleted: async (delivery) => {
        try {
          const completedAt = new Date().toISOString();
          await ref.set(
            {
              lockKey,
              scope,
              periodKey,
              status: 'completed',
              inFlightUntilMs: 0,
              completedAt,
              actor,
              channels: { telegram: delivery.telegram, email: delivery.email },
              error: null,
              updatedAt: completedAt,
            },
            { merge: true },
          );
        } catch {
          // Non-fatal lock status update
        }
      },
      markFailed: async (error, delivery) => {
        try {
          const failedAt = new Date().toISOString();
          await ref.set(
            {
              lockKey,
              scope,
              periodKey,
              status: 'failed',
              inFlightUntilMs: 0,
              failedAt,
              actor,
              ...(delivery ? { channels: { telegram: delivery.telegram, email: delivery.email } } : {}),
              error,
              updatedAt: failedAt,
            },
            { merge: true },
          );
        } catch {
          // Non-fatal lock cleanup
        }
      },
    };
  } catch {
    return {
      acquired: true,
      markCompleted: async () => {},
      markFailed: async () => {},
    };
  }
}

async function isScheduledPeriodCompleted(scope: PeriodReportScope, periodKey: string): Promise<boolean> {
  const lockKey = getScheduledPeriodLockKey(scope, periodKey);
  const db = getAdminFirestore();
  if (!db || !isFirestoreConnected()) {
    return fallbackPeriodLocks.get(lockKey)?.status === 'completed';
  }
  try {
    const snap = await db.collection('serverState').doc(lockKey).get();
    if (!snap.exists) return false;
    return snap.data()?.status === 'completed';
  } catch {
    return false;
  }
}

export async function runPeriodReport(params: {
  scope: PeriodReportScope;
  trigger: 'auto_22h' | 'cron' | 'manual';
  triggerType?: ReportTriggerType;
  actor?: string;
  force?: boolean;
  now?: Date;
  requireScheduleMatch?: boolean;
}): Promise<PeriodReportRunResult> {
  const { scope } = params;
  const triggerType: ReportTriggerType = resolveReportTriggerType({
    explicitTriggerType: params.triggerType,
    trigger: params.trigger,
    bodyForce: params.force,
  });

  if (triggerType === 'scheduled') {
    const existing = inFlightScheduledPeriodPromises[scope];
    if (existing) {
      return existing;
    }
  }

  const runner = async (): Promise<PeriodReportRunResult> => {
    const now = params.now || new Date();
    const currentState = await getDailySummaryState();
    const { metrics, telegram, email, shopInfo } = await computeLivePeriodReport(scope, now);
    const periodKey = metrics.range.key;
    const isEnabled = scope === 'weekly' ? currentState.weeklyEnabled : currentState.monthlyEnabled;
    const actor = params.actor || (triggerType === 'manual' ? 'manual' : params.trigger);
    const recipientEmail = isValidReportEmail(currentState.reportEmail)
      ? currentState.reportEmail.trim().toLowerCase()
      : DEFAULT_REPORT_EMAIL;

    if (triggerType === 'scheduled' && !isEnabled) {
      return {
        ok: true,
        scope,
        sent: false,
        skipped: true,
        skippedDuplicate: false,
        skippedReason: 'disabled',
        triggerType,
        periodKey,
        displayRange: metrics.range.displayRange,
        reason: 'disabled',
        metrics,
        telegramText: telegram.fullText,
        emailSubject: email.subject,
        state: currentState,
      };
    }

    if (params.requireScheduleMatch && triggerType === 'scheduled') {
      const due = scope === 'weekly'
        ? shouldSendWeeklyReport({
            enabled: isEnabled,
            now,
            lastWeeklySentKey: null,
            targetHour: currentState.hour,
            targetMinute: currentState.minute,
          })
        : shouldSendMonthlyReport({
            enabled: isEnabled,
            now,
            lastMonthlySentKey: null,
            targetHour: currentState.hour,
            targetMinute: currentState.minute,
          });
      if (!due) {
        return {
          ok: true,
          scope,
          sent: false,
          skipped: true,
          skippedDuplicate: false,
          skippedReason: 'not_due',
          triggerType,
          periodKey,
          displayRange: metrics.range.displayRange,
          reason: 'not_due',
          metrics,
          telegramText: telegram.fullText,
          emailSubject: email.subject,
          state: currentState,
        };
      }
    }

    let markCompleted: (delivery: PeriodReportDelivery) => Promise<void> = async () => {};
    let markFailed: (error: string, delivery?: PeriodReportDelivery) => Promise<void> = async () => {};
    if (triggerType === 'scheduled') {
      const lock = await tryAcquireScheduledPeriodLock(scope, periodKey, actor);
      if (!lock.acquired) {
        return {
          ok: true,
          scope,
          sent: false,
          skipped: true,
          skippedDuplicate: lock.reason === 'already_sent_scheduled',
          skippedReason: lock.reason,
          triggerType,
          periodKey,
          displayRange: metrics.range.displayRange,
          reason: lock.reason,
          metrics,
          telegramText: telegram.fullText,
          emailSubject: email.subject,
          state: currentState,
        };
      }
      markCompleted = lock.markCompleted;
      markFailed = lock.markFailed;
    }

    try {
      const reportSender = resolveInternalReportEmailSender();

      const dispatchTelegram = async (): Promise<ChannelDeliveryStatus> => {
        try {
          const tgRes = await withPeriodChannelTimeout(
            dispatchShopAlert(shopInfo, 'daily_digest', telegram.title, telegram.lines),
            DAILY_REPORT_CHANNEL_TIMEOUT_MS,
            'Telegram',
          );
          return {
            ok: Boolean(tgRes.sentTelegram || tgRes.sentWebhook),
            ...(tgRes.warning ? { error: sanitizeConciseError(tgRes.warning) } : {}),
          };
        } catch (err) {
          return { ok: false, error: sanitizeConciseError(err) };
        }
      };

      const dispatchEmail = async (): Promise<ChannelDeliveryStatus> => {
        try {
          const emailRes = await withPeriodChannelTimeout(
            sendTransactionalEmail({
              to: recipientEmail,
              subject: email.subject,
              text: email.text,
              html: email.html,
              brandName: shopInfo.brandName || 'SỢI STORE',
              fromNameOverride: reportSender.fromName,
              department: reportSender.department,
              replyToOverride: reportSender.replyTo,
            }),
            DAILY_REPORT_CHANNEL_TIMEOUT_MS,
            'Email',
          );
          return {
            ok: Boolean(emailRes.ok),
            provider: emailRes.provider,
            recipient: recipientEmail,
            ...(emailRes.error ? { error: sanitizeConciseError(emailRes.error) } : {}),
          };
        } catch (err) {
          return {
            ok: false,
            recipient: recipientEmail,
            error: sanitizeConciseError(err),
          };
        }
      };

      const [telegramStatus, emailStatus] = await Promise.all([dispatchTelegram(), dispatchEmail()]);

      const anyDelivered = telegramStatus.ok || emailStatus.ok;
      const partial = anyDelivered && !(telegramStatus.ok && emailStatus.ok);
      const delivery: PeriodReportDelivery = {
        telegram: telegramStatus,
        email: emailStatus,
        partial,
      };
      const warnings: string[] = [];
      if (!telegramStatus.ok) warnings.push(`Telegram: ${telegramStatus.error || 'Chưa gửi được'}`);
      if (!emailStatus.ok) warnings.push(`Email: ${emailStatus.error || 'Chưa gửi được'}`);
      const warningText = warnings.length > 0 ? warnings.join(' | ') : undefined;

      if (triggerType === 'scheduled') {
        if (anyDelivered) {
          await markCompleted(delivery);
        } else {
          await markFailed(warningText || 'Cả Telegram và Email đều thất bại.', delivery);
        }
      }

      const nowIso = new Date().toISOString();
      const statePatch: Partial<DailySummaryStateDoc> =
        scope === 'weekly'
          ? {
              ...(anyDelivered
                ? {
                    ...(triggerType === 'scheduled' ? { lastWeeklySentKey: periodKey } : {}),
                    lastWeeklySentAt: nowIso,
                    lastWeeklyStatus: 'sent' as const,
                  }
                : { lastWeeklyStatus: 'error' as const }),
              lastWeeklyError: warningText ? sanitizeConciseError(warningText) : null,
              lastTrigger: triggerType === 'manual' ? 'manual' : params.trigger,
              lastActor: actor,
              updatedAt: nowIso,
            }
          : {
              ...(anyDelivered
                ? {
                    ...(triggerType === 'scheduled' ? { lastMonthlySentKey: periodKey } : {}),
                    lastMonthlySentAt: nowIso,
                    lastMonthlyStatus: 'sent' as const,
                  }
                : { lastMonthlyStatus: 'error' as const }),
              lastMonthlyError: warningText ? sanitizeConciseError(warningText) : null,
              lastTrigger: triggerType === 'manual' ? 'manual' : params.trigger,
              lastActor: actor,
              updatedAt: nowIso,
            };

      const nextState = await persistReportStatePatch(statePatch);

      return {
        ok: anyDelivered,
        scope,
        sent: anyDelivered,
        skipped: false,
        skippedDuplicate: false,
        triggerType,
        periodKey,
        displayRange: metrics.range.displayRange,
        reason: anyDelivered ? (partial ? 'partial_delivered' : 'delivered') : 'all_channels_failed',
        ...(warningText ? { warning: warningText } : {}),
        delivery,
        metrics,
        telegramText: telegram.fullText,
        emailSubject: email.subject,
        state: nextState,
      };
    } catch (err) {
      const warning = sanitizeConciseError(err);
      if (triggerType === 'scheduled') {
        await markFailed(warning);
      }
      const nowIso = new Date().toISOString();
      const errorPatch: Partial<DailySummaryStateDoc> =
        scope === 'weekly'
          ? {
              lastWeeklyStatus: 'error',
              lastWeeklyError: warning,
              lastTrigger: triggerType === 'manual' ? 'manual' : params.trigger,
              lastActor: actor,
              updatedAt: nowIso,
            }
          : {
              lastMonthlyStatus: 'error',
              lastMonthlyError: warning,
              lastTrigger: triggerType === 'manual' ? 'manual' : params.trigger,
              lastActor: actor,
              updatedAt: nowIso,
            };
      const nextState = await persistReportStatePatch(errorPatch);
      return {
        ok: false,
        scope,
        sent: false,
        skipped: false,
        skippedDuplicate: false,
        triggerType,
        periodKey,
        displayRange: metrics.range.displayRange,
        reason: 'all_channels_failed',
        warning,
        metrics,
        telegramText: telegram.fullText,
        emailSubject: email.subject,
        state: nextState,
      };
    }
  };

  if (triggerType === 'scheduled') {
    const promise = runner().finally(() => {
      inFlightScheduledPeriodPromises[scope] = null;
    });
    inFlightScheduledPeriodPromises[scope] = promise;
    return promise;
  }

  return runner();
}

export async function maybeRunDuePeriodReports(params: {
  trigger: 'auto_22h' | 'cron';
  actor?: string;
  now?: Date;
}): Promise<{
  weekly?: PeriodReportRunResult;
  monthly?: PeriodReportRunResult;
}> {
  const now = params.now || new Date();
  const state = await getDailySummaryState();
  const results: {
    weekly?: PeriodReportRunResult;
    monthly?: PeriodReportRunResult;
  } = {};

  const weekKey = getIsoWeekRangeInfo(now).key;
  const monthKey = getMonthRangeInfo(now).key;
  const [weeklyCompleted, monthlyCompleted] = await Promise.all([
    isScheduledPeriodCompleted('weekly', weekKey),
    isScheduledPeriodCompleted('monthly', monthKey),
  ]);

  if (
    !weeklyCompleted &&
    shouldSendWeeklyReport({
      enabled: state.weeklyEnabled,
      now,
      lastWeeklySentKey: null,
      targetHour: state.hour,
      targetMinute: state.minute,
    })
  ) {
    try {
      results.weekly = await runPeriodReport({
        scope: 'weekly',
        trigger: params.trigger,
        triggerType: 'scheduled',
        actor: params.actor,
        now,
        requireScheduleMatch: true,
      });
    } catch {
      // Fault-isolated: weekly error must never block monthly report
    }
  }

  if (
    !monthlyCompleted &&
    shouldSendMonthlyReport({
      enabled: state.monthlyEnabled,
      now,
      lastMonthlySentKey: null,
      targetHour: state.hour,
      targetMinute: state.minute,
    })
  ) {
    try {
      results.monthly = await runPeriodReport({
        scope: 'monthly',
        trigger: params.trigger,
        triggerType: 'scheduled',
        actor: params.actor,
        now,
        requireScheduleMatch: true,
      });
    } catch {
      // Fault-isolated: monthly error must never break daily/weekly caller
    }
  }

  return results;
}
