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
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span className="min-w-0 flex-1">Lợi nhuận ròng thực tế theo từng sản phẩm</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 break-words">
              Đã trừ phân bổ voucher/combo, giá vốn (COGS), chi phí vận hành và hoa hồng CTV/KOL dự tính (10%).
            </p>
          </div>
          <span className="self-start rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700 sm:shrink-0">
            {profitRows.length} mã phát sinh đơn
          </span>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                <th className="px-3 py-2">Sản phẩm</th>
                <th className="px-2 py-2 text-center">Bán</th>
                <th className="px-2 py-2 text-right">Doanh thu gộp</th>
                <th className="px-2 py-2 text-right">Giảm giá</th>
                <th className="px-2 py-2 text-right">Giá vốn</th>
                <th className="px-2 py-2 text-right">CP + HH</th>
                <th className="px-2 py-2 text-right">Lãi ròng</th>
                <th className="px-3 py-2 text-center">Biên</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profitRows.slice(0, 15).map((row) => (
                <tr key={row.productId} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2">
                    <p className="font-semibold text-slate-900">{row.productName}</p>
                    <p className="font-mono text-[10px] text-slate-500">{row.sku}</p>
                  </td>
                  <td className="px-2 py-2 text-center font-mono font-bold text-slate-800">
                    {row.unitsSold}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700">
                    {formatVND(row.grossRevenue)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-amber-700">
                    -{formatVND(row.allocatedDiscount)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700">
                    -{formatVND(row.cogs)}
                  </td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-600">
                    -{formatVND(row.allocatedExpenses + row.estimatedCommission)}
                  </td>
                  <td
                    className={`px-2 py-2 text-right font-mono font-extrabold tabular-nums ${
                      row.netProfit < 0 ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {formatVND(row.netProfit)}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        row.status === 'loss'
                          ? 'bg-red-100 text-red-800'
                          : row.status === 'thin'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {row.netMarginPct}%
                    </span>
                  </td>
                </tr>
              ))}
              {profitRows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-slate-500">
                    Chưa có đơn hàng đủ dữ liệu để tính lợi nhuận ròng theo sản phẩm.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Dead Stock Clearance Flags */}
      <section className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span className="min-w-0 flex-1">Cảnh báo hàng tồn chậm cần xả kho (&ge;30 ngày)</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-600 break-words">
              Tổng vốn đang đọng:{' '}
              <strong className="font-mono text-amber-900">{formatVND(totalTiedCapital)}</strong> (
              {deadStockItems.length} mã tồn &ge;5 áo chưa bán ra)
            </p>
          </div>
          {onJumpToProducts && deadStockItems.length > 0 && (
            <button
              type="button"
              onClick={onJumpToProducts}
              className="h-8 rounded-lg bg-[#141413] px-3 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
            >
              Mở Kho để gắn giảm giá
            </button>
          )}
        </div>

        {deadStockItems.length > 0 ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {deadStockItems.slice(0, 6).map((item) => (
              <div
                key={item.productId}
                className="flex flex-col justify-between rounded-xl border border-amber-200/80 bg-white p-3 text-xs"
              >
                <div>
                  <p className="font-mono text-[10px] font-bold text-slate-500">{item.sku}</p>
                  <p className="truncate font-semibold text-slate-900">{item.name}</p>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                  <span className="text-[11px] text-slate-600">
                    Tồn <strong className="font-mono">{item.stock}</strong> ·{' '}
                    <span className="font-mono">{item.daysWithoutSale}n</span>
                  </span>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-900">
                    Gợi ý -{item.suggestedDiscountPct}%
                  </span>
                </div>
                <p className="mt-1 font-mono text-[10px] text-slate-500">
                  Vốn đọng: {formatVND(item.capitalTied)}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-xs text-emerald-700">
            Tuyệt vời — chưa có mẫu nào tồn &ge;5 áo bị chững bán quá 30 ngày.
          </p>
        )}
      </section>
    </div>
  );
}

export function AdminFollowUpsAndGroupOrdersPanel() {
  const { adminOrders, shopInfo, getAdminAuthHeaders, notify } = useApp();
  const [groupOrders, setGroupOrders] = useState<GroupOrderRoom[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [copiedOrderId, setCopiedOrderId] = useState('');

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
      if (!resp.ok || !data.room) throw new Error(data.error || 'Không cập nhật được trạng thái.');
      setGroupOrders((prev) => prev.map((r) => (r.code === code ? data.room! : r)));
      notify(`Đã cập nhật nhóm ${code} → ${GROUP_ORDER_STATUS_LABELS[status]}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi cập nhật nhóm.', 'error');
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
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words">
              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span className="min-w-0 flex-1">Chăm sóc sau giao hàng (+3 ngày)</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 break-words">
              Nhắc khách đánh giá nhận điểm thưởng và hỏi thăm phom áo để giữ khách quay lại.
            </p>
          </div>
          <span className="self-start rounded-lg bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-800 sm:shrink-0">
            {followUps.length} đơn sẵn sàng
          </span>
        </div>

        <div className="mt-3 space-y-2">
          {followUps.slice(0, 12).map((item) => (
            <div
              key={item.orderId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">
                  <span className="font-mono text-[#1D4ED8]">{item.orderCode}</span> · {item.customerName}{' '}
                  <span className="font-mono text-[11px] text-slate-500">({item.daysSinceDelivered} ngày trước)</span>
                </p>
                <p className="mt-0.5 truncate text-[11px] text-slate-600">{item.message}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(item.message).catch(() => {});
                    setCopiedOrderId(item.orderId);
                    notify('Đã chép tin nhắn chăm sóc khách hàng!', 'success');
                    window.setTimeout(() => setCopiedOrderId(''), 1800);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900"
                >
                  {copiedOrderId === item.orderId ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  Chép lời nhắn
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
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#141413] px-2.5 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    Gmail
                  </a>
                )}
              </div>
            </div>
          ))}
          {followUps.length === 0 && (
            <p className="py-4 text-center text-xs text-slate-500">
              Chưa có đơn hàng đã giao trong khoảng 3–30 ngày qua cần nhắn hỏi thăm.
            </p>
          )}
        </div>
      </section>

      {/* Group Orders Management List */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h3 className="flex items-start gap-2 font-display text-sm font-bold text-slate-900 break-words">
              <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span className="min-w-0 flex-1">Danh sách phòng Mua chung chia size (Group Orders)</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500 break-words">
              Theo dõi nhóm lớp / CLB gom size tự động, xuất CSV và chuyển trạng thái chốt đơn sỉ.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadGroupOrders()}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-900"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingGroups ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>

        <div className="mt-3 space-y-2.5">
          {groupOrders.map((room) => {
            const summary = computeGroupOrderSummary(room, shopInfo);
            return (
              <div
                key={room.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#D9FF00]">
                      {room.code}
                    </span>
                    <span className="font-semibold text-slate-900">{room.organizationName}</span>
                    <span className="text-slate-500">· {room.productName}</span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Trưởng nhóm: <strong>{room.organizerName}</strong> ({room.organizerPhone}) ·{' '}
                    <strong className="font-mono">{summary.totalQty} áo</strong> ·{' '}
                    <strong className="font-mono text-[#1D4ED8]">{formatVND(summary.finalTotal)}</strong>
                    {summary.discountPct > 0 ? ` (-${summary.discountPct}%)` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={room.status}
                    onChange={(e) => void handleGroupStatus(room.code, e.target.value as GroupOrderStatus)}
                    className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold"
                    aria-label={`Trạng thái nhóm ${room.code}`}
                  >
                    <option value="open">Đang mở gom</option>
                    <option value="locked">Đã chốt danh sách</option>
                    <option value="converted">Đã lên đơn sỉ</option>
                    <option value="cancelled">Đã hủy</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleExportGroupCsv(room)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                </div>
              </div>
            );
          })}
          {groupOrders.length === 0 && (
            <p className="py-4 text-center text-xs text-slate-500">
              Chưa có phòng mua chung nào được tạo. Khách hàng có thể bấm &ldquo;Mua chung chia size&rdquo; trên trang sản phẩm.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
