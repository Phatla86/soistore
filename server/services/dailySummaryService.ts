import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { AdminExpense, Order, Product, ReturnRequest, ShopInfo } from '../../src/types';
import { env } from '../config/env';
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
  getAdminFirestore,
  getAuthoritativeShopInfo,
  getCollectionDoc,
  getCollectionDocs,
  getServerStateDoc,
  invalidateShopInfoCache,
  isFirestoreConnected,
  setCollectionDoc,
  setServerStateDoc,
  stripUndefinedDeep,
} from '../repositories/firestoreRepository';
import { guestOrdersStore, guestReturnRequestsStore } from '../repositories/orderRepository';
import {
  escapeHtmlText,
  resolveDepartmentSender,
  sendTransactionalEmail,
} from './emailService';
import { dispatchShopAlert, resolveTelegramCredentials } from './telegramService';

export const VIETNAM_TZ = 'Asia/Ho_Chi_Minh';
export const DAILY_SUMMARY_SEND_HOUR = 22;
export const DAILY_SUMMARY_SEND_MINUTE = 0;
export const DAILY_SUMMARY_WINDOW_END_MINUTE = 5;
export const DAILY_SUMMARY_TIME = '22:00';
export const DAILY_REPORT_CONFIG_COLLECTION = 'siteConfig';
export const DAILY_REPORT_CONFIG_DOC = 'dailyReport';
export const DEFAULT_REPORT_EMAIL = 'soistore39@gmail.com';
const DAILY_SUMMARY_STATE_DOC = 'dailySummary';
const CATCH_UP_MIN_INTERVAL_MS = 5 * 60 * 1000;

