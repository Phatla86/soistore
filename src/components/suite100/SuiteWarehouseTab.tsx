import { useMemo, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useDemoMode } from '../../contexts/DemoContext';
import { useI18n } from '../../contexts/LanguageContext';
import { formatVND } from '../../utils/commerce';
import {
  computeBomUnitCost,
  computeSmartReorderForecast,
  computeWavePickingList,
  parseCodReconciliationCsv,
} from '../../utils/suite100';
import type { SuiteTabProps } from './types';

export function SuiteWarehouseTab({ state, onAddRecord, onPatchRecord, onDeleteRecord }: SuiteTabProps) {
  const { adminOrders, adminProducts, notify } = useApp();
  const { isDemoMode } = useDemoMode();
  const { tr } = useI18n();

  // #17 COD CSV Reconciliation
  const [codCsv, setCodCsv] = useState(() =>
    isDemoMode ? 'MaDon,TienCOD\nSOI-DEMO-1,399000\nSOI-DEMO-2,250000' : '',
  );
  const codResults = useMemo(
    () => parseCodReconciliationCsv(codCsv, adminOrders),
    [codCsv, adminOrders],
  );

  // #18 Production Batch
  const [pbCode, setPbCode] = useState('');
  const [pbItem, setPbItem] = useState('');
  const [pbQty, setPbQty] = useState('200');
  const [pbCost, setPbCost] = useState('110000');

  // #65 Bin locations
  const [binCode, setBinCode] = useState('');
  const [binSku, setBinSku] = useState('');

  // #68 Packaging
  const [pkgName, setPkgName] = useState('');
  const [pkgStock, setPkgStock] = useState('300');

  // #20 Supplier Debt
  const [apSup, setApSup] = useState('');
  const [apAmt, setApAmt] = useState('10000000');
  const [apDue, setApDue] = useState('2027-01-30');

  const wavePick = useMemo(() => computeWavePickingList(adminOrders), [adminOrders]);
  const reorder = useMemo(() => computeSmartReorderForecast(adminProducts, adminOrders, 30).slice(0, 6), [adminProducts, adminOrders]);

  return (
    <div className="space-y-6">
      {/* #17 COD Reconciliation CSV */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr('#17 Đối soát COD & phí vận chuyển (GHN / GHTK / J&T)', '#17 COD & Shipping Fee Reconciliation (GHN / GHTK / J&T)')}
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {tr('Dán hoặc tải CSV định dạng', 'Paste or upload a CSV formatted as')}{' '}
              <code>MaDon,TienCOD</code>{' '}
              {tr('để tự động phát hiện đơn lệch tiền hoặc thiếu COD.', 'to automatically detect mismatched or missing COD payouts.')}
            </p>
          </div>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold hover:border-slate-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-400">
            <Upload className="h-3.5 w-3.5" />
            {tr('Tải file CSV', 'Upload CSV')}
            <input
              type="file"
              accept=".csv,.txt"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const text = await f.text();
                  setCodCsv(text);
                  notify(tr('Đã nạp bảng kê COD để đối soát.', 'COD statement loaded for reconciliation.'), 'info');
                } catch {
                  notify(tr('Không thể đọc tệp CSV COD.', 'Unable to read COD CSV file.'), 'error');
                } finally {
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>
        <textarea value={codCsv} onChange={(e) => setCodCsv(e.target.value)} rows={3} className="w-full rounded-lg border border-slate-200 p-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="py-1.5">{tr('Mã đơn', 'Order Code')}</th>
                <th className="py-1.5 text-right">{tr('COD hệ thống', 'System COD')}</th>
                <th className="py-1.5 text-right">{tr('COD bảng kê', 'Carrier COD')}</th>
                <th className="py-1.5 text-right">{tr('Chênh lệch', 'Diff')}</th>
                <th className="py-1.5 text-right">{tr('Kết quả', 'Result')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              {codResults.slice(0, 12).map((r, i) => (
                <tr key={i} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/40">
                  <td className="py-1.5 font-mono font-bold text-[#1D4ED8] dark:text-blue-400">{r.orderCode}</td>
                  <td className="py-1.5 text-right font-mono">{formatVND(r.expectedCod)}</td>
                  <td className="py-1.5 text-right font-mono">{formatVND(r.carrierCod)}</td>
                  <td className="py-1.5 text-right font-mono">{formatVND(r.diff)}</td>
                  <td className="py-1.5 text-right">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      r.status === 'match'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : r.status === 'short'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}>
                      {r.status === 'match'
                        ? tr('Khớp', 'Matched')
                        : r.status === 'short'
                          ? tr('Thu thiếu', 'Shortfall')
                          : r.status === 'over'
                            ? tr('Thu dư', 'Overpaid')
                            : tr('Không thấy đơn', 'Not Found')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* #66 Wave Picking + #70 Smart Reorder Forecast */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#66 Nhặt hàng gộp theo đợt (Wave Picking)', '#66 Wave Picking Batch List')}
          </h3>
          {wavePick.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {tr('Không có đơn chờ xác nhận/đóng gói cần gom nhặt.', 'No pending/packing orders waiting for wave picking.')}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs max-h-48 overflow-y-auto dark:divide-zinc-800">
              {wavePick.map((w, i) => (
                <li key={i} className="flex items-center justify-between py-2">
                  <span>{w.productName} · {w.color} · <strong>{w.size}</strong></span>
                  <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">×{w.totalQty}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#70 Dự báo đặt hàng lại (Smart Reorder 45 ngày)', '#70 Smart Reorder Forecast (45-day)')}
          </h3>
          <ul className="divide-y divide-slate-100 text-xs max-h-48 overflow-y-auto dark:divide-zinc-800">
            {reorder.map((r) => (
              <li key={r.productId} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">{r.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr('Tồn', 'Stock')}: {r.currentStock} · {tr('Bán 30d', 'Sold 30d')}: {r.soldQty}
                  </p>
                </div>
                <span className={`font-mono text-[11px] font-bold ${r.daysLeft <= 14 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {r.daysLeft === 999 ? tr('Ổn định', 'Healthy') : tr(`Còn ~${r.daysLeft}d`, `~${r.daysLeft}d left`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* #18 Production Batches + #20 Supplier AP + #65 Bins + #68 Packaging */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#18 Lệnh sản xuất xưởng may & #75 BOM', '#18 Factory Production Batches & #75 BOM')}
          </h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input value={pbCode} onChange={(e) => setPbCode(e.target.value)} placeholder={tr('Mã lô', 'Batch code')} className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input value={pbItem} onChange={(e) => setPbItem(e.target.value)} placeholder={tr('Mẫu áo', 'Garment style')} className="h-9 rounded-lg border border-slate-200 px-2 text-xs sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input type="number" value={pbQty} onChange={(e) => setPbQty(e.target.value)} placeholder={tr('SL', 'Qty')} className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          </div>
          <div className="flex gap-2">
            <input type="number" value={pbCost} onChange={(e) => setPbCost(e.target.value)} placeholder={tr('Giá vốn/cái', 'Unit cost')} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <button
              type="button"
              onClick={() => {
                if (!pbCode.trim() || !pbItem.trim()) return;
                void onAddRecord('productionBatches', { batchCode: pbCode.trim().toUpperCase(), item: pbItem.trim(), qty: Number(pbQty) || 100, unitCost: Number(pbCost) || 110000, stage: tr('Cắt vải', 'Cutting') });
                setPbCode('');
                setPbItem('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {tr('Tạo lô', 'Create Batch')}
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.productionBatches.map((pb) => (
              <li key={pb.id} className="flex items-center justify-between py-2 gap-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">
                    <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{String(pb.batchCode)}</span> · {String(pb.item)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {Number(pb.qty)} {tr('áo', 'pcs')} · {formatVND(Number(pb.unitCost) || 0)}/{tr('cái', 'pc')} · {String(pb.stage)}
                  </p>
                </div>
                <button type="button" onClick={() => void onDeleteRecord('productionBatches', pb.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa lô sản xuất', 'Delete production batch')}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {state.bomEntries[0] && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-zinc-800/60 dark:text-zinc-300">
              {tr('BOM mẫu', 'Sample BOM')} <strong>{String(state.bomEntries[0].product)}</strong>: {tr('giá thành định mức', 'standard unit cost')}{' '}
              <strong className="font-mono text-slate-900 dark:text-zinc-100">{formatVND(computeBomUnitCost(state.bomEntries[0]))}</strong>/{tr('áo', 'pc')}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#20 Công nợ nhà cung cấp (AP)', '#20 Supplier Payables (AP)')}
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <input value={apSup} onChange={(e) => setApSup(e.target.value)} placeholder={tr('Tên NCC', 'Supplier name')} className="h-9 rounded-lg border border-slate-200 px-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input type="number" value={apAmt} onChange={(e) => setApAmt(e.target.value)} placeholder={tr('Số tiền', 'Amount')} className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input type="date" value={apDue} onChange={(e) => setApDue(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!apSup.trim()) return;
              void onAddRecord('supplierDebts', { supplier: apSup.trim(), amount: Number(apAmt) || 0, dueDate: apDue, status: 'pending' });
              setApSup('');
            }}
            className="h-8 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            {tr('Ghi công nợ', 'Record Payable')}
          </button>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.supplierDebts.map((ap) => (
              <li key={ap.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100">{String(ap.supplier)}</p>
                  <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                    {formatVND(Number(ap.amount) || 0)} · {tr('Hạn', 'Due')} {String(ap.dueDate)}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void onPatchRecord('supplierDebts', ap.id, { status: ap.status === 'paid' ? 'pending' : 'paid' })}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      ap.status === 'paid'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}
                  >
                    {ap.status === 'paid' ? tr('Đã trả', 'Paid') : tr('Chưa trả', 'Unpaid')}
                  </button>
                  <button type="button" onClick={() => void onDeleteRecord('supplierDebts', ap.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa công nợ', 'Delete payable')}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* #65 Bin Locations + #68 Packaging Inventory */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#65 Sơ đồ kệ kho (Bin/Rack)', '#65 Warehouse Bin / Rack Map')}
          </h3>
          <div className="flex gap-2">
            <input value={binCode} onChange={(e) => setBinCode(e.target.value.toUpperCase())} placeholder={tr('Mã kệ (A2-03)', 'Bin (A2-03)')} className="h-9 w-28 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input value={binSku} onChange={(e) => setBinSku(e.target.value)} placeholder={tr('SKU / Size đặt trên kệ', 'SKU / Size on rack')} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <button
              type="button"
              onClick={() => {
                if (!binCode.trim()) return;
                void onAddRecord('binLocations', { code: binCode.trim(), zone: tr('Kho chính', 'Main Warehouse'), skuHint: binSku.trim() });
                setBinCode('');
                setBinSku('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {tr('Lưu', 'Save')}
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.binLocations.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-1.5">
                <span><strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{String(b.code)}</strong> · {String(b.skuHint)}</span>
                <button type="button" onClick={() => void onDeleteRecord('binLocations', b.id)} className="rounded p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40" aria-label={tr('Xóa vị trí kệ', 'Delete bin location')}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
            {tr('#68 Vật tư đóng gói', '#68 Packaging Supplies')}
          </h3>
          <div className="flex gap-2">
            <input value={pkgName} onChange={(e) => setPkgName(e.target.value)} placeholder={tr('Tên vật tư (hộp, túi zip...)', 'Supply name (boxes, zip bags...)')} className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <input type="number" value={pkgStock} onChange={(e) => setPkgStock(e.target.value)} placeholder={tr('SL', 'Qty')} className="h-9 w-20 rounded-lg border border-slate-200 px-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
            <button
              type="button"
              onClick={() => {
                if (!pkgName.trim()) return;
                void onAddRecord('packagingItems', { name: pkgName.trim(), stock: Number(pkgStock) || 100, minStock: 50, unitCost: 2000 });
                setPkgName('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              {tr('Thêm', 'Add')}
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs dark:divide-zinc-800">
            {state.packagingItems.map((pk) => (
              <li key={pk.id} className="flex items-center justify-between py-1.5">
                <span>{String(pk.name)}</span>
                <span className={`font-mono font-bold ${Number(pk.stock) <= Number(pk.minStock) ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  {tr('Còn', 'Left')} {String(pk.stock)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
