import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Plus,
  CheckCircle2,
  TrendingUp,
  MessageSquare,
  Package,
  Clock,
  Check,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import type { ShiftKpiRecord } from '../utils/features';
import { formatVND } from '../utils/commerce';
import { useCountUp } from '../hooks/useCountUp';

interface AdminKpiTabProps {
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  isManagerOrOwner?: boolean;
}

export function AdminKpiTab({ notify, isManagerOrOwner = false }: AdminKpiTabProps) {
  const { getAdminAuthHeaders, user, adminRoleTitle, isBootstrapAdmin } = useApp();
  const { tr } = useI18n();
  const canApprove =
    isManagerOrOwner || isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager';

  const [kpis, setKpis] = useState<ShiftKpiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const [staffName, setStaffName] = useState(() => user?.displayName || '');
  const [shift, setShift] = useState<'morning' | 'afternoon' | 'evening'>('morning');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ordersHandled, setOrdersHandled] = useState('0');
  const [revenueClosed, setRevenueClosed] = useState('0');
  const [chatsAnswered, setChatsAnswered] = useState('0');
  const [notes, setNotes] = useState('');

  const fetchKpis = useCallback(async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/admin', { headers });
      if (resp.ok) {
        const data = await resp.json();
        setKpis(Array.isArray(data.shiftKpis) ? data.shiftKpis : []);
      }
    } catch {
      notify(tr('Không thể tải dữ liệu KPI ca trực.', 'Could not load shift KPI data.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify, tr]);

  useEffect(() => {
    void fetchKpis();
  }, [fetchKpis]);

  const handleSaveKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim()) {
      notify(tr('Vui lòng nhập tên nhân viên ca trực.', 'Please enter the staff member name.'), 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/shift-kpis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          staffName: staffName.trim(),
          staffEmail: user?.email || '',
          shift,
          date,
          ordersHandled: Math.max(0, Number(ordersHandled) || 0),
          revenueClosed: Math.max(0, Number(revenueClosed) || 0),
          chatsAnswered: Math.max(0, Number(chatsAnswered) || 0),
          note: notes.trim(),
        }),
      });
      if (resp.ok) {
        const data = (await resp.json().catch(() => ({}))) as { item?: ShiftKpiRecord };
        const isPending = data.item?.status === 'pending';
        notify(
          isPending
            ? tr(
                `Đã gửi báo cáo KPI ca trực của ${staffName} (Chờ Chủ shop/Quản lý duyệt).`,
                `Submitted shift KPI report for ${staffName} (pending approval).`,
              )
            : tr(
                `Đã lưu KPI ca trực cho nhân viên ${staffName}.`,
                `Saved shift KPI for ${staffName}.`,
              ),
          'success',
        );
        setOrdersHandled('0');
        setRevenueClosed('0');
        setChatsAnswered('0');
        setNotes('');
        await fetchKpis();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || tr('Không thể lưu KPI.', 'Could not save KPI.'), 'error');
      }
    } catch {
      notify(tr('Lỗi kết nối khi lưu KPI.', 'Connection error while saving KPI.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDecideKpi = async (id: string, decision: 'approved' | 'rejected') => {
    setDecidingId(id);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/shift-kpis/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ decision }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.error || tr('Không thể cập nhật trạng thái KPI.', 'Could not update KPI status.'), 'error');
        return;
      }
      notify(
        decision === 'approved'
          ? tr('Đã duyệt KPI ca trực & ghi nhận vào chỉ số chính thức.', 'Shift KPI approved and counted in official metrics.')
          : tr('Đã từ chối báo cáo KPI ca trực.', 'Shift KPI report rejected.'),
        decision === 'approved' ? 'success' : 'info',
      );
      await fetchKpis();
    } finally {
      setDecidingId(null);
    }
  };

  // Only approved (or legacy records without status) count toward official KPI totals
  const approvedKpis = kpis.filter((k) => k.status === 'approved' || k.status === undefined);
  const pendingCount = kpis.filter((k) => k.status === 'pending').length;

  const totalOrders = approvedKpis.reduce((s, k) => s + (k.ordersHandled || 0), 0);
  const totalRevenue = approvedKpis.reduce((s, k) => s + (k.revenueClosed || 0), 0);
  const totalChats = approvedKpis.reduce((s, k) => s + (k.chatsAnswered || 0), 0);

  const animShiftsCount = useCountUp(approvedKpis.length);
  const animTotalOrders = useCountUp(totalOrders);
  const animTotalRevenue = useCountUp(totalRevenue);
  const animTotalChats = useCountUp(totalChats);

  const getShiftBadge = (s: 'morning' | 'afternoon' | 'evening') => {
    if (s === 'morning') return { label: tr('Ca sáng (08h - 14h)', 'Morning (08:00 - 14:00)'), color: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' };
    if (s === 'afternoon') return { label: tr('Ca chiều (14h - 20h)', 'Afternoon (14:00 - 20:00)'), color: 'bg-blue-50 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300' };
    return { label: tr('Ca tối / Online (20h - 23h)', 'Evening / Online (20:00 - 23:00)'), color: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-300' };
  };

  const renderStatusBadge = (status?: ShiftKpiRecord['status']) => {
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-700 whitespace-nowrap dark:text-amber-300">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
          {tr('Chờ duyệt', 'Pending')}
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-600 whitespace-nowrap dark:text-rose-300">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" aria-hidden="true" />
          {tr('Không duyệt', 'Rejected')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-700 whitespace-nowrap dark:text-emerald-300">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
        {tr('Đã duyệt', 'Approved')}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 sm:text-xl flex items-center gap-2 dark:text-zinc-100">
            <Users className="h-5 w-5 text-[#1D4ED8] dark:text-blue-400" />
            {tr('Báo cáo KPI Ca trực Nhân viên', 'Staff Shift KPI Reports')}
          </h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-zinc-400">
            {tr(
              'Báo cáo gửi lên sẽ ở trạng thái Chờ duyệt và chỉ cộng vào KPI/hoa hồng chính thức sau khi Chủ shop/Quản lý phê duyệt.',
              'Submitted reports stay Pending and only count toward official KPI and commissions once approved by an Owner or Manager.',
            )}
          </p>
        </div>
        {pendingCount > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 tabular-nums dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            {tr(`${pendingCount} báo cáo KPI đang chờ duyệt`, `${pendingCount} KPI reports pending approval`)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{tr('Ca đã duyệt chính thức', 'Approved Shifts')}</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 sm:text-2xl tabular-nums dark:text-zinc-100">{animShiftsCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{tr('Tổng đơn chốt (Đã duyệt)', 'Closed Orders (Approved)')}</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 sm:text-2xl tabular-nums dark:text-zinc-100">
            {animTotalOrders} {tr('đơn', 'orders')}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{tr('Doanh thu ca (Đã duyệt)', 'Shift Revenue (Approved)')}</p>
          <p className="mt-1 font-mono text-lg font-bold text-[#1D4ED8] sm:text-2xl tabular-nums dark:text-blue-400">{formatVND(animTotalRevenue)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{tr('Lượt chat CSKH (Đã duyệt)', 'Support Chats (Approved)')}</p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-700 sm:text-2xl tabular-nums dark:text-emerald-400">
            {animTotalChats} {tr('lượt', 'chats')}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 dark:text-zinc-100 dark:border-zinc-800">
          <Plus className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
          {tr('Gửi báo cáo KPI ca trực mới', 'Submit New Shift KPI Report')}
        </h3>

        <form onSubmit={handleSaveKpi} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
              {tr('Họ tên nhân viên *', 'Staff Name *')}
            </label>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder={tr('Ví dụ: Nguyễn Thị Mai', 'e.g. Alex Nguyen')}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
              {tr('Ca làm việc', 'Shift')}
            </label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value as 'morning' | 'afternoon' | 'evening')}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
            >
              <option value="morning">{tr('Ca sáng (08:00 - 14:00)', 'Morning (08:00 - 14:00)')}</option>
              <option value="afternoon">{tr('Ca chiều (14:00 - 20:00)', 'Afternoon (14:00 - 20:00)')}</option>
              <option value="evening">{tr('Ca tối / Online (20:00 - 23:00)', 'Evening / Online (20:00 - 23:00)')}</option>
            </select>
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
              {tr('Ngày trực', 'Shift Date')}
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1 dark:text-zinc-300">
              <Package className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              {tr('1. Số đơn chốt thành công', '1. Closed Orders')}
            </label>
            <input
              type="number"
              min={0}
              value={ordersHandled}
              onChange={(e) => setOrdersHandled(e.target.value)}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 tabular-nums focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1 dark:text-zinc-300">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {tr('2. Doanh thu chốt ca (₫)', '2. Shift Revenue (₫)')}
            </label>
            <input
              type="number"
              min={0}
              step={10000}
              value={revenueClosed}
              onChange={(e) => setRevenueClosed(e.target.value)}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 tabular-nums focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1 dark:text-zinc-300">
              <MessageSquare className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              {tr('3. Số lượt chat CSKH đã xử lý', '3. Support Chats Handled')}
            </label>
            <input
              type="number"
              min={0}
              value={chatsAnswered}
              onChange={(e) => setChatsAnswered(e.target.value)}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 tabular-nums focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="min-w-0 sm:col-span-12">
            <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
              {tr('Ghi chú ca trực', 'Shift Notes')}
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tr('Ví dụ: Chốt đơn tốt, hỗ trợ khách đổi size chu đáo...', 'e.g. Strong conversion, assisted customers with size exchanges...')}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>

          <div className="sm:col-span-12 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1E40AF] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving ? tr('Đang gửi...', 'Submitting...') : tr('Gửi báo cáo KPI chờ duyệt', 'Submit KPI for Approval')}
            </button>
          </div>
        </form>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="border-b border-slate-100 px-5 py-3.5 bg-slate-50 flex items-center justify-between dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
            {tr('Lịch sử báo cáo KPI ca trực', 'Shift KPI Report History')}
          </span>
          <span className="text-xs text-slate-500 tabular-nums dark:text-zinc-400">
            {loading ? tr('Đang tải...', 'Loading...') : tr(`Tổng: ${kpis.length} ca`, `Total: ${kpis.length} shifts`)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
              <tr>
                <th className="px-4 py-3 font-semibold">{tr('Nhân viên', 'Staff')}</th>
                <th className="px-4 py-3 font-semibold">{tr('Ca & Ngày trực', 'Shift & Date')}</th>
                <th className="px-4 py-3 font-semibold text-right">{tr('Đơn chốt', 'Orders')}</th>
                <th className="px-4 py-3 font-semibold text-right">{tr('Doanh thu ca', 'Revenue')}</th>
                <th className="px-4 py-3 font-semibold text-right">{tr('Chat CSKH', 'Chats')}</th>
                <th className="px-4 py-3 font-semibold">{tr('Trạng thái', 'Status')}</th>
                <th className="px-4 py-3 font-semibold">{tr('Ghi chú', 'Notes')}</th>
                {canApprove && <th className="px-4 py-3 font-semibold text-right">{tr('Duyệt', 'Review')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              {kpis.length === 0 ? (
                <tr>
                  <td colSpan={canApprove ? 8 : 7} className="py-8 text-center text-slate-400 dark:text-zinc-500">
                    {tr('Chưa có báo cáo KPI ca trực nào.', 'No shift KPI reports yet.')}
                  </td>
                </tr>
              ) : (
                kpis.map((k) => {
                  const b = getShiftBadge(k.shift);
                  const isPending = k.status === 'pending';
                  return (
                    <tr key={k.id} className={`hover:bg-slate-50/50 dark:hover:bg-zinc-800/50 ${isPending ? 'bg-amber-50/30 dark:bg-amber-500/10' : ''}`}>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-zinc-100">{k.staffName}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${b.color}`}>
                          {b.label}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums dark:text-zinc-500">
                          {k.date || tr('Hôm nay', 'Today')}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-800 tabular-nums dark:text-zinc-100">
                        {k.ordersHandled}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                        {formatVND(k.revenueClosed)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-700 tabular-nums dark:text-zinc-200">
                        {k.chatsAnswered}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderStatusBadge(k.status)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate dark:text-zinc-400" title={k.note || ''}>
                        {k.note || '—'}
                      </td>
                      {canApprove && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {isPending ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={decidingId === k.id}
                                onClick={() => void handleDecideKpi(k.id, 'approved')}
                                className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" />
                                {tr('Duyệt', 'Approve')}
                              </button>
                              <button
                                type="button"
                                disabled={decidingId === k.id}
                                onClick={() => void handleDecideKpi(k.id, 'rejected')}
                                className="inline-flex h-7 items-center rounded-md border border-rose-200 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/15"
                              >
                                {tr('Từ chối', 'Reject')}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 dark:text-zinc-500">
                              {k.approvedBy ? k.approvedBy.split('@')[0] : tr('Đã chốt', 'Finalized')}
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