export function isValidReportEmail(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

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

export interface VietnamClock {
  todayVN: string;
  hourVN: number;
  minuteVN: number;
  displayDate: string;
  hhmm: string;
}

export function getVietnamClock(input: Date | string | number = new Date()): VietnamClock {
  const parts = getVietnamDateParts(input);
  return {
    todayVN: parts.dateYmd,
    hourVN: parts.hour,
    minuteVN: parts.minute,
    displayDate: parts.displayDate,
    hhmm: parts.hhmm,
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

export function shouldCatchUpDailySummary(params: {
  enabled: boolean;
  now?: Date;
  lastSentDate?: string | null;
  targetHour?: number;
  targetMinute?: number;
}): boolean {
  if (!params.enabled) return false;
  const targetHour =
    typeof params.targetHour === 'number' && Number.isInteger(params.targetHour) && params.targetHour >= 0 && params.targetHour <= 23
      ? params.targetHour
      : DAILY_SUMMARY_SEND_HOUR;
  const targetMinute =
    typeof params.targetMinute === 'number' && Number.isInteger(params.targetMinute) && params.targetMinute >= 0 && params.targetMinute <= 59
      ? params.targetMinute
      : DAILY_SUMMARY_SEND_MINUTE;
  const vn = getVietnamClock(params.now || new Date());
  const reachedSchedule =
    vn.hourVN > targetHour || (vn.hourVN === targetHour && vn.minuteVN >= targetMinute);
  if (!reachedSchedule) return false;
  return (params.lastSentDate || '').trim() !== vn.todayVN;
}

export type ReportTriggerType = 'manual' | 'scheduled';
export type ScheduledCronLockStatus = 'in_flight' | 'completed' | 'failed';
export const SCHEDULED_CRON_LOCK_PREFIX = 'scheduledCronSent_';
export const DAILY_REPORT_CHANNEL_TIMEOUT_MS = 10_000;

export function getScheduledCronLockKey(vnDate: string): string {
  return `${SCHEDULED_CRON_LOCK_PREFIX}${vnDate}`;
}

function isTruthyFlag(raw: unknown): boolean {
  if (raw === true || raw === 1) return true;
  if (typeof raw === 'string') {
    const clean = raw.trim().toLowerCase();
    return clean === '1' || clean === 'true' || clean === 'yes';
  }
  return false;
}

export function resolveReportTriggerType(params: {
  explicitTriggerType?: ReportTriggerType;
  trigger?: 'auto_22h' | 'cron' | 'manual';
  queryTest?: unknown;
  queryManual?: unknown;
  queryForce?: unknown;
  bodyTest?: unknown;
  bodyManual?: unknown;
  bodyForce?: unknown;
}): ReportTriggerType {
  if (params.explicitTriggerType === 'manual') return 'manual';
  if (params.trigger === 'manual') return 'manual';
  if (
    isTruthyFlag(params.queryTest) ||
    isTruthyFlag(params.queryManual) ||
    isTruthyFlag(params.queryForce) ||
    isTruthyFlag(params.bodyTest) ||
    isTruthyFlag(params.bodyManual) ||
    isTruthyFlag(params.bodyForce)
  ) {
    return 'manual';
  }
  return 'scheduled';
}

export function timingSafeStringEqual(candidate: string, expected: string): boolean {
  if (!candidate || !expected) return false;
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  const digestMatch = crypto.timingSafeEqual(hashA, hashB);
  return a.length === b.length && digestMatch;
}

export function resolveExpectedCronSecret(): string {
  return (process.env.CRON_SECRET || '').trim() || (process.env.PAYMENT_SECRET || '').trim();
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
  const fromHeader = xCronRaw;
  const fromBearer = authRaw.toLowerCase().startsWith('bearer ') ? authRaw.slice(7).trim() : '';
  if (fromHeader && timingSafeStringEqual(fromHeader, expected)) return true;
  if (fromBearer && timingSafeStringEqual(fromBearer, expected)) return true;
  return false;
}

export function verifyCronRequestSecret(params: {
  querySecret?: unknown;
  queryKey?: unknown;
  cronSecretHeader?: string | string[] | undefined;
  authorizationHeader?: string | string[] | undefined;
  configuredSecret?: string;
}): boolean {
  const expected = (
    typeof params.configuredSecret === 'string' ? params.configuredSecret : resolveExpectedCronSecret()
  ).trim();
  if (!expected) return false;
  const headerRaw = Array.isArray(params.cronSecretHeader)
    ? params.cronSecretHeader[0]
    : params.cronSecretHeader;
  const authRaw = Array.isArray(params.authorizationHeader)
    ? params.authorizationHeader[0]
    : params.authorizationHeader;
  const fromHeader = typeof headerRaw === 'string' ? headerRaw.trim() : '';
  const fromBearer =
    typeof authRaw === 'string' && authRaw.trim().toLowerCase().startsWith('bearer ')
      ? authRaw.trim().slice(7).trim()
      : '';
  const fromQuerySecret = typeof params.querySecret === 'string' ? params.querySecret.trim() : '';
  const fromQueryKey = typeof params.queryKey === 'string' ? params.queryKey.trim() : '';
  const candidates = [fromHeader, fromBearer, fromQuerySecret, fromQueryKey].filter(Boolean);
  for (const candidate of candidates) {
    if (timingSafeStringEqual(candidate, expected)) return true;
  }
  return false;
}

export type DailyReportLastStatus = 'sent' | 'error' | 'idle';

export interface DailyReportConfigDoc {
  enabled: boolean;
  weeklyEnabled: boolean;
  monthlyEnabled: boolean;
  reportEmail: string;
  hour: number;
  minute: number;
  lastSentDate: string | null;
  lastSentAt: string | null;
  lastStatus: DailyReportLastStatus;
  lastError: string | null;
  lastWeeklySentKey: string | null;
  lastWeeklySentAt: string | null;
  lastWeeklyStatus: DailyReportLastStatus;
  lastWeeklyError: string | null;
  lastMonthlySentKey: string | null;
  lastMonthlySentAt: string | null;
  lastMonthlyStatus: DailyReportLastStatus;
  lastMonthlyError: string | null;
  lastTrigger?: 'auto_22h' | 'cron' | 'manual';
  lastActor?: string;
  updatedAt?: string;
}

export interface DailySummaryStateDoc {
  enabled: boolean;
  dailyReportEnabled: boolean;
  dailyReportTime: string;
  weeklyEnabled: boolean;
  monthlyEnabled: boolean;
  reportEmail: string;
  hour: number;
  minute: number;
  lastDailyReportDate: string;
  lastSentDate: string | null;
  lastSentAt: string | null;
  lastStatus: DailyReportLastStatus;
  lastError: string | null;
  lastWeeklySentKey: string | null;
  lastWeeklySentAt: string | null;
  lastWeeklyStatus: DailyReportLastStatus;
  lastWeeklyError: string | null;
  lastMonthlySentKey: string | null;
  lastMonthlySentAt: string | null;
  lastMonthlyStatus: DailyReportLastStatus;
  lastMonthlyError: string | null;
  lastTrigger?: 'auto_22h' | 'cron' | 'manual';
  lastActor?: string;
  updatedAt?: string;
}

export interface ReportSettingsPatch {
  enabled?: boolean;
  weeklyEnabled?: boolean;
  monthlyEnabled?: boolean;
  reportEmail?: string;
}

const LOCAL_DAILY_SUMMARY_FILE = path.resolve(env.dataDir, 'daily-summary-state.json');

let inMemoryDailySummaryState: DailySummaryStateDoc | null = null;
let cachedTargetHour = DAILY_SUMMARY_SEND_HOUR;
let cachedTargetMinute = DAILY_SUMMARY_SEND_MINUTE;

function normalizeHour(val: unknown, fallback = DAILY_SUMMARY_SEND_HOUR): number {
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 23) return val;
  return fallback;
}

function normalizeMinute(val: unknown, fallback = DAILY_SUMMARY_SEND_MINUTE): number {
  if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 59) return val;
  return fallback;
}

function formatTimeHHmm(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function normalizeLastStatus(raw: unknown, hasSentDate: boolean): DailyReportLastStatus {
  if (raw === 'sent' || raw === 'error' || raw === 'idle') return raw;
  return hasSentDate ? 'sent' : 'idle';
}

function toDailyReportConfigPatch(patch: Partial<DailySummaryStateDoc>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const allowedKeys: Array<keyof DailySummaryStateDoc> = [
    'enabled',
    'weeklyEnabled',
    'monthlyEnabled',
    'reportEmail',
    'hour',
    'minute',
    'lastSentDate',
    'lastSentAt',
    'lastStatus',
    'lastError',
    'lastWeeklySentKey',
    'lastWeeklySentAt',
    'lastWeeklyStatus',
    'lastWeeklyError',
    'lastMonthlySentKey',
    'lastMonthlySentAt',
    'lastMonthlyStatus',
    'lastMonthlyError',
    'lastTrigger',
    'lastActor',
    'updatedAt',
  ];
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(patch, key) && patch[key] !== undefined) {
      out[key] = patch[key];
    }
  }
  if (!out.updatedAt) {
    out.updatedAt = new Date().toISOString();
  }
  return out;
}

let reportStateWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueReportStateWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = reportStateWriteQueue.then(task, task);
  reportStateWriteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function readLocalDailySummaryState(): Partial<DailySummaryStateDoc> | null {
  try {
    if (!fs.existsSync(LOCAL_DAILY_SUMMARY_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(LOCAL_DAILY_SUMMARY_FILE, 'utf8')) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Partial<DailySummaryStateDoc>) : null;
  } catch {
    return null;
  }
}

