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
import {
  buildDailyDigestText,
  computeExpenseTotals,
  computeStaffPerformance,
  computeTrueNetProfit,
  CUSTOMER_TAG_PRESETS,
  EXPENSE_CATEGORY_LABELS,
  type LowStockVariantItem,
  sanitizeCustomerTags,
} from '../utils/adminOps';
import { formatVND } from '../utils/commerce';
import { computeUnifiedSlowStock } from '../utils/slowStock';
import { MobileSheet } from './MobileSheet';

/* ── 1. Daily Revenue Digest & Instant Telegram/Zalo Alerts ── */
interface DailySummaryStatusPayload {
  enabled: boolean;
  dailyReportEnabled?: boolean;
  dailyReportTime?: string;
  lastDailyReportDate: string;
  lastSentAt?: string;
  lastTrigger?: 'auto_22h' | 'cron' | 'manual';
  alreadySentToday?: boolean;
  telegramConfigured?: boolean;
  currentVietnamDate?: string;
  currentVietnamTime?: string;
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
  const [sendingKind, setSendingKind] = useState<'daily_digest' | 'cod_risk' | 'low_stock' | 'eod_server' | null>(null);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [summaryStatus, setSummaryStatus] = useState<DailySummaryStatusPayload | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const autoEnabled = summaryStatus
    ? (typeof summaryStatus.dailyReportEnabled === 'boolean'
        ? summaryStatus.dailyReportEnabled
        : summaryStatus.enabled)
    : initialAutoEnabled;
  const lastReportDate = summaryStatus ? summaryStatus.lastDailyReportDate : initialLastReportDate;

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
        const resolvedEnabled =
          typeof json.dailyReportEnabled === 'boolean'
            ? json.dailyReportEnabled
            : typeof json.enabled === 'boolean'
              ? json.enabled
              : null;
        if (resolvedEnabled !== null) {
          setSummaryStatus({
            ...json,
            enabled: resolvedEnabled,
            dailyReportEnabled: resolvedEnabled,
            lastDailyReportDate: typeof json.lastDailyReportDate === 'string' ? json.lastDailyReportDate : '',
          });
        }
      } catch {
        return;
      }
    };
    void loadStatus();
    return () => {
      active = false;
    };
  }, [getAuthHeaders]);

  const dateLabel = new Date().toLocaleDateString('vi-VN');
  const digestText = useMemo(
    () =>
      buildDailyDigestText({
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
      }),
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
    ],
  );

  const triggerSend = async (kind: 'daily_digest' | 'cod_risk' | 'low_stock') => {
    setSendingKind(kind);
    try {
      const lines = digestText.split('\n').slice(1);
      const title =
        kind === 'cod_risk'
          ? `Cảnh báo ${highRiskCodCount} đơn COD rủi ro cao`
          : kind === 'low_stock'
            ? `Cảnh báo ${lowStockVariantCount} biến thể màu/size sắp hết`
            : `Báo cáo nhanh cuối ngày ${dateLabel}`;
      await onSendDigest(kind, title, lines);
    } finally {
      setSendingKind(null);
    }
  };

  const handleToggleAuto22h = async (nextEnabled: boolean) => {
    if (!getAuthHeaders) return;
    const previousState = summaryStatus;
    setTogglingAuto(true);
    setStatusFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/admin/daily-summary/settings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: nextEnabled,
          dailyReportEnabled: nextEnabled,
          dailyReportTime: '22:00',
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        dailyReportEnabled?: boolean;
        enabled?: boolean;
        dailyReportTime?: string;
        lastDailyReportDate?: string;
        lastSentAt?: string;
        lastTrigger?: 'auto_22h' | 'cron' | 'manual';
        alreadySentToday?: boolean;
        telegramConfigured?: boolean;
        currentVietnamDate?: string;
        currentVietnamTime?: string;
        metrics?: DailySummaryStatusPayload['metrics'];
        state?: {
          enabled?: boolean;
          dailyReportEnabled?: boolean;
          lastDailyReportDate?: string;
          lastSentAt?: string;
          lastTrigger?: 'auto_22h' | 'cron' | 'manual';
        };
      };
      const resolvedEnabled =
        typeof json.dailyReportEnabled === 'boolean'
          ? json.dailyReportEnabled
          : typeof json.enabled === 'boolean'
            ? json.enabled
            : typeof json.state?.dailyReportEnabled === 'boolean'
              ? json.state.dailyReportEnabled
              : typeof json.state?.enabled === 'boolean'
                ? json.state.enabled
                : null;
      if (!resp.ok || !json.ok || resolvedEnabled === null) {
        setSummaryStatus(previousState);
        const msg = json.error || 'Không thể lưu cấu hình báo cáo tự động 22:00.';
        setStatusFeedback({ ok: false, text: msg });
        onNotify?.(msg, 'error');
        return;
      }
      const resolvedDate =
        typeof json.lastDailyReportDate === 'string'
          ? json.lastDailyReportDate
          : typeof json.state?.lastDailyReportDate === 'string'
            ? json.state.lastDailyReportDate
            : previousState?.lastDailyReportDate || initialLastReportDate;
      setSummaryStatus((prev) => ({
        ...(prev || { enabled: resolvedEnabled, lastDailyReportDate: resolvedDate }),
        enabled: resolvedEnabled,
        dailyReportEnabled: resolvedEnabled,
        dailyReportTime: json.dailyReportTime || '22:00',
        lastDailyReportDate: resolvedDate,
        lastSentAt: json.lastSentAt ?? json.state?.lastSentAt ?? prev?.lastSentAt,
        lastTrigger: json.lastTrigger ?? json.state?.lastTrigger ?? prev?.lastTrigger,
        ...(typeof json.alreadySentToday === 'boolean' ? { alreadySentToday: json.alreadySentToday } : {}),
        ...(typeof json.telegramConfigured === 'boolean' ? { telegramConfigured: json.telegramConfigured } : {}),
        ...(json.currentVietnamDate ? { currentVietnamDate: json.currentVietnamDate } : {}),
        ...(json.currentVietnamTime ? { currentVietnamTime: json.currentVietnamTime } : {}),
        ...(json.metrics ? { metrics: json.metrics } : {}),
      }));
      const okMsg = resolvedEnabled
        ? 'Đã bật tự động gửi báo cáo tổng kết lúc 22:00 (giờ VN).'
        : 'Đã tạm tắt tự động gửi báo cáo lúc 22:00.';
      setStatusFeedback({ ok: true, text: okMsg });
      onNotify?.(okMsg, 'success');
    } catch (err) {
      setSummaryStatus(previousState);
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối khi cập nhật cài đặt.';
      setStatusFeedback({ ok: false, text: msg });
      onNotify?.(msg, 'error');
    } finally {
      setTogglingAuto(false);
    }
  };

  const handleSendEndOfDayNow = async () => {
    if (!getAuthHeaders) {
      await triggerSend('daily_digest');
      return;
    }
    setSendingKind('eod_server');
    setStatusFeedback(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/cron/daily-summary', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        sent?: boolean;
        warning?: string;
        error?: string;
        metrics?: DailySummaryStatusPayload['metrics'];
        state?: { enabled: boolean; lastDailyReportDate: string; lastSentAt?: string; lastTrigger?: 'auto_22h' | 'cron' | 'manual' };
      };
      if (json.state) {
        setSummaryStatus((prev) => ({
          ...(prev || { enabled: json.state!.enabled, lastDailyReportDate: json.state!.lastDailyReportDate }),
          enabled: json.state!.enabled,
          lastDailyReportDate: json.state!.lastDailyReportDate,
          lastSentAt: json.state!.lastSentAt,
          lastTrigger: json.state!.lastTrigger,
          alreadySentToday: json.state!.lastDailyReportDate === prev?.currentVietnamDate || Boolean(json.sent),
          ...(json.metrics ? { metrics: json.metrics } : {}),
        }));
      }
      if (!resp.ok || !json.sent) {
        const msg = json.warning || json.error || 'Chưa gửi được báo cáo về Telegram. Kiểm tra TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID.';
        setStatusFeedback({ ok: false, text: msg });
        onNotify?.(msg, 'error');
        return;
      }
      const okMsg = 'Đã gửi báo cáo tổng kết cuối ngày (Online + POS + Nhân sự + Tồn kho) về Telegram!';
      setStatusFeedback({ ok: true, text: okMsg });
      onNotify?.(okMsg, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối khi gửi báo cáo cuối ngày.';
      setStatusFeedback({ ok: false, text: msg });
      onNotify?.(msg, 'error');
    } finally {
      setSendingKind(null);
    }
  };

  const serverMetrics = summaryStatus?.metrics;

  return (
    <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h2 className="font-display text-base font-bold text-slate-900 break-words">
            Báo cáo tổng kết cuối ngày (22:00 VN) &amp; Cảnh báo Telegram
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 break-words">
            Tự động tách Online / POS, lãi ròng ước tính, đơn &amp; đổi trả chờ duyệt, nhân sự đi làm / OT và size sắp hết (≤ 5).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCopyText(digestText)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-slate-500"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            Sao chép Zalo
          </button>
          <button
            type="button"
            disabled={sendingKind !== null}
            onClick={() => void handleSendEndOfDayNow()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {sendingKind === 'eod_server' || sendingKind === 'daily_digest'
              ? 'Đang gửi...'
              : 'Gửi báo cáo cuối ngày ngay'}
          </button>
        </div>
      </div>

      {getAuthHeaders && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200/80 bg-white/90 px-3 py-2 text-xs">
          <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={autoEnabled}
              disabled={togglingAuto}
              onChange={(e) => void handleToggleAuto22h(e.target.checked)}
              className="h-4 w-4 accent-[#1D4ED8]"
            />
            <span>Tự động gửi lúc 22:00 mỗi ngày (giờ VN)</span>
          </label>
          <span className="text-[11px] font-medium text-slate-600">
            {summaryStatus?.alreadySentToday
              ? `Đã gửi hôm nay (${lastReportDate})`
              : lastReportDate
                ? `Lần gửi gần nhất: ${lastReportDate}`
                : 'Chưa gửi báo cáo nào'}
            {summaryStatus?.telegramConfigured === false ? ' · Chưa cấu hình Telegram' : ''}
          </span>
        </div>
      )}

      {statusFeedback && (
        <div
          className={`mt-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
            statusFeedback.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {statusFeedback.text}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
          Hôm nay: <strong className="font-mono text-slate-900">{serverMetrics ? serverMetrics.totalOrdersCount : todayOrdersCount}</strong> đơn ·{' '}
          <strong className="font-mono text-[#1D4ED8]">{formatVND(serverMetrics ? serverMetrics.totalRevenue : todayRevenue)}</strong>
        </span>
        {serverMetrics && (
          <>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
              Online: <strong className="font-mono text-slate-900">{serverMetrics.onlineOrdersCount}</strong> ({formatVND(serverMetrics.onlineRevenue)}) · POS:{' '}
              <strong className="font-mono text-slate-900">{serverMetrics.posOrdersCount}</strong> ({formatVND(serverMetrics.posRevenue)})
            </span>
            <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
              Đổi trả chờ: <strong className="font-mono text-slate-900">{serverMetrics.pendingReturnsCount}</strong> · NV đi làm:{' '}
              <strong className="font-mono text-slate-900">{serverMetrics.staffCheckedInCount}</strong> · OT:{' '}
              <strong className="font-mono text-slate-900">{serverMetrics.approvedOtHours}h</strong>
            </span>
          </>
        )}
        <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
          Lãi thực: <strong className={`font-mono ${(serverMetrics ? serverMetrics.estimatedNetProfit : trueNetProfit) >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>{formatVND(serverMetrics ? serverMetrics.estimatedNetProfit : trueNetProfit)}</strong>
        </span>
        {highRiskCodCount > 0 && (
          <button
            type="button"
            disabled={sendingKind !== null}
            onClick={() => void triggerSend('cod_risk')}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            Báo {highRiskCodCount} đơn COD rủi ro
          </button>
        )}
        {lowStockVariantCount > 0 && (
          <button
            type="button"
            disabled={sendingKind !== null}
            onClick={() => void triggerSend('low_stock')}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            Báo {lowStockVariantCount} size sắp hết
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
  const [target, setTarget] = useState<LowStockVariantItem | null>(null);
  const [qty, setQty] = useState('20');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setQty('20');
    setReason(`Nhập nhanh ${target.color} / Size ${target.size}`);
  }, [target]);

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
        reason: (reason.trim() || `Nhập nhanh ${target.color} / Size ${target.size}`).slice(0, 160),
        variantKey: target.variantKey,
      });
      setTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <section className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 sm:p-5 overflow-hidden">
        <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <h3 className="min-w-0 flex-1 break-words font-display text-sm font-bold leading-snug text-amber-950">
              Cảnh báo tồn kho theo từng size ({items.length} biến thể ≤ 5)
            </h3>
          </div>
          <span className="break-words text-[11px] font-medium text-amber-800">
            Chạm &ldquo;+ Nhập nhanh&rdquo; để cộng kho tức thì
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.slice(0, 18).map((item) => (
            <div
              key={`${item.productId}-${item.variantKey}`}
              className="flex items-center justify-between gap-2 rounded-lg border border-amber-200/80 bg-white px-3 py-2.5 overflow-hidden"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">{item.productName}</p>
                <p className="truncate text-[11px] text-slate-600">
                  {item.color} · Size <strong className="font-mono text-slate-900">{item.size}</strong> · Còn{' '}
                  <strong className={`font-mono ${item.stock <= 0 ? 'text-red-600' : 'text-amber-700'}`}>
                    {item.stock}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTarget(item)}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-[#141413] px-3 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-[#1D4ED8]"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Nhập nhanh
              </button>
            </div>
          ))}
        </div>
        {items.length > 18 && (
          <p className="mt-2 text-[11px] text-amber-800">
            Đang hiển thị 18/{items.length} biến thể tồn thấp nhất.
          </p>
        )}
      </section>

      <MobileSheet
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title={target ? `Nhập nhanh: ${target.productName}` : 'Nhập nhanh tồn kho'}
        subtitle={target ? `${target.color} · Size ${target.size} (hiện còn ${target.stock} áo)` : undefined}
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
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                }`}
              >
                +{preset}
              </button>
            ))}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Số lượng nhập thêm
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Ghi chú nhập kho
            </label>
            <input
              type="text"
              maxLength={160}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="VD: Nhập lô xưởng Q12..."
              className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setTarget(null)}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-3 text-center text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {saving ? 'Đang lưu...' : 'Xác nhận nhập kho'}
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
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span className="min-w-0 flex-1">Chi phí quảng cáo, vận hành &amp; Lãi ròng thực tế</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-words">
              Công thức: Doanh thu thuần − Giá vốn hàng bán (COGS) − Tổng chi phí vận hành.
            </p>
          </div>
          {!canManageExpenses && (
            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600">
              Chỉ Chủ shop / Quản lý xem &amp; nhập chi phí
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">Lãi gộp (DT − COGS)</p>
            <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
              {formatVND(trueProfit.grossProfit)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">Chi phí Ads</p>
            <p className="mt-1 font-mono text-base font-bold text-amber-700 tabular-nums">
              {formatVND(expenseTotals.adsTotal)}
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-medium text-slate-500">Tổng chi phí vận hành</p>
            <p className="mt-1 font-mono text-base font-bold text-red-700 tabular-nums">
              {formatVND(expenseTotals.grandTotal)}
            </p>
          </div>
          <div
            className={`rounded-lg border p-3 ${
              trueProfit.trueNetProfit >= 0
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-red-200 bg-red-50/70'
            }`}
          >
            <p
              className={`text-[11px] font-semibold ${
                trueProfit.trueNetProfit >= 0 ? 'text-emerald-800' : 'text-red-800'
              }`}
            >
              Lãi ròng thực ({trueProfit.trueMarginPct}%)
            </p>
            <p
              className={`mt-1 font-mono text-base font-extrabold tabular-nums ${
                trueProfit.trueNetProfit >= 0 ? 'text-emerald-900' : 'text-red-900'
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
              className="mt-4 grid grid-cols-1 gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-12"
            >
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label="Ngày phát sinh chi phí"
                className="h-9 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 bg-white px-2.5 text-xs lg:col-span-2"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as AdminExpenseCategory)}
                aria-label="Hạng mục chi phí"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs lg:col-span-3"
              >
                {(Object.keys(EXPENSE_CATEGORY_LABELS) as AdminExpenseCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {EXPENSE_CATEGORY_LABELS[cat]}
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
                placeholder="Số tiền (VNĐ)"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs lg:col-span-2"
              />
              <input
                type="text"
                maxLength={240}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú chiến dịch / lô hộp..."
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs lg:col-span-3"
              />
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60 lg:col-span-2"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {submitting ? 'Đang lưu...' : 'Ghi chi phí'}
              </button>
            </form>

            {expenses.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[540px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Ngày</th>
                      <th className="px-3 py-2">Hạng mục</th>
                      <th className="px-3 py-2">Ghi chú</th>
                      <th className="px-3 py-2">Người nhập</th>
                      <th className="px-3 py-2 text-right">Số tiền</th>
                      <th className="px-3 py-2 text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {expenses.slice(0, 30).map((ex) => (
                      <tr key={ex.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono text-slate-600">{ex.date}</td>
                        <td className="px-3 py-2 font-semibold text-slate-800">
                          {EXPENSE_CATEGORY_LABELS[ex.category] || ex.category}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{ex.note || '—'}</td>
                        <td className="px-3 py-2 text-slate-500">{ex.actorName}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-red-700 tabular-nums">
                          -{formatVND(ex.amount)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => void onDeleteExpense(ex.id)}
                            aria-label={`Xóa khoản chi ${ex.id}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-red-200 text-red-600 hover:bg-red-50"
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
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span className="min-w-0 flex-1">Hiệu quả xử lý đơn theo nhân viên</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-words">
              Tự động ghi nhận người cập nhật trạng thái đơn hàng.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            {staffRows.length} nhóm / nhân sự
          </span>
        </div>

        {staffRows.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">Chưa có dữ liệu đơn hàng để thống kê.</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="overflow-x-auto lg:col-span-7">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Nhân viên</th>
                    <th className="px-2 py-2 text-right">Tổng đơn</th>
                    <th className="px-2 py-2 text-right">Hoàn tất</th>
                    <th className="px-2 py-2 text-right">Hủy</th>
                    <th className="px-2 py-2 text-right">Số áo</th>
                    <th className="px-3 py-2 text-right">Doanh thu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffRows.map((row) => (
                    <tr key={row.staffKey}>
                      <td className="px-3 py-2 font-semibold text-slate-900">{row.staffName}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{row.ordersCount}</td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {row.deliveredCount}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-red-600 tabular-nums">
                        {row.cancelledCount}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{row.itemsSold}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#1D4ED8] tabular-nums">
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis
                    dataKey="staffName"
                    tick={{ fontSize: 11, fill: '#475569' }}
                    interval={0}
                    tickFormatter={(v: string) => (v.length > 10 ? `${v.slice(0, 10)}…` : v)}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    formatter={(val) => [formatVND(Number(val ?? 0)), 'Doanh thu']}
                    contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#CBD5E1' }}
                  />
                  <Bar dataKey="revenue" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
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
      title={order ? `Ghi chú nội bộ: ${order.orderCode}` : 'Ghi chú nội bộ'}
      subtitle={order ? `${order.customerName} · ${order.customerPhone}` : undefined}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          Ghi chú này chỉ hiển thị cho nội bộ quản trị, khách hàng không nhìn thấy.
        </p>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Nội dung ghi chú ({note.length}/500)
          </label>
          <textarea
            rows={4}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Khách dặn giao giờ hành chính, gọi trước 15 phút..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Lịch hẹn gọi lại (tuỳ chọn)
          </label>
          <input
            type="text"
            maxLength={40}
            value={followUpAt}
            onChange={(e) => setFollowUpAt(e.target.value)}
            placeholder="VD: 14:00 25/12 hoặc Chiều mai"
            className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          <Pin className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          Ghim đơn này lên đầu danh sách xử lý
        </label>
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            Đóng
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
          >
            {saving ? 'Đang lưu...' : 'Lưu ghi chú'}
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
      title={customer ? `Ghi chú CRM: ${customer.name}` : 'Ghi chú CRM'}
      subtitle={customer ? `SĐT: ${customer.phone}` : undefined}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Size áo khách thường mặc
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
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                }`}
              >
                {sz || 'Chưa rõ'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Nhãn phân loại nhanh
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
                      ? 'border-amber-400 bg-amber-100 text-amber-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Ghi chú riêng ({note.length}/500)
          </label>
          <textarea
            rows={4}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="VD: Khách thích phom rộng, ưu tiên màu tối, nhận hàng buổi tối..."
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-[#1D4ED8] focus:outline-none"
          />
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
          <input
            type="checkbox"
            checked={pinned}
            onChange={(e) => setPinned(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          <Pin className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          Ghim nổi bật khách hàng này trong CRM
        </label>

        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            Đóng
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
          >
            {saving ? 'Đang lưu...' : 'Lưu ghi chú'}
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
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h3 className="font-display text-base font-bold text-slate-900 break-words">
            Phân tích Vòng quay &amp; Vốn tồn kho (30 ngày)
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 break-words">
            Theo dõi SKU bán chạy sắp hết hàng và nhóm hàng tồn chậm đang đọng vốn để chủ động nhập hoặc xả kho.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setFilterTier('all')}
            className={`h-8 rounded-lg border px-3 font-semibold ${
              filterTier === 'all'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            Tất cả ({report.items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTier('slow')}
            className={`h-8 rounded-lg border px-3 font-semibold ${
              filterTier === 'slow'
                ? 'border-amber-600 bg-amber-600 text-white'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            Tồn chậm ({report.slowCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterTier('fast')}
            className={`h-8 rounded-lg border px-3 font-semibold ${
              filterTier === 'fast'
                ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                : 'border-blue-200 bg-blue-50 text-[#1D4ED8]'
            }`}
          >
            Bán chạy ({report.fastCount})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <p className="text-slate-500">Tổng vốn tồn kho ước tính</p>
          <p className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
            {formatVND(report.totalCapitalTied)}
          </p>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
          <p className="text-amber-800">Vốn đọng hàng tồn chậm</p>
          <p className="mt-0.5 font-mono text-base font-bold text-amber-900 tabular-nums">
            {formatVND(report.slowStockCapital)}
          </p>
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5">
          <p className="text-blue-800">Tổng số áo đang lưu kho</p>
          <p className="mt-0.5 font-mono text-base font-bold text-[#1D4ED8] tabular-nums">
            {report.totalStockUnits.toLocaleString('vi-VN')} áo
          </p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th className="py-2 pr-3 font-semibold">SKU / Sản phẩm</th>
              <th className="py-2 px-2 text-right font-semibold">Tồn hiện tại</th>
              <th className="py-2 px-2 text-right font-semibold">Bán 30 ngày</th>
              <th className="py-2 px-2 text-right font-semibold">Đủ bán</th>
              <th className="py-2 px-2 text-right font-semibold">Vốn tồn kho</th>
              <th className="py-2 px-2 text-center font-semibold">Nhóm tốc độ</th>
              <th className="py-2 pl-2 text-right font-semibold">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleItems.slice(0, 20).map((row) => (
              <tr key={row.productId}>
                <td className="py-2.5 pr-3">
                  <p className="font-semibold text-slate-900">{row.name}</p>
                  <p className="font-mono text-[11px] text-slate-500">{row.sku}</p>
                </td>
                <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                  {row.stock}
                </td>
                <td className="py-2.5 px-2 text-right font-mono text-slate-700 tabular-nums">
                  {row.soldInWindow}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                  {row.daysCover === 999 ? 'Chưa có đơn' : `~${row.daysCover} ngày`}
                </td>
                <td className="py-2.5 px-2 text-right font-mono font-semibold text-slate-800 tabular-nums">
                  {formatVND(row.capitalTied)}
                </td>
                <td className="py-2.5 px-2 text-center">
                  <span
                    className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      row.tier === 'fast'
                        ? 'bg-blue-50 text-[#1D4ED8]'
                        : row.tier === 'slow'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {row.tier === 'fast' ? 'Sắp hết hàng' : row.tier === 'slow' ? 'Tồn chậm' : 'Bán đều'}
                  </span>
                </td>
                <td className="py-2.5 pl-2 text-right">
                  <button
                    type="button"
                    onClick={() => onSelectProductForRestock(row.productId)}
                    className="h-7 rounded border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-900 hover:text-slate-900"
                  >
                    Chọn nhập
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

