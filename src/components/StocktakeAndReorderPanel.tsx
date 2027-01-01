import { useMemo, useRef, useState } from 'react';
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
import { useI18n } from '../contexts/LanguageContext';
import type { Order, Product, SizeOption } from '../types';
import { getVariantStock, variantStockKey } from '../utils/commerce';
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
  const { tr } = useI18n();
  const [scanInput, setScanInput] = useState('');
  const [selectedProdId, setSelectedProdId] = useState<string>(products[0]?.id || '');
  const [selectedColor, setSelectedColor] = useState<string>(products[0]?.colors?.[0]?.name || 'Đen');
  const [selectedSize, setSelectedSize] = useState<SizeOption>(products[0]?.sizes?.[0] || 'M');
  const [countedQtyMap, setCountedQtyMap] = useState<Record<string, number>>({});
  const [applyingStocktake, setApplyingStocktake] = useState(false);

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
      notify(
        tr(`Không tìm thấy sản phẩm khớp mã "${code}".`, `No product matches code "${code}".`),
        'error',
      );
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
    notify(
      tr(
        `Đã quét +1 ${matched.sku} (${firstColor} · Size ${firstSize})`,
        `Scanned +1 ${matched.sku} (${firstColor} · Size ${firstSize})`,
      ),
      'success',
    );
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
      setCameraStatus(
        tr(
          'Đang bật camera — đưa mã QR/SKU sản phẩm vào khung hình...',
          'Camera active — align product QR/SKU code within frame...',
        ),
      );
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
        setCameraStatus(
          tr(
            'Camera đang mở (thiết bị chưa hỗ trợ BarcodeDetector tự động, hãy gõ mã SKU bên cạnh).',
            'Camera is open (automatic BarcodeDetector is unavailable on this browser; type the SKU beside it).',
          ),
        );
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
      notify(
        tr(
          'Không thể truy cập camera thiết bị. Hãy cấp quyền camera hoặc nhập mã SKU.',
          'Unable to access camera. Grant camera permission or enter SKU manually.',
        ),
        'error',
      );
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
      notify(
        tr(
          'Số lượng thực tế khớp 100% với hệ thống, không cần điều chỉnh.',
          'Physical count matches system stock 100%. No adjustment needed.',
        ),
        'info',
      );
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
      notify(
        tr(
          `Đã chốt kiểm kê và cập nhật ${diffs.length} biến thể kho.`,
          `Stocktake finalized and updated ${diffs.length} variant(s).`,
        ),
        'success',
      );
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
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
              <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {tr('Kiểm kê kho bằng mã SKU / QR & Camera', 'SKU / QR & Camera Stocktake')}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-words dark:text-zinc-400">
              {tr(
                'Quét liên tiếp mã SKU trên kệ để đếm thực tế, tự tính chênh lệch và cập nhật tồn kho trực tiếp.',
                'Scan shelf SKU codes to count physical stock, calculate variances, and adjust inventory directly.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void startCameraScan()}
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
              cameraOpen
                ? 'bg-rose-600 text-white hover:bg-rose-700'
                : 'border border-slate-300 bg-slate-50 text-slate-900 hover:border-[#1D4ED8] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100'
            }`}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            {cameraOpen ? tr('Tắt Camera', 'Close Camera') : tr('Mở Camera quét mã', 'Scan with Camera')}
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
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
            <input
              type="text"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder={tr(
                'Quét máy tít mã hoặc gõ SKU (VD: SOI-001) + Enter...',
                'Scan barcode or type SKU (e.g. SOI-001) + Enter...',
              )}
              className="h-10 w-full rounded-xl border border-slate-300 pl-9 pr-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {tr('Quét +1', 'Scan +1')}
          </button>
        </form>

        {selectedProduct && (
          <div className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                {tr('Sản phẩm kiểm kê', 'Product to Count')}
              </label>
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
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} · {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                {tr('Màu sắc & Size', 'Color & Size')}
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={selectedColor}
                  onChange={(e) => setSelectedColor(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                >
                  {(selectedProduct.colors || [{ name: 'Đen', hex: '#141413' }]).map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
                <select
                  value={selectedSize}
                  onChange={(e) => setSelectedSize(e.target.value as SizeOption)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                >
                  {(selectedProduct.sizes || ['S', 'M', 'L', 'XL']).map((sz) => (
                    <option key={sz} value={sz}>Size {sz}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
                {tr('Đếm thực tế (Hệ thống:', 'Physical Count (System:')}{' '}
                <strong className="font-mono tabular-nums">{systemQtyCurrent}</strong>)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleCountDelta(-1)}
                  className="h-9 w-9 rounded-lg border border-slate-300 bg-white font-mono text-sm font-bold hover:border-slate-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                >
                  -
                </button>
                <input
                  type="number"
                  min={0}
                  value={countedCurrent}
                  onChange={(e) => handleSetCounted(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-center font-mono text-xs font-bold tabular-nums dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={() => handleCountDelta(1)}
                  className="h-9 w-9 rounded-lg border border-slate-300 bg-white font-mono text-sm font-bold hover:border-slate-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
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
                  ? tr('Đang chốt kho...', 'Applying...')
                  : tr(`Chốt lệch (${stocktakeResult.changedCount} mã)`, `Apply Variance (${stocktakeResult.changedCount})`)}
              </button>
            </div>
          </div>
        )}

        {stocktakeResult.lines.length > 0 && (
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-zinc-800">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800/70 dark:border-zinc-800 dark:text-zinc-300">
                <tr>
                  <th className="px-3 py-2">{tr('SKU / Sản phẩm', 'SKU / Product')}</th>
                  <th className="px-3 py-2">{tr('Biến thể', 'Variant')}</th>
                  <th className="px-3 py-2 text-right">{tr('Hệ thống', 'System')}</th>
                  <th className="px-3 py-2 text-right">{tr('Thực tế', 'Counted')}</th>
                  <th className="px-3 py-2 text-right">{tr('Chênh lệch', 'Variance')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {stocktakeResult.lines.map((line) => (
                  <tr key={`${line.productId}-${line.variantKey || 'all'}`}>
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-zinc-100">
                      <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{line.sku}</span> · {line.name}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-zinc-400">{line.variantKey?.replace('__', ' / ') || tr('Tổng', 'Total')}</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">{line.systemQty}</td>
                    <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{line.actualQty}</td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-bold tabular-nums ${
                        line.delta > 0 ? 'text-emerald-700 dark:text-emerald-400' : line.delta < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-400 dark:text-zinc-500'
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

      {/* 2. Reorder Suggestions based on 30-day velocity */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="w-full min-w-0 flex-1">
            <h2 className="flex items-start gap-2 font-display text-base font-bold text-slate-900 break-words dark:text-zinc-50">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                {tr('Đề xuất nhập hàng (theo tốc độ bán 30 ngày)', '30-Day Velocity Reorder Suggestions')}
              </span>
            </h2>
            <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
              {tr(
                'Tự động ước tính số ngày tồn kho còn lại và đề xuất số áo cần đặt xưởng để phủ đủ 30 ngày bán.',
                'Estimates days of stock remaining and suggests reorder quantities to cover 30 days of sales.',
              )}
            </p>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800/70 dark:border-zinc-800 dark:text-zinc-300">
              <tr>
                <th className="px-3 py-2.5">{tr('Sản phẩm', 'Product')}</th>
                <th className="px-3 py-2.5 text-right">{tr('Bán 30 ngày', '30d Sold')}</th>
                <th className="px-3 py-2.5 text-right">{tr('Tồn hiện tại', 'In Stock')}</th>
                <th className="px-3 py-2.5 text-right">{tr('Ước tính còn', 'Est. Cover')}</th>
                <th className="px-3 py-2.5 text-right">{tr('Đề xuất nhập', 'Suggested')}</th>
                <th className="px-3 py-2.5 text-right">{tr('Thao tác', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              {reorderSuggestions.slice(0, 12).map((s) => (
                <tr key={s.productId} className="hover:bg-slate-50/60 dark:hover:bg-zinc-800/60">
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100">{s.name}</p>
                    <p className="font-mono text-[10px] text-slate-500 dark:text-zinc-400">{s.sku}</p>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {s.soldInWindow} ({s.dailyVelocity}{tr('/ngày', '/day')})
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">{s.currentStock}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {s.daysOfCover !== null ? `${s.daysOfCover} ${tr('ngày', 'days')}` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {s.suggestedReorderQty > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                          s.urgency === 'critical'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        <AlertTriangle className="h-3 w-3" />+{s.suggestedReorderQty} {tr('áo', 'pcs')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" /> {tr('Đủ bán', 'Healthy')}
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
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-blue-400 dark:hover:text-blue-400"
                      >
                        <RefreshCw className="h-3 w-3" />
                        {tr(`Nhập +${s.suggestedReorderQty}`, `Restock +${s.suggestedReorderQty}`)}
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
