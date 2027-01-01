import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Mail,
  MessageCircle,
  RefreshCw,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatVND } from '../utils/commerce';
import {
  GROUP_ORDER_STATUS_LABELS,
  buildGroupOrderCsv,
  computeGroupOrderSummary,
  computePerProductNetProfit,
  computePostPurchaseFollowUps,
  type GroupOrderRoom,
  type GroupOrderStatus,
} from '../utils/operationsPro';
import { computeUnifiedSlowStock } from '../utils/slowStock';

interface AdminNetProfitAndDeadStockProps {
  onJumpToProducts?: () => void;
}

export function AdminNetProfitAndDeadStockPanel({
  onJumpToProducts,
}: AdminNetProfitAndDeadStockProps) {
  const { tr } = useI18n();
  const { adminProducts, adminOrders, adminExpenses } = useApp();

  const profitRows = useMemo(
    () => computePerProductNetProfit(adminProducts, adminOrders, adminExpenses, 10),
    [adminProducts, adminOrders, adminExpenses],
  );

  const slowReport = useMemo(
    () => computeUnifiedSlowStock(adminProducts, adminOrders, { windowDays: 30 }),
    [adminProducts, adminOrders],
  );

  const deadStockItems = slowReport.slowItems;
  const totalTiedCapital = slowReport.slowStockCapital;

  return (
    <div className="space-y-4">
      {/* Per-Product True Net Profit Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:p-5">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 dark:border-zinc-800 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {tr('Lợi nhuận ròng thực tế theo từng sản phẩm', 'True Net Profit by Product')}
              </span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 break-words dark:text-zinc-400">
              {tr(
                'Đã trừ phân bổ voucher/combo, giá vốn (COGS), chi phí vận hành và hoa hồng CTV/KOL dự tính (10%).',
                'Net of allocated discounts, COGS, operating expenses, and estimated KOL commission (10%).',
              )}
            </p>
          </div>
          <span className="self-start rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700 tabular-nums dark:bg-zinc-800 dark:text-zinc-200 sm:shrink-0">
            {profitRows.length} {tr('mã phát sinh đơn', 'SKUs sold')}
          </span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                <th className="px-3 py-2">{tr('Sản phẩm', 'Product')}</th>
                <th className="px-2 py-2 text-center">{tr('Bán', 'Sold')}</th>
                <th className="px-2 py-2 text-right">{tr('Doanh thu gộp', 'Gross Rev.')}</th>
                <th className="px-2 py-2 text-right">{tr('Giảm giá', 'Discounts')}</th>
                <th className="px-2 py-2 text-right">{tr('Giá vốn', 'COGS')}</th>
                <th className="px-2 py-2 text-right">{tr('CP + HH', 'OpEx + Comm.')}</th>
                <th className="px-2 py-2 text-right">{tr('Lãi ròng', 'Net Profit')}</th>
                <th className="px-3 py-2 text-center">{tr('Biên', 'Margin')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              {profitRows.slice(0, 15).map((row) => (
                <tr key={row.productId} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/60">
                  <td className="px-3 py-2">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100">{row.productName}</p>
                    <p className="font-mono text-[10px] text-slate-500 dark:text-zinc-400">{row.sku}</p>
                  </td>
                  <td className="px-2 py-2 text-center font-mono font-bold text-slate-800 tabular-nums dark:text-zinc-200">
                    {row.unitsSold}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-zinc-300">
                    {formatVND(row.grossRevenue)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    -{formatVND(row.allocatedDiscount)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-zinc-300">
                    -{formatVND(row.cogs)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600 dark:text-zinc-400">
                    -{formatVND(row.allocatedExpenses + row.estimatedCommission)}
                  </td>
                  <td
                    className={`px-2 py-2 text-right font-mono font-extrabold tabular-nums ${
                      row.netProfit < 0 ? 'text-red-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {formatVND(row.netProfit)}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                        row.status === 'loss'
                          ? 'bg-red-100 text-red-800 dark:bg-rose-500/20 dark:text-rose-300'
                          : row.status === 'thin'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                      }`}
                    >
                      {row.netMarginPct}%
                    </span>
                  </td>
                </tr>
              ))}
              {profitRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500 dark:text-zinc-400">
                    {tr(
                      'Chưa có đơn hàng đủ dữ liệu để tính lợi nhuận ròng theo sản phẩm.',
                      'Not enough order data yet to compute per-product net profit.',
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dead Stock Clearance Flags */}
      <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5 dark:border-amber-500/30 dark:bg-amber-950/25">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {tr('Cảnh báo hàng tồn chậm cần xả kho (≥30 ngày)', 'Slow-Moving Stock Alerts (≥30 days)')}
              </span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-600 break-words dark:text-zinc-300">
              {tr('Tổng vốn đang đọng:', 'Capital tied up:')}{' '}
              <strong className="font-mono text-amber-900 tabular-nums dark:text-amber-300">{formatVND(totalTiedCapital)}</strong> (
              {tr(
                `${deadStockItems.length} mã tồn ≥5 áo chưa bán ra`,
                `${deadStockItems.length} SKUs with ≥5 units unsold`,
              )}
              )
            </p>
          </div>
          {onJumpToProducts && deadStockItems.length > 0 && (
            <button
              type="button"
              onClick={onJumpToProducts}
              className="h-8 rounded-lg bg-[#141413] px-3 text-[11px] font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-blue-500 dark:hover:text-white"
            >
              {tr('Mở Kho để gắn giảm giá', 'Open Inventory to Discount')}
            </button>
          )}
        </div>

        {deadStockItems.length > 0 ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {deadStockItems.slice(0, 6).map((item) => (
              <div
                key={item.productId}
                className="flex flex-col justify-between rounded-xl border border-amber-200/80 bg-white p-3 text-xs dark:border-amber-500/30 dark:bg-zinc-950/60 dark:text-zinc-100"
              >
                <div>
                  <p className="font-mono text-[10px] font-bold text-slate-500 dark:text-zinc-400">{item.sku}</p>
                  <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">{item.name}</p>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-zinc-800">
                  <span className="text-[11px] text-slate-600 dark:text-zinc-300">
                    {tr('Tồn', 'Stock')} <strong className="font-mono tabular-nums">{item.stock}</strong> ·{' '}
                    <span className="font-mono tabular-nums">{item.daysWithoutSale}{tr('n', 'd')}</span>
                  </span>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                    {tr('Gợi ý', 'Suggest')} -{item.suggestedDiscountPct}%
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums dark:text-zinc-400">
                  {tr('Vốn đọng:', 'Tied capital:')} {formatVND(item.capitalTied)}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
            {tr(
              'Tuyệt vời — chưa có mẫu nào tồn ≥5 áo bị chững bán quá 30 ngày.',
              'Great — no SKUs with ≥5 units have stalled for over 30 days.',
            )}
          </p>
        )}
      </section>
    </div>
  );
}

export function AdminFollowUpsAndGroupOrdersPanel() {
  const { language, tr } = useI18n();
  const { adminOrders, shopInfo, getAdminAuthHeaders, notify } = useApp();
  const [groupOrders, setGroupOrders] = useState<GroupOrderRoom[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState('');

  const groupStatusLabel = (status: GroupOrderStatus) => {
    if (language === 'en') {
      if (status === 'open') return 'Open';
      if (status === 'locked') return 'Locked';
      if (status === 'converted') return 'Converted';
      return 'Cancelled';
    }
    return GROUP_ORDER_STATUS_LABELS[status];
  };

  const followUps = useMemo(
    () => computePostPurchaseFollowUps(adminOrders, shopInfo.brandName, Date.now(), 3, 30),
    [adminOrders, shopInfo.brandName],
  );

  const loadGroupOrders = useCallback(async () => {
    setLoadingGroups(true);
    try {
      const resp = await fetch('/api/features/group-orders', {
        headers: await getAdminAuthHeaders(),
      });
      if (!resp.ok) return;
      const data = (await resp.json().catch(() => ({}))) as { groupOrders?: GroupOrderRoom[] };
      if (Array.isArray(data.groupOrders)) setGroupOrders(data.groupOrders);
    } catch {
      // ignore transient error
    } finally {
      setLoadingGroups(false);
    }
  }, [getAdminAuthHeaders]);

  useEffect(() => {
    void loadGroupOrders();
  }, [loadGroupOrders]);

  const handleGroupStatus = async (code: string, status: GroupOrderStatus) => {
    try {
      const resp = await fetch(`/api/features/group-orders/${encodeURIComponent(code)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(await getAdminAuthHeaders()),
        },
        body: JSON.stringify({ status }),
      });
      const data = (await resp.json().catch(() => ({}))) as { room?: GroupOrderRoom; error?: string };
      if (!resp.ok || !data.room) throw new Error(data.error || tr('Không cập nhật được trạng thái.', 'Could not update group status.'));
      setGroupOrders((prev) => prev.map((r) => (r.code === code ? data.room! : r)));
      notify(
        tr(
          `Đã cập nhật nhóm ${code} → ${GROUP_ORDER_STATUS_LABELS[status]}.`,
          `Updated group ${code} → ${groupStatusLabel(status)}.`,
        ),
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi cập nhật nhóm.', 'Group update failed.'), 'error');
    }
  };

  const handleExportGroupCsv = (room: GroupOrderRoom) => {
    const csv = buildGroupOrderCsv(room, shopInfo);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mua-chung-${room.code}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Post-Purchase +3 Day Follow-Up Queue */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between dark:border-zinc-800">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {tr('Chăm sóc sau giao hàng (+3 ngày)', 'Post-Delivery Follow-Up (+3 days)')}
              </span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 break-words dark:text-zinc-400">
              {tr(
                'Nhắc khách đánh giá nhận điểm thưởng và hỏi thăm phom áo để giữ khách quay lại.',
                'Invite buyers to leave a review for loyalty points and check fit satisfaction.',
              )}
            </p>
          </div>
          <span className="self-start rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-800 tabular-nums sm:shrink-0 dark:bg-emerald-500/15 dark:text-emerald-300">
            {followUps.length} {tr('đơn sẵn sàng', 'ready')}
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {followUps.slice(0, 12).map((item) => (
            <div
              key={item.orderId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900 dark:text-zinc-100">
                  <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{item.orderCode}</span> · {item.customerName}{' '}
                  <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                    ({item.daysSinceDelivered} {tr('ngày trước', 'days ago')})
                  </span>
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-zinc-400">{item.message}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(item.message).catch(() => {});
                    setCopiedOrderId(item.orderId);
                    notify(tr('Đã chép tin nhắn chăm sóc khách hàng!', 'Follow-up message copied!'), 'success');
                    window.setTimeout(() => setCopiedOrderId(''), 1800);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  {copiedOrderId === item.orderId ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {tr('Chép lời nhắn', 'Copy Message')}
                </button>
                {item.zaloHref && (
                  <a
                    href={item.zaloHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#0068FF] px-2.5 text-[11px] font-bold text-white hover:bg-[#0054CC]"
                  >
                    Zalo
                  </a>
                )}
                {item.mailtoHref && (
                  <a
                    href={item.mailtoHref}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#141413] px-2.5 text-[11px] font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-blue-500 dark:hover:text-white"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    Gmail
                  </a>
                )}
              </div>
            </div>
          ))}
          {followUps.length === 0 && (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-zinc-400">
              {tr(
                'Chưa có đơn hàng đã giao trong khoảng 3–30 ngày qua cần nhắn hỏi thăm.',
                'No delivered orders from 3–30 days ago need follow-up.',
              )}
            </p>
          )}
        </div>
      </section>

      {/* Group Orders Management List */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between dark:border-zinc-800">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">{tr('Danh sách phòng Mua chung chia size (Group Orders)', 'Group Order Rooms')}</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 break-words dark:text-zinc-400">
              {tr(
                'Theo dõi nhóm lớp / CLB gom size tự động, xuất CSV và chuyển trạng thái chốt đơn sỉ.',
                'Track team/club size-splitting rooms, export CSV, and manage bulk order status.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadGroupOrders()}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingGroups ? 'animate-spin' : ''}`} />
            {tr('Làm mới', 'Refresh')}
          </button>
        </div>

        <div className="mt-3 space-y-2.5">
          {groupOrders.map((room) => {
            const summary = computeGroupOrderSummary(room, shopInfo);
            return (
              <div
                key={room.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#D9FF00]">
                      {room.code}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-zinc-100">{room.organizationName}</span>
                    <span className="text-slate-500 dark:text-zinc-400">· {room.productName}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600 dark:text-zinc-300">
                    {tr('Trưởng nhóm:', 'Organizer:')} <strong>{room.organizerName}</strong> ({room.organizerPhone}) ·{' '}
                    <strong className="font-mono tabular-nums">{summary.totalQty} {tr('áo', 'pcs')}</strong> ·{' '}
                    <strong className="font-mono text-[#1D4ED8] tabular-nums dark:text-blue-400">{formatVND(summary.finalTotal)}</strong>
                    {summary.discountPct > 0 ? ` (-${summary.discountPct}%)` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={room.status}
                    onChange={(e) => void handleGroupStatus(room.code, e.target.value as GroupOrderStatus)}
                    className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100"
                    aria-label={tr(`Trạng thái nhóm ${room.code}`, `Group ${room.code} status`)}
                  >
                    <option value="open">{tr('Đang mở gom', 'Open')}</option>
                    <option value="locked">{tr('Đã chốt danh sách', 'Locked')}</option>
                    <option value="converted">{tr('Đã lên đơn sỉ', 'Converted')}</option>
                    <option value="cancelled">{tr('Đã hủy', 'Cancelled')}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleExportGroupCsv(room)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                </div>
              </div>
            );
          })}
          {groupOrders.length === 0 && (
            <p className="py-4 text-center text-xs text-slate-500 dark:text-zinc-400">
              {tr(
                'Chưa có phòng mua chung nào được tạo. Khách hàng có thể bấm “Mua chung chia size” trên trang sản phẩm.',
                'No group order rooms yet. Customers can start one from any product page.',
              )}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
