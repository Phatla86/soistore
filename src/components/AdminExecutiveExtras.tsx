import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  FileText,
  Loader2,
  PackagePlus,
  Printer,
  X,
} from 'lucide-react';
import { BodyPortal } from './BodyPortal';
import { useI18n } from '../contexts/LanguageContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useDemoMode } from '../contexts/DemoContext';
import type { Order, Product, SizeOption } from '../types';
import { formatColorLabel, getOrderTimestampValue, variantStockKey } from '../utils/commerce';
import { formatHourlyRate } from '../utils/currency';
import type { AffiliatePayoutRequest, AffiliateStat, PosReceiptRecord } from '../utils/features';
import type { OtRequestRecord, PayslipRecord } from '../utils/hrWorkforce';
import { useCountUp } from '../hooks/useCountUp';

export interface LowStockTarget {
  key: string;
  productId: string;
  productName: string;
  sku: string;
  color: string;
  size: SizeOption;
  stock: number;
}

export function extractCriticalLowStockTargets(
  products: ReadonlyArray<Product>,
  threshold = 5,
): LowStockTarget[] {
  const results: LowStockTarget[] = [];
  for (const product of products) {
    if (product.active === false) continue;
    const colors = product.colors && product.colors.length > 0 ? product.colors : [{ name: 'Mặc định', hex: '#141414' }];
    const variants = product.variantStock || {};
    const sizes: SizeOption[] =
      product.sizes && product.sizes.length > 0 ? product.sizes : ['S', 'M', 'L', 'XL'];

    const variantKeys = Object.keys(variants);
    if (variantKeys.length > 0) {
      for (const colorObj of colors) {
        for (const size of sizes) {
          const vKey = variantStockKey(colorObj.name, size);
          const qty = Number(variants[vKey]);
          if (Number.isFinite(qty) && qty <= threshold) {
            results.push({
              key: `${product.id}__${vKey}`,
              productId: product.id,
              productName: product.name,
              sku: product.sku || product.id.slice(0, 8).toUpperCase(),
              color: colorObj.name,
              size,
              stock: Math.max(0, Math.floor(qty)),
            });
          }
        }
      }
    } else if (Number.isFinite(product.stock) && product.stock <= threshold) {
      results.push({
        key: `${product.id}__default__M`,
        productId: product.id,
        productName: product.name,
        sku: product.sku || product.id.slice(0, 8).toUpperCase(),
        color: colors[0]?.name || 'Mặc định',
        size: sizes[0] || 'M',
        stock: Math.max(0, Math.floor(product.stock)),
      });
    }
  }
  return results.sort((a, b) => a.stock - b.stock || a.productName.localeCompare(b.productName));
}

