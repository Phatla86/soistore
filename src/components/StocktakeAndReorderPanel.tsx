import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  PackageCheck,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  TrendingUp,
} from 'lucide-react';
import type { Order, Product, SizeOption } from '../types';
import { formatVND, getVariantStock, variantStockKey } from '../utils/commerce';
import {
  computeSmartReorderSuggestions,
  matchProductByScanCode,
  reconcileStocktakeBatch,
} from '../utils/upgradeFeatures';

interface StocktakeAndReorderPanelProps {
  products: Product[];
  orders: Order[];
  onRecordAdjustment: (payload: {
    productId: string;
    delta: number;
    type: 'restock' | 'adjust' | 'return';
    reason: string;
    variantKey?: string;
  }) => Promise<void>;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function StocktakeAndReorderPanel({
  products,
  orders,
  onRecordAdjustment,
  notify,
}: StocktakeAndReorderPanelProps) {
  const [scanInput, setScanInput] = useState('');
  const [selectedProdId, setSelectedProdId] = useState<string>(products[0]?.id || '');
  const [selectedColor, setSelectedColor] = useState<string>(products[0]?.colors?.[0]?.name || 'Đen');
  const [selectedSize, setSelectedSize] = useState<SizeOption>(products[0]?.sizes?.[0] || 'M');
  const [countedQtyMap, setCountedQtyMap] = useState<Record<string, number>>({});
  const [applyingStocktake, setApplyingStocktake] = useState(false);

  // Camera QR scan via native BarcodeDetector (supported on modern Chrome/Android/Edge)
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStatus, setCameraStatus] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProdId) || products[0] || null,
    [products, selectedProdId],
  );

  const reorderSuggestions = useMemo(
    () =>
      computeSmartReorderSuggestions({
        products,
        orders,
        lookbackDays: 30,
        targetCoverDays: 30,
      }),
    [products, orders],
  );

  const countedEntries = useMemo(() => {
    return Object.entries(countedQtyMap).map(([key, actualQty]) => {
      const [productId, color, size] = key.split('|');
      const variantKey = color && size ? variantStockKey(color, size as SizeOption) : undefined;
      return { productId, variantKey, actualQty };
    });
  }, [countedQtyMap]);

  const stocktakeResult = useMemo(
    () => reconcileStocktakeBatch(products, countedEntries),
    [products, countedEntries],
  );

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
    setCameraStatus('');
  };

  const handleScanCodeSubmit = (rawCode?: string) => {
    const code = (rawCode ?? scanInput).trim();
    if (!code) return;
    const matched = matchProductByScanCode(products, code);
    if (!matched) {
      notify(`Không tìm thấy sản phẩm khớp mã "${code}".`, 'error');
      return;
    }
    setSelectedProdId(matched.id);
    const firstColor = matched.colors?.[0]?.name || 'Đen';
    const firstSize = matched.sizes?.[0] || 'M';
    setSelectedColor(firstColor);
    setSelectedSize(firstSize);
    const mapKey = `${matched.id}|${firstColor}|${firstSize}`;
    setCountedQtyMap((prev) => ({
      ...prev,
      [mapKey]: (prev[mapKey] ?? 0) + 1,
    }));
    setScanInput('');
    notify(`Đã quét +1 ${matched.sku} (${firstColor} · Size ${firstSize})`, 'success');
  };

  const startCameraScan = async () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setCameraStatus('Đang bật camera — đưa mã QR/SKU sản phẩm vào khung hình...');
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);

      const BarcodeCtor = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }).BarcodeDetector;

      if (!BarcodeCtor) {
        setCameraStatus('Camera đang mở (thiết bị chưa hỗ trợ BarcodeDetector tự động, hãy gõ mã SKU bên cạnh).');
        return;
      }

      const detector = new BarcodeCtor({ formats: ['qr_code', 'code_128', 'ean_13'] });
      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const hits = await detector.detect(videoRef.current);
          const val = hits[0]?.rawValue?.trim();
          if (val) {
            handleScanCodeSubmit(val);
            stopCamera();
            return;
          }
        } catch {
          // ignore transient frame errors
        }
        if (streamRef.current) {
          window.setTimeout(() => void tick(), 450);
        }
      };
      window.setTimeout(() => void tick(), 500);
    } catch {
      notify('Không thể truy cập camera thiết bị. Hãy cấp quyền camera hoặc nhập mã SKU.', 'error');
    }
  };

  const handleCountDelta = (delta: number) => {
    if (!selectedProduct) return;
    const key = `${selectedProduct.id}|${selectedColor}|${selectedSize}`;
    setCountedQtyMap((prev) => ({
      ...prev,
      [key]: Math.max(0, (prev[key] ?? getVariantStock(selectedProduct, selectedColor, selectedSize)) + delta),
    }));
  };

  const handleSetCounted = (val: string) => {
    if (!selectedProduct) return;
    const qty = Math.max(0, Math.floor(Number(val) || 0));
    const key = `${selectedProduct.id}|${selectedColor}|${selectedSize}`;
    setCountedQtyMap((prev) => ({ ...prev, [key]: qty }));
  };

  const handleApplyStocktake = async () => {
    const diffs = stocktakeResult.lines.filter((l) => l.delta !== 0);
    if (diffs.length === 0) {
      notify('Số lượng thực tế khớp 100% với hệ thống, không cần điều chỉnh.', 'info');
      return;
    }
    setApplyingStocktake(true);
    try {
      for (const line of diffs) {
        await onRecordAdjustment({
          productId: line.productId,
          delta: line.delta,
          type: 'adjust',
          reason: `Kiểm kê QR/SKU thực tế (${line.systemQty} -> ${line.actualQty})`,
          ...(line.variantKey ? { variantKey: line.variantKey } : {}),
        });
      }
      setCountedQtyMap({});
      notify(`Đã chốt kiểm kê và cập nhật ${diffs.length} biến thể kho.`, 'success');
    } finally {
      setApplyingStocktake(false);
    }
  };

  const activeMapKey = selectedProduct ? `${selectedProduct.id}|${selectedColor}|${selectedSize}` : '';
  const systemQtyCurrent = selectedProduct
    ? getVariantStock(selectedProduct, selectedColor, selectedSize)
    : 0;
  const countedCurrent = activeMapKey && activeMapKey in countedQtyMap ? countedQtyMap[activeMapKey] : systemQtyCurrent;

  return (
    <div className="space-y-4">
      {/* 1. Barcode / QR Stocktake Scanner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words">
              <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span className="min-w-0 flex-1">Kiểm kê kho bằng mã SKU / QR &amp; Camera</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-words">
              Quét liên tiếp mã SKU trên kệ để đếm thực tế, tự tính chênh lệch và cập nhật tồn kho chỉ với 1 chạm.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void startCameraScan()}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
              cameraOpen
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'border border-slate-300 bg-slate-50 text-slate-900 hover:border-[#1D4ED8]'
            }`}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            {cameraOpen ? 'Tắt Camera' : 'Mở Camera quét mã'}
          </button>
        </div>

        {cameraOpen && (
          <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-black p-2 text-center">
            <video ref={videoRef} playsInline muted className="mx-auto max-h-56 rounded-lg object-cover" />
            {cameraStatus && <p className="mt-1.5 text-[11px] text-zinc-300">{cameraStatus}</p>}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleScanCodeSubmit();
          }}
          className="mt-3 flex flex-wrap gap-2"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Quét máy tít mã hoặc gõ SKU (VD: SOI-001) + Enter..."
              className="h-10 w-full rounded-xl border border-slate-300 pl-9 pr-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8]"
          >
            <Plus className="h-3.5 w-3.5" />
            Quét +1
          </button>
        </form>

        {selectedProduct && (
          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Sản phẩm kiểm kê</label>
              <select
                value={selectedProduct.id}
                onChange={(e) => {
                  const p = products.find((x) => x.id === e.target.value);
                  setSelectedProdId(e.target.value);
                  if (p) {
                    setSelectedColor(p.colors?.[0]?.name || 'Đen');
                    setSelectedSize(p.sizes?.[0] || 'M');
                  }
                }}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} · {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">Màu sắc &amp; Size</label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={selectedColor}
                  onChange={(e) => setSelectedColor(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                >
                  {(selectedProduct.colors || [{ name: 'Đen', hex: '#141413' }]).map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
                <select
                  value={selectedSize}
                  onChange={(e) => setSelectedSize(e.target.value as SizeOption)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs"
                >
                  {(selectedProduct.sizes || ['S', 'M', 'L', 'XL']).map((sz) => (
                    <option key={sz} value={sz}>Size {sz}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Đếm thực tế (Hệ thống: <strong className="font-mono">{systemQtyCurrent}</strong>)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCountDelta(-1)}
                  className="h-9 w-9 rounded-lg border border-slate-300 bg-white font-mono text-sm font-bold hover:border-slate-900"
                >
                  -
                </button>
                <input
                  type="number"
                  min={0}
                  value={countedCurrent}
                  onChange={(e) => handleSetCounted(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-center font-mono text-xs font-bold tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => handleCountDelta(1)}
                  className="h-9 w-9 rounded-lg border border-slate-300 bg-white font-mono text-sm font-bold hover:border-slate-900"
                >
                  +
                </button>
              </div>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                disabled={applyingStocktake || stocktakeResult.changedCount === 0}
                onClick={() => void handleApplyStocktake()}
                className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {applyingStocktake
                  ? 'Đang chốt kho...'
                  : `Chốt lệch (${stocktakeResult.changedCount} mã)`}
              </button>
            </div>
          </div>
        )}

        {stocktakeResult.lines.length > 0 && (
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">SKU / Sản phẩm</th>
                  <th className="px-3 py-2">Biến thể</th>
                  <th className="px-3 py-2 text-right">Hệ thống</th>
                  <th className="px-3 py-2 text-right">Thực tế</th>
                  <th className="px-3 py-2 text-right">Chênh lệch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stocktakeResult.lines.map((line) => (
                  <tr key={`${line.productId}-${line.variantKey || 'all'}`}>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      <span className="font-mono text-[#1D4ED8]">{line.sku}</span> · {line.name}
                    </td>
                    <td className="px-3 py-2 text-slate-600">{line.variantKey?.replace('__', ' / ') || 'Tổng'}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{line.systemQty}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{line.actualQty}</td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                        line.delta > 0 ? 'text-emerald-700' : line.delta < 0 ? 'text-rose-700' : 'text-slate-400'
                      }`}
                    >
                      {line.delta > 0 ? `+${line.delta}` : line.delta}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 2. Smart Reorder Suggestions based on 30-day velocity */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span className="min-w-0 flex-1">Gợi ý nhập hàng thông minh (theo tốc độ bán 30 ngày)</span>
            </h2>
            <p className="text-xs text-slate-500 break-words">
              Tự động ước tính số ngày tồn kho còn lại và đề xuất số áo cần đặt xưởng để phủ đủ 30 ngày bán.
            </p>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2.5">Sản phẩm</th>
                <th className="px-3 py-2.5 text-right">Bán 30 ngày</th>
                <th className="px-3 py-2.5 text-right">Tồn hiện tại</th>
                <th className="px-3 py-2.5 text-right">Ước tính còn</th>
                <th className="px-3 py-2.5 text-right">Đề xuất nhập</th>
                <th className="px-3 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reorderSuggestions.slice(0, 12).map((s) => (
                <tr key={s.productId} className="hover:bg-slate-50/60">
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-slate-900">{s.name}</p>
                    <p className="font-mono text-[10px] text-slate-500">{s.sku}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {s.soldInWindow} ({s.dailyVelocity}/ngày)
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{s.currentStock}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {s.daysOfCover !== null ? `${s.daysOfCover} ngày` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {s.suggestedReorderQty > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                          s.urgency === 'critical'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3" />+{s.suggestedReorderQty} áo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Đủ bán
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {s.suggestedReorderQty > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void onRecordAdjustment({
                            productId: s.productId,
                            delta: s.suggestedReorderQty,
                            type: 'restock',
                            reason: `Nhập hàng theo gợi ý 30 ngày (+${s.suggestedReorderQty})`,
                          })
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Nhập +{s.suggestedReorderQty}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
