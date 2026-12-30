import crypto from 'crypto';
import type { AdminExpense, Order, Product, ReturnRequest, ShopInfo } from '../../src/types';
import { computePerSizeLowStock, type LowStockVariantItem } from '../../src/utils/adminOps';
import type { PosReceiptRecord } from '../../src/utils/features';
import {
  buildRealEmployeeIndex,
  isDemoHrEmail,
  isDemoHrEmployee,
  isHrSeedRecordId,
  isRecordMatchingRealEmployee,
  type AttendanceRecord,
  type OtRequestRecord,
} from '../../src/utils/hrWorkforce';
import { getExtensionsPosReceipts, getHrDailyData } from './dailySummarySources';
import {
  getAuthoritativeShopInfo,
  getCollectionDocs,
  getServerStateDoc,
  invalidateShopInfoCache,
  isFirestoreConnected,
  setCollectionDoc,
  setServerStateDoc,
} from '../repositories/firestoreRepository';
import { guestOrdersStore, guestReturnRequestsStore } from '../repositories/orderRepository';
import { dispatchShopAlert, resolveTelegramCredentials } from './telegramService';

export const VIETNAM_TZ = 'Asia/Ho_Chi_Minh';
export const DAILY_SUMMARY_SEND_HOUR = 22;
export const DAILY_SUMMARY_WINDOW_END_MINUTE = 5;
export const DAILY_SUMMARY_TIME = '22:00';
const DAILY_SUMMARY_STATE_DOC = 'dailySummary';

export interface VietnamDateParts {
  dateYmd: string; // YYYY-MM-DD
  displayDate: string; // DD/MM/YYYY
  hour: number;
  minute: number;
  hhmm: string;
}