function MiniSparkline({ values, strokeColor }: { values: number[]; strokeColor: string }) {
  const safeValues = values.length >= 2 ? values : [0, 0];
  const max = Math.max(...safeValues, 1);
  const min = Math.min(...safeValues, 0);
  const range = Math.max(max - min, 1);
  const width = 92;
  const height = 28;
  const padY = 3;

  const points = safeValues
    .map((val, idx) => {
      const x = (idx / Math.max(safeValues.length - 1, 1)) * width;
      const y = height - padY - ((val - min) / range) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function DeltaPill({ current, previous }: { current: number; previous: number }) {
  const safeCurr = Number.isFinite(current) ? current : 0;
  const safePrev = Number.isFinite(previous) ? previous : 0;
  if (safePrev <= 0 && safeCurr <= 0) {
    return (
      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
        0%
      </span>
    );
  }
  const pct =
    safePrev <= 0
      ? 100
      : Math.round(((safeCurr - safePrev) / Math.max(safePrev, 1)) * 1000) / 10;
  const positive = pct >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
        positive
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
      }`}
    >
      {positive ? (
        <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : (
        <ArrowDownRight className="h-3 w-3 shrink-0" aria-hidden="true" />
      )}
      {positive ? '+' : ''}
      {pct.toFixed(1).replace(/\.0$/, '')}%
    </span>
  );
}

type PosReceiptLike = {
  total: number;
  createdAt?: string;
  items?: PosReceiptRecord['items'];
};

interface AdminExecutiveKpiStripProps {
  orders: ReadonlyArray<Order>;
  posReceipts?: ReadonlyArray<PosReceiptLike>;
  otRequests?: ReadonlyArray<OtRequestRecord>;
  payslips?: ReadonlyArray<PayslipRecord>;
  affiliates?: ReadonlyArray<AffiliateStat>;
}

export function AdminExecutiveKpiStrip({
  orders,
  posReceipts = [],
  otRequests = [],
  payslips = [],
  affiliates = [],
}: AdminExecutiveKpiStripProps) {
  const { language, tr } = useI18n();
  const { currency, exchangeRate, formatPrice } = useCurrency();
  const formattedOtRate = formatHourlyRate(50000, currency, language, exchangeRate);

  const metrics = useMemo(() => {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const revDays = Array.from({ length: 7 }, () => 0);
    const orderDays = Array.from({ length: 7 }, () => 0);
    let revCurr7 = 0;
    let revPrev7 = 0;
    let ordCurr7 = 0;
    let ordPrev7 = 0;
    let comboOrdersCurr7 = 0;
    let comboOrdersPrev7 = 0;

    const activeOrders = orders.filter((o) => o.status !== 'cancelled');
    for (const o of activeOrders) {
      const ts = getOrderTimestampValue(o);
      if (!Number.isFinite(ts) || ts <= 0) continue;
      const ageDays = Math.floor((now - ts) / dayMs);
      const qtySum = (o.items || []).reduce((s, it) => s + Math.max(0, Number(it.quantity) || 0), 0);
      const isCombo = qtySum >= 2 || (Number(o.comboDiscount) || 0) > 0;
      const amount = Number.isFinite(o.total) ? Math.max(0, o.total) : 0;

      if (ageDays >= 0 && ageDays < 7) {
        const bucket = 6 - ageDays;
        revDays[bucket] += amount;
        orderDays[bucket] += 1;
        revCurr7 += amount;
        ordCurr7 += 1;
        if (isCombo) comboOrdersCurr7 += 1;
      } else if (ageDays >= 7 && ageDays < 14) {
        revPrev7 += amount;
        ordPrev7 += 1;
        if (isCombo) comboOrdersPrev7 += 1;
      }
    }

    for (const r of posReceipts) {
      const ts = r.createdAt ? Date.parse(r.createdAt) : 0;
      if (!Number.isFinite(ts) || ts <= 0) continue;
      const ageDays = Math.floor((now - ts) / dayMs);
      const amount = Number.isFinite(r.total) ? Math.max(0, r.total) : 0;
      if (ageDays >= 0 && ageDays < 7) {
        const bucket = 6 - ageDays;
        revDays[bucket] += amount;
        orderDays[bucket] += 1;
        revCurr7 += amount;
        ordCurr7 += 1;
      } else if (ageDays >= 7 && ageDays < 14) {
        revPrev7 += amount;
        ordPrev7 += 1;
      }
    }

    const aovCurr7 = ordCurr7 > 0 ? Math.round(revCurr7 / ordCurr7) : 0;
    const aovPrev7 = ordPrev7 > 0 ? Math.round(revPrev7 / ordPrev7) : 0;
    const comboShareCurr = ordCurr7 > 0 ? Math.round((comboOrdersCurr7 / ordCurr7) * 100) : 0;
    const comboSharePrev = ordPrev7 > 0 ? Math.round((comboOrdersPrev7 / ordPrev7) * 100) : 0;

    const approvedOtFromRequests = otRequests
      .filter((r) => r.status === 'approved')
      .reduce((s, r) => s + (Number.isFinite(r.estimatedPay) ? Math.max(0, r.estimatedPay) : 0), 0);
    const approvedOtFromPayslips = payslips.reduce(
      (s, p) => s + (Number.isFinite(p.overtimePay) ? Math.max(0, p.overtimePay) : 0),
      0,
    );
    const approvedOtPay = approvedOtFromRequests > 0 ? approvedOtFromRequests : approvedOtFromPayslips;
    const kolCommission = affiliates.reduce(
      (s, a) => s + (Number.isFinite(a.commissionTotal) ? Math.max(0, a.commissionTotal) : 0),
      0,
    );

    const aovSpark = revDays.map((rev, idx) => (orderDays[idx] > 0 ? Math.round(rev / orderDays[idx]) : 0));

    return {
      revCurr7,
      revPrev7,
      revDays,
      ordCurr7,
      ordPrev7,
      orderDays,
      aovCurr7,
      aovPrev7,
      aovSpark,
      comboShareCurr,
      comboSharePrev,
      approvedOtPay,
      kolCommission,
    };
  }, [orders, posReceipts, otRequests, payslips, affiliates]);

  const animRevCurr7 = useCountUp(metrics.revCurr7);
  const animOrdCurr7 = useCountUp(metrics.ordCurr7);
  const animAovCurr7 = useCountUp(metrics.aovCurr7);
  const animOtAndKol = useCountUp(metrics.approvedOtPay + metrics.kolCommission);

  return (
    <section
      aria-label={tr('Chỉ số hiệu suất 7 ngày', '7-Day Executive KPIs')}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('Doanh thu 7 ngày', '7-Day Revenue')}
          </span>
          <DeltaPill current={metrics.revCurr7} previous={metrics.revPrev7} />
        </div>
        <div className="mt-2.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">
              {formatPrice(animRevCurr7)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
              {tr('Kỳ trước', 'Prev 7d')}: {formatPrice(metrics.revPrev7)}
            </p>
          </div>
          <MiniSparkline values={metrics.revDays} strokeColor="#3B82F6" />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('Đơn Web + POS (7 ngày)', 'Web + POS Orders (7d)')}
          </span>
          <DeltaPill current={metrics.ordCurr7} previous={metrics.ordPrev7} />
        </div>
        <div className="mt-2.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">
              {animOrdCurr7}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
              {tr('Kỳ trước', 'Prev 7d')}: {metrics.ordPrev7} {tr('đơn', 'orders')}
            </p>
          </div>
          <MiniSparkline values={metrics.orderDays} strokeColor="#14B8A6" />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('Giá trị đơn TB / Combo', 'Avg Order / Combo Share')}
          </span>
          <DeltaPill current={metrics.aovCurr7} previous={metrics.aovPrev7} />
        </div>
        <div className="mt-2.5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">
              {formatPrice(animAovCurr7)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
              {tr('Tỷ lệ đơn Combo 2–3 áo', '2–3 Tee Combo Share')}:{' '}
              <strong className="text-slate-700 dark:text-zinc-200">{metrics.comboShareCurr}%</strong>
              {metrics.comboSharePrev > 0 ? ` (${metrics.comboSharePrev}%)` : ''}
            </p>
          </div>
          <MiniSparkline values={metrics.aovSpark} strokeColor="#A1A1AA" />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            {tr('OT đã duyệt & Hoa hồng KOL', 'Approved OT & KOL')}
          </span>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 tabular-nums dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            {formattedOtRate}
          </span>
        </div>
        <div className="mt-2.5 space-y-1">
          <p className="truncate font-mono text-lg font-extrabold text-slate-900 tabular-nums dark:text-zinc-100">
            {formatPrice(animOtAndKol)}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
            OT: {formatPrice(metrics.approvedOtPay)} · KOL: {formatPrice(metrics.kolCommission)}
          </p>
        </div>
      </div>
    </section>
  );
}

/* Slide-over Quick Restock Drawer (Low-Stock <= 5 units) */
interface AdminQuickRestockDrawerProps {
  open: boolean;
  onClose: () => void;
  items: LowStockTarget[];
  onQuickRestock: (input: {
    productId: string;
    delta: number;
    type: 'adjust' | 'restock' | 'return' | 'sale';
    reason: string;
    variantKey?: string;
  }) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AdminQuickRestockDrawer({
  open,
  onClose,
  items,
  onQuickRestock,
  onNotify,
}: AdminQuickRestockDrawerProps) {
  const { language, tr } = useI18n();
  const { isDemoMode, notifyDemoSimulated } = useDemoMode();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [customQty, setCustomQty] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleRestock = async (item: LowStockTarget, delta: number) => {
    const safeDelta = Math.max(1, Math.min(500, Math.floor(delta)));
    if (isDemoMode) {
      notifyDemoSimulated(
        tr(`Nhập nhanh +${safeDelta} cho ${item.productName}`, `Quick restock +${safeDelta} for ${item.productName}`),
      );
      return;
    }
    setBusyKey(item.key);
    try {
      await onQuickRestock({
        productId: item.productId,
        delta: safeDelta,
        type: 'restock',
        variantKey: variantStockKey(item.color, item.size),
        reason: `Nhập nhanh từ cảnh báo tồn thấp (${item.sku} · ${item.color} · ${item.size})`,
      });
      onNotify(
        tr(
          `Đã cộng +${safeDelta} cho ${item.productName} (${formatColorLabel(item.color, language)} · ${item.size}).`,
          `Added +${safeDelta} units to ${item.productName} (${formatColorLabel(item.color, language)} · ${item.size}).`,
        ),
        'success',
      );
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : tr('Không thể cập nhật tồn kho.', 'Unable to update stock.'),
        'error',
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <BodyPortal>
      <div
        data-drawer="edge"
        role="dialog"
        aria-modal="true"
        aria-label={tr('Nhập kho nhanh (Tồn ≤ 5)', 'Quick Restock Drawer (Stock ≤ 5)')}
        className="fixed inset-0 z-[65] flex justify-end bg-black/50 backdrop-blur-[1px]"
        onClick={onClose}
      >
        <aside
          onClick={(e) => e.stopPropagation()}
          className="soi-portal-in flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-zinc-800">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <h2 className="truncate font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {tr('Cảnh báo tồn thấp (≤ 5 chiếc)', 'Low-Stock Restock Queue (≤ 5 units)')}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-zinc-400">
                {tr(
                  `${items.length} biến thể cần bổ sung tồn kho ngay.`,
                  `${items.length} variants need immediate replenishment.`,
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng ngăn nhập kho nhanh', 'Close quick restock drawer')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-slate-500 dark:text-zinc-400">
                <PackagePlus className="h-7 w-7 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <p className="mt-2 font-semibold text-slate-800 dark:text-zinc-200">
                  {tr('Tất cả SKU đều đang vượt ngưỡng 5 chiếc.', 'All SKUs are comfortably above 5 units.')}
                </p>
              </div>
            ) : (
              items.map((item) => {
                const isBusy = busyKey === item.key;
                const val = customQty[item.key] ?? '15';
                return (
                  <div
                    key={item.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-zinc-100">{item.productName}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                          {item.sku} · {formatColorLabel(item.color, language)} · Size {item.size}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                          item.stock === 0
                            ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {item.stock === 0
                          ? tr('Hết hàng', 'Out of stock')
                          : tr(`Còn ${item.stock}`, `${item.stock} left`)}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      {[5, 10, 20].map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestock(item, qty)}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs font-bold text-slate-900 transition-colors hover:border-slate-900 hover:bg-slate-900 hover:text-white disabled:opacity-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-950"
                        >
                          +{qty}
                        </button>
                      ))}
                      <div className="ml-auto flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={500}
                          value={val}
                          onChange={(e) =>
                            setCustomQty((prev) => ({ ...prev, [item.key]: e.target.value }))
                          }
                          aria-label={tr('Số lượng nhập thêm', 'Custom restock quantity')}
                          className="h-8 w-16 rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs text-slate-900 tabular-nums focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestock(item, Number(val) || 10)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#141413] px-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-blue-500 dark:hover:text-white"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {tr('Nhập', 'Add')}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </BodyPortal>
  );
}

/* 1-Click Executive A4 Print/PDF Report Modal */
interface AdminExecutivePrintReportModalProps {
  open: boolean;
  onClose: () => void;
  brandName: string;
  hotline: string;
  orders: ReadonlyArray<Order>;
  posReceipts?: ReadonlyArray<PosReceiptLike>;
  products: ReadonlyArray<Product>;
  otRequests?: ReadonlyArray<OtRequestRecord>;
  payslips?: ReadonlyArray<PayslipRecord>;
  affiliates?: ReadonlyArray<AffiliateStat>;
  affiliatePayouts?: ReadonlyArray<AffiliatePayoutRequest>;
}

export function AdminExecutivePrintReportModal({
  open,
  onClose,
  brandName,
  hotline,
  orders,
  posReceipts = [],
  products,
  otRequests = [],
  payslips = [],
  affiliates = [],
  affiliatePayouts = [],
}: AdminExecutivePrintReportModalProps) {
  const { language, tr } = useI18n();
  const { currency, exchangeRate, formatPrice } = useCurrency();
  const formattedOtRate = formatHourlyRate(50000, currency, language, exchangeRate);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const report = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const cancelledOrders = orders.filter((o) => o.status === 'cancelled');
    const webRevenue = validOrders.reduce((s, o) => s + (Number.isFinite(o.total) ? Math.max(0, o.total) : 0), 0);
    const posRevenue = posReceipts.reduce((s, r) => s + (Number.isFinite(r.total) ? Math.max(0, r.total) : 0), 0);
    const totalRevenue = webRevenue + posRevenue;
    const totalOrders = validOrders.length + posReceipts.length;
    const aov = totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0;

    let comboOrders = 0;
    const skuMap = new Map<string, { name: string; sku: string; qty: number; revenue: number }>();

    for (const o of validOrders) {
      const orderQty = (o.items || []).reduce((s, it) => s + Math.max(0, Number(it.quantity) || 0), 0);
      if (orderQty >= 2 || (Number(o.comboDiscount) || 0) > 0) comboOrders += 1;
      for (const it of o.items || []) {
        const key = it.productId || it.name;
        const prod = products.find((p) => p.id === it.productId);
        const curr = skuMap.get(key) || {
          name: it.name,
          sku: prod?.sku || key.slice(0, 10).toUpperCase(),
          qty: 0,
          revenue: 0,
        };
        const q = Math.max(0, Number(it.quantity) || 0);
        const p = Math.max(0, Number(it.price) || 0);
        curr.qty += q;
        curr.revenue += q * p;
        skuMap.set(key, curr);
      }
    }

    for (const r of posReceipts) {
      for (const it of r.items || []) {
        const key = it.productId || it.name;
        const curr = skuMap.get(key) || {
          name: it.name,
          sku: it.sku || key.slice(0, 10).toUpperCase(),
          qty: 0,
          revenue: 0,
        };
        const q = Math.max(0, Number(it.quantity) || 0);
        const p = Math.max(0, Number(it.unitPrice) || 0);
        curr.qty += q;
        curr.revenue += q * p;
        skuMap.set(key, curr);
      }
    }

    const topSkus = Array.from(skuMap.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);

    const comboSharePct = validOrders.length > 0 ? Math.round((comboOrders / validOrders.length) * 100) : 0;
    const approvedOtRecords = otRequests.filter((r) => r.status === 'approved');
    const approvedOtHoursFromReq = approvedOtRecords.reduce(
      (s, r) => s + (Number.isFinite(r.hours) ? r.hours : 0),
      0,
    );
    const approvedOtPayFromReq = approvedOtRecords.reduce(
      (s, r) => s + (Number.isFinite(r.estimatedPay) ? r.estimatedPay : 0),
      0,
    );
    const approvedOtHoursFromSlips = payslips.reduce(
      (s, p) => s + (Number.isFinite(p.overtimeHours) ? Math.max(0, p.overtimeHours) : 0),
      0,
    );
    const approvedOtPayFromSlips = payslips.reduce(
      (s, p) => s + (Number.isFinite(p.overtimePay) ? Math.max(0, p.overtimePay) : 0),
      0,
    );
    const approvedOtHours = approvedOtHoursFromReq > 0 ? approvedOtHoursFromReq : approvedOtHoursFromSlips;
    const approvedOtPay = approvedOtPayFromReq > 0 ? approvedOtPayFromReq : approvedOtPayFromSlips;
    const totalPayroll = payslips.reduce(
      (s, p) => s + (Number.isFinite(p.netPay) ? Math.max(0, p.netPay) : 0),
      0,
    );
    const kolCommissionEarned = affiliates.reduce(
      (s, a) => s + (Number.isFinite(a.commissionTotal) ? Math.max(0, a.commissionTotal) : 0),
      0,
    );
    const kolPayoutPaid = affiliatePayouts
      .filter((p) => p.status === 'paid')
      .reduce((s, p) => s + (Number.isFinite(p.amount) ? Math.max(0, p.amount) : 0), 0);

    return {
      webRevenue,
      posRevenue,
      totalRevenue,
      totalOrders,
      cancelledCount: cancelledOrders.length,
      aov,
      comboOrders,
      comboSharePct,
      topSkus,
      approvedOtHours: Math.round(approvedOtHours * 10) / 10,
      approvedOtPay,
      totalPayroll,
      kolCommissionEarned,
      kolPayoutPaid,
      activeKolCount: affiliates.filter((a) => a.active).length,
    };
  }, [orders, posReceipts, products, otRequests, payslips, affiliates, affiliatePayouts]);

  if (!open) return null;

  const generatedAt = new Date().toLocaleString(language === 'en' ? 'en-US' : 'vi-VN');

  return (
    <BodyPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('Báo cáo Điều hành A4', 'Executive A4 Management Report')}
        className="executive-a4-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 sm:p-6"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="executive-a4-shell flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 print:hidden dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-slate-700 dark:text-zinc-300" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Báo cáo Quản trị Điều hành (Khổ A4)', 'Executive Management Report (A4 Print / PDF)')}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-blue-500 dark:hover:text-white"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('In / Lưu PDF A4', 'Print / Save A4 PDF')}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={tr('Đóng báo cáo', 'Close report')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="executive-a4-stage flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-6 dark:bg-zinc-950 dark:text-zinc-100">
            <article className="executive-a4-sheet mx-auto max-w-[210mm] rounded-lg border border-slate-200 bg-white p-6 text-[#111827] shadow-sm sm:p-8">
              <header className="flex items-start justify-between gap-4 border-b-2 border-[#111827] pb-4">
                <div>
                  <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                    {tr('BÁO CÁO ĐIỀU HÀNH TỔNG HỢP', 'EXECUTIVE MANAGEMENT SUMMARY')}
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-[#111827]">
                    {brandName || 'SỢI STORE'}
                  </h1>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Hotline: {hotline || '0938 906 681'} · {tr('Xuất lúc', 'Generated')}: {generatedAt}
                  </p>
                </div>
                <div className="text-right font-mono text-[11px] text-slate-600 tabular-nums">
                  <p className="font-bold text-[#111827]">A4 PORTRAIT · 12MM</p>
                  <p>
                    {tr(
                      `Quy tắc OT: ${formattedOtRate} (Đã duyệt)`,
                      `OT Rate: ${formattedOtRate} (Approved)`,
                    )}
                  </p>
                </div>
              </header>

              <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {tr('Tổng doanh thu (Web+POS)', 'Total Revenue (Web+POS)')}
                  </p>
                  <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
                    {formatPrice(report.totalRevenue)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                    Web: {formatPrice(report.webRevenue)} · POS: {formatPrice(report.posRevenue)}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {tr('Tổng đơn & AOV', 'Orders & AOV')}
                  </p>
                  <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
                    {report.totalOrders} · {formatPrice(report.aov)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                    {tr('Đơn hủy', 'Cancelled')}: {report.cancelledCount}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {tr('Tỷ trọng Combo 2–3 áo', '2–3 Tee Combo Share')}
                  </p>
                  <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
                    {report.comboSharePct}%
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                    {report.comboOrders} {tr('đơn combo', 'combo orders')}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {tr('Quỹ lương & OT duyệt', 'Payroll & Approved OT')}
                  </p>
                  <p className="mt-1 font-mono text-base font-extrabold text-[#111827] tabular-nums">
                    {formatPrice(report.totalPayroll + report.approvedOtPay)}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
                    OT: {report.approvedOtHours}h ({formatPrice(report.approvedOtPay)})
                  </p>
                </div>
              </section>

              <section className="mt-6">
                <h3 className="border-b border-slate-200 pb-1.5 font-display text-xs font-bold uppercase tracking-wider text-slate-700">
                  {tr('Top SKU bán chạy (Web + POS)', 'Top Performing SKUs (Web + POS)')}
                </h3>
                <table className="mt-2 w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[10px] uppercase text-slate-500">
                      <th className="py-1.5 pr-2">#</th>
                      <th className="py-1.5 pr-2">SKU</th>
                      <th className="py-1.5 pr-2">{tr('Sản phẩm', 'Product')}</th>
                      <th className="py-1.5 pr-2 text-right">{tr('SL bán', 'Units')}</th>
                      <th className="py-1.5 text-right">{tr('Doanh thu', 'Revenue')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.topSkus.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 text-center text-slate-400">
                          {tr('Chưa có dữ liệu đơn hàng trong kỳ.', 'No SKU sales recorded in this period.')}
                        </td>
                      </tr>
                    ) : (
                      report.topSkus.map((sku, idx) => (
                        <tr key={sku.sku + sku.name} className="border-b border-slate-100">
                          <td className="py-1.5 pr-2 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                          <td className="py-1.5 pr-2 font-mono text-[11px] text-slate-600">{sku.sku}</td>
                          <td className="py-1.5 pr-2 font-medium text-slate-900">{sku.name}</td>
                          <td className="py-1.5 pr-2 text-right font-mono tabular-nums">{sku.qty}</td>
                          <td className="py-1.5 text-right font-mono font-semibold tabular-nums">
                            {formatPrice(sku.revenue)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>

              <section className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="font-display text-xs font-bold uppercase tracking-wide text-slate-700">
                    {tr('Nhân sự & Tăng ca (OT đã duyệt)', 'Workforce & Approved Overtime')}
                  </h4>
                  <dl className="mt-2 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-600">{tr('Tổng bảng lương đã chốt', 'Finalized Payroll')}</dt>
                      <dd className="font-mono font-bold tabular-nums">{formatPrice(report.totalPayroll)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">
                        {tr(
                          `Giờ OT đã duyệt (${formattedOtRate})`,
                          `Approved OT Hours (${formattedOtRate})`,
                        )}
                      </dt>
                      <dd className="font-mono font-bold tabular-nums">{report.approvedOtHours}h</dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-100 pt-1.5">
                      <dt className="font-semibold text-slate-800">{tr('Tiền OT đã duyệt', 'Approved OT Payout')}</dt>
                      <dd className="font-mono font-extrabold tabular-nums">{formatPrice(report.approvedOtPay)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5">
                  <h4 className="font-display text-xs font-bold uppercase tracking-wide text-slate-700">
                    {tr('Hiệu suất Kênh KOL / Affiliate', 'KOL & Affiliate Performance')}
                  </h4>
                  <dl className="mt-2 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-slate-600">{tr('KOL đang hoạt động', 'Active KOL Partners')}</dt>
                      <dd className="font-mono font-bold tabular-nums">{report.activeKolCount}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600">{tr('Tổng hoa hồng ghi nhận', 'Total Commission Accrued')}</dt>
                      <dd className="font-mono font-bold tabular-nums">{formatPrice(report.kolCommissionEarned)}</dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-100 pt-1.5">
                      <dt className="font-semibold text-slate-800">{tr('Đã duyệt / chi trả', 'Approved / Paid Out')}</dt>
                      <dd className="font-mono font-extrabold tabular-nums">{formatPrice(report.kolPayoutPaid)}</dd>
                    </div>
                  </dl>
                </div>
              </section>
            </article>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
