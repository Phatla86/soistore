import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  EyeOff,
  Package,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Shirt,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import type { Order, ReturnRequest, Review, StaffAuditAction, UniformRequest } from '../types';
import type { AffiliatePayoutRequest, ShiftKpiRecord } from '../utils/features';
import type {
  LeaveSwapRequest,
  OtRequestRecord,
  RoleKpiEvaluation,
  SalaryAdvanceRecord,
} from '../utils/hrWorkforce';

type ApprovalFilterKey =
  | 'all'
  | 'ot'
  | 'order'
  | 'return'
  | 'leave'
  | 'kpi'
  | 'advance'
  | 'payout'
  | 'review'
  | 'uniform'
  | 'stock';

interface ApprovalCounts {
  total: number;
  ot: number;
  orders: number;
  returns: number;
  leaves: number;
  kpis: number;
  advances: number;
  payouts: number;
  reviews: number;
  uniforms: number;
  stockAlerts: number;
}

interface PendingBundleResponse {
  ok?: boolean;
  counts: ApprovalCounts;
  otRequests: OtRequestRecord[];
  orders: Order[];
  returns: ReturnRequest[];
  leaves: LeaveSwapRequest[];
  shiftKpis: ShiftKpiRecord[];
  roleKpis: RoleKpiEvaluation[];
  advances: SalaryAdvanceRecord[];
  payouts: AffiliatePayoutRequest[];
  reviews: Review[];
  uniforms: UniformRequest[];
  stockAlerts: StaffAuditAction[];
  recentStockAlerts: StaffAuditAction[];
}

function buildClientVietQrUrl(bankInfo: string, amount: number, code: string): string | null {
  const raw = String(bankInfo || '').trim();
  if (!raw) return null;
  const lower = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const accMatch = /(\d{6,20})/.exec(raw.replace(/[\s.-]+/g, ''));
  if (!accMatch?.[1]) return null;
  const map: Array<[string[], string]> = [
    [['vietcombank', 'vcb'], 'VCB'],
    [['techcombank', 'tcb'], 'TCB'],
    [['mbbank', 'mb bank', 'quan doi', 'mb'], 'MB'],
    [['vietinbank', 'vietin', 'ctg'], 'ICB'],
    [['bidv'], 'BIDV'],
    [['agribank', 'agri'], 'VBA'],
    [['acb', 'a chau'], 'ACB'],
    [['vpbank', 'vpb'], 'VPB'],
    [['tpbank', 'tien phong', 'tpb'], 'TPB'],
    [['sacombank', 'stb'], 'STB'],
    [['hdbank', 'hdb'], 'HDB'],
    [['vib'], 'VIB'],
    [['ocb', 'phuong dong'], 'OCB'],
    [['msb', 'maritime'], 'MSB'],
    [['shb'], 'SHB'],
  ];
  const found = map.find(([kws]) => kws.some((k) => lower.includes(k)));
  if (!found) return null;
  const params = new URLSearchParams();
  if (amount > 0) params.set('amount', String(Math.round(amount)));
  params.set('addInfo', `HOA HONG ${code}`);
  return `https://img.vietqr.io/image/${found[1]}-${accMatch[1]}-compact2.png?${params.toString()}`;
}

function formatMoney(v: number): string {
  return `${Math.round(v || 0).toLocaleString('vi-VN')}đ`;
}