export function getVietnamDateParts(input: Date | string | number = new Date()): VietnamDateParts {
  const date = input instanceof Date ? input : new Date(input);
  const safe = Number.isFinite(date.getTime()) ? date : new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: VIETNAM_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(safe);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const yyyy = map.year || '2026';
  const mm = map.month || '01';
  const dd = map.day || '01';
  const rawHour = Number(map.hour ?? 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(map.minute ?? 0);
  return {
    dateYmd: `${yyyy}-${mm}-${dd}`,
    displayDate: `${dd}/${mm}/${yyyy}`,
    hour,
    minute,
    hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

export function toTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.getTime() : 0;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof raw === 'object') {
    const rec = raw as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof rec.toMillis === 'function') {
      try {
        return rec.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof rec.toDate === 'function') {
      try {
        return rec.toDate().getTime();
      } catch {
        return 0;
      }
    }
    if (typeof rec.seconds === 'number' && Number.isFinite(rec.seconds)) {
      return rec.seconds * 1000;
    }
  }
  return 0;
}

export function isSameVietnamDate(rawTimestamp: unknown, targetDateYmd: string): boolean {
  const ms = toTimestampMs(rawTimestamp);
  if (ms <= 0) return false;
  return getVietnamDateParts(ms).dateYmd === targetDateYmd;
}

export interface DailySummaryMetrics {
  dateYmd: string;
  displayDate: string;
  onlineOrdersCount: number;
  onlineRevenue: number;
  posOrdersCount: number;
  posRevenue: number;
  totalOrdersCount: number;
  totalRevenue: number;
  estimatedCogs: number;
  todayExpenses: number;
  estimatedNetProfit: number;
  pendingOrdersCount: number;
  processingOrdersCount: number;
  pendingReturnsCount: number;
  staffCheckedInCount: number;
  staffCheckedInNames: string[];
  approvedOtHours: number;
  approvedOtCount: number;
  lowStockCount: number;
  lowStockItems: LowStockVariantItem[];
}

export function aggregateDailySummaryMetrics(params: {
  dateYmd: string;
  displayDate: string;
  orders: Order[];
  posReceipts: PosReceiptRecord[];
  returnRequests: ReturnRequest[];
  products: Product[];
  expenses?: AdminExpense[];
  attendanceRecords: AttendanceRecord[];
  otRequests: OtRequestRecord[];
  activeEmployees?: Array<{ id?: string; email?: string; fullName?: string; active?: boolean }>;
}): DailySummaryMetrics {
  const {
    dateYmd,
    displayDate,
    orders,
    posReceipts,
    returnRequests,
    products,
    expenses = [],
    attendanceRecords,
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

  let onlineOrdersCount = 0;
  let onlineRevenue = 0;
  let onlineCogs = 0;
  let pendingOrdersCount = 0;
  let processingOrdersCount = 0;

  for (const o of orders) {
    if (o.status === 'pending') pendingOrdersCount += 1;
    if (o.status === 'confirmed') processingOrdersCount += 1;

    if (o.status === 'cancelled') continue;
    if (!isSameVietnamDate(o.createdAt, dateYmd)) continue;

    onlineOrdersCount += 1;
    onlineRevenue += Math.max(0, Math.round(Number(o.total) || 0));
    for (const item of o.items || []) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      if (qty <= 0) continue;
      const fallbackCost = Math.round(Math.max(0, Number(item.price) || 0) * 0.45);
      const unitCost = costByProductId.get(item.productId) ?? fallbackCost;
      onlineCogs += unitCost * qty;
    }
  }

  let posOrdersCount = 0;
  let posRevenue = 0;
  let posCogs = 0;

  for (const r of posReceipts) {
    if (!isSameVietnamDate(r.createdAt, dateYmd)) continue;
    posOrdersCount += 1;
    posRevenue += Math.max(0, Math.round(Number(r.total) || 0));
    for (const item of r.items || []) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      if (qty <= 0) continue;
      const fallbackCost = Math.round(Math.max(0, Number(item.unitPrice) || 0) * 0.45);
      const unitCost = costByProductId.get(item.productId) ?? fallbackCost;
      posCogs += unitCost * qty;
    }
  }

  let todayExpenses = 0;
  for (const ex of expenses) {
    const isToday =
      (typeof ex.date === 'string' && ex.date.slice(0, 10) === dateYmd) ||
      isSameVietnamDate(ex.createdAt, dateYmd);
    if (!isToday) continue;
    const amt = Number(ex.amount) || 0;
    if (amt > 0) todayExpenses += Math.round(amt);
  }

  const totalOrdersCount = onlineOrdersCount + posOrdersCount;
  const totalRevenue = onlineRevenue + posRevenue;
  const estimatedCogs = onlineCogs + posCogs;
  const estimatedNetProfit = totalRevenue - estimatedCogs - todayExpenses;

  const pendingReturnsCount = returnRequests.filter((r) => r.status === 'pending').length;

  const hasActiveFilter = Array.isArray(activeEmployees);
  const realIndex = hasActiveFilter ? buildRealEmployeeIndex(activeEmployees) : null;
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

  const staffMap = new Map<string, string>();
  for (const att of attendanceRecords) {
    if (att.date !== dateYmd) continue;
    if (!isRealHrRecord(att)) continue;
    const key = (att.employeeId || att.employeeEmail || att.employeeName || '').trim().toLowerCase();
    if (!key) continue;
    if (!staffMap.has(key)) {
      staffMap.set(key, (att.employeeName || att.employeeEmail || 'Nhân viên').trim());
    }
  }

  let approvedOtHours = 0;
  let approvedOtCount = 0;
  for (const ot of otRequests) {
    if (ot.date === dateYmd && ot.status === 'approved' && isRealHrRecord(ot)) {
      approvedOtHours += Math.max(0, Number(ot.hours) || 0);
      approvedOtCount += 1;
    }
  }
  approvedOtHours = Math.round(approvedOtHours * 100) / 100;

  const lowStockItems = computePerSizeLowStock(products, 5);

  return {
    dateYmd,
    displayDate,
    onlineOrdersCount,
    onlineRevenue,
    posOrdersCount,
    posRevenue,
    totalOrdersCount,
    totalRevenue,
    estimatedCogs,
    todayExpenses,
    estimatedNetProfit,
    pendingOrdersCount,
    processingOrdersCount,
    pendingReturnsCount,
    staffCheckedInCount: staffMap.size,
    staffCheckedInNames: Array.from(staffMap.values()),
    approvedOtHours,
    approvedOtCount,
    lowStockCount: lowStockItems.length,
    lowStockItems,
  };
}

function fmtVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString('vi-VN')}₫`;
}

export function formatDailySummaryTelegram(
  metrics: DailySummaryMetrics,
  brandName = 'SỢI STORE',
): { title: string; lines: string[]; fullText: string } {
  const title = `📊 TỔNG KẾT CUỐI NGÀY ${metrics.displayDate} (22:00)`;
  const otHoursLabel = Number.isInteger(metrics.approvedOtHours)
    ? `${metrics.approvedOtHours}`
    : `${metrics.approvedOtHours}`.replace(/\.0+$/, '');

  const revenueSection = [
    `━━ DOANH THU HÔM NAY ━━`,
    `• Tổng đơn hàng: ${metrics.totalOrdersCount} đơn (Online: ${metrics.onlineOrdersCount} | POS: ${metrics.posOrdersCount})`,
    `• Tổng doanh thu: ${fmtVnd(metrics.totalRevenue)}`,
    `  ├ Online: ${fmtVnd(metrics.onlineRevenue)}`,
    `  └ POS tại cửa hàng: ${fmtVnd(metrics.posRevenue)}`,
    ...(metrics.todayExpenses > 0 ? [`• Chi phí trong ngày: ${fmtVnd(metrics.todayExpenses)}`] : []),
    `• Lãi ròng ước tính: ${fmtVnd(metrics.estimatedNetProfit)}`,
  ];

  const queueSection = [
    `━━ CẦN XỬ LÝ ━━`,
    `• Đơn chờ duyệt: ${metrics.pendingOrdersCount} đơn${metrics.processingOrdersCount > 0 ? ` (Đang xử lý/chờ giao: ${metrics.processingOrdersCount})` : ''}`,
    `• Đơn đổi trả chờ duyệt: ${metrics.pendingReturnsCount} yêu cầu`,
  ];

  const hrSection = [
    `━━ NHÂN SỰ TRONG NGÀY ━━`,
    `• Nhân viên đi làm: ${metrics.staffCheckedInCount} người${
      metrics.staffCheckedInNames.length > 0
        ? ` (${metrics.staffCheckedInNames.slice(0, 6).join(', ')}${metrics.staffCheckedInNames.length > 6 ? `, +${metrics.staffCheckedInNames.length - 6}` : ''})`
        : ''
    }`,
    `• Giờ OT đã duyệt: ${otHoursLabel} giờ${metrics.approvedOtCount > 0 ? ` (${metrics.approvedOtCount} phiếu)` : ''}`,
  ];

  const stockSection = [`━━ CẢNH BÁO TỒN KHO (≤ 5) ━━`];
  if (metrics.lowStockItems.length === 0) {
    stockSection.push(`• Tất cả các size đều còn đủ hàng (> 5).`);
  } else {
    const preview = metrics.lowStockItems.slice(0, 8);
    for (const it of preview) {
      stockSection.push(`• ${it.productName} (${it.color} / ${it.size}): còn ${it.stock}`);
    }
    if (metrics.lowStockItems.length > preview.length) {
      stockSection.push(`• ... và ${metrics.lowStockItems.length - preview.length} size khác sắp hết.`);
    }
  }

  const cleanLines = [...revenueSection, '', ...queueSection, '', ...hrSection, '', ...stockSection];
  return {
    title,
    lines: cleanLines,
    fullText: [`[${brandName}] ${title}`, ...cleanLines].join('\n'),
  };
}

export function shouldAutoSendDailySummary(params: {
  enabled: boolean;
  now?: Date;
  lastDailyReportDate?: string | null;
  targetHour?: number;
  windowEndMinute?: number;
}): boolean {
  if (!params.enabled) return false;
  const targetHour = params.targetHour ?? DAILY_SUMMARY_SEND_HOUR;
  const windowEndMinute = params.windowEndMinute ?? DAILY_SUMMARY_WINDOW_END_MINUTE;
  const vn = getVietnamDateParts(params.now || new Date());
  if (vn.hour !== targetHour) return false;
  if (vn.minute < 0 || vn.minute > windowEndMinute) return false;
  return (params.lastDailyReportDate || '').trim() !== vn.dateYmd;
}

export function verifyCronSecretHeader(
  authorizationHeader: string | string[] | undefined,
  cronSecretHeader: string | string[] | undefined,
  configuredSecret?: string,
): boolean {
  const expected = (
    typeof configuredSecret === 'string' ? configuredSecret : process.env.CRON_SECRET || ''
  ).trim();
  if (!expected) return false;
  const authRaw = (Array.isArray(authorizationHeader) ? authorizationHeader[0] : authorizationHeader || '').trim();
  const xCronRaw = (Array.isArray(cronSecretHeader) ? cronSecretHeader[0] : cronSecretHeader || '').trim();
  const candidate = xCronRaw || (authRaw.toLowerCase().startsWith('bearer ') ? authRaw.slice(7).trim() : '');
  if (!candidate) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface DailySummaryStateDoc {
  enabled: boolean;
  dailyReportEnabled: boolean;
  dailyReportTime: string;
  lastDailyReportDate: string;
  lastSentAt?: string;
  lastTrigger?: 'auto_22h' | 'cron' | 'manual';
  lastActor?: string;
  updatedAt?: string;
}

let inMemoryDailySummaryState: DailySummaryStateDoc | null = null;

export async function getDailySummaryState(): Promise<DailySummaryStateDoc> {
  const shopInfo = await getAuthoritativeShopInfo();
  const doc = isFirestoreConnected()
    ? await getServerStateDoc<Partial<DailySummaryStateDoc>>(DAILY_SUMMARY_STATE_DOC)
    : inMemoryDailySummaryState;
  const enabled =
    typeof doc?.dailyReportEnabled === 'boolean'
      ? doc.dailyReportEnabled
      : typeof doc?.enabled === 'boolean'
        ? doc.enabled
        : shopInfo.enableAutoDailyReport !== false;
  const stateDate = typeof doc?.lastDailyReportDate === 'string' ? doc.lastDailyReportDate.trim() : '';
  const shopDate = typeof shopInfo.lastDailyReportDate === 'string' ? shopInfo.lastDailyReportDate.trim() : '';
  const lastDailyReportDate = stateDate >= shopDate ? stateDate : shopDate;
  return {
    enabled,
    dailyReportEnabled: enabled,
    dailyReportTime: typeof doc?.dailyReportTime === 'string' && doc.dailyReportTime.trim() ? doc.dailyReportTime.trim() : DAILY_SUMMARY_TIME,
    lastDailyReportDate,
    lastSentAt: typeof doc?.lastSentAt === 'string' ? doc.lastSentAt : undefined,
    lastTrigger: doc?.lastTrigger,
    lastActor: doc?.lastActor,
    updatedAt: doc?.updatedAt,
  };
}

export async function saveDailySummarySettings(enabled: boolean): Promise<DailySummaryStateDoc> {
  const normalizedEnabled = Boolean(enabled);
  const current = await getDailySummaryState();
  const nowIso = new Date().toISOString();
  const next: DailySummaryStateDoc = {
    ...current,
    enabled: normalizedEnabled,
    dailyReportEnabled: normalizedEnabled,
    dailyReportTime: DAILY_SUMMARY_TIME,
    updatedAt: nowIso,
  };
  inMemoryDailySummaryState = next;
  if (isFirestoreConnected()) {
    const [savedState, savedShop] = await Promise.all([
      setServerStateDoc(DAILY_SUMMARY_STATE_DOC, next as unknown as Record<string, unknown>),
      setCollectionDoc('settings', 'shop', { enableAutoDailyReport: normalizedEnabled }, true),
    ]);
    if (!savedState) {
      throw new Error('Không thể lưu cấu hình báo cáo tự động lên Cloud Firestore.');
    }
    if (!savedShop) {
      throw new Error('Không thể đồng bộ cấu hình báo cáo tự động vào cài đặt cửa hàng.');
    }
  }
  invalidateShopInfoCache({ enableAutoDailyReport: normalizedEnabled });
  return next;
}

async function markDailySummarySent(params: {
  dateYmd: string;
  trigger: 'auto_22h' | 'cron' | 'manual';
  actor: string;
  enabled: boolean;
}): Promise<DailySummaryStateDoc> {
  const nowIso = new Date().toISOString();
  const next: DailySummaryStateDoc = {
    enabled: params.enabled,
    dailyReportEnabled: params.enabled,
    dailyReportTime: DAILY_SUMMARY_TIME,
    lastDailyReportDate: params.dateYmd,
    lastSentAt: nowIso,
    lastTrigger: params.trigger,
    lastActor: params.actor,
    updatedAt: nowIso,
  };
  inMemoryDailySummaryState = next;
  await setServerStateDoc(DAILY_SUMMARY_STATE_DOC, next as unknown as Record<string, unknown>);
  if (isFirestoreConnected()) {
    await setCollectionDoc(
      'settings',
      'shop',
      { lastDailyReportDate: params.dateYmd },
      true,
    );
  }
  invalidateShopInfoCache({ lastDailyReportDate: params.dateYmd });
  return next;
}

export async function computeLiveDailySummary(now = new Date()): Promise<{
  metrics: DailySummaryMetrics;
  formatted: { title: string; lines: string[]; fullText: string };
  shopInfo: ShopInfo;
}> {
  const vn = getVietnamDateParts(now);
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
    const [fsOrders, fsReturns, fsProducts, fsExpenses] = await Promise.all([
      getCollectionDocs<Order>('orders', 500),
      getCollectionDocs<ReturnRequest>('returnRequests', 300),
      getCollectionDocs<Product>('products', 400),
      getCollectionDocs<AdminExpense>('expenses', 200),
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
  const hrDaily = getHrDailyData(vn.dateYmd);

  const metrics = aggregateDailySummaryMetrics({
    dateYmd: vn.dateYmd,
    displayDate: vn.displayDate,
    orders: Array.from(orderMap.values()),
    posReceipts,
    returnRequests: Array.from(returnMap.values()),
    products,
    expenses,
    attendanceRecords: hrDaily.attendanceRecords,
    otRequests: hrDaily.otRequests,
    activeEmployees: hrDaily.activeEmployees,
  });

  const formatted = formatDailySummaryTelegram(metrics, shopInfo.brandName || 'SỢI STORE');
  return { metrics, formatted, shopInfo };
}

let inFlightSummaryPromise: Promise<{
  ok: boolean;
  sent: boolean;
  skippedDuplicate: boolean;
  reason?: string;
  warning?: string;
  metrics: DailySummaryMetrics;
  text: string;
  state: DailySummaryStateDoc;
}> | null = null;

export async function runDailySummaryReport(params: {
  trigger: 'auto_22h' | 'cron' | 'manual';
  actor?: string;
  force?: boolean;
  now?: Date;
}): Promise<{
  ok: boolean;
  sent: boolean;
  skippedDuplicate: boolean;
  reason?: string;
  warning?: string;
  metrics: DailySummaryMetrics;
  text: string;
  state: DailySummaryStateDoc;
}> {
  if (inFlightSummaryPromise) {
    return inFlightSummaryPromise;
  }

  const runner = async () => {
    const now = params.now || new Date();
    const vn = getVietnamDateParts(now);
    const currentState = await getDailySummaryState();
    const { metrics, formatted, shopInfo } = await computeLiveDailySummary(now);

    if (!params.force && currentState.lastDailyReportDate === vn.dateYmd) {
      return {
        ok: true,
        sent: false,
        skippedDuplicate: true,
        reason: `Báo cáo ngày ${vn.displayDate} đã được gửi trước đó.`,
        metrics,
        text: formatted.fullText,
        state: currentState,
      };
    }

    if (params.trigger === 'auto_22h' && !currentState.enabled) {
      return {
        ok: true,
        sent: false,
        skippedDuplicate: false,
        reason: 'Báo cáo tự động 22:00 đang tắt.',
        metrics,
        text: formatted.fullText,
        state: currentState,
      };
    }

    const result = await dispatchShopAlert(shopInfo, 'daily_digest', formatted.title, formatted.lines);
    const delivered = result.sentTelegram || result.sentWebhook;
    let nextState = currentState;

    if (delivered) {
      nextState = await markDailySummarySent({
        dateYmd: vn.dateYmd,
        trigger: params.trigger,
        actor: params.actor || params.trigger,
        enabled: currentState.enabled,
      });
    }

    return {
      ok: delivered,
      sent: delivered,
      skippedDuplicate: false,
      ...(result.warning ? { warning: result.warning } : {}),
      metrics,
      text: formatted.fullText,
      state: nextState,
    };
  };

  inFlightSummaryPromise = runner().finally(() => {
    inFlightSummaryPromise = null;
  });
  return inFlightSummaryPromise;
}

export async function getDailySummaryStatus() {
  const vn = getVietnamDateParts();
  const state = await getDailySummaryState();
  const { metrics, formatted, shopInfo } = await computeLiveDailySummary();
  const creds = resolveTelegramCredentials(shopInfo);
  return {
    ...state,
    sendHour: DAILY_SUMMARY_SEND_HOUR,
    timezone: VIETNAM_TZ,
    currentVietnamDate: vn.dateYmd,
    currentVietnamDisplayDate: vn.displayDate,
    currentVietnamTime: vn.hhmm,
    alreadySentToday: state.lastDailyReportDate === vn.dateYmd,
    telegramConfigured: Boolean(creds.botToken && creds.chatId),
    metrics,
    previewText: formatted.fullText,
  };
}

let schedulerStarted = false;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let schedulerTickRunning = false;

export function startDailySummaryScheduler(): void {
  if (schedulerStarted || schedulerTimer) return;
  schedulerStarted = true;

  const tick = async () => {
    if (schedulerTickRunning) return;
    schedulerTickRunning = true;
    try {
      const now = new Date();
      const vn = getVietnamDateParts(now);
      if (vn.hour !== DAILY_SUMMARY_SEND_HOUR || vn.minute < 0 || vn.minute > DAILY_SUMMARY_WINDOW_END_MINUTE) {
        return;
      }

      const state = await getDailySummaryState();
      if (!shouldAutoSendDailySummary({ enabled: state.enabled, now, lastDailyReportDate: state.lastDailyReportDate })) {
        return;
      }

      await runDailySummaryReport({
        trigger: 'auto_22h',
        actor: 'Hệ thống tự động (22:00 VN)',
        force: false,
        now,
      });
    } catch {
      return;
    } finally {
      schedulerTickRunning = false;
    }
  };

  schedulerTimer = setInterval(() => {
    void tick();
  }, 60_000);
  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
}
