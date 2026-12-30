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
        notify(err.error || 'Không tải được danh sách chờ duyệt.', 'error');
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
      notify('Lỗi kết nối khi tải trung tâm phê duyệt.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify, props.onPendingCountChange]);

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
        notify(data.error || 'Không thể xử lý yêu cầu.', 'error');
      } else {
        notify(data.message || 'Đã cập nhật trạng thái duyệt & đồng bộ Telegram.', 'success');
      }
      await loadPending();
    } catch {
      notify('Lỗi mạng khi phê duyệt.', 'error');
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
        notify(data.description || 'Đã kích hoạt Webhook Telegram 1 chạm thành công!', 'success');
      } else {
        notify(data.error || 'Không thể kích hoạt Webhook Telegram.', 'error');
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
    { key: 'all', label: 'Tất cả chờ duyệt', count: counts.total },
    { key: 'stock', label: 'Cảnh báo kho/hủy đơn', count: counts.stockAlerts, urgent: counts.stockAlerts > 0 },
    { key: 'order', label: 'Đơn hàng mới', count: counts.orders },
    { key: 'return', label: 'Đổi size / Trả hàng', count: counts.returns },
    { key: 'ot', label: 'Tăng ca OT', count: counts.ot },
    { key: 'leave', label: 'Nghỉ phép / Đổi ca', count: counts.leaves },
    { key: 'kpi', label: 'KPI ca trực', count: counts.kpis },
    { key: 'advance', label: 'Tạm ứng lương', count: counts.advances },
    { key: 'payout', label: 'Rút hoa hồng KOL', count: counts.payouts },
    { key: 'review', label: 'Đánh giá SP', count: counts.reviews },
    { key: 'uniform', label: 'Đồng phục / Sỉ', count: counts.uniforms },
  ];

  const show = (k: Exclude<ApprovalFilterKey, 'all'>) => filter === 'all' || filter === k;

  return (
    <div className="space-y-5" data-testid="approval-center-tab">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1D4ED8]" />
            <h2 className="min-w-0 flex-1 font-display text-lg font-bold text-slate-900 break-words">
              Trung tâm Phê duyệt 1 chạm ({counts.total})
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 break-words">
            Đồng bộ 2 chiều với Telegram Bot — duyệt ở đây tự động gỡ nút trên Telegram và ngược lại.
          </p>
          {telegramStatus && (
            <p className="mt-1.5 text-[11px] font-medium text-slate-600">
              Telegram Bot:{' '}
              <span className={telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                {telegramStatus.botTokenConfigured && telegramStatus.chatIdConfigured
                  ? 'Đã kết nối Token & Chat ID'
                  : 'Cần cấu hình TELEGRAM_BOT_TOKEN & TELEGRAM_CHAT_ID trên máy chủ'}
              </span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={webhookBusy}
            onClick={() => void handleRegisterWebhook()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {webhookBusy ? 'Đang kích hoạt...' : 'Kích hoạt Webhook Telegram'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadPending()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </div>

      {/* Category Filter Chips */}
      <div className="flex flex-wrap gap-1.5">
        {filterChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            onClick={() => setFilter(chip.key)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
              filter === chip.key
                ? 'border-[#141413] bg-[#141413] text-[#D9FF00]'
                : chip.urgent
                  ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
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
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {chip.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading && !bundle ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Đang tải toàn bộ 9 hàng đợi chờ duyệt...
        </div>
      ) : counts.total === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-8 text-center">
          <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" />
          <p className="mt-2 text-sm font-bold text-emerald-950">Không còn mục nào chờ duyệt</p>
          <p className="mt-0.5 text-xs text-emerald-800">
            Mọi nghiệp vụ OT, đơn hàng, đổi trả, KPI, tạm ứng, hoa hồng KOL, review và cảnh báo kho đều đã được xử lý.
          </p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* (9b) Staff Manual Stock Edit / Paid Order Cancel Alerts */}
        {show('stock') && (bundle?.stockAlerts || []).map((a) => (
          <div key={a.id} className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
                <div>
                  <p className="text-xs font-bold text-red-900">
                    {a.actionType === 'paid_order_cancel' ? 'Staff hủy đơn đã thu tiền' : 'Staff chỉnh tồn kho tay'}
                  </p>
                  <p className="text-[11px] text-slate-600">{a.actorName} ({a.actorEmail})</p>
                </div>
              </div>
              <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">CẢNH BÁO</span>
            </div>
            <div className="rounded-lg border border-red-100 bg-white p-2.5 text-xs text-slate-800 space-y-1">
              <p className="font-semibold">{a.targetLabel}</p>
              <p>{a.summary}</p>
              {a.reason && <p className="text-slate-500">Lý do: {a.reason}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `stock:${a.id}:approve`}
                onClick={() => void handleDecide('stock', a.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Xác nhận hợp lệ
              </button>
              <button
                type="button"
                disabled={busyKey === `stock:${a.id}:reject`}
                onClick={() => void handleDecide('stock', a.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Hoàn tác
              </button>
            </div>
          </div>
        ))}

        {/* (2) New Orders */}
        {show('order') && (bundle?.orders || []).map((o) => (
          <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-blue-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">Đơn mới: {o.orderCode}</p>
                  <p className="text-[11px] text-slate-500">{o.customerName} · {o.customerPhone}</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">{formatMoney(o.total)}</span>
            </div>
            <p className="text-xs text-slate-600">
              {o.paymentMethod.toUpperCase()} · {o.paymentStatus === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'} · {o.items?.length || 0} SP
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `order:${o.id}:approve`}
                onClick={() => void handleDecide('order', o.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Xác nhận đơn
              </button>
              <button
                type="button"
                disabled={busyKey === `order:${o.id}:reject`}
                onClick={() => void handleDecide('order', o.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Không xác nhận
              </button>
            </div>
          </div>
        ))}

        {/* (3) Return / Exchange */}
        {show('return') && (bundle?.returns || []).map((r) => (
          <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-amber-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {r.type === 'exchange' ? `Đổi size${r.requestedSize ? ` → ${r.requestedSize}` : ''}` : 'Trả hàng / Hoàn tiền'} · {r.orderCode}
                  </p>
                  <p className="text-[11px] text-slate-500">{r.customerName} · {r.customerPhone}</p>
                </div>
              </div>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">RMA</span>
            </div>
            <p className="text-xs text-slate-700">{r.reason}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `return:${r.id}:approve`}
                onClick={() => void handleDecide('return', r.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Duyệt đổi/trả
              </button>
              <button
                type="button"
                disabled={busyKey === `return:${r.id}:reject`}
                onClick={() => void handleDecide('return', r.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Từ chối
              </button>
            </div>
          </div>
        ))}

        {/* (1) OT Requests */}
        {show('ot') && (bundle?.otRequests || []).map((ot) => (
          <div key={ot.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-indigo-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">Tăng ca OT · {ot.employeeName}</p>
                  <p className="text-[11px] text-slate-500">{ot.date} · {ot.startTime}–{ot.endTime} ({ot.hours}h)</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">+{formatMoney(ot.estimatedPay)}</span>
            </div>
            <p className="text-xs text-slate-700">{ot.workDescription}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `ot:${ot.id}:approve`}
                onClick={() => void handleDecide('ot', ot.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Duyệt OT
              </button>
              <button
                type="button"
                disabled={busyKey === `ot:${ot.id}:reject`}
                onClick={() => void handleDecide('ot', ot.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Không duyệt
              </button>
            </div>
          </div>
        ))}

        {/* (4) Leave / Shift Swap */}
        {show('leave') && (bundle?.leaves || []).map((lv) => (
          <div key={lv.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-sky-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    {lv.type === 'swap' ? 'Xin đổi ca' : 'Xin nghỉ phép'} · {lv.requesterName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {lv.date} · Ca {lv.shift}{lv.targetEmployeeName ? ` → Đổi với ${lv.targetEmployeeName}` : ''}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-700">{lv.reason}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `leave:${lv.id}:approve`}
                onClick={() => void handleDecide('leave', lv.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Duyệt nghỉ/đổi ca
              </button>
              <button
                type="button"
                disabled={busyKey === `leave:${lv.id}:reject`}
                onClick={() => void handleDecide('leave', lv.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Không duyệt
              </button>
            </div>
          </div>
        ))}

        {/* (5a) Shift KPIs */}
        {show('kpi') && (bundle?.shiftKpis || []).map((k) => (
          <div key={k.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-emerald-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">KPI ca trực · {k.staffName}</p>
                  <p className="text-[11px] text-slate-500">{k.date} · Ca {k.shift === 'morning' ? 'Sáng' : k.shift === 'afternoon' ? 'Chiều' : 'Tối'}</p>
                </div>
              </div>
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">Chờ duyệt</span>
            </div>
            <p className="text-xs text-slate-700">
              {k.ordersHandled} đơn · Doanh thu {formatMoney(k.revenueClosed)} · {k.chatsAnswered} chat
              {k.note ? ` · ${k.note}` : ''}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:approve`}
                onClick={() => void handleDecide('kpi', k.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Duyệt KPI
              </button>
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:reject`}
                onClick={() => void handleDecide('kpi', k.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Không duyệt
              </button>
            </div>
          </div>
        ))}

        {/* (5b) Role KPIs */}
        {show('kpi') && (bundle?.roleKpis || []).map((k) => (
          <div key={k.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-blue-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">KPI vai trò · {k.employeeName}</p>
                  <p className="text-[11px] text-slate-500">Tháng {k.month} · Điểm {k.score}/100 (Hạng {k.grade})</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-emerald-700">+{formatMoney(k.bonusAmount)}</span>
            </div>
            {k.note && <p className="text-xs text-slate-600">{k.note}</p>}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:approve`}
                onClick={() => void handleDecide('kpi', k.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Duyệt KPI
              </button>
              <button
                type="button"
                disabled={busyKey === `kpi:${k.id}:reject`}
                onClick={() => void handleDecide('kpi', k.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Không duyệt
              </button>
            </div>
          </div>
        ))}

        {/* (6) Salary Advances */}
        {show('advance') && (bundle?.advances || []).map((a) => (
          <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-rose-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">Tạm ứng lương · {a.employeeName}</p>
                  <p className="text-[11px] text-slate-500">Kỳ lương {a.month}</p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-rose-700 tabular-nums">{formatMoney(a.amount)}</span>
            </div>
            <p className="text-xs text-slate-700">{a.reason}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `advance:${a.id}:approve`}
                onClick={() => void handleDecide('advance', a.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Duyệt ứng
              </button>
              <button
                type="button"
                disabled={busyKey === `advance:${a.id}:reject`}
                onClick={() => void handleDecide('advance', a.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Từ chối
              </button>
            </div>
          </div>
        ))}

        {/* (7) KOL / CTV Payouts */}
        {show('payout') && (bundle?.payouts || []).map((p) => {
          const qrUrl = buildClientVietQrUrl(p.bankInfo, p.amount, p.affiliateCode);
          return (
            <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-purple-600" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">Rút hoa hồng KOL · {p.displayName}</p>
                    <p className="text-[11px] font-mono text-slate-500">Mã: {p.affiliateCode}</p>
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-purple-700 tabular-nums">{formatMoney(p.amount)}</span>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs text-slate-700 space-y-1">
                <p>Ngân hàng / STK: <span className="font-semibold text-slate-900">{p.bankInfo}</span></p>
                {qrUrl && (
                  <a
                    href={qrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Mở mã VietQR chuyển nhanh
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
                  <Check className="h-3.5 w-3.5" /> Đã chuyển khoản
                </button>
                <button
                  type="button"
                  disabled={busyKey === `payout:${p.id}:reject`}
                  onClick={() => void handleDecide('payout', p.id, 'reject')}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" /> Từ chối
                </button>
              </div>
            </div>
          );
        })}

        {/* (8) Product Reviews */}
        {show('review') && (bundle?.reviews || []).map((r) => {
          const isUrgent = (r.rating || 5) <= 2;
          return (
            <div
              key={r.id}
              className={`rounded-xl border p-4 space-y-3 ${
                isUrgent ? 'border-red-300 bg-red-50/40' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  {isUrgent ? (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                  ) : (
                    <Star className="h-4 w-4 shrink-0 text-amber-500" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-slate-900">{r.productName || r.productId}</p>
                    <p className="text-[11px] text-slate-500">{r.userName} · Size {r.sizePurchased}</p>
                  </div>
                </div>
                <span
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                    isUrgent ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {r.rating}/5 ★{isUrgent ? ' · ƯU TIÊN' : ''}
                </span>
              </div>
              <p className="text-xs text-slate-700">&ldquo;{r.comment}&rdquo;</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyKey === `review:${r.id}:approve`}
                  onClick={() => void handleDecide('review', r.id, 'approve')}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" /> Hiện lên web
                </button>
                <button
                  type="button"
                  disabled={busyKey === `review:${r.id}:reject`}
                  onClick={() => void handleDecide('review', r.id, 'reject')}
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <EyeOff className="h-3.5 w-3.5" /> Ẩn review
                </button>
              </div>
            </div>
          );
        })}

        {/* (9a) Uniform / Wholesale Requests */}
        {show('uniform') && (bundle?.uniforms || []).map((u) => (
          <div key={u.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shirt className="h-4 w-4 text-teal-600" />
                <div>
                  <p className="text-xs font-bold text-slate-900">Đồng phục / Sỉ · {u.requestCode}</p>
                  <p className="text-[11px] text-slate-500">
                    {u.customerName}{u.organizationName ? ` (${u.organizationName})` : ''} · {u.customerPhone}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xs font-bold text-teal-700 tabular-nums">{formatMoney(u.estimatedTotal)}</span>
            </div>
            <p className="text-xs text-slate-700">
              {u.productName} ({u.color}) · SL {u.totalQty} áo
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={busyKey === `uniform:${u.id}:approve`}
                onClick={() => void handleDecide('uniform', u.id, 'approve')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" /> Nhận chốt đơn
              </button>
              <button
                type="button"
                disabled={busyKey === `uniform:${u.id}:reject`}
                onClick={() => void handleDecide('uniform', u.id, 'reject')}
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" /> Bỏ qua
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Recent Audit Actions History */}
      {show('stock') && (bundle?.recentStockAlerts || []).filter((a) => a.status !== 'pending').length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Lịch sử xử lý cảnh báo kho / hủy đơn gần đây
          </h3>
          <div className="mt-2.5 divide-y divide-slate-100 text-xs">
            {(bundle?.recentStockAlerts || [])
              .filter((a) => a.status !== 'pending')
              .slice(0, 10)
              .map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <span className="font-semibold text-slate-900">{a.targetLabel}</span>
                    <span className="ml-2 text-slate-500">{a.summary}</span>
                  </div>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      a.status === 'reverted'
                        ? 'bg-red-100 text-red-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {a.status === 'reverted' ? 'Đã hoàn tác' : 'Đã xác nhận hợp lệ'}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