export function AdminApprovalCenterTab(props: {
  onPendingCountChange?: (total: number) => void;
}) {
  const { getAdminAuthHeaders, notify } = useApp();
  const { tr } = useI18n();
  const [filter, setFilter] = useState<ApprovalFilterKey>('all');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string>('');
  const [bundle, setBundle] = useState<PendingBundleResponse | null>(null);
  const [telegramStatus, setTelegramStatus] = useState<{
    botTokenConfigured: boolean;
    chatIdConfigured: boolean;
    webhookUrl: string;
  } | null>(null);
  const [webhookBusy, setWebhookBusy] = useState(false);

  const loadPending = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const [pendingRes, tgRes] = await Promise.all([
        fetch('/api/admin/approvals/pending', { headers }),
        fetch('/api/admin/telegram/status', { headers }).catch(() => null),
      ]);
      if (pendingRes.ok) {
        const data = (await pendingRes.json()) as PendingBundleResponse;
        setBundle(data);
        props.onPendingCountChange?.(data.counts?.total || 0);
      } else {
        const err = (await pendingRes.json().catch(() => ({}))) as { error?: string };
        notify(err.error || tr('Không tải được danh sách chờ duyệt.', 'Could not load pending approvals.'), 'error');
      }
      if (tgRes && tgRes.ok) {
        const tg = (await tgRes.json()) as {
          botTokenConfigured: boolean;
          chatIdConfigured: boolean;
          webhookUrl: string;
        };
        setTelegramStatus(tg);
      }
    } catch {
      notify(tr('Lỗi kết nối khi tải trung tâm phê duyệt.', 'Connection error loading approval center.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify, props.onPendingCountChange, tr]);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  const handleDecide = async (
    kind: Exclude<ApprovalFilterKey, 'all'>,
    targetId: string,
    decision: 'approve' | 'reject',
  ) => {
    const key = `${kind}:${targetId}:${decision}`;
    setBusyKey(key);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch('/api/admin/approvals/decide', {
        method: 'POST',
        headers,
        body: JSON.stringify({ kind, targetId, decision }),
      });
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (!resp.ok) {
        notify(data.error || tr('Không thể xử lý yêu cầu.', 'Could not process request.'), 'error');
      } else {
        notify(data.message || tr('Đã cập nhật trạng thái duyệt & đồng bộ Telegram.', 'Approval status updated and synced with Telegram.'), 'success');
      }
      await loadPending();
    } catch {
      notify(tr('Lỗi mạng khi phê duyệt.', 'Network error during approval.'), 'error');
    } finally {
      setBusyKey('');
    }
  };

  const handleRegisterWebhook = async () => {
    setWebhookBusy(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/admin/telegram/register-webhook', {
        method: 'POST',
        headers,
      });
      const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; description?: string; error?: string };
      if (resp.ok && data.ok) {
        notify(data.description || tr('Đã kích hoạt Webhook Telegram thành công.', 'Telegram webhook activated.'), 'success');
      } else {
        notify(data.error || tr('Không thể kích hoạt Webhook Telegram.', 'Could not activate Telegram webhook.'), 'error');
      }
    } finally {
      setWebhookBusy(false);
    }
  };

  const counts: ApprovalCounts = bundle?.counts || {
    total: 0,
    ot: 0,
    orders: 0,
    returns: 0,
    leaves: 0,
    kpis: 0,
    advances: 0,
    payouts: 0,
    reviews: 0,
    uniforms: 0,
    stockAlerts: 0,
  };

  const filterChips: Array<{ key: ApprovalFilterKey; label: string; count: number; urgent?: boolean }> = [
    { key: 'all', label: tr('Tất cả chờ duyệt', 'All Pending'), count: counts.total },
    { key: 'stock', label: tr('Cảnh báo kho/hủy đơn', 'Stock / Cancel Alerts'), count: counts.stockAlerts, urgent: counts.stockAlerts > 0 },
    { key: 'order', label: tr('Đơn hàng mới', 'New Orders'), count: counts.orders },
    { key: 'return', label: tr('Đổi size / Trả hàng', 'Returns / Exchanges'), count: counts.returns },
    { key: 'ot', label: tr('Tăng ca OT', 'Overtime'), count: counts.ot },
    { key: 'leave', label: tr('Nghỉ phép / Đổi ca', 'Leave / Shift Swap'), count: counts.leaves },
    { key: 'kpi', label: tr('KPI ca trực', 'Shift KPI'), count: counts.kpis },
    { key: 'advance', label: tr('Tạm ứng lương', 'Salary Advance'), count: counts.advances },
    { key: 'payout', label: tr('Rút hoa hồng KOL', 'KOL Payouts'), count: counts.payouts },
    { key: 'review', label: tr('Đánh giá SP', 'Reviews'), count: counts.reviews },
    { key: 'uniform', label: tr('Đồng phục / Sỉ', 'Uniform / Wholesale'), count: counts.uniforms },
  ];

  const show = (k: Exclude<ApprovalFilterKey, 'all'>) => filter === 'all' || filter === k;

  return (
    <div className="space-y-5" data-testid="approval-center-tab">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="w-full min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
            <h2 className="min-w-0 flex-1 font-display text-lg font-bold text-slate-900 break-words tabular-nums dark:text-zinc-100">
              {tr(`Trung tâm Phê duyệt (${counts.total})`, `Approval Center (${counts.total})`)}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Đồng bộ 2 chiều với Telegram Bot — duyệt ở đây tự động gỡ nút trên Telegram và ngược lại.',
              'Two-way sync with Telegram Bot — approving here removes the Telegram buttons and vice versa.',
            )}
          </p>
          {telegramStatus && (
            <p className="mt-1.5 text-[11px] font-medium text-slate-600 dark:text-zinc-300">
              Telegram Bot:{' '}
              <span className={telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured
                  ? tr('Đã kết nối Token & Chat ID', 'Token & Chat ID connected')
                  : tr('Cần cấu hình TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID trên máy chủ', 'Configure TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID on server')}
              </span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={webhookBusy}
            onClick={() => void handleRegisterWebhook()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {webhookBusy ? tr('Đang kích hoạt...', 'Activating...') : tr('Kích hoạt Webhook Telegram', 'Activate Telegram Webhook')}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadPending()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {tr('Làm mới', 'Refresh')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {filterChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setFilter(chip.key)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
              filter === chip.key
                ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-[#D9FF00] dark:bg-zinc-800 dark:text-[#D9FF00]'
                : chip.urgent
                  ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-800'
            }`}
          >
            <span>{chip.label}</span>
            {chip.count > 0 && (
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  filter === chip.key
                    ? 'bg-[#D9FF00] text-[#141413]'
                    : chip.urgent
                      ? 'bg-red-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-200'
                }`}
              >
                {chip.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading && !bundle ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
          {tr('Đang tải toàn bộ 9 hàng đợi chờ duyệt...', 'Loading all 9 approval queues...')}
        </div>
      ) : counts.total === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-8 text-center dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600 dark:text-emerald-400" />
          <p className="mt-2 text-sm font-bold text-emerald-950 dark:text-emerald-200">{tr('Không còn mục nào chờ duyệt', 'All caught up')}</p>
          <p className="mt-0.5 text-xs text-emerald-800 dark:text-emerald-300/80">
            {tr(
              'Mọi nghiệp vụ OT, đơn hàng, đổi trả, KPI, tạm ứng, hoa hồng KOL, review và cảnh báo kho đều đã được xử lý.',
              'All OT, orders, returns, KPIs, salary advances, KOL payouts, reviews, and stock alerts have been handled.',
            )}
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {show('stock') && (bundle?.stockAlerts || []).map((a) => (
          <div key={a.id} className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-3 dark:border-red-500/30 dark:bg-red-500/10">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <div>
                  <p className="text-xs font-bold text-red-900 dark:text-red-300">
                    {a.actionType === 'paid_order_cancel'
                      ? tr('Staff hủy đơn đã thu tiền', 'Staff cancelled paid order')
                      : tr('Staff chỉnh tồn kho tay', 'Manual stock edit by staff')}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-zinc-400">{a.actorName} ({a.actorEmail})</p>
                </div>
              </div>
              <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">{tr('CẢNH BÁO', 'ALERT')}</span>
            </div>
            <div className="rounded-lg border border-red-100 bg-white p-2.5 text-xs text-slate-800 space-y-1 dark:bg-zinc-900 dark:border-red-500/20 dark:text-zinc-100">
              <p className="font-semibold">{a.targetLabel}</p>
              <p>{a.summary}</p>
              {a.reason && <p className="text-slate-500 dark:text-zinc-400">{tr('Lý do:', 'Reason:')} {a.reason}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `stock:${a.id}:approve`}
                onClick={() => void handleDecide('stock', a.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Xác nhận hợp lệ', 'Confirm Valid')}
              </button>
              <button
                type="button"
                disabled={busyKey === `stock:${a.id}:reject`}
                onClick={() => void handleDecide('stock', a.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {tr('Hoàn tác', 'Revert')}
              </button>
            </div>
          </div>
        ))}

        {show('order') && (bundle?.orders || []).map((o) => (
          <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{tr('Đơn mới:', 'New Order:')} {o.orderCode}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{o.customerName} · {o.customerPhone}</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-slate-900 tabular-nums dark:text-zinc-100">{formatMoney(o.total)}</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-zinc-400">
              {o.paymentMethod.toUpperCase()} · {o.paymentStatus === 'paid' ? tr('Đã thanh toán', 'Paid') : tr('Chưa thanh toán', 'Unpaid')} · {o.items?.length || 0} {tr('SP', 'items')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `order:${o.id}:approve`}
                onClick={() => void handleDecide('order', o.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Xác nhận đơn', 'Confirm')}
              </button>
              <button
                type="button"
                disabled={busyKey === `order:${o.id}:reject`}
                onClick={() => void handleDecide('order', o.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Không xác nhận', 'Reject')}
              </button>
            </div>
          </div>
        ))}

        {show('return') && (bundle?.returns || []).map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    {r.type === 'exchange'
                      ? tr(`Đổi size${r.requestedSize ? ` → ${r.requestedSize}` : ''}`, `Size exchange${r.requestedSize ? ` → ${r.requestedSize}` : ''}`)
                      : tr('Trả hàng / Hoàn tiền', 'Return / Refund')} · {r.orderCode}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{r.customerName} · {r.customerPhone}</p>
                </div>
              </div>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">RMA</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-zinc-300">{r.reason}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `return:${r.id}:approve`}
                onClick={() => void handleDecide('return', r.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Duyệt đổi/trả', 'Approve')}
              </button>
              <button
                type="button"
                disabled={busyKey === `return:${r.id}:reject`}
                onClick={() => void handleDecide('return', r.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Từ chối', 'Reject')}
              </button>
            </div>
          </div>
        ))}

        {show('ot') && (bundle?.otRequests || []).map((ot) => (
          <div key={ot.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{tr('Tăng ca OT', 'Overtime')} · {ot.employeeName}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">{ot.date} · {ot.startTime}–{ot.endTime} ({ot.hours}h)</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">+{formatMoney(ot.estimatedPay)}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-zinc-300">{ot.workDescription}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `ot:${ot.id}:approve`}
                onClick={() => void handleDecide('ot', ot.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Duyệt OT', 'Approve OT')}
              </button>
              <button
                type="button"
                disabled={busyKey === `ot:${ot.id}:reject`}
                onClick={() => void handleDecide('ot', ot.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Không duyệt', 'Reject')}
              </button>
            </div>
          </div>
        ))}

        {show('leave') && (bundle?.leaves || []).map((lv) => (
          <div key={lv.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    {lv.type === 'swap' ? tr('Xin đổi ca', 'Shift Swap') : tr('Xin nghỉ phép', 'Leave Request')} · {lv.requesterName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {lv.date} · {tr('Ca', 'Shift')} {lv.shift}{lv.targetEmployeeName ? ` → ${tr('Đổi với', 'Swap with')} ${lv.targetEmployeeName}` : ''}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-700 dark:text-zinc-300">{lv.reason}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `leave:${lv.id}:approve`}
                onClick={() => void handleDecide('leave', lv.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Duyệt nghỉ/đổi ca', 'Approve')}
              </button>
              <button
                type="button"
                disabled={busyKey === `leave:${lv.id}:reject`}
                onClick={() => void handleDecide('leave', lv.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Không duyệt', 'Reject')}
              </button>
            </div>
          </div>
        ))}

        {show('kpi') && (bundle?.shiftKpis || []).map((k) => (
          <div key={k.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{tr('KPI ca trực', 'Shift KPI')} · {k.staffName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {k.date} · {k.shift === 'morning' ? tr('Ca Sáng', 'Morning') : k.shift === 'afternoon' ? tr('Ca Chiều', 'Afternoon') : tr('Ca Tối', 'Evening')}
                  </p>
                </div>
              </div>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">{tr('Chờ duyệt', 'Pending')}</span>
            </div>
            <p className="text-xs text-slate-700 tabular-nums dark:text-zinc-300">
              {k.ordersHandled} {tr('đơn', 'orders')} · {tr('Doanh thu', 'Revenue')} {formatMoney(k.revenueClosed)} · {k.chatsAnswered} {tr('chat', 'chats')}
              {k.note ? ` · ${k.note}` : ''}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:approve`}
                onClick={() => void handleDecide('kpi', k.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Duyệt KPI', 'Approve KPI')}
              </button>
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:reject`}
                onClick={() => void handleDecide('kpi', k.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Không duyệt', 'Reject')}
              </button>
            </div>
          </div>
        ))}

        {show('kpi') && (bundle?.roleKpis || []).map((k) => (
          <div key={k.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{tr('KPI vai trò', 'Role KPI')} · {k.employeeName}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                    {tr('Tháng', 'Month')} {k.month} · {tr('Điểm', 'Score')} {k.score}/100 ({tr('Hạng', 'Grade')} {k.grade})
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">+{formatMoney(k.bonusAmount)}</span>
            </div>
            {k.note && <p className="text-xs text-slate-600 dark:text-zinc-400">{k.note}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:approve`}
                onClick={() => void handleDecide('kpi', k.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Duyệt KPI', 'Approve KPI')}
              </button>
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:reject`}
                onClick={() => void handleDecide('kpi', k.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Không duyệt', 'Reject')}
              </button>
            </div>
          </div>
        ))}

        {show('advance') && (bundle?.advances || []).map((a) => (
          <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{tr('Tạm ứng lương', 'Salary Advance')} · {a.employeeName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Kỳ lương', 'Pay Period')} {a.month}</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-rose-700 tabular-nums dark:text-rose-400">{formatMoney(a.amount)}</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-zinc-300">{a.reason}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `advance:${a.id}:approve`}
                onClick={() => void handleDecide('advance', a.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Duyệt ứng', 'Approve')}
              </button>
              <button
                type="button"
                disabled={busyKey === `advance:${a.id}:reject`}
                onClick={() => void handleDecide('advance', a.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Từ chối', 'Reject')}
              </button>
            </div>
          </div>
        ))}

        {show('payout') && (bundle?.payouts || []).map((p) => {
          const qrUrl = buildClientVietQrUrl(p.bankInfo, p.amount, p.affiliateCode);
          return (
            <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{tr('Rút hoa hồng KOL', 'KOL Payout')} · {p.displayName}</p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">{tr('Mã:', 'Code:')} {p.affiliateCode}</p>
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-sky-700 tabular-nums dark:text-sky-400">{formatMoney(p.amount)}</span>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs text-slate-700 space-y-1 dark:bg-zinc-800/60 dark:border-zinc-700 dark:text-zinc-300">
                <p>{tr('Ngân hàng / STK:', 'Bank / Account:')} <span className="font-semibold text-slate-900 dark:text-zinc-100">{p.bankInfo}</span></p>
                {qrUrl && (
                  <a
                    href={qrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                  >
                    <ExternalLink className="h-3 w-3" /> {tr('Mở mã VietQR chuyển nhanh', 'Open VietQR Transfer')}
                  </a>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyKey === `payout:${p.id}:approve`}
                  onClick={() => void handleDecide('payout', p.id, 'approve')}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" /> {tr('Đã chuyển khoản', 'Mark Paid')}
                </button>
                <button
                  type="button"
                  disabled={busyKey === `payout:${p.id}:reject`}
                  onClick={() => void handleDecide('payout', p.id, 'reject')}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
                >
                  <X className="h-3.5 w-3.5" /> {tr('Từ chối', 'Reject')}
                </button>
              </div>
            </div>
          );
        })}

        {show('review') && (bundle?.reviews || []).map((r) => {
          const isUrgent = (r.rating || 5) <= 2;
          return (
            <div
              key={r.id}
              className={`rounded-xl border p-4 space-y-3 ${
                isUrgent ? 'border-red-300 bg-red-50/40 dark:border-red-500/35 dark:bg-red-500/10' : 'border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {isUrgent ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  ) : (
                    <Star className="h-4 w-4 shrink-0 text-amber-500" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{r.productName || r.productId}</p>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">{r.userName} · Size {r.sizePurchased}</p>
                  </div>
                </div>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    isUrgent ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                  }`}
                >
                  {r.rating}/5 ★{isUrgent ? tr(' · ƯU TIÊN', ' · PRIORITY') : ''}
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-zinc-300">&ldquo;{r.comment}&rdquo;</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyKey === `review:${r.id}:approve`}
                  onClick={() => void handleDecide('review', r.id, 'approve')}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" /> {tr('Hiện lên web', 'Publish')}
                </button>
                <button
                  type="button"
                  disabled={busyKey === `review:${r.id}:reject`}
                  onClick={() => void handleDecide('review', r.id, 'reject')}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <EyeOff className="h-3.5 w-3.5" /> {tr('Ẩn review', 'Hide')}
                </button>
              </div>
            </div>
          );
        })}

        {show('uniform') && (bundle?.uniforms || []).map((u) => (
          <div key={u.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shirt className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <div>
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">{tr('Đồng phục / Sỉ', 'Uniform / Wholesale')} · {u.requestCode}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {u.customerName}{u.organizationName ? ` (${u.organizationName})` : ''} · {u.customerPhone}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-teal-700 tabular-nums dark:text-teal-400">{formatMoney(u.estimatedTotal)}</span>
            </div>
            <p className="text-xs text-slate-700 tabular-nums dark:text-zinc-300">
              {u.productName} ({u.color}) · {tr('SL', 'Qty')} {u.totalQty} {tr('áo', 'pcs')}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `uniform:${u.id}:approve`}
                onClick={() => void handleDecide('uniform', u.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> {tr('Nhận chốt đơn', 'Accept Lead')}
              </button>
              <button
                type="button"
                disabled={busyKey === `uniform:${u.id}:reject`}
                onClick={() => void handleDecide('uniform', u.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
              >
                <X className="h-3.5 w-3.5" /> {tr('Bỏ qua', 'Dismiss')}
              </button>
            </div>
          </div>
        ))}
      </div>

      {show('stock') && (bundle?.recentStockAlerts || []).filter((a) => a.status !== 'pending').length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            {tr('Lịch sử xử lý cảnh báo kho / hủy đơn gần đây', 'Recent Stock / Cancel Alert History')}
          </h3>
          <div className="mt-2.5 divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {(bundle?.recentStockAlerts || [])
              .filter((a) => a.status !== 'pending')
              .slice(0, 10)
              .map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-zinc-100">{a.targetLabel}</span>
                    <span className="ml-2 text-slate-500 dark:text-zinc-400">{a.summary}</span>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      a.status === 'reverted'
                        ? 'bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                    }`}
                  >
                    {a.status === 'reverted' ? tr('Đã hoàn tác', 'Reverted') : tr('Đã xác nhận hợp lệ', 'Confirmed Valid')}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
