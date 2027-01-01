import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Copy,
  Pin,
  Plus,
  Send,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AdminExpense,
  AdminExpenseCategory,
  CustomerInternalNote,
  Order,
  OrderInternalMeta,
  Product,
  SizeOption,
} from '../types';
import { useI18n } from '../contexts/LanguageContext';
import {
  buildDailyDigestText,
  computeExpenseTotals,
  computeStaffPerformance,
  computeTrueNetProfit,
  CUSTOMER_TAG_PRESETS,
  EXPENSE_CATEGORY_LABELS,
  getExpenseCategoryLabel,
  type LowStockVariantItem,
  sanitizeCustomerTags,
} from '../utils/adminOps';
import { formatVND } from '../utils/commerce';
import { computeUnifiedSlowStock } from '../utils/slowStock';
import { MobileSheet } from './MobileSheet';

/* ── 1. Daily / Weekly / Monthly Revenue Reports (Telegram & Email) ── */
type ReportScope = 'daily' | 'weekly' | 'monthly';

interface DailySummaryStatusPayload {
  enabled: boolean;
  dailyReportEnabled?: boolean;
  dailyReportTime?: string;
  weeklyEnabled?: boolean;
  monthlyEnabled?: boolean;
  reportEmail?: string;
  lastDailyReportDate: string;
  lastSentDate?: string | null;
  lastSentAt?: string | null;
  lastStatus?: 'sent' | 'error' | 'idle';
  lastError?: string | null;
  lastWeeklySentKey?: string | null;
  lastWeeklySentAt?: string | null;
  lastWeeklyStatus?: 'sent' | 'error' | 'idle';
  lastWeeklyError?: string | null;
  lastMonthlySentKey?: string | null;
  lastMonthlySentAt?: string | null;
  lastMonthlyStatus?: 'sent' | 'error' | 'idle';
  lastMonthlyError?: string | null;
  lastTrigger?: 'auto_22h' | 'cron' | 'manual';
  alreadySentToday?: boolean;
  telegramConfigured?: boolean;
  emailConfigured?: boolean;
  emailProvider?: string;
  currentVietnamDate?: string;
  currentVietnamTime?: string;
  currentWeekKey?: string;
  currentMonthKey?: string;
  metrics?: {
    onlineOrdersCount: number;
    onlineRevenue: number;
    posOrdersCount: number;
    posRevenue: number;
    totalOrdersCount: number;
    totalRevenue: number;
    estimatedNetProfit: number;
    pendingOrdersCount: number;
    processingOrdersCount: number;
    pendingReturnsCount: number;
    staffCheckedInCount: number;
    approvedOtHours: number;
    lowStockCount: number;
  };
}

const DEFAULT_REPORT_EMAIL_ADDRESS = 'soistore39@gmail.com';

