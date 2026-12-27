import { useMemo, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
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

  // #17 COD CSV Reconciliation
  const [codCsv, setCodCsv] = useState('MaDon,TienCOD\nSOI-DEMO-1,399000\nSOI-DEMO-2,250000');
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
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              #17 Đối soát COD & phí vận chuyển (GHN / GHTK / J&T)
            </h3>
            <p className="text-xs text-slate-500">
              Dán hoặc tải CSV định dạng <code>MaDon,TienCOD</code> để tự động phát hiện đơn lệch tiền hoặc thiếu COD.
            </p>
          </div>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold hover:border-slate-900">
            <Upload className="h-3.5 w-3.5" />
            Tải file CSV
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
                  notify('Đã nạp bảng kê COD để đối soát.', 'info');
                } catch {
                  notify('Không thể đọc tệp CSV COD.', 'error');
                } finally {
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>
        <textarea value={codCsv} onChange={(e) => setCodCsv(e.target.value)} rows={3} className="w-full rounded-lg border border-slate-200 p-2 font-mono text-xs" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-1.5">Mã đơn</th>
                <th className="py-1.5 text-right">COD hệ thống</th>
                <th className="py-1.5 text-right">COD bảng kê</th>
                <th className="py-1.5 text-right">Chênh lệch</th>
                <th className="py-1.5 text-right">Kết quả</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {codResults.slice(0, 12).map((r, i) => (
                <tr key={i}>
                  <td className="py-1.5 font-mono font-bold text-[#1D4ED8]">{r.orderCode}</td>
                  <td className="py-1.5 text-right font-mono">{formatVND(r.expectedCod)}</td>
                  <td className="py-1.5 text-right font-mono">{formatVND(r.carrierCod)}</td>
                  <td className="py-1.5 text-right font-mono">{formatVND(r.diff)}</td>
                  <td className="py-1.5 text-right">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      r.status === 'match' ? 'bg-emerald-50 text-emerald-700' : r.status === 'short' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'
                    }`}>
                      {r.status === 'match' ? 'Khớp' : r.status === 'short' ? 'Thu thiếu' : r.status === 'over' ? 'Thu dư' : 'Không thấy đơn'}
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
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">
            #66 Nhặt hàng gộp theo đợt (Wave Picking)
          </h3>
          {wavePick.length === 0 ? (
            <p className="text-xs text-slate-500">Không có đơn chờ xác nhận/đóng gói cần gom nhặt.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs max-h-48 overflow-y-auto">
              {wavePick.map((w, i) => (
                <li key={i} className="flex items-center justify-between py-2">
                  <span>{w.productName} · {w.color} · <strong>{w.size}</strong></span>
                  <span className="font-mono font-bold text-[#1D4ED8]">×{w.totalQty}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">
            #70 Dự báo đặt hàng lại (Smart Reorder 45 ngày)
          </h3>
          <ul className="divide-y divide-slate-100 text-xs max-h-48 overflow-y-auto">
            {reorder.map((r) => (
              <li key={r.productId} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{r.name}</p>
                  <p className="text-[11px] text-slate-500">Tồn: {r.currentStock} · Bán 30d: {r.soldQty}</p>
                </div>
                <span className={`font-mono text-[11px] font-bold ${r.daysLeft <= 14 ? 'text-rose-600' : 'text-emerald-700'}`}>
                  {r.daysLeft === 999 ? 'Ổn định' : `Còn ~${r.daysLeft}d`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* #18 Production Batches + #20 Supplier AP + #65 Bins + #68 Packaging */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#18 Lệnh sản xuất xưởng may & #75 BOM</h3>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input value={pbCode} onChange={(e) => setPbCode(e.target.value)} placeholder="Mã lô" className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs" />
            <input value={pbItem} onChange={(e) => setPbItem(e.target.value)} placeholder="Mẫu áo" className="h-9 rounded-lg border border-slate-200 px-2 text-xs sm:col-span-2" />
            <input type="number" value={pbQty} onChange={(e) => setPbQty(e.target.value)} placeholder="SL" className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs" />
          </div>
          <div className="flex gap-2">
            <input type="number" value={pbCost} onChange={(e) => setPbCost(e.target.value)} placeholder="Giá vốn/cái" className="h-9 flex-1 rounded-lg border border-slate-200 px-3 font-mono text-xs" />
            <button
              type="button"
              onClick={() => {
                if (!pbCode.trim() || !pbItem.trim()) return;
                void onAddRecord('productionBatches', { batchCode: pbCode.trim().toUpperCase(), item: pbItem.trim(), qty: Number(pbQty) || 100, unitCost: Number(pbCost) || 110000, stage: 'Cắt vải' });
                setPbCode('');
                setPbItem('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white"
            >
              Tạo lô
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs">
            {state.productionBatches.map((pb) => (
              <li key={pb.id} className="flex items-center justify-between py-2 gap-2">
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-[#1D4ED8]">{String(pb.batchCode)}</span> · {String(pb.item)}
                  </p>
                  <p className="text-[11px] text-slate-500">{Number(pb.qty)} áo · {formatVND(Number(pb.unitCost) || 0)}/cái · {String(pb.stage)}</p>
                </div>
                <button type="button" onClick={() => void onDeleteRecord('productionBatches', pb.id)} className="text-rose-600 p-1" aria-label="Xóa lô sản xuất">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
          {state.bomEntries[0] && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              BOM mẫu <strong>{String(state.bomEntries[0].product)}</strong>: giá thành định mức{' '}
              <strong className="font-mono text-slate-900">{formatVND(computeBomUnitCost(state.bomEntries[0]))}</strong>/áo
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#20 Công nợ nhà cung cấp (AP)</h3>
          <div className="grid grid-cols-3 gap-2">
            <input value={apSup} onChange={(e) => setApSup(e.target.value)} placeholder="Tên NCC" className="h-9 rounded-lg border border-slate-200 px-2 text-xs" />
            <input type="number" value={apAmt} onChange={(e) => setApAmt(e.target.value)} placeholder="Số tiền" className="h-9 rounded-lg border border-slate-200 px-2 font-mono text-xs" />
            <input type="date" value={apDue} onChange={(e) => setApDue(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-xs" />
          </div>
          <button
            type="button"
            onClick={() => {
              if (!apSup.trim()) return;
              void onAddRecord('supplierDebts', { supplier: apSup.trim(), amount: Number(apAmt) || 0, dueDate: apDue, status: 'pending' });
              setApSup('');
            }}
            className="h-8 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white"
          >
            Ghi công nợ
          </button>
          <ul className="divide-y divide-slate-100 text-xs">
            {state.supplierDebts.map((ap) => (
              <li key={ap.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="font-semibold text-slate-900">{String(ap.supplier)}</p>
                  <p className="font-mono text-[11px] text-slate-500">{formatVND(Number(ap.amount) || 0)} · Hạn {String(ap.dueDate)}</p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void onPatchRecord('supplierDebts', ap.id, { status: ap.status === 'paid' ? 'pending' : 'paid' })}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${ap.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}
                  >
                    {ap.status === 'paid' ? 'Đã trả' : 'Chưa trả'}
                  </button>
                  <button type="button" onClick={() => void onDeleteRecord('supplierDebts', ap.id)} className="text-rose-600 p-1" aria-label="Xóa công nợ">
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
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#65 Sơ đồ kệ kho (Bin/Rack)</h3>
          <div className="flex gap-2">
            <input value={binCode} onChange={(e) => setBinCode(e.target.value.toUpperCase())} placeholder="Mã kệ (A2-03)" className="h-9 w-28 rounded-lg border border-slate-200 px-2 font-mono text-xs" />
            <input value={binSku} onChange={(e) => setBinSku(e.target.value)} placeholder="SKU / Size đặt trên kệ" className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs" />
            <button
              type="button"
              onClick={() => {
                if (!binCode.trim()) return;
                void onAddRecord('binLocations', { code: binCode.trim(), zone: 'Kho chính', skuHint: binSku.trim() });
                setBinCode('');
                setBinSku('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white"
            >
              Lưu
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs">
            {state.binLocations.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-1.5">
                <span><strong className="font-mono text-[#1D4ED8]">{String(b.code)}</strong> · {String(b.skuHint)}</span>
                <button type="button" onClick={() => void onDeleteRecord('binLocations', b.id)} className="text-rose-600" aria-label="Xóa vị trí kệ">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">#68 Vật tư đóng gói</h3>
          <div className="flex gap-2">
            <input value={pkgName} onChange={(e) => setPkgName(e.target.value)} placeholder="Tên vật tư (hộp, túi zip...)" className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs" />
            <input type="number" value={pkgStock} onChange={(e) => setPkgStock(e.target.value)} placeholder="SL" className="h-9 w-20 rounded-lg border border-slate-200 px-2 font-mono text-xs" />
            <button
              type="button"
              onClick={() => {
                if (!pkgName.trim()) return;
                void onAddRecord('packagingItems', { name: pkgName.trim(), stock: Number(pkgStock) || 100, minStock: 50, unitCost: 2000 });
                setPkgName('');
              }}
              className="h-9 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white"
            >
              Thêm
            </button>
          </div>
          <ul className="divide-y divide-slate-100 text-xs">
            {state.packagingItems.map((pk) => (
              <li key={pk.id} className="flex items-center justify-between py-1.5">
                <span>{String(pk.name)}</span>
                <span className={`font-mono font-bold ${Number(pk.stock) <= Number(pk.minStock) ? 'text-rose-600' : 'text-emerald-700'}`}>
                  Còn {String(pk.stock)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