function writeLocalDailySummaryState(state: DailySummaryStateDoc): void {
  try {
    fs.mkdirSync(env.dataDir, { recursive: true });
    fs.writeFileSync(LOCAL_DAILY_SUMMARY_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // Non-fatal in read-only runtimes
  }
}

function sanitizeConciseError(raw: unknown): string {
  const text = raw instanceof Error ? raw.message : String(raw ?? 'Lỗi không xác định khi gửi báo cáo Telegram.');
  return text.replace(/\s+/g, ' ').trim().slice(0, 240);
}

export async function getDailySummaryState(): Promise<DailySummaryStateDoc> {
  const shopInfo = await getAuthoritativeShopInfo();
  let configDoc: Partial<DailyReportConfigDoc> | null = null;
  let legacyDoc: Partial<DailySummaryStateDoc> | null = null;

  if (isFirestoreConnected()) {
    const [fsConfig, fsLegacy] = await Promise.all([
      getCollectionDoc<Partial<DailyReportConfigDoc>>(DAILY_REPORT_CONFIG_COLLECTION, DAILY_REPORT_CONFIG_DOC),
      getServerStateDoc<Partial<DailySummaryStateDoc>>(DAILY_SUMMARY_STATE_DOC),
    ]);
    configDoc = fsConfig;
    legacyDoc = fsLegacy;
  } else {
    legacyDoc = inMemoryDailySummaryState || readLocalDailySummaryState();
  }

  const enabled =
    typeof configDoc?.enabled === 'boolean'
      ? configDoc.enabled
      : typeof legacyDoc?.dailyReportEnabled === 'boolean'
        ? legacyDoc.dailyReportEnabled
        : typeof legacyDoc?.enabled === 'boolean'
          ? legacyDoc.enabled
          : shopInfo.enableAutoDailyReport !== false;

  const hour = normalizeHour(configDoc?.hour ?? legacyDoc?.hour, DAILY_SUMMARY_SEND_HOUR);
  const minute = normalizeMinute(configDoc?.minute ?? legacyDoc?.minute, DAILY_SUMMARY_SEND_MINUTE);
  cachedTargetHour = hour;
  cachedTargetMinute = minute;

  const dateCandidates = [
    typeof configDoc?.lastSentDate === 'string' ? configDoc.lastSentDate.trim() : '',
    typeof legacyDoc?.lastSentDate === 'string' ? legacyDoc.lastSentDate.trim() : '',
    typeof legacyDoc?.lastDailyReportDate === 'string' ? legacyDoc.lastDailyReportDate.trim() : '',
    typeof shopInfo.lastDailyReportDate === 'string' ? shopInfo.lastDailyReportDate.trim() : '',
  ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  dateCandidates.sort();
  const latestDate = dateCandidates.length > 0 ? dateCandidates[dateCandidates.length - 1] : '';

  const lastSentAt =
    typeof configDoc?.lastSentAt === 'string' && configDoc.lastSentAt.trim()
      ? configDoc.lastSentAt.trim()
      : typeof legacyDoc?.lastSentAt === 'string' && legacyDoc.lastSentAt.trim()
        ? legacyDoc.lastSentAt.trim()
        : null;

  const lastStatus = normalizeLastStatus(configDoc?.lastStatus ?? legacyDoc?.lastStatus, Boolean(latestDate));
  const rawError = configDoc?.lastError ?? legacyDoc?.lastError;
  const lastError = typeof rawError === 'string' && rawError.trim() ? rawError.trim() : null;

  const weeklyEnabled =
    typeof configDoc?.weeklyEnabled === 'boolean'
      ? configDoc.weeklyEnabled
      : typeof legacyDoc?.weeklyEnabled === 'boolean'
        ? legacyDoc.weeklyEnabled
        : true;

  const monthlyEnabled =
    typeof configDoc?.monthlyEnabled === 'boolean'
      ? configDoc.monthlyEnabled
      : typeof legacyDoc?.monthlyEnabled === 'boolean'
        ? legacyDoc.monthlyEnabled
        : true;

  const rawReportEmail = configDoc?.reportEmail ?? legacyDoc?.reportEmail;
  const reportEmail = isValidReportEmail(rawReportEmail) ? rawReportEmail.trim().toLowerCase() : DEFAULT_REPORT_EMAIL;

  const lastWeeklySentKey =
    typeof configDoc?.lastWeeklySentKey === 'string' && configDoc.lastWeeklySentKey.trim()
      ? configDoc.lastWeeklySentKey.trim()
      : typeof legacyDoc?.lastWeeklySentKey === 'string' && legacyDoc.lastWeeklySentKey.trim()
        ? legacyDoc.lastWeeklySentKey.trim()
        : null;
  const lastWeeklySentAt =
    typeof configDoc?.lastWeeklySentAt === 'string' && configDoc.lastWeeklySentAt.trim()
      ? configDoc.lastWeeklySentAt.trim()
      : typeof legacyDoc?.lastWeeklySentAt === 'string' && legacyDoc.lastWeeklySentAt.trim()
        ? legacyDoc.lastWeeklySentAt.trim()
        : null;
  const lastWeeklyStatus = normalizeLastStatus(
    configDoc?.lastWeeklyStatus ?? legacyDoc?.lastWeeklyStatus,
    Boolean(lastWeeklySentKey),
  );
  const rawWeeklyError = configDoc?.lastWeeklyError ?? legacyDoc?.lastWeeklyError;
  const lastWeeklyError = typeof rawWeeklyError === 'string' && rawWeeklyError.trim() ? rawWeeklyError.trim() : null;

  const lastMonthlySentKey =
    typeof configDoc?.lastMonthlySentKey === 'string' && configDoc.lastMonthlySentKey.trim()
      ? configDoc.lastMonthlySentKey.trim()
      : typeof legacyDoc?.lastMonthlySentKey === 'string' && legacyDoc.lastMonthlySentKey.trim()
        ? legacyDoc.lastMonthlySentKey.trim()
        : null;
  const lastMonthlySentAt =
    typeof configDoc?.lastMonthlySentAt === 'string' && configDoc.lastMonthlySentAt.trim()
      ? configDoc.lastMonthlySentAt.trim()
      : typeof legacyDoc?.lastMonthlySentAt === 'string' && legacyDoc.lastMonthlySentAt.trim()
        ? legacyDoc.lastMonthlySentAt.trim()
        : null;
  const lastMonthlyStatus = normalizeLastStatus(
    configDoc?.lastMonthlyStatus ?? legacyDoc?.lastMonthlyStatus,
    Boolean(lastMonthlySentKey),
  );
  const rawMonthlyError = configDoc?.lastMonthlyError ?? legacyDoc?.lastMonthlyError;
  const lastMonthlyError = typeof rawMonthlyError === 'string' && rawMonthlyError.trim() ? rawMonthlyError.trim() : null;

  const resolved: DailySummaryStateDoc = {
    enabled,
    dailyReportEnabled: enabled,
    dailyReportTime: formatTimeHHmm(hour, minute),
    weeklyEnabled,
    monthlyEnabled,
    reportEmail,
    hour,
    minute,
    lastDailyReportDate: latestDate,
    lastSentDate: latestDate || null,
    lastSentAt,
    lastStatus,
    lastError,
    lastWeeklySentKey,
    lastWeeklySentAt,
    lastWeeklyStatus,
    lastWeeklyError,
    lastMonthlySentKey,
    lastMonthlySentAt,
    lastMonthlyStatus,
    lastMonthlyError,
    lastTrigger: configDoc?.lastTrigger ?? legacyDoc?.lastTrigger,
    lastActor: configDoc?.lastActor ?? legacyDoc?.lastActor,
    updatedAt: configDoc?.updatedAt ?? legacyDoc?.updatedAt,
  };
  inMemoryDailySummaryState = resolved;
  return resolved;
}

export async function persistReportStatePatch(
  patch: Partial<DailySummaryStateDoc>,
): Promise<DailySummaryStateDoc> {
  return enqueueReportStateWrite(async () => {
    const latest = await getDailySummaryState();
    const nowIso = patch.updatedAt || new Date().toISOString();
    const next: DailySummaryStateDoc = {
      ...latest,
      ...patch,
      dailyReportEnabled: typeof patch.enabled === 'boolean' ? patch.enabled : latest.enabled,
      dailyReportTime: formatTimeHHmm(
        typeof patch.hour === 'number' ? patch.hour : latest.hour,
        typeof patch.minute === 'number' ? patch.minute : latest.minute,
      ),
      updatedAt: nowIso,
    };
    inMemoryDailySummaryState = next;
    writeLocalDailySummaryState(next);
    if (isFirestoreConnected()) {
      const configPatch = toDailyReportConfigPatch({ ...patch, updatedAt: nowIso });
      await Promise.all([
        setCollectionDoc(DAILY_REPORT_CONFIG_COLLECTION, DAILY_REPORT_CONFIG_DOC, configPatch, true),
        setServerStateDoc<DailySummaryStateDoc>(DAILY_SUMMARY_STATE_DOC, next),
      ]);
    }
    return next;
  });
}

export async function persistReportStateUpdate(next: DailySummaryStateDoc): Promise<DailySummaryStateDoc> {
  return persistReportStatePatch(next);
}

export async function saveDailySummarySettings(
  input: boolean | ReportSettingsPatch,
): Promise<DailySummaryStateDoc> {
  return enqueueReportStateWrite(async () => {
    const patch: ReportSettingsPatch = typeof input === 'boolean' ? { enabled: input } : input;
    const current = await getDailySummaryState();
    const nowIso = new Date().toISOString();
    const statePatch: Partial<DailySummaryStateDoc> = { updatedAt: nowIso };

    if (typeof patch.enabled === 'boolean') {
      statePatch.enabled = patch.enabled;
      statePatch.dailyReportEnabled = patch.enabled;
    }
    if (typeof patch.weeklyEnabled === 'boolean') {
      statePatch.weeklyEnabled = patch.weeklyEnabled;
    }
    if (typeof patch.monthlyEnabled === 'boolean') {
      statePatch.monthlyEnabled = patch.monthlyEnabled;
    }
    if (typeof patch.reportEmail === 'string' && isValidReportEmail(patch.reportEmail)) {
      statePatch.reportEmail = patch.reportEmail.trim().toLowerCase();
    }

    const next: DailySummaryStateDoc = {
      ...current,
      ...statePatch,
      dailyReportTime: formatTimeHHmm(current.hour, current.minute),
    };
    inMemoryDailySummaryState = next;
    writeLocalDailySummaryState(next);
    if (isFirestoreConnected()) {
      const configPatch = toDailyReportConfigPatch(statePatch);
      const writes: Array<Promise<boolean>> = [
        setCollectionDoc(DAILY_REPORT_CONFIG_COLLECTION, DAILY_REPORT_CONFIG_DOC, configPatch, true),
        setServerStateDoc<DailySummaryStateDoc>(DAILY_SUMMARY_STATE_DOC, next),
      ];
      if (typeof patch.enabled === 'boolean') {
        writes.push(setCollectionDoc('settings', 'shop', { enableAutoDailyReport: patch.enabled }, true));
      }
      const results = await Promise.all(writes);
      if (!results[0]) {
        throw new Error('Không thể lưu cấu hình báo cáo tự động lên Cloud Firestore.');
      }
    }
    if (typeof patch.enabled === 'boolean') {
      invalidateShopInfoCache({ enableAutoDailyReport: patch.enabled });
    }
    return next;
  });
}

async function markDailySummaryScheduledSent(params: {
  dateYmd: string;
  trigger: 'auto_22h' | 'cron';
  actor: string;
  warning?: string;
  persistPatchFn?: (patch: Partial<DailySummaryStateDoc>) => Promise<DailySummaryStateDoc>;
}): Promise<DailySummaryStateDoc> {
  const nowIso = new Date().toISOString();
  const persist = params.persistPatchFn || persistReportStatePatch;
  const next = await persist({
    lastDailyReportDate: params.dateYmd,
    lastSentDate: params.dateYmd,
    lastSentAt: nowIso,
    lastStatus: 'sent',
    lastError: params.warning ? sanitizeConciseError(params.warning) : null,
    lastTrigger: params.trigger,
    lastActor: params.actor,
    updatedAt: nowIso,
  });
  if (!params.persistPatchFn && isFirestoreConnected()) {
    await setCollectionDoc('settings', 'shop', { lastDailyReportDate: params.dateYmd }, true);
  }
  if (!params.persistPatchFn) {
    invalidateShopInfoCache({ lastDailyReportDate: params.dateYmd });
  }
  return next;
}

async function markDailySummaryManualSent(params: {
  actor: string;
  warning?: string;
  persistPatchFn?: (patch: Partial<DailySummaryStateDoc>) => Promise<DailySummaryStateDoc>;
}): Promise<DailySummaryStateDoc> {
  const nowIso = new Date().toISOString();
  const persist = params.persistPatchFn || persistReportStatePatch;
  return persist({
    lastSentAt: nowIso,
    lastStatus: 'sent',
    lastError: params.warning ? sanitizeConciseError(params.warning) : null,
    lastTrigger: 'manual',
    lastActor: params.actor,
    updatedAt: nowIso,
  });
}

async function recordDailySummaryError(params: {
  errorMessage: string;
  trigger: 'auto_22h' | 'cron' | 'manual';
  actor: string;
  persistPatchFn?: (patch: Partial<DailySummaryStateDoc>) => Promise<DailySummaryStateDoc>;
}): Promise<DailySummaryStateDoc> {
  const nowIso = new Date().toISOString();
  const persist = params.persistPatchFn || persistReportStatePatch;
  return persist({
    lastStatus: 'error',
    lastError: sanitizeConciseError(params.errorMessage),
    lastTrigger: params.trigger,
    lastActor: params.actor,
    updatedAt: nowIso,
  });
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

export interface ReportChannelStatus {
  ok: boolean;
  skipped?: boolean;
  provider?: string;
  recipient?: string;
  error?: string;
}

export interface ReportChannelsTelemetry {
  telegram: ReportChannelStatus;
  email: ReportChannelStatus;
}

export interface ScheduledCronLockRecord {
  lockKey: string;
  vnDate: string;
  status: ScheduledCronLockStatus;
  startedAtMs: number;
  inFlightUntilMs?: number;
  completedAt?: string;
  failedAt?: string;
  actor?: string;
  channels?: ReportChannelsTelemetry;
  error?: string | null;
}

export type ScheduledCronLockAcquireResult =
  | { acquired: true; lockKey: string }
  | {
      acquired: false;
      lockKey: string;
      reason: 'already_sent_scheduled' | 'in_flight';
      existing?: ScheduledCronLockRecord;
    };

export interface ScheduledCronLockStore {
  tryAcquire(params: {
    vnDate: string;
    nowMs: number;
    ttlMs: number;
    actor: string;
  }): Promise<ScheduledCronLockAcquireResult>;
  markCompleted(params: {
    vnDate: string;
    completedAt: string;
    actor: string;
    channels: ReportChannelsTelemetry;
  }): Promise<void>;
  markFailed(params: {
    vnDate: string;
    failedAt: string;
    actor: string;
    channels: ReportChannelsTelemetry;
    error: string;
  }): Promise<void>;
  get(vnDate: string): Promise<ScheduledCronLockRecord | null>;
}

export function createInMemoryScheduledCronLockStore(): ScheduledCronLockStore {
  const records = new Map<string, ScheduledCronLockRecord>();
  return {
    async tryAcquire({ vnDate, nowMs, ttlMs, actor }) {
      const lockKey = getScheduledCronLockKey(vnDate);
      const existing = records.get(lockKey);
      if (existing?.status === 'completed') {
        return { acquired: false, lockKey, reason: 'already_sent_scheduled', existing };
      }
      if (
        existing?.status === 'in_flight' &&
        typeof existing.inFlightUntilMs === 'number' &&
        existing.inFlightUntilMs > nowMs
      ) {
        return { acquired: false, lockKey, reason: 'in_flight', existing };
      }
      records.set(lockKey, {
        lockKey,
        vnDate,
        status: 'in_flight',
        startedAtMs: nowMs,
        inFlightUntilMs: nowMs + ttlMs,
        actor,
        error: null,
      });
      return { acquired: true, lockKey };
    },
    async markCompleted({ vnDate, completedAt, actor, channels }) {
      const lockKey = getScheduledCronLockKey(vnDate);
      const existing = records.get(lockKey);
      records.set(lockKey, {
        lockKey,
        vnDate,
        status: 'completed',
        startedAtMs: existing?.startedAtMs ?? Date.now(),
        inFlightUntilMs: 0,
        completedAt,
        actor,
        channels,
        error: null,
      });
    },
    async markFailed({ vnDate, failedAt, actor, channels, error }) {
      const lockKey = getScheduledCronLockKey(vnDate);
      const existing = records.get(lockKey);
      records.set(lockKey, {
        lockKey,
        vnDate,
        status: 'failed',
        startedAtMs: existing?.startedAtMs ?? Date.now(),
        inFlightUntilMs: 0,
        failedAt,
        actor,
        channels,
        error,
      });
    },
    async get(vnDate) {
      return records.get(getScheduledCronLockKey(vnDate)) ?? null;
    },
  };
}

const fallbackInMemoryLockStore = createInMemoryScheduledCronLockStore();

function createFirestoreScheduledCronLockStore(): ScheduledCronLockStore {
  return {
    async tryAcquire({ vnDate, nowMs, ttlMs, actor }) {
      const lockKey = getScheduledCronLockKey(vnDate);
      const db = getAdminFirestore();
      if (!db || !isFirestoreConnected()) {
        return fallbackInMemoryLockStore.tryAcquire({ vnDate, nowMs, ttlMs, actor });
      }
      const ref = db.collection('serverState').doc(lockKey);
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const data = snap.exists ? (snap.data() as Partial<ScheduledCronLockRecord> | undefined) : undefined;
        if (data?.status === 'completed') {
          return {
            acquired: false as const,
            lockKey,
            reason: 'already_sent_scheduled' as const,
            existing: {
              lockKey,
              vnDate,
              status: 'completed' as const,
              startedAtMs: typeof data.startedAtMs === 'number' ? data.startedAtMs : 0,
              completedAt: data.completedAt,
              actor: data.actor,
              channels: data.channels,
              error: data.error ?? null,
            },
          };
        }
        if (
          data?.status === 'in_flight' &&
          typeof data.inFlightUntilMs === 'number' &&
          data.inFlightUntilMs > nowMs
        ) {
          return {
            acquired: false as const,
            lockKey,
            reason: 'in_flight' as const,
            existing: {
              lockKey,
              vnDate,
              status: 'in_flight' as const,
              startedAtMs: typeof data.startedAtMs === 'number' ? data.startedAtMs : 0,
              inFlightUntilMs: data.inFlightUntilMs,
              actor: data.actor,
            },
          };
        }
        tx.set(
          ref,
          stripUndefinedDeep({
            lockKey,
            vnDate,
            status: 'in_flight',
            startedAtMs: nowMs,
            inFlightUntilMs: nowMs + ttlMs,
            actor,
            error: null,
            updatedAt: new Date(nowMs).toISOString(),
          }),
          { merge: true },
        );
        return { acquired: true as const, lockKey };
      });
    },
    async markCompleted({ vnDate, completedAt, actor, channels }) {
      const lockKey = getScheduledCronLockKey(vnDate);
      const db = getAdminFirestore();
      if (!db || !isFirestoreConnected()) {
        await fallbackInMemoryLockStore.markCompleted({ vnDate, completedAt, actor, channels });
        return;
      }
      const ref = db.collection('serverState').doc(lockKey);
      await ref.set(
        stripUndefinedDeep({
          lockKey,
          vnDate,
          status: 'completed',
          inFlightUntilMs: 0,
          completedAt,
          actor,
          channels,
          error: null,
          updatedAt: completedAt,
        }),
        { merge: true },
      );
    },
    async markFailed({ vnDate, failedAt, actor, channels, error }) {
      const lockKey = getScheduledCronLockKey(vnDate);
      const db = getAdminFirestore();
      if (!db || !isFirestoreConnected()) {
        await fallbackInMemoryLockStore.markFailed({ vnDate, failedAt, actor, channels, error });
        return;
      }
      const ref = db.collection('serverState').doc(lockKey);
      await ref.set(
        stripUndefinedDeep({
          lockKey,
          vnDate,
          status: 'failed',
          inFlightUntilMs: 0,
          failedAt,
          actor,
          channels,
          error,
          updatedAt: failedAt,
        }),
        { merge: true },
      );
    },
    async get(vnDate) {
      const lockKey = getScheduledCronLockKey(vnDate);
      const db = getAdminFirestore();
      if (!db || !isFirestoreConnected()) {
        return fallbackInMemoryLockStore.get(vnDate);
      }
      try {
        const snap = await db.collection('serverState').doc(lockKey).get();
        if (!snap.exists) return null;
        const data = snap.data() as Partial<ScheduledCronLockRecord> | undefined;
        if (!data || (data.status !== 'in_flight' && data.status !== 'completed' && data.status !== 'failed')) {
          return null;
        }
        return {
          lockKey,
          vnDate: data.vnDate || vnDate,
          status: data.status,
          startedAtMs: typeof data.startedAtMs === 'number' ? data.startedAtMs : 0,
          inFlightUntilMs: data.inFlightUntilMs,
          completedAt: data.completedAt,
          failedAt: data.failedAt,
          actor: data.actor,
          channels: data.channels,
          error: data.error ?? null,
        };
      } catch {
        return null;
      }
    },
  };
}

const defaultFirestoreLockStore = createFirestoreScheduledCronLockStore();

export async function isScheduledDailyCronCompleted(
  vnDate: string,
  lockStore: ScheduledCronLockStore = defaultFirestoreLockStore,
): Promise<boolean> {
  const existing = await lockStore.get(vnDate);
  return existing?.status === 'completed';
}

export function buildDailySummaryEmailContent(
  metrics: DailySummaryMetrics,
  shopInfo: Partial<ShopInfo>,
  formatted: { title: string; lines: string[]; fullText: string },
): { subject: string; text: string; html: string } {
  const brand = (shopInfo.brandName || 'SỢI STORE').trim();
  const subject = `[${brand}] Tổng kết cuối ngày ${metrics.displayDate}`;
  const htmlLines = formatted.lines
    .map((line) =>
      line.trim() === ''
        ? '<div style="height:10px;"></div>'
        : `<p style="margin:0 0 6px;font-size:14px;line-height:1.55;color:#18181b;">${escapeHtmlText(line)}</p>`,
    )
    .join('');
  const html = `<!doctype html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
    <div style="background:#111113;color:#ffffff;padding:18px 22px;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.75;">${escapeHtmlText(brand)}</div>
      <div style="font-size:17px;font-weight:700;margin-top:4px;">${escapeHtmlText(formatted.title)}</div>
    </div>
    <div style="padding:20px 22px;">${htmlLines}</div>
  </div>
</body>
</html>`;
  return { subject, text: formatted.fullText, html };
}

function withChannelTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timeout (${timeoutMs}ms)`));
    }, timeoutMs);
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

export interface DailySummaryExecutionDeps {
  lockStore?: ScheduledCronLockStore;
  channelTimeoutMs?: number;
  getState?: () => Promise<DailySummaryStateDoc>;
  persistPatch?: (patch: Partial<DailySummaryStateDoc>) => Promise<DailySummaryStateDoc>;
  computeSummary?: (now: Date) => Promise<{
    metrics: DailySummaryMetrics;
    formatted: { title: string; lines: string[]; fullText: string };
    shopInfo: ShopInfo;
  }>;
  sendTelegram?: (params: {
    shopInfo: ShopInfo;
    title: string;
    lines: string[];
    signal: AbortSignal;
  }) => Promise<ReportChannelStatus>;
  sendEmail?: (params: {
    to: string;
    subject: string;
    text: string;
    html: string;
    brandName: string;
    signal: AbortSignal;
  }) => Promise<ReportChannelStatus>;
}

export interface DailySummaryRunResult {
  ok: boolean;
  sent: boolean;
  skipped: boolean;
  skippedDuplicate: boolean;
  vnDate: string;
  dateYmd: string;
  triggerType: ReportTriggerType;
  skippedReason?: 'disabled' | 'already_sent_scheduled' | 'in_flight';
  reason: string;
  channels: ReportChannelsTelemetry;
  warning?: string;
  metrics: DailySummaryMetrics;
  text: string;
  state: DailySummaryStateDoc;
}

const inFlightScheduledPromises = new Map<string, Promise<DailySummaryRunResult>>();

export function isDailyReportSending(): boolean {
  return inFlightScheduledPromises.size > 0;
}

const DISTRIBUTED_LOCK_TTL_MS = 90_000;

export async function runDailySummaryReport(params: {
  trigger: 'auto_22h' | 'cron' | 'manual';
  triggerType?: ReportTriggerType;
  actor?: string;
  force?: boolean;
  now?: Date;
  deps?: DailySummaryExecutionDeps;
}): Promise<DailySummaryRunResult> {
  const now = params.now || new Date();
  const vn = getVietnamClock(now);
  const triggerType: ReportTriggerType = resolveReportTriggerType({
    explicitTriggerType: params.triggerType,
    trigger: params.trigger,
    bodyForce: params.force,
  });

  const existingScheduled =
    triggerType === 'scheduled' && !params.deps ? inFlightScheduledPromises.get(vn.todayVN) : undefined;
  if (existingScheduled) {
    return existingScheduled;
  }

  const runner = async (): Promise<DailySummaryRunResult> => {
    const deps = params.deps;
    const lockStore = deps?.lockStore || defaultFirestoreLockStore;
    const timeoutMs = Math.min(DAILY_REPORT_CHANNEL_TIMEOUT_MS, Math.max(100, deps?.channelTimeoutMs ?? DAILY_REPORT_CHANNEL_TIMEOUT_MS));
    const loadState = deps?.getState || getDailySummaryState;
    const computeSummary = deps?.computeSummary || computeLiveDailySummary;
    const currentState = await loadState();
    const { metrics, formatted, shopInfo } = await computeSummary(now);
    const actor = params.actor || (triggerType === 'manual' ? 'manual' : params.trigger);
    const recipientEmail = isValidReportEmail(currentState.reportEmail)
      ? currentState.reportEmail.trim().toLowerCase()
      : DEFAULT_REPORT_EMAIL;
    const emptyChannels: ReportChannelsTelemetry = {
      telegram: { ok: false, skipped: true },
      email: { ok: false, skipped: true, recipient: recipientEmail },
    };

    if (triggerType === 'scheduled' && !currentState.enabled) {
      return {
        ok: true,
        sent: false,
        skipped: true,
        skippedDuplicate: false,
        skippedReason: 'disabled',
        vnDate: vn.todayVN,
        dateYmd: vn.todayVN,
        triggerType,
        reason: 'disabled',
        channels: emptyChannels,
        metrics,
        text: formatted.fullText,
        state: currentState,
      };
    }

    if (triggerType === 'scheduled') {
      const lock = await lockStore.tryAcquire({
        vnDate: vn.todayVN,
        nowMs: now.getTime(),
        ttlMs: DISTRIBUTED_LOCK_TTL_MS,
        actor,
      });
      if (!lock.acquired) {
        return {
          ok: true,
          sent: false,
          skipped: true,
          skippedDuplicate: lock.reason === 'already_sent_scheduled',
          skippedReason: lock.reason,
          vnDate: vn.todayVN,
          dateYmd: vn.todayVN,
          triggerType,
          reason: lock.reason,
          channels: lock.existing?.channels || emptyChannels,
          metrics,
          text: formatted.fullText,
          state: currentState,
        };
      }
    }

    const emailPayload = buildDailySummaryEmailContent(metrics, shopInfo, formatted);
    const hrSender = resolveDepartmentSender('hr');
    const internalFromName = 'SỢI STORE · Nội bộ';

    const dispatchTelegramChannel = async (): Promise<ReportChannelStatus> => {
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
      if (typeof abortTimer.unref === 'function') abortTimer.unref();
      try {
        if (deps?.sendTelegram) {
          return await withChannelTimeout(
            deps.sendTelegram({
              shopInfo,
              title: formatted.title,
              lines: formatted.lines,
              signal: controller.signal,
            }),
            timeoutMs,
            'Telegram',
          );
        }
        const tgRes = await withChannelTimeout(
          dispatchShopAlert(shopInfo, 'daily_digest', formatted.title, formatted.lines),
          timeoutMs,
          'Telegram',
        );
        const ok = Boolean(tgRes.sentTelegram || tgRes.sentWebhook);
        return {
          ok,
          ...(tgRes.warning ? { error: sanitizeConciseError(tgRes.warning) } : {}),
        };
      } catch (err) {
        return {
          ok: false,
          error: sanitizeConciseError(err),
        };
      } finally {
        clearTimeout(abortTimer);
      }
    };

    const dispatchEmailChannel = async (): Promise<ReportChannelStatus> => {
      const controller = new AbortController();
      const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
      if (typeof abortTimer.unref === 'function') abortTimer.unref();
      try {
        if (deps?.sendEmail) {
          return await withChannelTimeout(
            deps.sendEmail({
              to: recipientEmail,
              subject: emailPayload.subject,
              text: emailPayload.text,
              html: emailPayload.html,
              brandName: shopInfo.brandName || 'SỢI STORE',
              signal: controller.signal,
            }),
            timeoutMs,
            'Email',
          );
        }
        const emailRes = await withChannelTimeout(
          sendTransactionalEmail({
            to: recipientEmail,
            subject: emailPayload.subject,
            text: emailPayload.text,
            html: emailPayload.html,
            brandName: shopInfo.brandName || 'SỢI STORE',
            fromNameOverride: internalFromName,
            department: 'hr',
            replyToOverride: hrSender.replyTo || hrSender.fromEmail,
          }),
          timeoutMs,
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
      } finally {
        clearTimeout(abortTimer);
      }
    };

    const [telegramChannel, emailChannel] = await Promise.all([
      dispatchTelegramChannel(),
      dispatchEmailChannel(),
    ]);

    const channels: ReportChannelsTelemetry = {
      telegram: telegramChannel,
      email: emailChannel,
    };

    const anyDelivered = telegramChannel.ok || emailChannel.ok;
    const warnings: string[] = [];
    if (!telegramChannel.ok) warnings.push(`Telegram: ${telegramChannel.error || 'Chưa gửi được'}`);
    if (!emailChannel.ok) warnings.push(`Email: ${emailChannel.error || 'Chưa gửi được'}`);
    const warning = warnings.length > 0 ? warnings.join(' | ') : undefined;

    if (anyDelivered) {
      const completedAt = new Date().toISOString();
      if (triggerType === 'scheduled') {
        await lockStore.markCompleted({
          vnDate: vn.todayVN,
          completedAt,
          actor,
          channels,
        });
        const nextState = await markDailySummaryScheduledSent({
          dateYmd: vn.todayVN,
          trigger: params.trigger === 'auto_22h' ? 'auto_22h' : 'cron',
          actor,
          warning,
          persistPatchFn: deps?.persistPatch,
        });
        return {
          ok: true,
          sent: true,
          skipped: false,
          skippedDuplicate: false,
          vnDate: vn.todayVN,
          dateYmd: vn.todayVN,
          triggerType,
          reason: warning ? 'partial_delivered' : 'delivered',
          channels,
          ...(warning ? { warning } : {}),
          metrics,
          text: formatted.fullText,
          state: nextState,
        };
      }

      const nextState = await markDailySummaryManualSent({
        actor,
        warning,
        persistPatchFn: deps?.persistPatch,
      });
      return {
        ok: true,
        sent: true,
        skipped: false,
        skippedDuplicate: false,
        vnDate: vn.todayVN,
        dateYmd: vn.todayVN,
        triggerType,
        reason: warning ? 'partial_delivered' : 'delivered',
        channels,
        ...(warning ? { warning } : {}),
        metrics,
        text: formatted.fullText,
        state: nextState,
      };
    }

    const failureMessage = warning || 'Cả Telegram và Email đều thất bại khi gửi báo cáo.';
    if (triggerType === 'scheduled') {
      await lockStore.markFailed({
        vnDate: vn.todayVN,
        failedAt: new Date().toISOString(),
        actor,
        channels,
        error: failureMessage,
      });
    }
    const nextState = await recordDailySummaryError({
      errorMessage: failureMessage,
      trigger: triggerType === 'manual' ? 'manual' : params.trigger,
      actor,
      persistPatchFn: deps?.persistPatch,
    });
    return {
      ok: false,
      sent: false,
      skipped: false,
      skippedDuplicate: false,
      vnDate: vn.todayVN,
      dateYmd: vn.todayVN,
      triggerType,
      reason: 'all_channels_failed',
      channels,
      warning: failureMessage,
      metrics,
      text: formatted.fullText,
      state: nextState,
    };
  };

  if (triggerType === 'scheduled' && !params.deps) {
    const scheduledPromise = runner().finally(() => {
      inFlightScheduledPromises.delete(vn.todayVN);
    });
    inFlightScheduledPromises.set(vn.todayVN, scheduledPromise);
    return scheduledPromise;
  }

  return runner();
}

export async function getDailySummaryStatus() {
  const vn = getVietnamClock();
  const [state, { metrics, formatted, shopInfo }, scheduledCompletedToday] = await Promise.all([
    getDailySummaryState(),
    computeLiveDailySummary(),
    isScheduledDailyCronCompleted(vn.todayVN),
  ]);
  const creds = resolveTelegramCredentials(shopInfo);
  return {
    ...state,
    sendHour: state.hour,
    sendMinute: state.minute,
    timezone: VIETNAM_TZ,
    currentVietnamDate: vn.todayVN,
    currentVietnamDisplayDate: vn.displayDate,
    currentVietnamTime: vn.hhmm,
    alreadySentToday: scheduledCompletedToday || state.lastSentDate === vn.todayVN,
    scheduledSentToday: scheduledCompletedToday,
    telegramConfigured: Boolean(creds.botToken && creds.chatId),
    metrics,
    previewText: formatted.fullText,
  };
}

let lastCatchUpCheckMs = 0;
let catchUpCheckRunning = false;

export function maybeTriggerCatchUpDailyReport(now = new Date()): void {
  if (isDailyReportSending() || catchUpCheckRunning) return;
  const nowMs = now.getTime();
  if (nowMs - lastCatchUpCheckMs < CATCH_UP_MIN_INTERVAL_MS) return;

  const vn = getVietnamClock(now);
  const pastKnownTarget =
    vn.hourVN > cachedTargetHour || (vn.hourVN === cachedTargetHour && vn.minuteVN >= cachedTargetMinute);
  if (!pastKnownTarget) return;

  lastCatchUpCheckMs = nowMs;
  catchUpCheckRunning = true;

  void (async () => {
    try {
      const [state, scheduledCompleted] = await Promise.all([
        getDailySummaryState(),
        isScheduledDailyCronCompleted(vn.todayVN),
      ]);
      if (
        !scheduledCompleted &&
        shouldCatchUpDailySummary({
          enabled: state.enabled,
          now,
          lastSentDate: null,
          targetHour: state.hour,
          targetMinute: state.minute,
        })
      ) {
        try {
          await runDailySummaryReport({
            trigger: 'auto_22h',
            triggerType: 'scheduled',
            actor: 'Tự động bù (sau 22:00 VN)',
            force: false,
            now,
          });
        } catch {
          // Fault-isolated: do not block weekly/monthly catch-up
        }
      }
      try {
        const periodMod = await import('./periodReportService');
        await periodMod.maybeRunDuePeriodReports({
          trigger: 'auto_22h',
          actor: 'Tự động bù (sau 22:00 VN)',
          now,
        });
      } catch {
        // Fault-isolated: do not impact daily report or API traffic
      }
    } catch {
      return;
    } finally {
      catchUpCheckRunning = false;
    }
  })();
}

let schedulerStarted = false;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let schedulerTickRunning = false;

export function startDailySummaryScheduler(): void {
  if (schedulerStarted || schedulerTimer) return;
  schedulerStarted = true;

  const tick = async () => {
    if (schedulerTickRunning || isDailyReportSending()) return;
    schedulerTickRunning = true;
    try {
      const now = new Date();
      const vn = getVietnamClock(now);
      const pastKnownTarget =
        vn.hourVN > cachedTargetHour || (vn.hourVN === cachedTargetHour && vn.minuteVN >= cachedTargetMinute);
      if (!pastKnownTarget) return;

      const [state, scheduledCompleted] = await Promise.all([
        getDailySummaryState(),
        isScheduledDailyCronCompleted(vn.todayVN),
      ]);
      if (
        !scheduledCompleted &&
        shouldCatchUpDailySummary({
          enabled: state.enabled,
          now,
          lastSentDate: null,
          targetHour: state.hour,
          targetMinute: state.minute,
        })
      ) {
        try {
          await runDailySummaryReport({
            trigger: 'auto_22h',
            triggerType: 'scheduled',
            actor: 'Hệ thống tự động (22:00 VN)',
            force: false,
            now,
          });
        } catch {
          // Fault-isolated: do not block weekly/monthly scheduler
        }
      }

      try {
        const periodMod = await import('./periodReportService');
        await periodMod.maybeRunDuePeriodReports({
          trigger: 'auto_22h',
          actor: 'Hệ thống tự động (22:00 VN)',
          now,
        });
      } catch {
        // Fault-isolated: do not impact daily report scheduler
      }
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
