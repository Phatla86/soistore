import React, { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  CheckCircle2,
  TrendingUp,
  MessageSquare,
  Package,
  Calendar,
  Clock,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { ShiftKpiRecord } from '../utils/features';
import { formatVND } from '../utils/commerce';

interface AdminKpiTabProps {
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function AdminKpiTab({ notify }: AdminKpiTabProps) {
  const { getAdminAuthHeaders } = useApp();
  const [kpis, setKpis] = useState<ShiftKpiRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form states with itemized breakdown for easy input
  const [staffName, setStaffName] = useState('');
  const [shift, setShift] = useState<'morning' | 'afternoon' | 'evening'>('morning');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ordersHandled, setOrdersHandled] = useState('0');
  const [revenueClosed, setRevenueClosed] = useState('0');
  const [chatsAnswered, setChatsAnswered] = useState('0');
  const [notes, setNotes] = useState('');

  const fetchKpis = async () => {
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
  };

  useEffect(() => {
    void fetchKpis();
  }, [getAdminAuthHeaders]);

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
          shift,
          date,
          ordersHandled: Math.max(0, Number(ordersHandled) || 0),
          revenueClosed: Math.max(0, Number(revenueClosed) || 0),
          chatsAnswered: Math.max(0, Number(chatsAnswered) || 0),
          note: notes.trim(),
        }),
      });
      if (resp.ok) {
        notify(`Đã lưu KPI ca trực cho nhân viên ${staffName}.`, 'success');
        setStaffName('');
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

  const totalOrders = kpis.reduce((s, k) => s + (k.ordersHandled || 0), 0);
  const totalRevenue = kpis.reduce((s, k) => s + (k.revenueClosed || 0), 0);
  const totalChats = kpis.reduce((s, k) => s + (k.chatsAnswered || 0), 0);

  const getShiftBadge = (s: 'morning' | 'afternoon' | 'evening') => {
    if (s === 'morning') return { label: 'Ca sáng (08h - 14h)', color: 'bg-amber-50 text-amber-800' };
    if (s === 'afternoon') return { label: 'Ca chiều (14h - 20h)', color: 'bg-blue-50 text-blue-800' };
    return { label: 'Ca tối / Online (20h - 23h)', color: 'bg-indigo-50 text-indigo-800' };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 sm:text-2xl flex items-center gap-2">
            <Users className="h-6 w-6 text-[#1D4ED8]" />
            Chỉ số Hiệu suất & Ca trực Nhân viên (KPI)
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Dành cho Quản lý · Ghi nhận số liệu từng ca trực chi tiết: đơn chốt, doanh thu, lượt chat CSKH
          </p>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Tổng ca trực đã nhập</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900">{kpis.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Tổng đơn chốt</p>
          <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">{totalOrders} đơn</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Tổng doanh thu ca chốt</p>
          <p className="mt-1.5 text-2xl font-bold text-[#1D4ED8] tabular-nums">{formatVND(totalRevenue)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-500">Số lượt chat tư vấn</p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-700 tabular-nums">{totalChats} lượt</p>
        </div>
      </div>

      {/* Itemized KPI Input Form for Manager */}
      <div className="rounded-2xl border border-blue-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
          <Plus className="h-4 w-4 text-[#1D4ED8]" />
          Nhập số liệu KPI ca trực mới (Chi tiết từng mục)
        </h3>

        <form onSubmit={handleSaveKpi} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
          {/* Staff name */}
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Họ tên nhân viên *
            </label>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Ví dụ: Nguyễn Thị Mai"
              className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {/* Shift */}
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ca làm việc
            </label>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value as 'morning' | 'afternoon' | 'evening')}
              className="h-10 w-full rounded-lg border border-slate-300 px-2.5 text-xs focus:border-[#1D4ED8] focus:outline-none"
            >
              <option value="morning">Ca sáng (08:00 - 14:00)</option>
              <option value="afternoon">Ca chiều (14:00 - 20:00)</option>
              <option value="evening">Ca tối / Online (20:00 - 23:00)</option>
            </select>
          </div>

          {/* Date */}
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ngày trực
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {/* Metric 1: Orders */}
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <Package className="h-3.5 w-3.5 text-blue-600" />
              1. Số đơn chốt thành công
            </label>
            <input
              type="number"
              min={0}
              value={ordersHandled}
              onChange={(e) => setOrdersHandled(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {/* Metric 2: Revenue */}
          <div className="sm:col-span-4">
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
              className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {/* Metric 3: Customer chats */}
          <div className="sm:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5 text-indigo-600" />
              3. Số lượt chat CSKH đã xử lý
            </label>
            <input
              type="number"
              min={0}
              value={chatsAnswered}
              onChange={(e) => setChatsAnswered(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          {/* Notes */}
          <div className="sm:col-span-12">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ghi chú ca trực & Nhận xét của Quản lý
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ví dụ: Chốt đơn tốt, hỗ trợ khách đổi size chu đáo..."
              className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-12 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1E40AF] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saving ? 'Đang lưu...' : 'Lưu chỉ số KPI ca trực'}
            </button>
          </div>
        </form>
      </div>

      {/* KPI Log History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-3.5 bg-slate-50 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Lịch sử KPI & Ca trực nhân viên
          </span>
          <span className="text-xs text-slate-500">
            Tổng cộng: {kpis.length} ca
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Nhân viên</th>
                <th className="px-4 py-3 font-semibold">Ca & Ngày trực</th>
                <th className="px-4 py-3 font-semibold text-right">Đơn chốt</th>
                <th className="px-4 py-3 font-semibold text-right">Doanh thu ca</th>
                <th className="px-4 py-3 font-semibold text-right">Lượt chat CSKH</th>
                <th className="px-4 py-3 font-semibold">Ghi chú nhận xét</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kpis.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    Chưa có ca trực nào được nhập.
                  </td>
                </tr>
              ) : (
                kpis.map((k) => {
                  const b = getShiftBadge(k.shift);
                  return (
                    <tr key={k.id} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 font-bold text-slate-900">{k.staffName}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${b.color}`}>
                          {b.label}
                        </span>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {k.date ? new Date(k.date).toLocaleDateString('vi-VN') : 'Hôm nay'}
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
                      <td className="px-4 py-3 text-slate-600">
                        {k.note || '—'}
                      </td>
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
