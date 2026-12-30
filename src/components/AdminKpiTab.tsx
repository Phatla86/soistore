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
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { ShiftKpiRecord } from '../utils/features';
import { formatVND } from '../utils/commerce';

interface AdminKpiTabProps {
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  isManagerOrOwner?: boolean;
}

export function AdminKpiTab({ notify, isManagerOrOwner = false }: AdminKpiTabProps) {
  const { getAdminAuthHeaders, user, adminRoleTitle, isBootstrapAdmin } = useApp();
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
      notify('Không thể tải dữ liệu KPI ca trực.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify]);

  useEffect(() => {
    void fetchKpis();
  }, [fetchKpis]);

  const handleSaveKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffName.trim()) {
      notify('Vui lòng nhập tên nhân viên ca trực.', 'error');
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
            ? `Đã gửi báo cáo KPI ca trực của ${staffName} (Chờ Chủ shop/Quản lý duyệt).`
            : `Đã lưu KPI ca trực cho nhân viên ${staffName}.`,
          'success',
        );
        setOrdersHandled('0');
        setRevenueClosed('0');
        setChatsAnswered('0');
        setNotes('');
        await fetchKpis();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể lưu KPI.', 'error');
      }
    } catch {
      notify('Lỗi kết nối khi lưu KPI.', 'error');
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
        notify(data.error || 'Không thể cập nhật trạng thái KPI.', 'error');
        return;
      }
      notify(
        decision === 'approved'
          ? 'Đã duyệt KPI ca trực & ghi nhận vào chỉ số chính thức.'
          : 'Đã từ chối báo cáo KPI ca trực.',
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

  const getShiftBadge = (s: 'morning' | 'afternoon' | 'evening') => {
    if (s === 'morning') return { label: 'Ca sáng (08h - 14h)', color: 'bg-amber-50 text-amber-800' };
    if (s === 'afternoon') return { label: 'Ca chiều (14h - 20h)', color: 'bg-blue-50 text-blue-800' };
    return { label: 'Ca tối / Online (20h - 23h)', color: 'bg-indigo-50 text-indigo-800' };
  };

  const renderStatusBadge = (status?: ShiftKpiRecord['status']) => {
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
          <Clock className="h-3 w-3" />
          Chờ duyệt
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
          <X className="h-3 w-3" />
          Không duyệt
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
        <Check className="h-3 w-3" />
        Đã duyệt
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900 sm:text-xl flex items-center gap-2">
            <Users className="h-5 w-5 text-[#1D4ED8]" />
            Báo cáo KPI Ca trực Nhân viên
          </h2>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            Báo cáo gửi lên sẽ ở trạng thái <strong>Chờ duyệt</strong> và chỉ cộng vào KPI/hoa hồng chính thức sau khi Chủ shop/Quản lý phê duyệt.
          </p>
        </div>
        {pendingCount > 0 && (
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800">
            <Clock className="h-3.5 w-3.5" />
            {pendingCount} báo cáo KPI đang chờ duyệt
          </div>
        )}
      </div>

      {/* KPI Summary Cards — Approved Official Totals Only */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <p className="text-[11px] font-semibold text-slate-500">Ca đã duyệt chính thức</p>
          <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl tabular-nums">{approvedKpis.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <p className="text-[11px] font-semibold text-slate-500">Tổng đơn chốt (Đã duyệt)</p>
          <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl tabular-nums">{totalOrders} đơn</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <p className="text-[11px] font-semibold text-slate-500">Doanh thu ca (Đã duyệt)</p>
          <p className="mt-1 text-lg font-bold text-[#1D4ED8] sm:text-2xl tabular-nums">{formatVND(totalRevenue)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4">
          <p className="text-[11px] font-semibold text-slate-500">Lượt chat CSKH (Đã duyệt)</p>
          <p className="mt-1 text-xl font-bold text-emerald-700 sm:text-2xl tabular-nums">{totalChats} lượt</p>
        </div>
      </div>

      {/* Itemized KPI Input Form */}
      <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs sm:p-5">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
          <Plus className="h-4 w-4 text-[#1D4ED8]" />
          Gửi báo cáo KPI ca trực mới
        </h3>

        <form onSubmit={handleSaveKpi} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Họ tên nhân viên *
            </label>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Ví dụ: Nguyễn Thị Mai"
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ca làm việc
            </label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value as 'morning' | 'afternoon' | 'evening')}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="morning">Ca sáng (08:00 - 14:00)</option>
              <option value="afternoon">Ca chiều (14:00 - 20:00)</option>
              <option value="evening">Ca tối / Online (20:00 - 23:00)</option>
            </select>
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ngày trực
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <Package className="h-3.5 w-3.5 text-blue-600" />
              1. Số đơn chốt thành công
            </label>
            <input
              type="number"
              min={0}
              value={ordersHandled}
              onChange={(e) => setOrdersHandled(e.target.value)}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
              2. Doanh thu chốt ca (₫)
            </label>
            <input
              type="number"
              min={0}
              step={10000}
              value={revenueClosed}
              onChange={(e) => setRevenueClosed(e.target.value)}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="min-w-0 sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
              3. Số lượt chat CSKH đã xử lý
            </label>
            <input
              type="number"
              min={0}
              value={chatsAnswered}
              onChange={(e) => setChatsAnswered(e.target.value)}
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="min-w-0 sm:col-span-12">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ghi chú ca trực
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ví dụ: Chốt đơn tốt, hỗ trợ khách đổi size chu đáo..."
              className="h-10 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-12 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1E40AF] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving ? 'Đang gửi...' : 'Gửi báo cáo KPI chờ duyệt'}
            </button>
          </div>
        </form>
      </div>

      {/* KPI Log History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-3.5 bg-slate-50 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Lịch sử báo cáo KPI ca trực
          </span>
          <span className="text-xs text-slate-500">
            {loading ? 'Đang tải...' : `Tổng: ${kpis.length} ca`}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Nhân viên</th>
                <th className="px-4 py-3 font-semibold">Ca &amp; Ngày trực</th>
                <th className="px-4 py-3 font-semibold text-right">Đơn chốt</th>
                <th className="px-4 py-3 font-semibold text-right">Doanh thu ca</th>
                <th className="px-4 py-3 font-semibold text-right">Chat CSKH</th>
                <th className="px-4 py-3 font-semibold">Trạng thái</th>
                <th className="px-4 py-3 font-semibold">Ghi chú</th>
                {canApprove && <th className="px-4 py-3 font-semibold text-right">Duyệt</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kpis.length === 0 ? (
                <tr>
                  <td colSpan={canApprove ? 8 : 7} className="py-8 text-center text-slate-400">
                    Chưa có báo cáo KPI ca trực nào.
                  </td>
                </tr>
              ) : (
                kpis.map((k) => {
                  const b = getShiftBadge(k.shift);
                  const isPending = k.status === 'pending';
                  return (
                    <tr key={k.id} className={`hover:bg-slate-50/50 ${isPending ? 'bg-amber-50/30' : ''}`}>
                      <td className="px-4 py-3 font-bold text-slate-900">{k.staffName}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${b.color}`}>
                          {b.label}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                          {k.date || 'Hôm nay'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-800">
                        {k.ordersHandled}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#1D4ED8]">
                        {formatVND(k.revenueClosed)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-700">
                        {k.chatsAnswered}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderStatusBadge(k.status)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 max-w-[200px] truncate" title={k.note || ''}>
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
                                Duyệt
                              </button>
                              <button
                                type="button"
                                disabled={decidingId === k.id}
                                onClick={() => void handleDecideKpi(k.id, 'rejected')}
                                className="inline-flex h-7 items-center rounded-md border border-rose-200 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                              >
                                Từ chối
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {k.approvedBy ? k.approvedBy.split('@')[0] : 'Đã chốt'}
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