function formatReportTimestampVN(
  iso?: string | null,
  fallbackKey?: string | null,
  language: 'vi' | 'en' = 'vi',
): string {
  const locale = language === 'en' ? 'en-US' : 'vi-VN';
  if (iso && iso.trim()) {
    const dt = new Date(iso);
    if (Number.isFinite(dt.getTime())) {
      const timeStr = dt.toLocaleTimeString(locale, {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      const dateStr = dt.toLocaleDateString(locale, {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
      return fallbackKey ? `${timeStr} ${dateStr} (${fallbackKey})` : `${timeStr} ${dateStr}`;
    }
  }
  return fallbackKey && fallbackKey.trim()
    ? fallbackKey.trim()
    : language === 'en'
      ? 'Not sent yet'
      : 'Chưa gửi';
}

interface ReportToggleSwitchProps {
  id: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  meta: string;
  hasError?: boolean;
  onChange: (nextChecked: boolean) => void;
}

function ReportToggleSwitch({
  id,
  checked,
  disabled,
  label,
  meta,
  hasError,
  onChange,
}: ReportToggleSwitchProps) {
  return (
    <div className="flex items-start justify-between gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block cursor-pointer text-xs font-semibold text-slate-900 dark:text-zinc-100">
          {label}
        </label>
        <p
          className={`mt-0.5 break-words text-[11px] tabular-nums ${
            hasError ? 'text-rose-700 dark:text-rose-400' : 'text-slate-500 dark:text-zinc-400'
          }`}
        >
          {meta}
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:ring-offset-zinc-900 ${
          checked
            ? 'border-[#1D4ED8] bg-[#1D4ED8] dark:border-blue-500 dark:bg-blue-600'
            : 'border-slate-300 bg-slate-200 dark:border-zinc-600 dark:bg-zinc-700'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white dark:bg-white transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

interface DailyDigestCardProps {
  brandName: string;
  todayOrdersCount: number;
  todayRevenue: number;
  totalExpenses: number;
  trueNetProfit: number;
  pendingOrdersCount: number;
  highRiskCodCount: number;
  pendingUniformsCount: number;
  lowStockVariantCount: number;
  onSendDigest: (kind: 'daily_digest' | 'cod_risk' | 'low_stock', title: string, lines: string[]) => Promise<void>;
  onCopyText: (text: string) => void;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  initialAutoEnabled?: boolean;
  initialLastReportDate?: string;
  onNotify?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function DailyDigestCard({
  brandName,
  todayOrdersCount,
  todayRevenue,
  totalExpenses,
  trueNetProfit,
  pendingOrdersCount,
  highRiskCodCount,
  pendingUniformsCount,
  lowStockVariantCount,
  onSendDigest,
  onCopyText,
  getAuthHeaders,
  initialAutoEnabled = true,
  initialLastReportDate = '',
  onNotify,
}: DailyDigestCardProps) {
  const { language, tr } = useI18n();
  const [sendingKind, setSendingKind] = useState<
    'daily_digest' | 'cod_risk' | 'low_stock' | ReportScope | null
  >(null);
  const [savingKey, setSavingKey] = useState<'daily' | 'weekly' | 'monthly' | 'email' | null>(null);
  const [summaryStatus, setSummaryStatus] = useState<DailySummaryStatusPayload | null>(null);
  const [reportEmailDraft, setReportEmailDraft] = useState(DEFAULT_REPORT_EMAIL_ADDRESS);
  const [statusFeedback, setStatusFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const dailyEnabled = summaryStatus
    ? (typeof summaryStatus.dailyReportEnabled === 'boolean'
        ? summaryStatus.dailyReportEnabled
        : summaryStatus.enabled)
    : initialAutoEnabled;
  const weeklyEnabled = summaryStatus?.weeklyEnabled ?? true;
  const monthlyEnabled = summaryStatus?.monthlyEnabled ?? true;
  const savedReportEmail = summaryStatus?.reportEmail || DEFAULT_REPORT_EMAIL_ADDRESS;
  const lastReportDate = summaryStatus
    ? (summaryStatus.lastSentDate ?? summaryStatus.lastDailyReportDate ?? '')
    : (initialLastReportDate || '');

  const applyStatusPayload = (json: Partial<DailySummaryStatusPayload>, syncEmailDraft = false) => {
    const resolvedEnabled =
      typeof json.dailyReportEnabled === 'boolean'
        ? json.dailyReportEnabled
        : typeof json.enabled === 'boolean'
          ? json.enabled
          : null;
    setSummaryStatus((prev) => {
      const nextDaily = resolvedEnabled ?? prev?.enabled ?? initialAutoEnabled;
      const resolvedDate =
        typeof json.lastSentDate === 'string'
          ? json.lastSentDate
          : typeof json.lastDailyReportDate === 'string'
            ? json.lastDailyReportDate
            : prev?.lastDailyReportDate ?? initialLastReportDate ?? '';
      return {
        ...(prev ?? { enabled: nextDaily, lastDailyReportDate: resolvedDate }),
        ...json,
        enabled: nextDaily,
        dailyReportEnabled: nextDaily,
        weeklyEnabled:
          typeof json.weeklyEnabled === 'boolean'
            ? json.weeklyEnabled
            : (prev?.weeklyEnabled ?? true),
        monthlyEnabled:
          typeof json.monthlyEnabled === 'boolean'
            ? json.monthlyEnabled
            : (prev?.monthlyEnabled ?? true),
        reportEmail:
          typeof json.reportEmail === 'string' && json.reportEmail.trim()
            ? json.reportEmail.trim()
            : (prev?.reportEmail ?? DEFAULT_REPORT_EMAIL_ADDRESS),
        lastDailyReportDate: resolvedDate,
        lastSentDate: resolvedDate || null,
        lastSentAt: typeof json.lastSentAt === 'string' ? json.lastSentAt : (prev?.lastSentAt ?? null),
        lastStatus:
          json.lastStatus === 'sent' || json.lastStatus === 'error' || json.lastStatus === 'idle'
            ? json.lastStatus
            : (prev?.lastStatus ?? (resolvedDate ? 'sent' : 'idle')),
        lastError: json.lastError !== undefined ? json.lastError : (prev?.lastError ?? null),
        lastWeeklySentKey:
          json.lastWeeklySentKey !== undefined ? json.lastWeeklySentKey : (prev?.lastWeeklySentKey ?? null),
        lastWeeklySentAt:
          json.lastWeeklySentAt !== undefined ? json.lastWeeklySentAt : (prev?.lastWeeklySentAt ?? null),
        lastWeeklyStatus:
          json.lastWeeklyStatus === 'sent' || json.lastWeeklyStatus === 'error' || json.lastWeeklyStatus === 'idle'
            ? json.lastWeeklyStatus
            : (prev?.lastWeeklyStatus ?? 'idle'),
        lastWeeklyError:
          json.lastWeeklyError !== undefined ? json.lastWeeklyError : (prev?.lastWeeklyError ?? null),
        lastMonthlySentKey:
          json.lastMonthlySentKey !== undefined ? json.lastMonthlySentKey : (prev?.lastMonthlySentKey ?? null),
        lastMonthlySentAt:
          json.lastMonthlySentAt !== undefined ? json.lastMonthlySentAt : (prev?.lastMonthlySentAt ?? null),
        lastMonthlyStatus:
          json.lastMonthlyStatus === 'sent' || json.lastMonthlyStatus === 'error' || json.lastMonthlyStatus === 'idle'
            ? json.lastMonthlyStatus
            : (prev?.lastMonthlyStatus ?? 'idle'),
        lastMonthlyError:
          json.lastMonthlyError !== undefined ? json.lastMonthlyError : (prev?.lastMonthlyError ?? null),
      };
    });
    if (syncEmailDraft && typeof json.reportEmail === 'string' && json.reportEmail.trim()) {
      setReportEmailDraft(json.reportEmail.trim());
    }
  };

  useEffect(() => {
    if (!getAuthHeaders) return;
    let active = true;
    const loadStatus = async () => {
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/admin/daily-summary/status', {
          headers,
          credentials: 'same-origin',
        });
        if (!resp.ok || !active) return;
        const json = (await resp.json().catch(() => null)) as DailySummaryStatusPayload | null;
        if (!active || !json) return;
        applyStatusPayload(json, true);
      } catch {
        return;
      }
    };
    void loadStatus();
    return () => {
      active = false;
    };
  }, [getAuthHeaders]);

  const dateLabel = new Date().toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const digestText = useMemo(
    () =>
      buildDailyDigestText(
        {
          brandName,
          dateLabel,
          todayOrdersCount,
          todayRevenue,
          totalExpenses,
          trueNetProfit,
          pendingOrdersCount,
          highRiskCodCount,
          pendingUniformsCount,
          lowStockVariantCount,
        },
        language,
      ),
    [
      brandName,
      dateLabel,
      todayOrdersCount,
      todayRevenue,
      totalExpenses,
      trueNetProfit,
      pendingOrdersCount,
      highRiskCodCount,
      pendingUniformsCount,
      lowStockVariantCount,
      language,
    ],
  );

  const triggerSend = async (kind: 'daily_digest' | 'cod_risk' | 'low_stock') => {
    setSendingKind(kind);
    try {
      const lines = digestText.split('\n').slice(1);
      const title =
        kind === 'cod_risk'
          ? tr(`Cảnh báo ${highRiskCodCount} đơn COD rủi ro cao`, `Alert: ${highRiskCodCount} high-risk COD orders`)
          : kind === 'low_stock'
            ? tr(`Cảnh báo ${lowStockVariantCount} biến thể màu/size sắp hết`, `Alert: ${lowStockVariantCount} low-stock color/size variants`)
            : tr(`Báo cáo nhanh cuối ngày ${dateLabel}`, `End-of-day quick digest ${dateLabel}`);
      await onSendDigest(kind, title, lines);
    } finally {
      setSendingKind(null);
    }
  };

  const saveSettingsPatch = async (
    key: 'daily' | 'weekly' | 'monthly' | 'email',
    patch: {
      dailyReportEnabled?: boolean;
      weeklyEnabled?: boolean;
      monthlyEnabled?: boolean;
      reportEmail?: string;
    },
    successMessage: string,
  ) => {
    if (!getAuthHeaders) return;
    const previousState = summaryStatus;
    setSavingKey(key);
    setStatusFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/admin/daily-summary/settings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = (await resp.json().catch(() => ({}))) as Partial<DailySummaryStatusPayload> & {
        ok?: boolean;
        error?: string;
        state?: Partial<DailySummaryStatusPayload>;
      };
      if (!resp.ok || !json.ok) {
        setSummaryStatus(previousState);
        const msg = json.error || tr('Không thể lưu cấu hình báo cáo tự động.', 'Could not save automated report settings.');
        setStatusFeedback({ ok: false, text: msg });
        onNotify?.(msg, 'error');
        return;
      }
      applyStatusPayload({ ...(json.state ?? {}), ...json }, key === 'email');
      setStatusFeedback({ ok: true, text: successMessage });
      onNotify?.(successMessage, 'success');
    } catch (err) {
      setSummaryStatus(previousState);
      const msg = err instanceof Error ? err.message : tr('Lỗi kết nối khi cập nhật cài đặt.', 'Connection error while updating settings.');
      setStatusFeedback({ ok: false, text: msg });
      onNotify?.(msg, 'error');
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveEmail = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = reportEmailDraft.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) {
      const msg = tr('Địa chỉ email nhận báo cáo không hợp lệ.', 'Invalid report recipient email address.');
      setStatusFeedback({ ok: false, text: msg });
      onNotify?.(msg, 'error');
      return;
    }
    void saveSettingsPatch(
      'email',
      { reportEmail: cleaned },
      tr(`Đã lưu email nhận báo cáo: ${cleaned}`, `Saved report recipient email: ${cleaned}`),
    );
  };

  const handleManualSendScope = async (scope: ReportScope) => {
    if (!getAuthHeaders) {
      if (scope === 'daily') await triggerSend('daily_digest');
      return;
    }
    setSendingKind(scope);
    setStatusFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/admin/reports/send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, force: true }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        sent?: boolean;
        warning?: string;
        error?: string;
        periodKey?: string;
        delivery?: {
          telegram?: { ok?: boolean; error?: string };
          email?: { ok?: boolean; error?: string; recipient?: string };
          partial?: boolean;
        };
        metrics?: DailySummaryStatusPayload['metrics'];
        state?: Partial<DailySummaryStatusPayload>;
      };
      if (json.state) {
        applyStatusPayload({
          ...json.state,
          ...(scope === 'daily' && json.metrics ? { metrics: json.metrics } : {}),
        });
      }
      const scopeLabel =
        scope === 'daily'
          ? tr('ngày', 'daily')
          : scope === 'weekly'
            ? tr('tuần', 'weekly')
            : tr('tháng', 'monthly');
      if (!resp.ok || !json.sent) {
        const msg =
          json.warning ||
          json.error ||
          tr(
            `Chưa gửi được báo cáo ${scopeLabel}. Kiểm tra cấu hình Telegram và Resend API.`,
            `Failed to send ${scopeLabel} report. Check Telegram and Resend API configuration.`,
          );
        setStatusFeedback({ ok: false, text: msg });
        onNotify?.(msg, 'error');
        return;
      }
      if (scope === 'daily') {
        const okMsg = tr('Đã gửi báo cáo tổng kết ngày về Telegram.', 'Daily summary report sent to Telegram.');
        setStatusFeedback({ ok: true, text: okMsg });
        onNotify?.(okMsg, 'success');
        return;
      }
      const tgOk = Boolean(json.delivery?.telegram?.ok);
      const emailOk = Boolean(json.delivery?.email?.ok);
      const periodSuffix = json.periodKey ? ` (${json.periodKey})` : '';
      const okMsg = json.delivery?.partial
        ? tr(
            `Đã gửi báo cáo ${scopeLabel}${periodSuffix} (${tgOk ? 'Telegram thành công' : 'Telegram lỗi'} · ${emailOk ? 'Email thành công' : 'Email lỗi'}).${json.warning ? ` ${json.warning}` : ''}`,
            `Sent ${scopeLabel} report${periodSuffix} (${tgOk ? 'Telegram OK' : 'Telegram failed'} · ${emailOk ? 'Email OK' : 'Email failed'}).${json.warning ? ` ${json.warning}` : ''}`,
          )
        : tr(
            `Đã gửi báo cáo ${scopeLabel}${periodSuffix} qua Telegram và Email.`,
            `Sent ${scopeLabel} report${periodSuffix} via Telegram and Email.`,
          );
      setStatusFeedback({ ok: !json.delivery?.partial, text: okMsg });
      onNotify?.(okMsg, json.delivery?.partial ? 'info' : 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : tr('Lỗi kết nối khi gửi báo cáo.', 'Connection error while sending report.');
      setStatusFeedback({ ok: false, text: msg });
      onNotify?.(msg, 'error');
    } finally {
      setSendingKind(null);
    }
  };

  const serverMetrics = summaryStatus?.metrics;
  const dailyMeta = [
    summaryStatus?.alreadySentToday && lastReportDate
      ? tr(
          `Đã gửi hôm nay (${formatReportTimestampVN(summaryStatus?.lastSentAt, lastReportDate, language)})`,
          `Sent today (${formatReportTimestampVN(summaryStatus?.lastSentAt, lastReportDate, language)})`,
        )
      : tr(
          `Lần gửi gần nhất: ${formatReportTimestampVN(summaryStatus?.lastSentAt, lastReportDate || null, language)}`,
          `Last sent: ${formatReportTimestampVN(summaryStatus?.lastSentAt, lastReportDate || null, language)}`,
        ),
    summaryStatus?.lastStatus === 'error' ? tr('Lỗi gần nhất', 'Latest error') : '',
    summaryStatus?.telegramConfigured === false ? tr('Chưa cấu hình Telegram', 'Telegram not configured') : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const weeklyMeta = [
    tr(
      `Lần gửi gần nhất: ${formatReportTimestampVN(summaryStatus?.lastWeeklySentAt, summaryStatus?.lastWeeklySentKey, language)}`,
      `Last sent: ${formatReportTimestampVN(summaryStatus?.lastWeeklySentAt, summaryStatus?.lastWeeklySentKey, language)}`,
    ),
    summaryStatus?.lastWeeklyStatus === 'error' && summaryStatus?.lastWeeklyError
      ? `${tr('Lỗi', 'Error')}: ${summaryStatus.lastWeeklyError}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const monthlyMeta = [
    tr(
      `Lần gửi gần nhất: ${formatReportTimestampVN(summaryStatus?.lastMonthlySentAt, summaryStatus?.lastMonthlySentKey, language)}`,
      `Last sent: ${formatReportTimestampVN(summaryStatus?.lastMonthlySentAt, summaryStatus?.lastMonthlySentKey, language)}`,
    ),
    summaryStatus?.lastMonthlyStatus === 'error' && summaryStatus?.lastMonthlyError
      ? `${tr('Lỗi', 'Error')}: ${summaryStatus.lastMonthlyError}`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113] sm:p-5 overflow-hidden">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
            {tr('Báo cáo doanh thu tự động (Telegram & Email)', 'Automated Revenue Reports (Telegram & Email)')}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 break-words dark:text-zinc-400">
            {tr(
              'Lịch tự động theo giờ Việt Nam (GMT+7): Ngày lúc 22:00, Tuần vào Chủ nhật 22:00, Tháng vào ngày cuối tháng 22:00.',
              'Auto schedule (Vietnam GMT+7): Daily at 22:00, Weekly on Sunday 22:00, Monthly on month-end 22:00.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCopyText(digestText)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {tr('Sao chép Zalo', 'Copy summary')}
          </button>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-zinc-800 dark:bg-zinc-900">
            <span className="px-1.5 text-[11px] font-semibold text-slate-600 whitespace-nowrap dark:text-zinc-400">
              {tr('Gửi ngay:', 'Send now:')}
            </span>
            {([
              { scope: 'daily', label: tr('Ngày', 'Daily') },
              { scope: 'weekly', label: tr('Tuần', 'Weekly') },
              { scope: 'monthly', label: tr('Tháng', 'Monthly') },
            ] as const).map(({ scope, label }) => (
              <button
                key={scope}
                type="button"
                disabled={sendingKind !== null}
                onClick={() => void handleManualSendScope(scope)}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-[#1D4ED8] px-2.5 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#1E40AF] disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <Send className="h-3 w-3" aria-hidden="true" />
                {sendingKind === scope ? tr('Đang gửi...', 'Sending...') : label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {getAuthHeaders && (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/50 px-3.5 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-7">
            <ReportToggleSwitch
              id="report-toggle-daily"
              checked={dailyEnabled}
              disabled={savingKey !== null}
              label={tr('Báo cáo Ngày (22:00)', 'Daily Report (22:00)')}
              meta={dailyMeta}
              hasError={summaryStatus?.lastStatus === 'error'}
              onChange={(next) =>
                void saveSettingsPatch(
                  'daily',
                  { dailyReportEnabled: next },
                  next
                    ? tr('Đã bật báo cáo tự động hằng ngày lúc 22:00 (giờ VN).', 'Enabled automated daily report at 22:00 (VN time).')
                    : tr('Đã tắt báo cáo tự động hằng ngày.', 'Disabled automated daily report.'),
                )
              }
            />
            <ReportToggleSwitch
              id="report-toggle-weekly"
              checked={weeklyEnabled}
              disabled={savingKey !== null}
              label={tr('Báo cáo Tuần (Chủ nhật 22:00)', 'Weekly Report (Sunday 22:00)')}
              meta={weeklyMeta}
              hasError={summaryStatus?.lastWeeklyStatus === 'error'}
              onChange={(next) =>
                void saveSettingsPatch(
                  'weekly',
                  { weeklyEnabled: next },
                  next
                    ? tr('Đã bật báo cáo doanh thu Tuần (Telegram & Email).', 'Enabled automated Weekly revenue report (Telegram & Email).')
                    : tr('Đã tắt báo cáo doanh thu Tuần tự động.', 'Disabled automated Weekly revenue report.'),
                )
              }
            />
            <ReportToggleSwitch
              id="report-toggle-monthly"
              checked={monthlyEnabled}
              disabled={savingKey !== null}
              label={tr('Báo cáo Tháng (Cuối tháng 22:00)', 'Monthly Report (Month-end 22:00)')}
              meta={monthlyMeta}
              hasError={summaryStatus?.lastMonthlyStatus === 'error'}
              onChange={(next) =>
                void saveSettingsPatch(
                  'monthly',
                  { monthlyEnabled: next },
                  next
                    ? tr('Đã bật báo cáo doanh thu Tháng (Telegram & Email).', 'Enabled automated Monthly revenue report (Telegram & Email).')
                    : tr('Đã tắt báo cáo doanh thu Tháng tự động.', 'Disabled automated Monthly revenue report.'),
                )
              }
            />
          </div>

          <form
            onSubmit={handleSaveEmail}
            className="flex flex-col justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-5"
          >
            <div>
              <label htmlFor="report-recipient-email" className="block text-xs font-semibold text-slate-900 dark:text-zinc-100">
                {tr('Email nhận báo cáo Tuần / Tháng', 'Weekly / Monthly Report Recipient Email')}
              </label>
              <p className="mt-0.5 text-[11px] text-slate-500 break-words dark:text-zinc-400">
                {tr('Gửi qua Resend (hr@soistore.id.vn)', 'Sent via Resend (hr@soistore.id.vn)')}
                {summaryStatus?.emailConfigured === false ? tr(' · Chưa cấu hình RESEND_API_KEY', ' · RESEND_API_KEY not configured') : ''}
              </p>
              <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                <input
                  id="report-recipient-email"
                  type="email"
                  required
                  value={reportEmailDraft}
                  onChange={(e) => setReportEmailDraft(e.target.value)}
                  placeholder="soistore39@gmail.com"
                  className="h-9 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 sm:flex-1"
                />
                <button
                  type="submit"
                  disabled={savingKey !== null || reportEmailDraft.trim().toLowerCase() === savedReportEmail.toLowerCase()}
                  className="h-9 shrink-0 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 transition-colors hover:border-slate-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-700"
                >
                  {savingKey === 'email' ? tr('Đang lưu...', 'Saving...') : tr('Lưu email', 'Save email')}
                </button>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
              {tr('Email hiện tại:', 'Current email:')}{' '}
              <span className="font-semibold text-slate-700 break-all dark:text-zinc-200">{savedReportEmail}</span>
            </div>
          </form>
        </div>
      )}

      {statusFeedback && (
        <div
          className={`mt-3 rounded-lg border px-3 py-2 text-xs font-medium break-words ${
            statusFeedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
          }`}
        >
          {statusFeedback.text}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 tabular-nums dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          {tr('Hôm nay:', 'Today:')}{' '}
          <strong className="font-mono text-slate-900 dark:text-zinc-100">{serverMetrics ? serverMetrics.totalOrdersCount : todayOrdersCount}</strong>{' '}
          {tr('đơn', 'orders')} ·{' '}
          <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{formatVND(serverMetrics ? serverMetrics.totalRevenue : todayRevenue)}</strong>
        </span>
        {serverMetrics && (
          <>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 tabular-nums dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
              Online: <strong className="font-mono text-slate-900 dark:text-zinc-100">{serverMetrics.onlineOrdersCount}</strong> ({formatVND(serverMetrics.onlineRevenue)}) · POS:{' '}
              <strong className="font-mono text-slate-900 dark:text-zinc-100">{serverMetrics.posOrdersCount}</strong> ({formatVND(serverMetrics.posRevenue)})
            </span>
            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 tabular-nums dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
              {tr('Đổi trả chờ:', 'Pending returns:')}{' '}
              <strong className="font-mono text-slate-900 dark:text-zinc-100">{serverMetrics.pendingReturnsCount}</strong> · {tr('NV đi làm:', 'Staff on duty:')}{' '}
              <strong className="font-mono text-slate-900 dark:text-zinc-100">{serverMetrics.staffCheckedInCount}</strong> · OT:{' '}
              <strong className="font-mono text-slate-900 dark:text-zinc-100">{serverMetrics.approvedOtHours}h</strong>
            </span>
          </>
        )}
        <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 tabular-nums dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          {tr('Lãi thực:', 'Net profit:')}{' '}
          <strong
            className={`font-mono ${
              (serverMetrics ? serverMetrics.estimatedNetProfit : trueNetProfit) >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-700 dark:text-rose-400'
            }`}
          >
            {formatVND(serverMetrics ? serverMetrics.estimatedNetProfit : trueNetProfit)}
          </strong>
        </span>
        {highRiskCodCount > 0 && (
          <button
            type="button"
            disabled={sendingKind !== null}
            onClick={() => void triggerSend('cod_risk')}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {tr(`Báo ${highRiskCodCount} đơn COD rủi ro`, `Alert ${highRiskCodCount} risky COD orders`)}
          </button>
        )}
        {lowStockVariantCount > 0 && (
          <button
            type="button"
            disabled={sendingKind !== null}
            onClick={() => void triggerSend('low_stock')}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {tr(`Báo ${lowStockVariantCount} size sắp hết`, `Alert ${lowStockVariantCount} low-stock sizes`)}
          </button>
        )}
      </div>
    </section>
  );
}

/* ── 2. Per-Size Low-Stock Alert Panel & Quick Restock Sheet ── */
interface PerSizeLowStockPanelProps {
  items: LowStockVariantItem[];
  onQuickRestock: (input: {
    productId: string;
    delta: number;
    type: 'restock';
    reason: string;
    variantKey: string;
  }) => Promise<void>;
}

export function PerSizeLowStockPanel({ items, onQuickRestock }: PerSizeLowStockPanelProps) {
  const { tr } = useI18n();
  const [target, setTarget] = useState<LowStockVariantItem | null>(null);
  const [qty, setQty] = useState('20');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setQty('20');
    setReason(tr(`Nhập nhanh ${target.color} / Size ${target.size}`, `Quick restock ${target.color} / Size ${target.size}`));
  }, [target, tr]);

  if (items.length === 0) return null;

  const submitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    const delta = Math.max(1, Math.min(10000, Math.floor(Number(qty) || 0)));
    if (!delta) return;
    setSaving(true);
    try {
      await onQuickRestock({
        productId: target.productId,
        delta,
        type: 'restock',
        reason: (reason.trim() || tr(`Nhập nhanh ${target.color} / Size ${target.size}`, `Quick restock ${target.color} / Size ${target.size}`)).slice(0, 160),
        variantKey: target.variantKey,
      });
      setTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 sm:p-5 overflow-hidden dark:border-amber-500/30 dark:bg-amber-500/10">
        <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <h3 className="min-w-0 flex-1 break-words font-display text-sm font-bold leading-snug text-amber-950 dark:text-amber-200">
              {tr(`Cảnh báo tồn kho theo từng size (${items.length} biến thể ≤ 5)`, `Low-stock alert by size (${items.length} variants ≤ 5)`)}
            </h3>
          </div>
          <span className="break-words text-[11px] font-medium text-amber-800 dark:text-amber-300">
            {tr('Bấm "+ Nhập nhanh" để cộng kho', 'Click "+ Restock" to add stock')}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.slice(0, 18).map((item) => (
            <div
              key={`${item.productId}-${item.variantKey}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-white px-3 py-2.5 overflow-hidden dark:border-amber-500/30 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-zinc-100">{item.productName}</p>
                <p className="truncate text-[11px] text-slate-600 dark:text-zinc-400">
                  {item.color} · Size <strong className="font-mono text-slate-900 dark:text-zinc-100">{item.size}</strong> · {tr('Còn', 'Left')}{' '}
                  <strong className={`font-mono ${item.stock <= 0 ? 'text-red-600 dark:text-rose-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    {item.stock}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTarget(item)}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[#141413] px-3 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-blue-500 dark:hover:text-white"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {tr('Nhập nhanh', 'Restock')}
              </button>
            </div>
          ))}
        </div>
        {items.length > 18 && (
          <p className="mt-2 text-[11px] text-amber-800 dark:text-amber-300">
            {tr(`Đang hiển thị 18/${items.length} biến thể tồn thấp nhất.`, `Showing 18/${items.length} lowest-stock variants.`)}
          </p>
        )}
      </section>

      <MobileSheet
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title={target ? `${tr('Nhập nhanh:', 'Quick restock:')} ${target.productName}` : tr('Nhập nhanh tồn kho', 'Quick restock inventory')}
        subtitle={
          target
            ? tr(
                `${target.color} · Size ${target.size} (hiện còn ${target.stock} áo)`,
                `${target.color} · Size ${target.size} (${target.stock} pcs in stock)`,
              )
            : undefined
        }
      >
        <form onSubmit={(e) => void submitRestock(e)} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[10, 20, 30, 50, 100].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setQty(String(preset))}
                className={`h-8 rounded-lg border px-3 font-mono text-xs font-semibold ${
                  qty === String(preset)
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500'
                }`}
              >
                +{preset}
              </button>
            ))}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Số lượng nhập thêm', 'Quantity to add')}
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Ghi chú nhập kho', 'Restock note')}
            </label>
            <input
              type="text"
              maxLength={160}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={tr('VD: Nhập lô xưởng Q12...', 'e.g. Batch received from District 12 factory...')}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setTarget(null)}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              {tr('Hủy', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-3 text-center text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {saving ? tr('Đang lưu...', 'Saving...') : tr('Xác nhận nhập kho', 'Confirm restock')}
            </button>
          </div>
        </form>
      </MobileSheet>
    </>
  );
}

/* ── 3. Operating Expenses, True Net Profit & Staff Performance ── */
interface ExpensesAndStaffPanelProps {
  canManageExpenses: boolean;
  netProductRevenue: number;
  totalCogs: number;
  expenses: AdminExpense[];
  orders: Order[];
  orderMetaMap: Record<string, OrderInternalMeta | undefined>;
  onAddExpense: (input: {
    date: string;
    category: AdminExpenseCategory;
    amount: number;
    note: string;
  }) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
}

export function ExpensesAndStaffPanel({
  canManageExpenses,
  netProductRevenue,
  totalCogs,
  expenses,
  orders,
  orderMetaMap,
  onAddExpense,
  onDeleteExpense,
}: ExpensesAndStaffPanelProps) {
  const { language, tr } = useI18n();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<AdminExpenseCategory>('ads_facebook');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const expenseTotals = useMemo(() => computeExpenseTotals(expenses), [expenses]);
  const trueProfit = useMemo(
    () => computeTrueNetProfit(netProductRevenue, totalCogs, expenseTotals.grandTotal),
    [netProductRevenue, totalCogs, expenseTotals.grandTotal],
  );
  const staffRows = useMemo(
    () => computeStaffPerformance(orders, orderMetaMap),
    [orders, orderMetaMap],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Math.round(Number(amount));
    if (!Number.isFinite(numAmount) || numAmount <= 0) return;
    setSubmitting(true);
    try {
      await onAddExpense({
        date: date || new Date().toISOString().slice(0, 10),
        category,
        amount: numAmount,
        note: note.trim().slice(0, 240),
      });
      setAmount('');
      setNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* True Net Profit & Operating Expenses */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">{tr('Chi phí quảng cáo, vận hành & Lãi ròng thực tế', 'Ad Spend, Operating Expenses & True Net Profit')}</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
              {tr('Công thức: Doanh thu thuần − Giá vốn hàng bán (COGS) − Tổng chi phí vận hành.', 'Formula: Net Revenue − Cost of Goods Sold (COGS) − Total Operating Expenses.')}
            </p>
          </div>
          {!canManageExpenses && (
            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-300">
              {tr('Chỉ Chủ shop / Quản lý xem & nhập chi phí', 'Owner / Manager only for expense entry')}
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
            <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Lãi gộp (DT − COGS)', 'Gross profit (Rev − COGS)')}</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums dark:text-zinc-100">
              {formatVND(trueProfit.grossProfit)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
            <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Chi phí Ads', 'Ad spend')}</p>
            <p className="mt-1 font-mono text-base font-bold text-amber-700 tabular-nums dark:text-amber-400">
              {formatVND(expenseTotals.adsTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
            <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">{tr('Tổng chi phí vận hành', 'Total operating expenses')}</p>
            <p className="mt-1 font-mono text-base font-bold text-red-700 tabular-nums dark:text-rose-400">
              {formatVND(expenseTotals.grandTotal)}
            </p>
          </div>
          <div
            className={`rounded-lg border p-3 ${
              trueProfit.trueNetProfit >= 0
                ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/15'
                : 'border-red-200 bg-red-50/70 dark:border-rose-500/30 dark:bg-rose-500/15'
            }`}
          >
            <p
              className={`text-[11px] font-semibold ${
                trueProfit.trueNetProfit >= 0 ? 'text-emerald-800 dark:text-emerald-300' : 'text-red-800 dark:text-rose-300'
              }`}
            >
              {tr(`Lãi ròng thực (${trueProfit.trueMarginPct}%)`, `True net profit (${trueProfit.trueMarginPct}%)`)}
            </p>
            <p
              className={`mt-1 font-mono text-base font-extrabold tabular-nums ${
                trueProfit.trueNetProfit >= 0 ? 'text-emerald-900 dark:text-emerald-200' : 'text-red-900 dark:text-rose-200'
              }`}
            >
              {formatVND(trueProfit.trueNetProfit)}
            </p>
          </div>
        </div>

        {canManageExpenses && (
          <>
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="mt-4 grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-12 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100"
            >
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label={tr('Ngày phát sinh chi phí', 'Expense date')}
                className="h-9 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 lg:col-span-2 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AdminExpenseCategory)}
                aria-label={tr('Hạng mục chi phí', 'Expense category')}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 lg:col-span-3 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              >
                {(Object.keys(EXPENSE_CATEGORY_LABELS) as AdminExpenseCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {getExpenseCategoryLabel(k, language)}
                  </option>
                ))}
              </select>
              <input
                type="number"
                required
                min={1000}
                max={500000000}
                step={1000}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={tr('Số tiền (VNĐ)', 'Amount (VND)')}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 lg:col-span-2 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <input
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={tr('Ghi chú chiến dịch / lô hộp...', 'Campaign / packaging batch note...')}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 lg:col-span-3 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60 lg:col-span-2"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {submitting ? tr('Đang lưu...', 'Saving...') : tr('+ Lưu chi phí', '+ Add expense')}
              </button>
            </form>

            {expenses.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                    <tr>
                      <th className="px-3 py-2">{tr('Ngày', 'Date')}</th>
                      <th className="px-3 py-2">{tr('Hạng mục', 'Category')}</th>
                      <th className="px-3 py-2">{tr('Ghi chú', 'Note')}</th>
                      <th className="px-3 py-2">{tr('Người nhập', 'Recorded by')}</th>
                      <th className="px-3 py-2 text-right">{tr('Số tiền', 'Amount')}</th>
                      <th className="px-3 py-2 text-right">{tr('Xóa', 'Delete')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {expenses.slice(0, 30).map((ex) => (
                      <tr key={ex.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/50">
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-zinc-400">{ex.date}</td>
                        <td className="px-3 py-2 font-semibold text-slate-800 dark:text-zinc-200">
                          {getExpenseCategoryLabel(ex.category, language)}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-zinc-400">{ex.note || '—'}</td>
                        <td className="px-3 py-2 text-slate-500 dark:text-zinc-400">{ex.actorName}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-red-700 tabular-nums dark:text-rose-400">
                          -{formatVND(ex.amount)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void onDeleteExpense(ex.id)}
                            aria-label={tr(`Xóa khoản chi ${ex.id}`, `Delete expense ${ex.id}`)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-red-200 text-red-600 hover:bg-red-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      {/* Staff Performance Table & Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">{tr('Hiệu quả xử lý đơn theo nhân viên', 'Order Processing Performance by Staff')}</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
              {tr('Tự động ghi nhận người cập nhật trạng thái đơn hàng.', 'Automatically tracks who updates each order status.')}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            {tr(`${staffRows.length} nhóm / nhân sự`, `${staffRows.length} staff / teams`)}
          </span>
        </div>

        {staffRows.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500 dark:text-zinc-400">{tr('Chưa có dữ liệu đơn hàng để thống kê.', 'No order data available yet.')}</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="overflow-x-auto lg:col-span-7">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                  <tr>
                    <th className="px-3 py-2">{tr('Nhân viên', 'Staff')}</th>
                    <th className="px-2 py-2 text-right">{tr('Tổng đơn', 'Orders')}</th>
                    <th className="px-2 py-2 text-right">{tr('Hoàn tất', 'Delivered')}</th>
                    <th className="px-2 py-2 text-right">{tr('Hủy', 'Cancelled')}</th>
                    <th className="px-2 py-2 text-right">{tr('Số áo', 'Items')}</th>
                    <th className="px-3 py-2 text-right">{tr('Doanh thu', 'Revenue')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {staffRows.map((row) => (
                    <tr key={row.staffKey} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/50">
                      <td className="px-3 py-2 font-semibold text-slate-900 dark:text-zinc-100">{row.staffName}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{row.ordersCount}</td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                        {row.deliveredCount}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-red-600 tabular-nums dark:text-rose-400">
                        {row.cancelledCount}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{row.itemsSold}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                        {formatVND(row.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="h-56 w-full lg:col-span-5">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={staffRows.slice(0, 6)} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.25)" />
                  <XAxis
                    dataKey="staffName"
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 10 ? `${v.slice(0, 10)}…` : v)}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val) => [formatVND(Number(val ?? 0)), tr('Doanh thu', 'Revenue')]}
                    contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#3F3F46', backgroundColor: '#18181B', color: '#FAFAFA' }}
                  />
                  <Bar dataKey="revenue" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

/* ── 4. Order Internal Note & Follow-Up Modal ── */
interface OrderNoteModalProps {
  order: Order | null;
  meta?: OrderInternalMeta;
  onClose: () => void;
  onSave: (input: {
    orderId: string;
    internalNote: string;
    internalPinned: boolean;
    followUpAt: string;
  }) => Promise<void>;
}

export function OrderNoteModal({ order, meta, onClose, onSave }: OrderNoteModalProps) {
  const { tr } = useI18n();
  const [note, setNote] = useState('');
  const [pinned, setPinned] = useState(false);
  const [followUpAt, setFollowUpAt] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!order) return;
    setNote(meta?.internalNote || '');
    setPinned(Boolean(meta?.internalPinned));
    setFollowUpAt(meta?.followUpAt || '');
  }, [order, meta]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setSaving(true);
    try {
      await onSave({
        orderId: order.id,
        internalNote: note.trim().slice(0, 500),
        internalPinned: pinned,
        followUpAt: followUpAt.trim().slice(0, 40),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <MobileSheet
      open={Boolean(order)}
      onClose={onClose}
      title={order ? `${tr('Ghi chú nội bộ:', 'Internal note:')} ${order.orderCode}` : tr('Ghi chú nội bộ', 'Internal note')}
      subtitle={order ? `${order.customerName} · ${order.customerPhone}` : undefined}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-zinc-950/60 dark:text-zinc-300">
          {tr('Ghi chú này chỉ hiển thị cho nội bộ quản trị, khách hàng không nhìn thấy.', 'This note is visible to internal staff only and hidden from customers.')}
        </p>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            {tr('Nội dung ghi chú', 'Note content')} ({note.length}/500)
          </label>
          <textarea
            rows={4}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr('VD: Khách dặn giao giờ hành chính, gọi trước 15 phút...', 'e.g. Deliver during office hours, call 15 mins prior...')}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            {tr('Lịch hẹn gọi lại (tuỳ chọn)', 'Callback schedule (optional)')}
          </label>
          <input
            type="text"
            maxLength={40}
            value={followUpAt}
            onChange={(e) => setFollowUpAt(e.target.value)}
            placeholder={tr('VD: 14:00 25/12 hoặc Chiều mai', 'e.g. 14:00 Dec 25 or Tomorrow afternoon')}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-200">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          <Pin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          {tr('Ghim đơn này lên đầu danh sách xử lý', 'Pin this order to top of processing queue')}
        </label>
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            {tr('Đóng', 'Close')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
          >
            {saving ? tr('Đang lưu...', 'Saving...') : tr('Lưu ghi chú', 'Save note')}
          </button>
        </div>
      </form>
    </MobileSheet>
  );
}

/* ── 5. Customer Internal CRM Note, Usual Size & Tags Modal ── */
interface CustomerNoteModalProps {
  customer: { phoneKey: string; name: string; phone: string } | null;
  noteData?: CustomerInternalNote;
  onClose: () => void;
  onSave: (input: {
    phoneKey: string;
    note: string;
    pinned: boolean;
    usualSize: string;
    tags: string[];
  }) => Promise<void>;
}

const SIZE_OPTIONS: Array<'' | SizeOption> = ['', 'S', 'M', 'L', 'XL', 'XXL'];

export function CustomerNoteModal({ customer, noteData, onClose, onSave }: CustomerNoteModalProps) {
  const { tr } = useI18n();
  const [note, setNote] = useState('');
  const [pinned, setPinned] = useState(false);
  const [usualSize, setUsualSize] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!customer) return;
    setNote(noteData?.note || '');
    setPinned(Boolean(noteData?.pinned));
    setUsualSize(noteData?.usualSize || '');
    setTags(sanitizeCustomerTags(noteData?.tags || []));
  }, [customer, noteData]);

  const toggleTag = (tag: string) => {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : sanitizeCustomerTags([...prev, tag]),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customer) return;
    setSaving(true);
    try {
      await onSave({
        phoneKey: customer.phoneKey,
        note: note.trim().slice(0, 500),
        pinned,
        usualSize: usualSize.trim().slice(0, 16),
        tags: sanitizeCustomerTags(tags),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <MobileSheet
      open={Boolean(customer)}
      onClose={onClose}
      title={customer ? `${tr('Ghi chú CRM:', 'CRM Note:')} ${customer.name}` : tr('Ghi chú CRM', 'CRM Note')}
      subtitle={customer ? `${tr('SĐT:', 'Phone:')} ${customer.phone}` : undefined}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            {tr('Size áo khách thường mặc', 'Usual shirt size')}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {SIZE_OPTIONS.map((sz) => (
              <button
                key={sz || 'none'}
                type="button"
                onClick={() => setUsualSize(sz)}
                className={`h-8 rounded-lg border px-3 text-xs font-semibold ${
                  usualSize === sz
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500'
                }`}
              >
                {sz || tr('Chưa rõ', 'Unknown')}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            {tr('Nhãn phân loại nhanh', 'Quick classification tags')}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {CUSTOMER_TAG_PRESETS.map((tag) => {
              const active = tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleTag(tag)}
                  className={`h-8 rounded-lg border px-2.5 text-xs font-semibold ${
                    active
                      ? 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
            {tr('Ghi chú riêng', 'Private note')} ({note.length}/500)
          </label>
          <textarea
            rows={4}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr('VD: Khách thích phom rộng, ưu tiên màu tối, nhận hàng buổi tối...', 'e.g. Prefers boxy fit, dark colors, evening delivery...')}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-zinc-200">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          <Pin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          {tr('Ghim nổi bật khách hàng này trong CRM', 'Pin this customer in CRM')}
        </label>

        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            {tr('Đóng', 'Close')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
          >
            {saving ? tr('Đang lưu...', 'Saving...') : tr('Lưu ghi chú', 'Save note')}
          </button>
        </div>
      </form>
    </MobileSheet>
  );
}

interface InventoryVelocityPanelProps {
  products: Product[];
  orders: Order[];
  onSelectProductForRestock: (productId: string) => void;
}

export function InventoryVelocityPanel({
  products,
  orders,
  onSelectProductForRestock,
}: InventoryVelocityPanelProps) {
  const { language, tr } = useI18n();
  const [filterTier, setFilterTier] = useState<'all' | 'slow' | 'fast'>('all');
  const report = useMemo(
    () => computeUnifiedSlowStock(products, orders, { windowDays: 30 }),
    [products, orders],
  );
  const visibleItems = useMemo(
    () =>
      filterTier === 'all'
        ? report.items
        : report.items.filter((item) => item.tier === filterTier),
    [report.items, filterTier],
  );

  if (report.items.length === 0) return null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h3 className="font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
            {tr('Phân tích Vòng quay & Vốn tồn kho (30 ngày)', 'Inventory Velocity & Capital Analysis (30 days)')}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Theo dõi SKU bán chạy sắp hết hàng và nhóm hàng tồn chậm đang đọng vốn để chủ động nhập hoặc xả kho.',
              'Track fast-moving SKUs running low and slow-moving stock tying up capital for proactive restock or clearance.',
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setFilterTier('all')}
            className={`h-8 rounded-lg border px-3 font-semibold ${
              filterTier === 'all'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                : 'border-slate-200 bg-white text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200'
            }`}
          >
            {tr('Tất cả', 'All')} ({report.items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTier('slow')}
            className={`h-8 rounded-lg border px-3 font-semibold ${
              filterTier === 'slow'
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
            }`}
          >
            {tr('Tồn chậm', 'Slow stock')} ({report.slowCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterTier('fast')}
            className={`h-8 rounded-lg border px-3 font-semibold ${
              filterTier === 'fast'
                ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                : 'border-blue-200 bg-blue-50 text-[#1D4ED8] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300'
            }`}
          >
            {tr('Bán chạy', 'Fast moving')} ({report.fastCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-slate-500 dark:text-zinc-400">{tr('Tổng vốn tồn kho ước tính', 'Estimated total stock capital')}</p>
          <p className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums dark:text-zinc-100">
            {formatVND(report.totalCapitalTied)}
          </p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 dark:border-amber-500/30 dark:bg-amber-500/15">
          <p className="text-amber-800 dark:text-amber-300">{tr('Vốn đọng hàng tồn chậm', 'Slow-stock tied capital')}</p>
          <p className="mt-0.5 font-mono text-base font-bold text-amber-900 tabular-nums dark:text-amber-200">
            {formatVND(report.slowStockCapital)}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 dark:border-blue-500/30 dark:bg-blue-500/15">
          <p className="text-blue-800 dark:text-blue-300">{tr('Tổng số áo đang lưu kho', 'Total units in stock')}</p>
          <p className="mt-0.5 font-mono text-base font-bold text-[#1D4ED8] tabular-nums dark:text-blue-300">
            {report.totalStockUnits.toLocaleString(language === 'en' ? 'en-US' : 'vi-VN')} {tr('áo', 'pcs')}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-300">
            <tr>
              <th className="py-2 pr-3 pl-2 font-semibold">{tr('SKU / Sản phẩm', 'SKU / Product')}</th>
              <th className="py-2 px-2 text-right font-semibold">{tr('Tồn hiện tại', 'Current Stock')}</th>
              <th className="py-2 px-2 text-right font-semibold">{tr('Bán 30 ngày', 'Sold (30d)')}</th>
              <th className="py-2 px-2 text-right font-semibold">{tr('Đủ bán', 'Days Cover')}</th>
              <th className="py-2 px-2 text-right font-semibold">{tr('Vốn tồn kho', 'Stock Capital')}</th>
              <th className="py-2 px-2 text-center font-semibold">{tr('Nhóm tốc độ', 'Velocity')}</th>
              <th className="py-2 pl-2 pr-2 text-right font-semibold">{tr('Thao tác', 'Action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
            {visibleItems.slice(0, 20).map((row) => (
              <tr key={row.productId} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/50">
                <td className="py-2.5 pr-3 pl-2">
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{row.name}</p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">{row.sku}</p>
                </td>
                <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-zinc-100">
                  {row.stock}
                </td>
                <td className="py-2.5 px-2 text-right font-mono text-slate-700 tabular-nums dark:text-zinc-300">
                  {row.soldInWindow}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums dark:text-zinc-300">
                  {row.daysCover === 999 ? tr('Chưa có đơn', 'No sales') : tr(`~${row.daysCover} ngày`, `~${row.daysCover} days`)}
                </td>
                <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-800 tabular-nums dark:text-zinc-200">
                  {formatVND(row.capitalTied)}
                </td>
                <td className="py-2.5 px-2 text-center">
                  <span
                    className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      row.tier === 'fast'
                        ? 'bg-blue-50 text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-300'
                        : row.tier === 'slow'
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    }`}
                  >
                    {row.tier === 'fast'
                      ? tr('Sắp hết hàng', 'Low stock')
                      : row.tier === 'slow'
                        ? tr('Tồn chậm', 'Slow stock')
                        : tr('Bán đều', 'Steady')}
                  </span>
                </td>
                <td className="py-2.5 pl-2 pr-2 text-right">
                  <button
                    type="button"
                    onClick={() => onSelectProductForRestock(row.productId)}
                    className="h-7 rounded border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-900 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:text-white"
                  >
                    {tr('Chọn nhập', 'Restock')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

