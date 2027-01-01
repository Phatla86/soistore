import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Send,
  Settings,
  XCircle,
  AlertCircle,
  MessageSquare,
  Save,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_OT_HOURLY_RATE,
  computeOtHoursFromRange,
  type EmployeeCompProfile,
  type HrShopConfig,
  type OtRequestRecord,
} from '../utils/hrWorkforce';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatVND } from '../utils/commerce';
import { formatHourlyRate } from '../utils/currency';

export interface OtRequestPanelProps {
  otRequests: OtRequestRecord[];
  otHourlyRate: number;
  employees?: EmployeeCompProfile[];
  defaultEmployeeId?: string;
  currentUserEmail?: string;
  isManagerOrOwner: boolean;
  showAdminControls?: boolean;
  hrConfig?: HrShopConfig;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
  onSyncCloud?: () => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  compact?: boolean;
  /** 'full' renders form + history (default); 'form' or 'history' renders only that section */
  mode?: 'full' | 'form' | 'history';
}

function getTodayVnDate(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

function fmtHours(hours: number): string {
  const r = Math.round((Number(hours) || 0) * 100) / 100;
  return Number.isInteger(r) ? `${r}` : `${r}`.replace(/\.0+$/, '');
}

function fmtDateTimeVn(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export const OtRequestPanel: React.FC<OtRequestPanelProps> = ({
  otRequests,
  otHourlyRate,
  employees = [],
  defaultEmployeeId = '',
  currentUserEmail = '',
  isManagerOrOwner,
  showAdminControls = false,
  hrConfig,
  getAuthHeaders,
  onRefresh,
  onSyncCloud,
  notify,
  compact = false,
  mode = 'full',
}) => {
  const { language, tr } = useI18n();
  const { currency, exchangeRate, formatPrice } = useCurrency();
  const showFormSection = mode === 'full' || mode === 'form';
  const showHistorySection = mode === 'full' || mode === 'history';
  const effectiveRate =
    typeof otHourlyRate === 'number' && Number.isFinite(otHourlyRate) && otHourlyRate >= 0
      ? otHourlyRate
      : DEFAULT_OT_HOURLY_RATE;
  const formattedEffectiveRate = formatHourlyRate(effectiveRate, currency, language, exchangeRate);

  const [formOpen, setFormOpen] = useState(mode === 'form' ? true : !compact);
  const [otDate, setOtDate] = useState(getTodayVnDate);
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:30');
  const [workDescription, setWorkDescription] = useState('');
  const [employeeId, setEmployeeId] = useState(defaultEmployeeId);
  const [submitting, setSubmitting] = useState(false);

  // Admin controls state
  const [rateInput, setRateInput] = useState(String(effectiveRate));
  const [savingRate, setSavingRate] = useState(false);
  const [registeringWebhook, setRegisteringWebhook] = useState(false);
  const [telegramStatus, setTelegramStatus] = useState<{
    botTokenConfigured: boolean;
    tokenSource: string;
    chatIdConfigured: boolean;
    webhookSecretConfigured: boolean;
    webhookUrl: string;
  } | null>(null);
  const [webhookMessage, setWebhookMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Admin approval table filter & rejection UI
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    setRateInput(String(effectiveRate));
  }, [effectiveRate]);

  useEffect(() => {
    if (defaultEmployeeId && !employeeId) {
      setEmployeeId(defaultEmployeeId);
    }
  }, [defaultEmployeeId, employeeId]);

  useEffect(() => {
    if (!showAdminControls || !isManagerOrOwner) return;
    let active = true;
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch('/api/admin/telegram/status', { headers });
        if (resp.ok && active) {
          const data = await resp.json();
          setTelegramStatus(data);
        }
      } catch {
        // non-blocking
      }
    })();
    return () => {
      active = false;
    };
  }, [showAdminControls, isManagerOrOwner, getAuthHeaders]);

  const previewHours = useMemo(() => computeOtHoursFromRange(startTime, endTime), [startTime, endTime]);
  const previewPay = useMemo(() => Math.round(previewHours * effectiveRate), [previewHours, effectiveRate]);

  const normalizedEmail = currentUserEmail.trim().toLowerCase();

  const sortedRequests = useMemo(() => {
    return [...(otRequests || [])].sort((a, b) => {
      const ta = Date.parse(a.createdAt || '') || 0;
      const tb = Date.parse(b.createdAt || '') || 0;
      return tb - ta;
    });
  }, [otRequests]);

  const myHistory = useMemo(() => {
    if (showAdminControls && isManagerOrOwner) return sortedRequests;
    if (!normalizedEmail) return sortedRequests;
    return sortedRequests.filter(
      (r) =>
        r.employeeEmail.toLowerCase() === normalizedEmail ||
        (defaultEmployeeId && r.employeeId === defaultEmployeeId),
    );
  }, [sortedRequests, showAdminControls, isManagerOrOwner, normalizedEmail, defaultEmployeeId]);

  const filteredAdminRequests = useMemo(() => {
    if (statusFilter === 'all') return sortedRequests;
    return sortedRequests.filter((r) => r.status === statusFilter);
  }, [sortedRequests, statusFilter]);

  const pendingCount = useMemo(
    () => sortedRequests.filter((r) => r.status === 'pending').length,
    [sortedRequests],
  );
  const approvedTotalHours = useMemo(
    () =>
      Math.round(
        myHistory
          .filter((r) => r.status === 'approved')
          .reduce((sum, r) => sum + (r.hours || 0), 0) * 100,
      ) / 100,
    [myHistory],
  );
  const approvedTotalPay = useMemo(
    () =>
      myHistory
        .filter((r) => r.status === 'approved')
        .reduce((sum, r) => sum + (r.estimatedPay || 0), 0),
    [myHistory],
  );

  const handleSubmitOt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewHours <= 0) {
      notify(tr('Vui lòng chọn khung giờ OT hợp lệ (giờ kết thúc khác giờ bắt đầu).', 'Please select a valid OT time range.'), 'error');
      return;
    }
    if (workDescription.trim().length < 3) {
      notify(tr('Vui lòng nhập nội dung công việc đã làm khi tăng ca.', 'Please enter a brief work summary for your overtime.'), 'error');
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/hr/ot-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          employeeId: isManagerOrOwner && employeeId ? employeeId : undefined,
          date: otDate,
          startTime,
          endTime,
          workDescription: workDescription.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.error || tr('Không thể gửi báo cáo OT.', 'Failed to submit OT report.'), 'error');
        return;
      }
      setWorkDescription('');
      const tgSent = Boolean(data.telegram?.sent);
      notify(
        tgSent
          ? tr(
              `Đã gửi báo cáo OT ${fmtHours(previewHours)}h (+${formatPrice(previewPay)}) và gửi thông báo duyệt qua Telegram.`,
              `Submitted ${fmtHours(previewHours)}h OT report (+${formatVND(previewPay)}) and notified manager on Telegram.`,
            )
          : tr(
              `Đã gửi báo cáo OT ${fmtHours(previewHours)}h (+${formatVND(previewPay)}) vào hàng chờ duyệt.`,
              `Submitted ${fmtHours(previewHours)}h OT report (+${formatVND(previewPay)}) for approval.`,
            ),
        'success',
      );
      await onRefresh();
      if (onSyncCloud) void onSyncCloud();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveOtRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericRate = Math.round(Number(rateInput) || 0);
    if (numericRate < 0 || numericRate > 1_000_000) {
      notify(tr('Đơn giá OT phải nằm trong khoảng 0 – 1.000.000₫/giờ.', 'OT rate must be between 0 and 1,000,000₫/hour.'), 'error');
      return;
    }
    setSavingRate(true);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/hr/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          ...(hrConfig || {}),
          defaultOtHourlyRate: numericRate,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.error || tr('Không thể lưu đơn giá OT.', 'Failed to save OT rate.'), 'error');
        return;
      }
      const formattedSavedRate = formatHourlyRate(numericRate, currency, language, exchangeRate);
      notify(
        tr(
          `Đã cập nhật đơn giá OT mặc định: ${formattedSavedRate} (lưu Cloud Firestore).`,
          `Updated default OT rate to ${formattedSavedRate}.`,
        ),
        'success',
      );
      await onRefresh();
      if (onSyncCloud) void onSyncCloud();
    } finally {
      setSavingRate(false);
    }
  };

  const handleRegisterTelegramWebhook = async () => {
    setRegisteringWebhook(true);
    setWebhookMessage(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/admin/telegram/register-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        const errMsg = data.error || tr('Kích hoạt webhook Telegram thất bại.', 'Failed to register Telegram webhook.');
        setWebhookMessage({ ok: false, text: errMsg });
        notify(errMsg, 'error');
        return;
      }
      const okMsg = tr(
        `Đã kích hoạt nút duyệt nhanh Telegram tại ${data.webhookUrl}`,
        `Telegram quick-approval webhook registered at ${data.webhookUrl}`,
      );
      setWebhookMessage({ ok: true, text: okMsg });
      notify(okMsg, 'success');
    } finally {
      setRegisteringWebhook(false);
    }
  };

  const handleDecideOt = async (id: string, decision: 'approved' | 'rejected', reason = '') => {
    setDecidingId(id);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(`/api/hr/ot-requests/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          decision,
          rejectedReason: decision === 'rejected' ? reason.trim() : undefined,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.error || tr('Không thể xử lý báo cáo OT.', 'Failed to process OT report.'), 'error');
        return;
      }
      setRejectingId(null);
      setRejectReason('');
      notify(
        decision === 'approved'
          ? tr('Đã duyệt báo cáo OT và tự động ghi nhận vào kỳ tính lương.', 'OT report approved and added to payroll.')
          : tr('Đã từ chối báo cáo OT.', 'OT report rejected.'),
        decision === 'approved' ? 'success' : 'info',
      );
      await onRefresh();
      if (onSyncCloud) void onSyncCloud();
    } finally {
      setDecidingId(null);
    }
  };

  const renderStatusBadge = (status: OtRequestRecord['status']) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
          {tr('Đã duyệt', 'Approved')}
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" aria-hidden="true" />
          {tr('Từ chối', 'Rejected')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
        {tr('Chờ duyệt', 'Pending')}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Admin-only OT Rate Config & 1-Tap Telegram Webhook Activation */}
      {mode === 'full' && showAdminControls && isManagerOrOwner && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <form
            onSubmit={handleSaveOtRate}
            className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
          >
            <div>
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-slate-700 dark:text-zinc-300" />
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {tr('Quy tắc & Đơn giá tăng ca (OT)', 'Overtime Rules & Rate')}
                </h3>
              </div>
              <p className="mt-1 text-slate-600 leading-relaxed dark:text-zinc-400">
                {tr(
                  'Hệ thống không tự cộng tiền OT khi chấm công ra trễ. Chỉ các báo cáo OT được duyệt mới tính vào phiếu lương theo công thức ',
                  'Overtime is never added automatically on late check-out. Only approved OT reports count toward payroll: ',
                )}
                <span className="font-mono font-bold text-slate-900 dark:text-zinc-100">
                  {tr('Số giờ duyệt × Đơn giá OT', 'Approved Hours × OT Rate')}
                </span>.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2 pt-1">
              <label className="flex-1 min-w-[180px] block font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Đơn giá OT mặc định (VNĐ / giờ)', 'Default OT Rate (VND / hour)')}
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  step={5000}
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm font-bold text-slate-900 tabular-nums dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </label>
              <button
                type="submit"
                disabled={savingRate}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 dark:bg-zinc-800 dark:ring-1 dark:ring-[#D9FF00]/40 dark:hover:bg-[#1D4ED8]"
              >
                <Save className="h-3.5 w-3.5" />
                {savingRate ? tr('Đang lưu...', 'Saving...') : tr('Lưu đơn giá OT', 'Save OT Rate')}
              </button>
            </div>
          </form>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#1D4ED8]" />
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                    {tr('Duyệt OT qua Telegram Bot', 'Telegram OT Approvals')}
                  </h3>
                </div>
                {telegramStatus && (
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 border border-amber-200 dark:border-amber-500/30 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}
                  >
                    {telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured
                      ? tr('Bot & Chat ID sẵn sàng', 'Bot & Chat ID ready')
                      : tr('Cần kiểm tra cấu hình Bot', 'Check Bot config')}
                  </span>
                )}
              </div>
              <p className="mt-1 text-slate-600 dark:text-zinc-400 leading-relaxed">
                {tr(
                  'Khi nhân viên gửi báo cáo OT, Bot sẽ gửi tin nhắn kèm 2 nút Duyệt OT / Không duyệt tới Telegram Chủ shop. Bấm nút bên dưới 1 lần để đăng ký Webhook nhận callback.',
                  'When staff submit an OT report, the bot sends Approve / Reject buttons to the owner Telegram chat. Click below once to register the callback webhook.',
                )}
              </p>
              {telegramStatus?.webhookUrl && (
                <p className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400 break-all">
                  Endpoint: {telegramStatus.webhookUrl}
                </p>
              )}
              {webhookMessage && (
                <div
                  className={`mt-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
                    webhookMessage.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300'
                  }`}
                >
                  {webhookMessage.text}
                </div>
              )}
            </div>
            <div className="pt-1">
              <button
                type="button"
                disabled={registeringWebhook}
                onClick={() => void handleRegisterTelegramWebhook()}
                className="inline-flex h-9 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                <Zap className="h-3.5 w-3.5" />
                {registeringWebhook
                  ? tr('Đang đăng ký Webhook...', 'Registering Webhook...')
                  : tr('Kích hoạt nút duyệt nhanh Telegram', 'Enable Telegram Quick Approval')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit OT Report Card (for /chamcong, /staff, and /admin) */}
      {showFormSection && (
      <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex w-full min-w-0 flex-1 items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-base font-bold text-slate-900 break-words sm:text-sm dark:text-zinc-100">
                {tr(
                  `Báo cáo tăng ca (OT · ${formattedEffectiveRate})`,
                  `Overtime Report (${formattedEffectiveRate})`,
                )}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
                {tr(
                  `Hỗ trợ giờ lẻ (VD: 1.5h = ${formatPrice(Math.round(effectiveRate * 1.5))}). Chỉ OT được duyệt mới tính vào lương, không tự cộng khi checkout trễ.`,
                  `Supports decimal hours (e.g. 1.5h = ${formatPrice(Math.round(effectiveRate * 1.5))}). Only approved OT counts toward payroll.`,
                )}
              </p>
            </div>
          </div>
          {compact && mode === 'full' && (
            <button
              type="button"
              onClick={() => setFormOpen((v) => !v)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-zinc-800 dark:ring-1 dark:ring-[#D9FF00]/40 dark:hover:bg-[#1D4ED8] sm:min-h-[36px]"
            >
              <Send className="h-3.5 w-3.5" />
              {formOpen ? tr('Thu gọn form OT', 'Hide OT form') : tr('Gửi báo cáo OT', 'Submit OT Report')}
            </button>
          )}
        </div>

        {(formOpen || mode === 'form') && (
          <form onSubmit={handleSubmitOt} className="min-w-0 space-y-4 overflow-hidden p-4 text-sm sm:p-5">
            <div className="grid min-w-0 grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {isManagerOrOwner && employees.length > 0 && (
                <label className="block min-w-0 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Nhân viên tăng ca', 'Employee')}
                  <select
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-base font-medium text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  >
                    <option value="">{tr('Tài khoản hiện tại', 'Current account')}</option>
                    {employees
                      .filter((e) => e.active !== false)
                      .map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName}
                        </option>
                      ))}
                  </select>
                </label>
              )}

              <label className="block min-w-0 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Ngày OT', 'OT Date')}
                <input
                  type="date"
                  required
                  value={otDate}
                  onChange={(e) => setOtDate(e.target.value)}
                  className="ot-ios-input mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 appearance-none rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                />
              </label>

              <div className="grid min-w-0 grid-cols-2 gap-3 sm:col-span-2 lg:col-span-2">
                <label className="block min-w-0 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Giờ bắt đầu', 'Start Time')}
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="ot-ios-input mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 appearance-none rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </label>

                <label className="block min-w-0 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Giờ kết thúc', 'End Time')}
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="ot-ios-input mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 appearance-none rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </label>
              </div>
            </div>

            {/* Auto-calculated OT hours & projected pay highlight */}
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3.5 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium uppercase tracking-[0.06em] text-slate-500 dark:text-zinc-400">
                  {tr('Số giờ tăng ca', 'Estimated Hours')}
                </p>
                <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums sm:text-xl dark:text-zinc-100">
                  {previewHours > 0 ? `${fmtHours(previewHours)} ${tr('giờ', 'h')}` : `0 ${tr('giờ', 'h')}`}
                </p>
              </div>
              <div className="min-w-0 border-l border-slate-100 pl-3 text-right dark:border-zinc-800">
                <p className="truncate text-[11px] font-medium uppercase tracking-[0.06em] text-slate-500 dark:text-zinc-400">
                  {tr('Tiền dự kiến', 'Estimated Pay')}
                </p>
                <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums sm:text-xl">
                  +{formatPrice(previewPay)}
                </p>
              </div>
            </div>

            <label className="block min-w-0 text-xs font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Nội dung công việc đã làm', 'Work Summary')} <span className="text-rose-600">*</span>
              <textarea
                required
                rows={3}
                value={workDescription}
                onChange={(e) => setWorkDescription(e.target.value)}
                placeholder={tr(
                  'Mô tả rõ công việc tăng ca đã thực hiện (VD: Đóng gói 45 đơn livestream tối, sắp xếp lại kệ size L/XL...)',
                  'Describe the overtime work completed (e.g. packed 45 livestream orders, restocked L/XL shelves...)',
                )}
                className="mt-1.5 box-border block w-full max-w-full min-w-0 resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 md:text-sm"
              />
            </label>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'Báo cáo sẽ được gửi tới quản lý qua Telegram và email xác nhận.',
                  'Your report will be sent to management via Telegram and email.',
                )}
              </p>
              <button
                type="submit"
                disabled={submitting || previewHours <= 0}
                className="inline-flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#141413] px-5 text-sm font-extrabold text-[#D9FF00] shadow-sm transition-colors hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 dark:bg-zinc-800 dark:ring-1 dark:ring-[#D9FF00]/40 dark:hover:bg-[#1D4ED8] sm:w-auto sm:min-h-[44px]"
              >
                <Send className="h-4 w-4 shrink-0" />
                {submitting
                  ? tr('Đang gửi báo cáo...', 'Submitting...')
                  : tr(`Gửi báo cáo OT (+${formatPrice(previewPay)})`, `Submit OT Report (+${formatPrice(previewPay)})`)}
              </button>
            </div>
          </form>
        )}
      </div>
      )}

      {/* Admin Full Approval Table OR Staff OT History Table */}
      {showHistorySection && (showAdminControls && isManagerOrOwner ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="w-full min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
                {tr(`Bảng duyệt báo cáo OT (${sortedRequests.length})`, `OT Approval Queue (${sortedRequests.length})`)}
              </h3>
              <p className="text-[11px] text-slate-500 break-words dark:text-zinc-400">
                {pendingCount > 0
                  ? tr(
                      `Có ${pendingCount} báo cáo OT đang chờ duyệt (tại đây hoặc qua Telegram).`,
                      `${pendingCount} OT reports awaiting approval.`,
                    )
                  : tr('Tất cả báo cáo OT đã được xử lý.', 'All OT reports have been reviewed.')}
              </p>
            </div>
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 text-[11px] font-semibold dark:bg-zinc-800/70 dark:border-zinc-700 dark:text-zinc-100">
              {(
                [
                  { id: 'all', label: `${tr('Tất cả', 'All')} (${sortedRequests.length})` },
                  { id: 'pending', label: `${tr('Chờ duyệt', 'Pending')} (${pendingCount})` },
                  {
                    id: 'approved',
                    label: `${tr('Đã duyệt', 'Approved')} (${sortedRequests.filter((r) => r.status === 'approved').length})`,
                  },
                  {
                    id: 'rejected',
                    label: `${tr('Từ chối', 'Rejected')} (${sortedRequests.filter((r) => r.status === 'rejected').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-[#141413] text-[#D9FF00] dark:bg-zinc-900 dark:ring-1 dark:ring-[#D9FF00]/40'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile vertical cards (< md) — zero horizontal overflow or clipping */}
          <div className="divide-y divide-slate-100 dark:divide-zinc-800 md:hidden">
            {filteredAdminRequests.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-400 dark:text-zinc-500">
                {tr('Chưa có báo cáo OT nào trong mục này.', 'No OT reports in this filter.')}
              </p>
            ) : (
              filteredAdminRequests.map((r) => (
                <article key={r.id} className="space-y-2.5 p-4 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-zinc-100">{r.employeeName}</p>
                      <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                        {r.date} · {r.startTime} – {r.endTime}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {renderStatusBadge(r.status)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-zinc-800/60 dark:text-zinc-100">
                    <span className="font-semibold text-slate-700 dark:text-zinc-300">{fmtHours(r.hours)} {tr('giờ tăng ca', 'h OT')}</span>
                    <span
                      className={`font-mono text-sm font-extrabold tabular-nums ${
                        r.status === 'rejected' ? 'text-slate-400 dark:text-zinc-500 line-through' : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      +{formatVND(r.estimatedPay)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-800 dark:text-zinc-200 whitespace-normal break-words">
                    {r.workDescription}
                  </p>
                  {r.status === 'rejected' && r.rejectedReason && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="whitespace-normal break-words leading-relaxed">
                        <strong>{tr('Lý do từ chối:', 'Rejection reason:')}</strong> {r.rejectedReason}
                      </span>
                    </div>
                  )}
                  {r.approvedBy && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {tr('Xử lý bởi', 'Reviewed by')} {r.approvedBy}
                      {r.approvedAt ? ` · ${fmtDateTimeVn(r.approvedAt)}` : ''}
                    </p>
                  )}
                  {r.status === 'pending' && (
                    rejectingId === r.id ? (
                      <div className="space-y-2 pt-1">
                        <input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder={tr('Nhập lý do từ chối...', 'Enter rejection reason...')}
                          className="min-h-[48px] w-full rounded-xl border border-rose-300 px-3 text-base text-slate-900 focus:outline-none dark:border-rose-500/40 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingId(null);
                              setRejectReason('');
                            }}
                            className="min-h-[48px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            {tr('Hủy', 'Cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === r.id}
                            onClick={() => void handleDecideOt(r.id, 'rejected', rejectReason)}
                            className="min-h-[48px] rounded-xl bg-rose-600 text-sm font-bold text-white disabled:opacity-50"
                          >
                            {tr('Xác nhận từ chối', 'Confirm Reject')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={decidingId === r.id}
                          onClick={() => void handleDecideOt(r.id, 'approved')}
                          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-bold text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          {tr('Duyệt', 'Approve')}
                        </button>
                        <button
                          type="button"
                          disabled={decidingId === r.id}
                          onClick={() => {
                            setRejectingId(r.id);
                            setRejectReason('');
                          }}
                          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-sm font-bold text-rose-700 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
                        >
                          <XCircle className="h-4 w-4" />
                          {tr('Từ chối', 'Reject')}
                        </button>
                      </div>
                    )
                  )}
                </article>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <tr>
                  <th className="sticky left-0 z-20 w-[104px] min-w-[104px] max-w-[104px] bg-slate-50 px-2.5 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 sm:w-auto sm:min-w-[150px] sm:max-w-none sm:px-3">
                    {tr('Nhân viên', 'Employee')}
                  </th>
                  <th className="min-w-[132px] py-2.5 pl-4 pr-3 sm:px-3">{tr('Ngày & Khung giờ', 'Date & Time')}</th>
                  <th className="min-w-[116px] px-3 py-2.5 text-right">{tr('Giờ / Tiền OT', 'Hours / Pay')}</th>
                  <th className="min-w-[200px] px-3 py-2.5">{tr('Nội dung công việc', 'Work Summary')}</th>
                  <th className="min-w-[136px] px-3 py-2.5">{tr('Trạng thái & Người duyệt', 'Status / Reviewer')}</th>
                  <th className="min-w-[120px] px-3 py-2.5 text-right">{tr('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {filteredAdminRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400 dark:text-zinc-500">
                      {tr('Chưa có báo cáo OT nào trong mục này.', 'No OT reports in this filter.')}
                    </td>
                  </tr>
                ) : (
                  filteredAdminRequests.map((r) => (
                    <tr key={r.id} className="group align-top hover:bg-slate-50 dark:hover:bg-zinc-800/60">
                      <td className="sticky left-0 z-10 w-[104px] min-w-[104px] max-w-[104px] bg-white px-2.5 py-3 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 dark:bg-zinc-900 dark:text-zinc-100 dark:group-hover:bg-zinc-800 sm:w-auto sm:min-w-[150px] sm:max-w-none sm:px-3">
                        <p className="truncate font-bold text-slate-900 dark:text-zinc-100 sm:whitespace-normal">{r.employeeName}</p>
                        <p className="truncate text-[10.5px] text-slate-500 dark:text-zinc-400 sm:text-[11px]">{r.positionLabel}</p>
                      </td>
                      <td className="py-3 pl-4 pr-3 font-mono text-slate-700 dark:text-zinc-300 whitespace-nowrap sm:px-3 tabular-nums">
                        <p className="font-semibold text-slate-900 dark:text-zinc-100">{r.date}</p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {r.startTime} – {r.endTime}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className="font-bold text-slate-900 dark:text-zinc-100">{fmtHours(r.hours)} {tr('giờ', 'h')}</p>
                        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          +{formatVND(r.estimatedPay)}
                        </p>
                      </td>
                      <td className="px-3 py-3 max-w-[260px]">
                        <p className="text-slate-800 dark:text-zinc-200 leading-snug">{r.workDescription}</p>
                        {r.rejectedReason && (
                          <p className="mt-1 flex items-start gap-1 text-[11px] text-rose-600 dark:text-rose-400">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>{tr('Lý do từ chối:', 'Reason:')} {r.rejectedReason}</span>
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {renderStatusBadge(r.status)}
                        {r.approvedBy && (
                          <p className="mt-1 text-[10.5px] text-slate-500 dark:text-zinc-400">
                            {r.approvedBy}
                            {r.approvedAt ? ` · ${fmtDateTimeVn(r.approvedAt)}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {r.status === 'pending' ? (
                          rejectingId === r.id ? (
                            <div className="flex flex-col items-end gap-1.5">
                              <input
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder={tr('Nhập lý do từ chối...', 'Rejection reason...')}
                                className="h-8 w-48 rounded-lg border border-rose-300 px-2 text-[11px] text-slate-900 dark:border-rose-500/40 dark:bg-zinc-950 dark:text-zinc-100"
                              />
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectingId(null);
                                    setRejectReason('');
                                  }}
                                  className="h-7 rounded border border-slate-200 px-2 text-[11px] font-semibold text-slate-600 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                                >
                                  {tr('Hủy', 'Cancel')}
                                </button>
                                <button
                                  type="button"
                                  disabled={decidingId === r.id}
                                  onClick={() => void handleDecideOt(r.id, 'rejected', rejectReason)}
                                  className="h-7 rounded bg-rose-600 px-2.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {tr('Xác nhận từ chối', 'Confirm')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={decidingId === r.id}
                                onClick={() => void handleDecideOt(r.id, 'approved')}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {tr('Duyệt', 'Approve')}
                              </button>
                              <button
                                type="button"
                                disabled={decidingId === r.id}
                                onClick={() => {
                                  setRejectingId(r.id);
                                  setRejectReason('');
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                {tr('Từ chối', 'Reject')}
                              </button>
                            </div>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-zinc-500">{tr('Đã chốt', 'Done')}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex flex-col gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <h3 className="min-w-0 flex-1 font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
              {tr(`Lịch sử báo cáo OT của bạn (${myHistory.length})`, `Your OT Reports (${myHistory.length})`)}
            </h3>
            <div className="flex flex-wrap items-center gap-3 self-start text-[11px] font-semibold sm:shrink-0">
              <span className="text-slate-600 dark:text-zinc-400">
                {tr('Đã duyệt:', 'Approved:')} <strong className="font-mono text-slate-900 dark:text-zinc-100 tabular-nums">{fmtHours(approvedTotalHours)}h</strong>
              </span>
              <span className="text-emerald-700 dark:text-emerald-400">
                {tr('Tổng OT duyệt:', 'Total OT Pay:')} <strong className="font-mono tabular-nums">+{formatVND(approvedTotalPay)}</strong>
              </span>
            </div>
          </div>

          {/* Mobile vertical OT cards (< md) — zero horizontal overflow or clipping */}
          <div className="divide-y divide-slate-100 dark:divide-zinc-800 md:hidden">
            {myHistory.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-400 dark:text-zinc-500">
                {tr(
                  'Bạn chưa gửi báo cáo OT nào. Khi làm thêm giờ, hãy vào mục Báo OT để gửi duyệt.',
                  'No OT reports submitted yet. Use the OT Report tab when you work overtime.',
                )}
              </p>
            ) : (
              myHistory.map((r) => (
                <article key={r.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                        {r.date}
                      </p>
                      <p className="font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                        {r.startTime} – {r.endTime} · {fmtHours(r.hours)} {tr('giờ', 'h')}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {renderStatusBadge(r.status)}
                      <p
                        className={`mt-1 font-mono text-sm font-extrabold tabular-nums ${
                          r.status === 'rejected'
                            ? 'text-slate-400 dark:text-zinc-500 line-through'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        +{formatVND(r.estimatedPay)}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-800 dark:text-zinc-200 whitespace-normal break-words">
                    {r.workDescription}
                  </p>
                  {r.status === 'rejected' && r.rejectedReason && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="whitespace-normal break-words leading-relaxed">
                        <strong>{tr('Lý do từ chối:', 'Rejection reason:')}</strong> {r.rejectedReason}
                      </span>
                    </div>
                  )}
                  {r.approvedBy && (
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {tr('Người duyệt:', 'Reviewed by:')} {r.approvedBy}
                      {r.approvedAt ? ` · ${fmtDateTimeVn(r.approvedAt)}` : ''}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
                <tr>
                  <th className="sticky left-0 z-20 w-[104px] min-w-[104px] max-w-[104px] bg-slate-50 px-2.5 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300 sm:w-auto sm:min-w-[130px] sm:max-w-none sm:px-3">
                    {tr('Ngày & Giờ', 'Date & Time')}
                  </th>
                  <th className="min-w-[116px] py-2.5 pl-4 pr-3 text-right sm:px-3">{tr('Số giờ / Tiền', 'Hours / Pay')}</th>
                  <th className="min-w-[180px] px-3 py-2.5">{tr('Nội dung công việc', 'Work Summary')}</th>
                  <th className="min-w-[110px] px-3 py-2.5">{tr('Trạng thái', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {myHistory.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-7 text-center text-slate-400 dark:text-zinc-500">
                      {tr(
                        'Bạn chưa gửi báo cáo OT nào. Khi làm thêm giờ, hãy gửi báo cáo ở form trên để được duyệt tính vào lương.',
                        'No OT reports submitted yet. Submit a report above when you work overtime.',
                      )}
                    </td>
                  </tr>
                ) : (
                  myHistory.map((r) => (
                    <tr key={r.id} className="group align-top hover:bg-slate-50 dark:hover:bg-zinc-800/60">
                      <td className="sticky left-0 z-10 w-[104px] min-w-[104px] max-w-[104px] bg-white px-2.5 py-2.5 font-mono shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 dark:bg-zinc-900 dark:text-zinc-100 dark:group-hover:bg-zinc-800 sm:w-auto sm:min-w-[130px] sm:max-w-none sm:px-3 tabular-nums">
                        <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">{r.date}</p>
                        <p className="truncate text-[10.5px] text-slate-500 dark:text-zinc-400 sm:text-[11px]">
                          {r.startTime} – {r.endTime}
                        </p>
                      </td>
                      <td className="py-2.5 pl-4 pr-3 text-right font-mono tabular-nums whitespace-nowrap sm:px-3">
                        <p className="font-bold text-slate-900 dark:text-zinc-100">{fmtHours(r.hours)}h</p>
                        <p
                          className={`text-[11px] font-bold ${
                            r.status === 'rejected'
                              ? 'text-slate-400 dark:text-zinc-500 line-through'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          +{formatVND(r.estimatedPay)}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="text-slate-800 dark:text-zinc-200 leading-snug">{r.workDescription}</p>
                        {r.status === 'rejected' && r.rejectedReason && (
                          <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            {tr('Lý do từ chối:', 'Reason:')} {r.rejectedReason}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {renderStatusBadge(r.status)}
                        {r.approvedBy && (
                          <p className="mt-1 text-[10px] text-slate-500 dark:text-zinc-400">{r.approvedBy}</p>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
};
