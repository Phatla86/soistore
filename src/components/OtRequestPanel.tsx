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
import { formatVND } from '../utils/commerce';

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
  const showFormSection = mode === 'full' || mode === 'form';
  const showHistorySection = mode === 'full' || mode === 'history';
  const effectiveRate =
    typeof otHourlyRate === 'number' && Number.isFinite(otHourlyRate) && otHourlyRate >= 0
      ? otHourlyRate
      : DEFAULT_OT_HOURLY_RATE;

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
      notify('Vui lòng chọn khung giờ OT hợp lệ (giờ kết thúc khác giờ bắt đầu).', 'error');
      return;
    }
    if (workDescription.trim().length < 3) {
      notify('Vui lòng nhập nội dung công việc đã làm khi tăng ca.', 'error');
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
        notify(data.error || 'Không thể gửi báo cáo OT.', 'error');
        return;
      }
      setWorkDescription('');
      const tgSent = Boolean(data.telegram?.sent);
      notify(
        tgSent
          ? `Đã gửi báo cáo OT ${fmtHours(previewHours)}h (+${formatVND(previewPay)}) và đẩy nút duyệt 1 chạm sang Telegram Chủ shop.`
          : `Đã gửi báo cáo OT ${fmtHours(previewHours)}h (+${formatVND(previewPay)}) vào hàng chờ duyệt.`,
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
      notify('Đơn giá OT phải nằm trong khoảng 0 – 1.000.000₫/giờ.', 'error');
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
        notify(data.error || 'Không thể lưu đơn giá OT.', 'error');
        return;
      }
      notify(`Đã cập nhật đơn giá OT mặc định: ${formatVND(numericRate)}/giờ (lưu Cloud Firestore).`, 'success');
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
        const errMsg = data.error || 'Kích hoạt webhook Telegram thất bại.';
        setWebhookMessage({ ok: false, text: errMsg });
        notify(errMsg, 'error');
        return;
      }
      const okMsg = `Đã kích hoạt nút duyệt nhanh Telegram tại ${data.webhookUrl}`;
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
        notify(data.error || 'Không thể xử lý báo cáo OT.', 'error');
        return;
      }
      setRejectingId(null);
      setRejectReason('');
      notify(
        decision === 'approved'
          ? 'Đã duyệt báo cáo OT và tự động ghi nhận vào kỳ tính lương.'
          : 'Đã từ chối báo cáo OT.',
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
        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="h-3 w-3" />
          Đã duyệt
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 border border-rose-200">
          <XCircle className="h-3 w-3" />
          Từ chối
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700 border border-amber-200">
        <Clock className="h-3 w-3" />
        Chờ duyệt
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
            className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs"
          >
            <div>
              <div className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-slate-700" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Quy tắc &amp; Đơn giá tăng ca (OT)
                </h3>
              </div>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Hệ thống <strong>không tự cộng tiền OT</strong> khi chấm công ra trễ. Chỉ các báo cáo OT được duyệt mới tính vào phiếu lương theo công thức{' '}
                <span className="font-mono font-bold text-slate-900">Số giờ duyệt × Đơn giá OT</span>.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2 pt-1">
              <label className="flex-1 min-w-[180px] block font-semibold text-slate-700">
                Đơn giá OT mặc định (VNĐ / giờ)
                <input
                  type="number"
                  min={0}
                  max={1000000}
                  step={5000}
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm font-bold text-slate-900 tabular-nums"
                />
              </label>
              <button
                type="submit"
                disabled={savingRate}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingRate ? 'Đang lưu...' : 'Lưu đơn giá OT'}
              </button>
            </div>
          </form>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#1D4ED8]" />
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Duyệt OT 1 chạm qua Telegram Bot
                  </h3>
                </div>
                {telegramStatus && (
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                    }`}
                  >
                    {telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured
                      ? 'Bot & Chat ID sẵn sàng'
                      : 'Cần kiểm tra cấu hình Bot'}
                  </span>
                )}
              </div>
              <p className="mt-1 text-slate-600 leading-relaxed">
                Khi nhân viên gửi báo cáo OT, Bot sẽ gửi tin nhắn kèm 2 nút{' '}
                <strong>✅ Duyệt OT</strong> / <strong>❌ Không duyệt</strong> tới Telegram Chủ shop. Bấm nút bên dưới 1 lần để đăng ký Webhook nhận callback.
              </p>
              {telegramStatus?.webhookUrl && (
                <p className="mt-1.5 font-mono text-[11px] text-slate-500 break-all">
                  Endpoint: {telegramStatus.webhookUrl}
                </p>
              )}
              {webhookMessage && (
                <div
                  className={`mt-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
                    webhookMessage.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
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
                {registeringWebhook ? 'Đang đăng ký Webhook...' : 'Kích hoạt nút duyệt nhanh Telegram'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit OT Report Card (for /chamcong, /staff, and /admin) */}
      {showFormSection && (
      <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-2.5">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" />
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-base font-bold text-slate-900 break-words sm:text-sm">
                Báo cáo tăng ca (OT · {formatVND(effectiveRate)}/giờ)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 break-words">
                Hỗ trợ giờ lẻ (VD: 1.5h = {formatVND(Math.round(effectiveRate * 1.5))}). Chỉ OT được duyệt mới tính vào lương, không tự cộng khi checkout trễ.
              </p>
            </div>
          </div>
          {compact && mode === 'full' && (
            <button
              type="button"
              onClick={() => setFormOpen((v) => !v)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white sm:min-h-[36px]"
            >
              <Send className="h-3.5 w-3.5" />
              {formOpen ? 'Thu gọn form OT' : 'Gửi báo cáo OT'}
            </button>
          )}
        </div>

        {(formOpen || mode === 'form') && (
          <form onSubmit={handleSubmitOt} className="min-w-0 space-y-4 overflow-hidden p-4 text-sm sm:p-5">
            <div className="grid min-w-0 grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {isManagerOrOwner && employees.length > 0 && (
                <label className="block min-w-0 text-xs font-semibold text-slate-700">
                  Nhân viên tăng ca
                  <select
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-base font-medium text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                  >
                    <option value="">Tài khoản hiện tại</option>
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

              <label className="block min-w-0 text-xs font-semibold text-slate-700">
                Ngày OT
                <input
                  type="date"
                  required
                  value={otDate}
                  onChange={(e) => setOtDate(e.target.value)}
                  className="ot-ios-input mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 appearance-none rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                />
              </label>

              <div className="grid min-w-0 grid-cols-2 gap-3 sm:col-span-2 lg:col-span-2">
                <label className="block min-w-0 text-xs font-semibold text-slate-700">
                  Giờ bắt đầu
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="ot-ios-input mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 appearance-none rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                  />
                </label>

                <label className="block min-w-0 text-xs font-semibold text-slate-700">
                  Giờ kết thúc
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="ot-ios-input mt-1.5 box-border block min-h-[44px] w-full max-w-full min-w-0 appearance-none rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                  />
                </label>
              </div>
            </div>

            {/* Auto-calculated OT hours & projected pay highlight */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-emerald-800">Số giờ tăng ca</p>
                <p className="mt-0.5 font-mono text-lg font-extrabold text-emerald-950 tabular-nums sm:text-xl">
                  {previewHours > 0 ? `${fmtHours(previewHours)} giờ` : '0 giờ'}
                </p>
              </div>
              <div className="min-w-0 text-right">
                <p className="truncate text-xs font-medium text-emerald-800">Tiền dự kiến</p>
                <p className="mt-0.5 font-mono text-lg font-extrabold text-emerald-700 tabular-nums sm:text-xl">
                  +{formatVND(previewPay)}
                </p>
              </div>
            </div>

            <label className="block min-w-0 text-xs font-semibold text-slate-700">
              Nội dung công việc đã làm <span className="text-rose-600">*</span>
              <textarea
                required
                rows={3}
                value={workDescription}
                onChange={(e) => setWorkDescription(e.target.value)}
                placeholder="Mô tả rõ công việc tăng ca đã thực hiện (VD: Đóng gói 45 đơn livestream tối, sắp xếp lại kệ size L/XL...)"
                className="mt-1.5 box-border block w-full max-w-full min-w-0 resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
              />
            </label>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">
                Gửi xong sẽ chuyển thẳng tới Chủ shop để duyệt 1 chạm qua Telegram và gửi email xác nhận.
              </p>
              <button
                type="submit"
                disabled={submitting || previewHours <= 0}
                className="inline-flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#141413] px-5 text-sm font-extrabold text-[#D9FF00] shadow-sm transition-colors hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 sm:w-auto sm:min-h-[44px]"
              >
                <Send className="h-4 w-4 shrink-0" />
                {submitting ? 'Đang gửi báo cáo...' : `Gửi báo cáo OT (+${formatVND(previewPay)})`}
              </button>
            </div>
          </form>
        )}
      </div>
      )}

      {/* Admin Full Approval Table OR Staff OT History Table */}
      {showHistorySection && (showAdminControls && isManagerOrOwner ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="w-full min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-slate-900 break-words">
                Bảng duyệt báo cáo OT ({sortedRequests.length})
              </h3>
              <p className="text-[11px] text-slate-500 break-words">
                {pendingCount > 0
                  ? `Có ${pendingCount} báo cáo OT đang chờ duyệt (có thể duyệt tại đây hoặc 1 chạm trên Telegram).`
                  : 'Tất cả báo cáo OT đã được xử lý.'}
              </p>
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 text-[11px] font-semibold">
              {(
                [
                  { id: 'all', label: `Tất cả (${sortedRequests.length})` },
                  { id: 'pending', label: `Chờ duyệt (${pendingCount})` },
                  {
                    id: 'approved',
                    label: `Đã duyệt (${sortedRequests.filter((r) => r.status === 'approved').length})`,
                  },
                  {
                    id: 'rejected',
                    label: `Từ chối (${sortedRequests.filter((r) => r.status === 'rejected').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 transition-colors ${
                    statusFilter === tab.id
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile vertical cards (< md) — zero horizontal overflow or clipping */}
          <div className="divide-y divide-slate-100 md:hidden">
            {filteredAdminRequests.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-400">
                Chưa có báo cáo OT nào trong mục này.
              </p>
            ) : (
              filteredAdminRequests.map((r) => (
                <article key={r.id} className="space-y-2.5 p-4 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">{r.employeeName}</p>
                      <p className="mt-0.5 font-mono text-xs text-slate-500">
                        {r.date} · {r.startTime} – {r.endTime}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {renderStatusBadge(r.status)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-700">{fmtHours(r.hours)} giờ tăng ca</span>
                    <span
                      className={`font-mono text-sm font-extrabold tabular-nums ${
                        r.status === 'rejected' ? 'text-slate-400 line-through' : 'text-emerald-700'
                      }`}
                    >
                      +{formatVND(r.estimatedPay)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-800 whitespace-normal break-words">
                    {r.workDescription}
                  </p>
                  {r.status === 'rejected' && r.rejectedReason && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="whitespace-normal break-words leading-relaxed">
                        <strong>Lý do từ chối:</strong> {r.rejectedReason}
                      </span>
                    </div>
                  )}
                  {r.approvedBy && (
                    <p className="text-xs text-slate-500">
                      Xử lý bởi {r.approvedBy}
                      {r.approvedAt ? ` · ${fmtDateTimeVn(r.approvedAt)}` : ''}
                    </p>
                  )}
                  {r.status === 'pending' && (
                    rejectingId === r.id ? (
                      <div className="space-y-2 pt-1">
                        <input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Nhập lý do từ chối..."
                          className="min-h-[48px] w-full rounded-xl border border-rose-300 px-3 text-base text-slate-900 focus:outline-none"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingId(null);
                              setRejectReason('');
                            }}
                            className="min-h-[48px] rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={decidingId === r.id}
                            onClick={() => void handleDecideOt(r.id, 'rejected', rejectReason)}
                            className="min-h-[48px] rounded-xl bg-rose-600 text-sm font-bold text-white disabled:opacity-50"
                          >
                            Xác nhận từ chối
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
                          Duyệt
                        </button>
                        <button
                          type="button"
                          disabled={decidingId === r.id}
                          onClick={() => {
                            setRejectingId(r.id);
                            setRejectReason('');
                          }}
                          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 text-sm font-bold text-rose-700 disabled:opacity-50"
                        >
                          <XCircle className="h-4 w-4" />
                          Từ chối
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
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="sticky left-0 z-20 w-[104px] min-w-[104px] max-w-[104px] bg-slate-50 px-2.5 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] sm:w-auto sm:min-w-[150px] sm:max-w-none sm:px-3">
                    Nhân viên
                  </th>
                  <th className="min-w-[132px] py-2.5 pl-4 pr-3 sm:px-3">Ngày &amp; Khung giờ</th>
                  <th className="min-w-[116px] px-3 py-2.5 text-right">Giờ / Tiền OT</th>
                  <th className="min-w-[200px] px-3 py-2.5">Nội dung công việc</th>
                  <th className="min-w-[136px] px-3 py-2.5">Trạng thái &amp; Người duyệt</th>
                  <th className="min-w-[120px] px-3 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAdminRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Chưa có báo cáo OT nào trong mục này.
                    </td>
                  </tr>
                ) : (
                  filteredAdminRequests.map((r) => (
                    <tr key={r.id} className="group align-top hover:bg-slate-50">
                      <td className="sticky left-0 z-10 w-[104px] min-w-[104px] max-w-[104px] bg-white px-2.5 py-3 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 sm:w-auto sm:min-w-[150px] sm:max-w-none sm:px-3">
                        <p className="truncate font-bold text-slate-900 sm:whitespace-normal">{r.employeeName}</p>
                        <p className="truncate text-[10.5px] text-slate-500 sm:text-[11px]">{r.positionLabel}</p>
                      </td>
                      <td className="py-3 pl-4 pr-3 font-mono text-slate-700 whitespace-nowrap sm:px-3">
                        <p className="font-semibold text-slate-900">{r.date}</p>
                        <p className="text-[11px] text-slate-500">
                          {r.startTime} – {r.endTime}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className="font-bold text-slate-900">{fmtHours(r.hours)} giờ</p>
                        <p className="text-[11px] font-bold text-emerald-700">
                          +{formatVND(r.estimatedPay)}
                        </p>
                      </td>
                      <td className="px-3 py-3 max-w-[260px]">
                        <p className="text-slate-800 leading-snug">{r.workDescription}</p>
                        {r.rejectedReason && (
                          <p className="mt-1 flex items-start gap-1 text-[11px] text-rose-600">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                            <span>Lý do từ chối: {r.rejectedReason}</span>
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {renderStatusBadge(r.status)}
                        {r.approvedBy && (
                          <p className="mt-1 text-[10.5px] text-slate-500">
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
                                placeholder="Nhập lý do từ chối..."
                                className="h-8 w-48 rounded-lg border border-rose-300 px-2 text-[11px] text-slate-900"
                              />
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectingId(null);
                                    setRejectReason('');
                                  }}
                                  className="h-7 rounded border border-slate-200 px-2 text-[11px] font-semibold text-slate-600"
                                >
                                  Hủy
                                </button>
                                <button
                                  type="button"
                                  disabled={decidingId === r.id}
                                  onClick={() => void handleDecideOt(r.id, 'rejected', rejectReason)}
                                  className="h-7 rounded bg-rose-600 px-2.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  Xác nhận từ chối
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
                                Duyệt
                              </button>
                              <button
                                type="button"
                                disabled={decidingId === r.id}
                                onClick={() => {
                                  setRejectingId(r.id);
                                  setRejectReason('');
                                }}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Từ chối
                              </button>
                            </div>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400">Đã chốt</span>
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
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
            <h3 className="min-w-0 flex-1 font-display text-sm font-bold text-slate-900 break-words">
              Lịch sử báo cáo OT của bạn ({myHistory.length})
            </h3>
            <div className="flex flex-wrap items-center gap-3 self-start text-[11px] font-semibold sm:shrink-0">
              <span className="text-slate-600">
                Đã duyệt: <strong className="font-mono text-slate-900">{fmtHours(approvedTotalHours)}h</strong>
              </span>
              <span className="text-emerald-700">
                Tổng OT duyệt: <strong className="font-mono">+{formatVND(approvedTotalPay)}</strong>
              </span>
            </div>
          </div>

          {/* Mobile vertical OT cards (< md) — zero horizontal overflow or clipping */}
          <div className="divide-y divide-slate-100 md:hidden">
            {myHistory.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-400">
                Bạn chưa gửi báo cáo OT nào. Khi làm thêm giờ, hãy vào mục <strong>Báo OT</strong> để gửi duyệt.
              </p>
            ) : (
              myHistory.map((r) => (
                <article key={r.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {r.date}
                      </p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        {r.startTime} – {r.endTime} · {fmtHours(r.hours)} giờ
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      {renderStatusBadge(r.status)}
                      <p
                        className={`mt-1 font-mono text-sm font-extrabold tabular-nums ${
                          r.status === 'rejected'
                            ? 'text-slate-400 line-through'
                            : 'text-emerald-700'
                        }`}
                      >
                        +{formatVND(r.estimatedPay)}
                      </p>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-800 whitespace-normal break-words">
                    {r.workDescription}
                  </p>
                  {r.status === 'rejected' && r.rejectedReason && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="whitespace-normal break-words leading-relaxed">
                        <strong>Lý do từ chối:</strong> {r.rejectedReason}
                      </span>
                    </div>
                  )}
                  {r.approvedBy && (
                    <p className="text-xs text-slate-500">
                      Người duyệt: {r.approvedBy}
                      {r.approvedAt ? ` · ${fmtDateTimeVn(r.approvedAt)}` : ''}
                    </p>
                  )}
                </article>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                <tr>
                  <th className="sticky left-0 z-20 w-[104px] min-w-[104px] max-w-[104px] bg-slate-50 px-2.5 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] sm:w-auto sm:min-w-[130px] sm:max-w-none sm:px-3">
                    Ngày &amp; Giờ
                  </th>
                  <th className="min-w-[116px] py-2.5 pl-4 pr-3 text-right sm:px-3">Số giờ / Tiền</th>
                  <th className="min-w-[180px] px-3 py-2.5">Nội dung công việc</th>
                  <th className="min-w-[110px] px-3 py-2.5">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myHistory.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-7 text-center text-slate-400">
                      Bạn chưa gửi báo cáo OT nào. Khi làm thêm giờ, hãy gửi báo cáo ở form trên để được duyệt tính vào lương.
                    </td>
                  </tr>
                ) : (
                  myHistory.map((r) => (
                    <tr key={r.id} className="group align-top hover:bg-slate-50">
                      <td className="sticky left-0 z-10 w-[104px] min-w-[104px] max-w-[104px] bg-white px-2.5 py-2.5 font-mono shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 sm:w-auto sm:min-w-[130px] sm:max-w-none sm:px-3">
                        <p className="truncate font-semibold text-slate-900">{r.date}</p>
                        <p className="truncate text-[10.5px] text-slate-500 sm:text-[11px]">
                          {r.startTime} – {r.endTime}
                        </p>
                      </td>
                      <td className="py-2.5 pl-4 pr-3 text-right font-mono tabular-nums whitespace-nowrap sm:px-3">
                        <p className="font-bold text-slate-900">{fmtHours(r.hours)}h</p>
                        <p
                          className={`text-[11px] font-bold ${
                            r.status === 'rejected'
                              ? 'text-slate-400 line-through'
                              : 'text-emerald-700'
                          }`}
                        >
                          +{formatVND(r.estimatedPay)}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="text-slate-800 leading-snug">{r.workDescription}</p>
                        {r.status === 'rejected' && r.rejectedReason && (
                          <p className="mt-1 text-[11px] font-medium text-rose-600">
                            Lý do từ chối: {r.rejectedReason}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {renderStatusBadge(r.status)}
                        {r.approvedBy && (
                          <p className="mt-1 text-[10px] text-slate-500">{r.approvedBy}</p>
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
