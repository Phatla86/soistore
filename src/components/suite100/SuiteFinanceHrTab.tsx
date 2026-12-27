import { useMemo, useState } from 'react';
import { Check, Download, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { formatVND } from '../../utils/commerce';
import {
  buildAccountingCsv,
  computeBreakEvenRevenue,
  computeCashflowForecast,
  computeNegativeMarginAlert,
  computePnlStatement,
} from '../../utils/suite100';
import type { SuiteTabProps } from './types';

export function SuiteFinanceHrTab({
  state,
  onSaveSettings,
  onAddRecord,
  onPatchRecord,
  onDeleteRecord,
  onSaveRbac,
}: SuiteTabProps) {
  const { adminOrders, adminProducts, notify } = useApp();

  // #23 Task Board
  const [taskTitle, setTaskTitle] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('Ca sáng');

  // #90 SOP Wiki
  const [sopTitle, setSopTitle] = useState('');
  const [sopContent, setSopContent] = useState('');

  // #80 Fixed Costs
  const [fcName, setFcName] = useState('');
  const [fcAmount, setFcAmount] = useState('5000000');

  // #86 Margin Simulator
  const [mPrice, setMPrice] = useState('299000');
  const [mCost, setMCost] = useState('120000');
  const [mDisc, setMDisc] = useState('50000');
  const [mAff, setMAff] = useState('10');

  // #77 P&L & #78 Cashflow
  const revenue = useMemo(() => adminOrders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + o.total, 0), [adminOrders]);
  const cogs = useMemo(() => Math.round(revenue * 0.42), [revenue]);
  const adSpend = useMemo(() => state.adCampaigns.reduce((s, a) => s + (Number(a.spend) || 0), 0), [state.adCampaigns]);
  const fixedTotal = useMemo(() => state.fixedCosts.reduce((s, f) => s + (Number(f.monthlyAmount) || 0), 0), [state.fixedCosts]);
  const pendingCod = useMemo(() => adminOrders.filter((o) => o.paymentMethod === 'cod' && o.status !== 'cancelled' && o.status !== 'delivered').reduce((s, o) => s + o.total, 0), [adminOrders]);
  const debtsDue = useMemo(() => state.supplierDebts.filter((d) => d.status !== 'paid').reduce((s, d) => s + (Number(d.amount) || 0), 0), [state.supplierDebts]);

  const pnl = useMemo(
    () =>
      computePnlStatement({
        revenue,
        cogs,
        shippingAndPack: Math.round(adminOrders.length * 22000),
        adSpend,
        affiliateCommission: Math.round(revenue * 0.03),
        fixedCosts: fixedTotal,
        payroll: 18_000_000,
      }),
    [revenue, cogs, adminOrders.length, adSpend, fixedTotal],
  );

  const cashflow = useMemo(
    () =>
      computeCashflowForecast({
        openingCash: 45_000_000,
        pendingCod,
        expectedMonthlyRev: Math.max(revenue, 60_000_000),
        supplierDebtsDue: debtsDue,
        fixedMonthlyCosts: fixedTotal,
      }),
    [pendingCod, revenue, debtsDue, fixedTotal],
  );

  const breakEven = useMemo(() => computeBreakEvenRevenue(fixedTotal, 55), [fixedTotal]);
  const marginAlert = useMemo(
    () =>
      computeNegativeMarginAlert({
        unitPrice: Number(mPrice) || 0,
        unitCost: Number(mCost) || 0,
        voucherDiscount: Number(mDisc) || 0,
        shippingSubsidy: 25000,
        affiliateRatePct: Number(mAff) || 0,
      }),
    [mPrice, mCost, mDisc, mAff],
  );

  const exportAccounting = () => {
    const csv = buildAccountingCsv(adminOrders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `soi-ke-toan-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Đã xuất gói dữ liệu kế toán CSV.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* #77 P&L + #78 Cashflow + #80 Break-Even + #83 Export */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900">#77 Báo cáo Lãi/Lỗ (P&L)</h3>
            <button type="button" onClick={exportAccounting} className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold hover:border-slate-900">
              <Download className="h-3 w-3" /> CSV
            </button>
          </div>
          <div className="flex justify-between py-1 border-b border-slate-100"><span>Doanh thu gộp</span><strong className="font-mono">{formatVND(revenue)}</strong></div>
          <div className="flex justify-between py-1 border-b border-slate-100"><span>Giá vốn ước tính</span><span className="font-mono">-{formatVND(cogs)}</span></div>
          <div className="flex justify-between py-1 border-b border-slate-100"><span>Lợi nhuận gộp</span><strong className="font-mono text-emerald-700">{formatVND(pnl.grossProfit)}</strong></div>
          <div className="flex justify-between py-1 border-b border-slate-100"><span>Ads & Chi phí cố định</span><span className="font-mono">-{formatVND(adSpend + fixedTotal)}</span></div>
          <div className="flex justify-between pt-2 text-sm">
            <span className="font-bold">Lãi ròng ({pnl.netMarginPct}%)</span>
            <strong className={`font-mono ${pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>{formatVND(pnl.netProfit)}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">#78 Dự báo dòng tiền 30–90 ngày</h3>
          <div className="flex justify-between py-1 border-b border-slate-100"><span>COD chờ về</span><strong className="font-mono">{formatVND(pendingCod)}</strong></div>
          <div className="flex justify-between py-1 border-b border-slate-100"><span>Công nợ NCC đến hạn</span><span className="font-mono text-rose-600">-{formatVND(debtsDue)}</span></div>
          <div className="grid grid-cols-3 gap-2 pt-2 text-center">
            <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">30 ngày</p><p className="font-mono font-bold text-slate-900">{Math.round(cashflow.d30 / 1_000_000)}tr</p></div>
            <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">60 ngày</p><p className="font-mono font-bold text-slate-900">{Math.round(cashflow.d60 / 1_000_000)}tr</p></div>
            <div className="rounded-lg bg-emerald-50 p-2"><p className="text-[10px] text-emerald-700">90 ngày</p><p className="font-mono font-bold text-emerald-800">{Math.round(cashflow.d90 / 1_000_000)}tr</p></div>
          </div>
          <p className="pt-1 text-[11px] text-slate-500">
            #80 Điểm hòa vốn: <strong className="font-mono text-slate-900">{formatVND(breakEven)}</strong>/tháng
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 text-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">#86 Cảnh báo biên lợi nhuận âm</h3>
          <div className="grid grid-cols-2 gap-2">
            <label>Giá bán<input type="number" value={mPrice} onChange={(e) => setMPrice(e.target.value)} className="mt-0.5 h-8 w-full rounded border border-slate-200 px-2 font-mono" /></label>
            <label>Giá vốn<input type="number" value={mCost} onChange={(e) => setMCost(e.target.value)} className="mt-0.5 h-8 w-full rounded border border-slate-200 px-2 font-mono" /></label>
            <label>Voucher giảm<input type="number" value={mDisc} onChange={(e) => setMDisc(e.target.value)} className="mt-0.5 h-8 w-full rounded border border-slate-200 px-2 font-mono" /></label>
            <label>% KOL<input type="number" value={mAff} onChange={(e) => setMAff(e.target.value)} className="mt-0.5 h-8 w-full rounded border border-slate-200 px-2 font-mono" /></label>
          </div>
          <div className={`mt-2 rounded-lg p-2.5 font-semibold ${marginAlert.isNegative ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>
            {marginAlert.isNegative ? 'CẢNH BÁO LỖ ĐƠN: ' : 'An toàn — Lãi: '}
            <span className="font-mono">{formatVND(marginAlert.netProfit)} ({marginAlert.marginPct}%)</span>
          </div>
        </div>
      </div>

      {/* #23 Task Board + #90 Internal SOP Wiki */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#23 Giao việc & Checklist ca làm</h3>
          <div className="flex gap-2">
            <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Nội dung công việc..." className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs" />
            <input value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} placeholder="Ca / người" className="h-9 w-24 rounded-lg border border-slate-200 px-2 text-xs" />
            <button
              type="button"
              onClick={() => {
                if (!taskTitle.trim()) return;
                void onAddRecord('tasks', { title: taskTitle.trim(), assignee: taskAssignee.trim() || 'Ca sáng', priority: 'medium', done: false });
                setTaskTitle('');
              }}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Giao
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs">
            {state.tasks.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                <button
                  type="button"
                  onClick={() => void onPatchRecord('tasks', t.id, { done: !t.done })}
                  className={`flex items-center gap-2 text-left ${t.done ? 'line-through text-slate-400' : 'text-slate-900'}`}
                >
                  <span className={`inline-flex h-4 w-4 items-center justify-center rounded border ${t.done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300'}`}>
                    {t.done ? <Check className="h-3 w-3" /> : null}
                  </span>
                  <span>{String(t.title)}</span>
                  <span className="text-[11px] text-slate-400">({String(t.assignee)})</span>
                </button>
                <button type="button" onClick={() => void onDeleteRecord('tasks', t.id)} className="text-rose-600" aria-label="Xóa task">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#90 Kho kiến thức nội bộ (SOP / Wiki)</h3>
          <input value={sopTitle} onChange={(e) => setSopTitle(e.target.value)} placeholder="Tiêu đề quy trình..." className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
          <textarea value={sopContent} onChange={(e) => setSopContent(e.target.value)} rows={2} placeholder="Các bước thực hiện chuẩn..." className="w-full rounded-lg border border-slate-200 p-2 text-xs" />
          <button
            type="button"
            onClick={() => {
              if (!sopTitle.trim() || !sopContent.trim()) return;
              void onAddRecord('sops', { title: sopTitle.trim(), category: 'Nội bộ', content: sopContent.trim() });
              setSopTitle('');
              setSopContent('');
            }}
            className="h-8 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white"
          >
            Thêm quy trình
          </button>
          <ul className="divide-y divide-slate-100 text-xs max-h-40 overflow-y-auto">
            {state.sops.map((s) => (
              <li key={s.id} className="py-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-slate-900">{String(s.title)}</p>
                  <button type="button" onClick={() => void onDeleteRecord('sops', s.id)} className="text-rose-600" aria-label="Xóa SOP">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-600">{String(s.content)}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* #80 Fixed Costs + #95 Granular RBAC + #99 Multi-Currency */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#80 Chi phí cố định hàng tháng</h3>
          <div className="flex gap-2">
            <input value={fcName} onChange={(e) => setFcName(e.target.value)} placeholder="Khoản chi..." className="h-9 flex-1 rounded-lg border border-slate-200 px-2 text-xs" />
            <input type="number" value={fcAmount} onChange={(e) => setFcAmount(e.target.value)} className="h-9 w-24 rounded-lg border border-slate-200 px-2 font-mono text-xs" />
            <button
              type="button"
              onClick={() => {
                if (!fcName.trim()) return;
                void onAddRecord('fixedCosts', { name: fcName.trim(), monthlyAmount: Number(fcAmount) || 0 });
                setFcName('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white"
            >
              Thêm
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs">
            {state.fixedCosts.map((f) => (
              <li key={f.id} className="flex items-center justify-between py-1.5">
                <span>{String(f.name)}</span>
                <span className="font-mono font-semibold">{formatVND(Number(f.monthlyAmount) || 0)}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" />
            <h3 className="font-display text-sm font-bold text-slate-900">#95 Ma trận RBAC chi tiết</h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-1">Module</th>
                <th className="py-1 text-center">Quản lý</th>
                <th className="py-1 text-center">Nhân viên</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.entries(state.rbacMatrix).map(([mod, perms]) => (
                <tr key={mod}>
                  <td className="py-1.5 font-medium capitalize">{mod}</td>
                  <td className="py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(perms?.manager)}
                      onChange={(e) =>
                        void onSaveRbac({
                          ...state.rbacMatrix,
                          [mod]: { manager: e.target.checked, staff: Boolean(perms?.staff) },
                        })
                      }
                    />
                  </td>
                  <td className="py-1.5 text-center">
                    <input
                      type="checkbox"
                      checked={Boolean(perms?.staff)}
                      onChange={(e) =>
                        void onSaveRbac({
                          ...state.rbacMatrix,
                          [mod]: { manager: Boolean(perms?.manager), staff: e.target.checked },
                        })
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
          <h3 className="font-display text-sm font-bold text-slate-900">#99 Tiền tệ & #96 Bảo mật IP</h3>
          <label className="block">
            Tiền tệ mặc định
            <select
              value={state.settings.defaultCurrency}
              onChange={(e) =>
                void onSaveSettings({ defaultCurrency: e.target.value as 'VND' | 'USD' | 'JPY' | 'KRW' })
              }
              className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2"
            >
              <option value="VND">VND (₫)</option>
              <option value="USD">USD ($)</option>
              <option value="JPY">JPY (¥)</option>
              <option value="KRW">KRW (₩)</option>
            </select>
          </label>
          <p className="text-[11px] text-slate-500">
            1 USD = <strong className="font-mono">{state.settings.usdRate.toLocaleString('vi-VN')}₫</strong> · 1 JPY = <strong className="font-mono">{state.settings.jpyRate}₫</strong> · {adminProducts.length} SP đồng bộ
          </p>
        </div>
      </div>
    </div>
  );
}
