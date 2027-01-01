import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useBranding } from '../contexts/BrandingContext';
import { useI18n } from '../contexts/LanguageContext';
import type { Product, ShopInfo, SizeOption } from '../types';
import { formatVND, getVariantStock, variantStockKey } from '../utils/commerce';
import { buildVietQrImageUrl } from '../utils/shopInfo';
import {
  buildLiveOrderCloseMessage,
  formatCountdownMmSs,
  getLiveHoldRemainingMs,
  parseLiveOrderLine,
  type LiveOrderHold,
} from '../utils/growthAutomation';

interface AdminLiveModePanelProps {
  products: Product[];
  shopInfo: ShopInfo;
  adminName: string;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onOrderConfirmed?: () => void;
}

export function AdminLiveModePanel({
  products,
  shopInfo,
  adminName,
  notify,
  onOrderConfirmed,
}: AdminLiveModePanelProps) {
  const { getAdminAuthHeaders, recordInventoryAdjustment } = useApp();
  const { branding } = useBranding();
  const { tr, language } = useI18n();
  const [commandInput, setCommandInput] = useState('');
  const [quickSku, setQuickSku] = useState(() => products[0]?.sku || '');
  const [quickColor, setQuickColor] = useState(() => products[0]?.colors?.[0]?.name || 'Đen');
  const [quickSize, setQuickSize] = useState<SizeOption>(() => products[0]?.sizes?.[1] || products[0]?.sizes?.[0] || 'M');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickName, setQuickName] = useState('');

  const [holds, setHolds] = useState<LiveOrderHold[]>([]);
  const [selectedHoldId, setSelectedHoldId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyHoldId, setBusyHoldId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const autoRestoredIdsRef = useRef<Set<string>>(new Set());

  const activeProducts = useMemo(() => products.filter((p) => p.active !== false), [products]);
  const selectedQuickProduct = useMemo(
    () => activeProducts.find((p) => p.sku === quickSku) || activeProducts[0] || null,
    [activeProducts, quickSku],
  );

  useEffect(() => {
    if (selectedQuickProduct) {
      setQuickSku(selectedQuickProduct.sku);
      if (selectedQuickProduct.colors?.length && !selectedQuickProduct.colors.some((c) => c.name === quickColor)) {
        setQuickColor(selectedQuickProduct.colors[0].name);
      }
      if (selectedQuickProduct.sizes?.length && !selectedQuickProduct.sizes.includes(quickSize)) {
        setQuickSize(selectedQuickProduct.sizes[0]);
      }
    }
  }, [selectedQuickProduct, quickColor, quickSize]);

  // 1-second timer tick for 15:00 countdown
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const restoreExpiredHoldStock = useCallback(
    async (hold: LiveOrderHold) => {
      if (autoRestoredIdsRef.current.has(hold.id) || hold.inventoryRestored) return;
      autoRestoredIdsRef.current.add(hold.id);
      try {
        const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
        const resp = await fetch(`/api/features/live-holds/${encodeURIComponent(hold.id)}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ action: 'expire' }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          holds?: LiveOrderHold[];
          needsRestock?: boolean;
        };
        if (resp.ok && data.needsRestock) {
          await recordInventoryAdjustment({
            productId: hold.productId,
            delta: hold.quantity,
            type: 'return',
            reason: `Hết hạn giữ kho Live 15p #${hold.holdCode} — tự động hoàn kho`,
            variantKey: variantStockKey(hold.color, hold.size),
          });
          notify(
            tr(
              `Đơn Live #${hold.holdCode} quá 15 phút chưa CK — đã tự hoàn ${hold.quantity} áo về kho.`,
              `Live hold #${hold.holdCode} expired after 15m unpaid — auto-restocked ${hold.quantity} item(s).`,
            ),
            'info',
          );
        }
        if (Array.isArray(data.holds)) {
          setHolds(data.holds);
        }
      } catch {
        autoRestoredIdsRef.current.delete(hold.id);
      }
    },
    [getAdminAuthHeaders, recordInventoryAdjustment, notify, tr],
  );

  const loadHolds = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/live-holds', { headers });
      if (!resp.ok) return;
      const data = (await resp.json()) as { holds?: LiveOrderHold[] };
      if (Array.isArray(data.holds)) {
        setHolds(data.holds);
        if (!selectedHoldId && data.holds[0]) {
          setSelectedHoldId(data.holds[0].id);
        }
      }
    } catch {
      // ignore initial error
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, selectedHoldId]);

  useEffect(() => {
    void loadHolds();
  }, [loadHolds]);

  // Auto-release expired holds & return variant stock once 15:00 hits 00:00
  useEffect(() => {
    const overdue = holds.filter(
      (h) =>
        (h.status === 'holding' && getLiveHoldRemainingMs(h.expiresAt, nowMs) <= 0) ||
        (h.status === 'expired' && !h.inventoryRestored),
    );
    for (const h of overdue) {
      if (!autoRestoredIdsRef.current.has(h.id)) {
        void restoreExpiredHoldStock(h);
      }
    }
  }, [holds, nowMs, restoreExpiredHoldStock]);

  const parsedPreview = useMemo(
    () => (commandInput.trim() ? parseLiveOrderLine(commandInput, activeProducts) : null),
    [commandInput, activeProducts],
  );

  const handleCreateHoldFromLine = async (rawLine: string) => {
    const parsed = parseLiveOrderLine(rawLine, activeProducts);
    if (!parsed.ok || !parsed.product || !parsed.size || !parsed.customerPhone || !parsed.color) {
      notify(
        parsed.error
          ? language === 'en'
            ? tr('Cú pháp chốt đơn chưa hợp lệ.', 'Invalid live order syntax.')
            : parsed.error
          : tr('Cú pháp chốt đơn chưa hợp lệ.', 'Invalid live order syntax.'),
        'error',
      );
      return;
    }

    const stockLeft = getVariantStock(parsed.product, parsed.color, parsed.size);
    if (stockLeft <= 0) {
      notify(
        tr(
          `Biến thể ${parsed.product.sku} (${parsed.color} / Size ${parsed.size}) đã hết tồn kho!`,
          `Variant ${parsed.product.sku} (${parsed.color} / Size ${parsed.size}) is out of stock.`,
        ),
        'error',
      );
      return;
    }

    setSubmitting(true);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch('/api/features/live-holds', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          productId: parsed.product.id,
          sku: parsed.product.sku,
          productName: parsed.product.name,
          color: parsed.color,
          size: parsed.size,
          quantity: parsed.quantity || 1,
          unitPrice: parsed.product.price,
          customerPhone: parsed.customerPhone,
          customerName: parsed.customerName || 'Khách Live',
          createdBy: adminName || 'Admin',
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        hold?: LiveOrderHold;
        holds?: LiveOrderHold[];
        error?: string;
      };
      if (!resp.ok || !data.hold) {
        throw new Error(data.error || tr('Không thể tạo đơn giữ kho Live.', 'Unable to create Live stock hold.'));
      }

      // Deduct temporary variant stock immediately
      await recordInventoryAdjustment({
        productId: parsed.product.id,
        delta: -(parsed.quantity || 1),
        type: 'sale',
        reason: `Giữ kho Livestream 15p #${data.hold.holdCode} (${parsed.customerPhone})`,
        variantKey: variantStockKey(parsed.color, parsed.size),
      });

      if (Array.isArray(data.holds)) {
        setHolds(data.holds);
      } else {
        setHolds((prev) => [data.hold!, ...prev]);
      }
      setSelectedHoldId(data.hold.id);
      setCommandInput('');
      setQuickPhone('');
      setQuickName('');
      notify(
        tr(
          `Đã giữ kho 15 phút cho #${data.hold.holdCode} (${parsed.product.sku} · ${parsed.color} · ${parsed.size})!`,
          `Reserved stock for 15 minutes on #${data.hold.holdCode} (${parsed.product.sku} · ${parsed.color} · ${parsed.size}).`,
        ),
        'success',
      );
      inputRef.current?.focus();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : tr('Lỗi tạo đơn Live.', 'Failed to create Live order.'),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLineForm = (e: React.FormEvent) => {
    e.preventDefault();
    void handleCreateHoldFromLine(commandInput);
  };

  const handleQuickFillAndSubmit = () => {
    if (!selectedQuickProduct) return;
    const line = [
      selectedQuickProduct.sku,
      quickColor.replace(/\s+/g, ''),
      quickSize,
      quickPhone.trim(),
      quickName.trim(),
    ]
      .filter(Boolean)
      .join(' ');
    if (!quickPhone.trim()) {
      setCommandInput(`${selectedQuickProduct.sku} ${quickColor} ${quickSize} `);
      inputRef.current?.focus();
      notify(
        tr(
          'Đã điền SKU/Màu/Size — nhập thêm SĐT khách rồi bấm Enter!',
          'Filled SKU/Color/Size — enter customer phone and press Enter.',
        ),
        'info',
      );
      return;
    }
    void handleCreateHoldFromLine(line);
  };

  const handleConfirmHold = async (hold: LiveOrderHold) => {
    setBusyHoldId(hold.id);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch(`/api/features/live-holds/${encodeURIComponent(hold.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ action: 'confirm' }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        hold?: LiveOrderHold;
        holds?: LiveOrderHold[];
        error?: string;
      };
      if (!resp.ok || !data.hold) {
        throw new Error(data.error || tr('Không thể xác nhận đơn Live.', 'Unable to confirm Live order.'));
      }
      if (Array.isArray(data.holds)) setHolds(data.holds);
      notify(
        tr(
          `Đã xác nhận CK & chốt đơn #${data.hold.holdCode} (Phiếu ${data.hold.receiptCode}).`,
          `Payment confirmed & order #${data.hold.holdCode} finalized (Receipt ${data.hold.receiptCode}).`,
        ),
        'success',
      );
      onOrderConfirmed?.();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : tr('Lỗi xác nhận đơn.', 'Failed to confirm order.'),
        'error',
      );
    } finally {
      setBusyHoldId(null);
    }
  };

  const handleCancelAndRestock = async (hold: LiveOrderHold) => {
    setBusyHoldId(hold.id);
    try {
      const headers = { 'Content-Type': 'application/json', ...(await getAdminAuthHeaders()) };
      const resp = await fetch(`/api/features/live-holds/${encodeURIComponent(hold.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ action: 'cancel' }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        hold?: LiveOrderHold;
        holds?: LiveOrderHold[];
        needsRestock?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.hold) {
        throw new Error(data.error || tr('Không thể hủy đơn giữ chỗ.', 'Unable to cancel hold order.'));
      }
      if (data.needsRestock) {
        autoRestoredIdsRef.current.add(hold.id);
        await recordInventoryAdjustment({
          productId: hold.productId,
          delta: hold.quantity,
          type: 'return',
          reason: `Hủy đơn Live #${hold.holdCode} — hoàn kho biến thể`,
          variantKey: variantStockKey(hold.color, hold.size),
        });
      }
      if (Array.isArray(data.holds)) setHolds(data.holds);
      notify(
        tr(
          `Đã hủy #${hold.holdCode} và hoàn ${hold.quantity} áo về kho ${hold.color} / ${hold.size}.`,
          `Cancelled #${hold.holdCode} and restocked ${hold.quantity} item(s) to ${hold.color} / ${hold.size}.`,
        ),
        'info',
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : tr('Lỗi hủy đơn.', 'Failed to cancel order.'),
        'error',
      );
    } finally {
      setBusyHoldId(null);
    }
  };

  const handleCopyCloseMessage = (hold: LiveOrderHold) => {
    const msg = buildLiveOrderCloseMessage(hold, shopInfo);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(msg)
        .then(() =>
          notify(
            tr(
              `Đã sao chép tin chốt đơn #${hold.holdCode} để dán vào Zalo/comment!`,
              `Copied reply message for #${hold.holdCode} to paste in Zalo/comments.`,
            ),
            'success',
          ),
        )
        .catch(() =>
          notify(
            tr('Không thể sao chép tự động, vui lòng thử lại.', 'Auto-copy failed. Please try again.'),
            'error',
          ),
        );
    } else {
      notify(
        tr('Trình duyệt không hỗ trợ sao chép tự động.', 'Clipboard copy is not supported in this browser.'),
        'error',
      );
    }
  };

  const activeHold = useMemo(
    () => holds.find((h) => h.id === selectedHoldId) || holds.find((h) => h.status === 'holding') || holds[0] || null,
    [holds, selectedHoldId],
  );

  const holdingCount = useMemo(() => holds.filter((h) => h.status === 'holding').length, [holds]);
  const confirmedCount = useMemo(() => holds.filter((h) => h.status === 'confirmed').length, [holds]);

  const activeQrUrl = useMemo(() => {
    if (!activeHold) return '';
    return buildVietQrImageUrl({
      bankCode: branding.bankCode || shopInfo.bankCode || 'VCB',
      accountNumber: branding.bankAccountNo || shopInfo.accountNumber || '',
      accountName: branding.bankAccountName || shopInfo.accountName || branding.brandName || shopInfo.brandName || 'SOI STORE',
      amount: activeHold.totalAmount,
      transferContent: `${shopInfo.transferPrefix || 'SOI'} ${activeHold.holdCode}`,
    });
  }, [activeHold, branding, shopInfo]);

  return (
    <div className="space-y-5">
      {/* High-speed Live Mode Header & 1-line command bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <Radio className="h-4.5 w-4.5 animate-pulse" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-bold text-slate-900 break-words dark:text-zinc-100">
                {tr('Chế độ Chốt đơn Livestream (Giữ kho 15 phút)', 'Livestream Order Mode (15-min Hold)')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {tr('Nhập 1 dòng rồi bấm ', 'Enter 1 line and press ')}
                <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100">Enter</kbd>
                {tr(' để trừ kho tạm, bật đồng hồ 15:00 & tạo VietQR.', ' to hold stock, start the 15:00 timer & generate VietQR.')}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-bold text-amber-800 tabular-nums dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-300">
              {tr('Đang giữ kho:', 'Holding:')} {holdingCount}
            </span>
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800 tabular-nums dark:border-emerald-500/35 dark:bg-emerald-950/50 dark:text-emerald-300">
              {tr('Đã chốt CK:', 'Confirmed:')} {confirmedCount}
            </span>
            <button
              type="button"
              onClick={() => void loadHolds()}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:border-slate-400 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {tr('Đồng bộ', 'Sync')}
            </button>
          </div>
        </div>

        {/* 1-Line Quick Command Bar */}
        <form onSubmit={handleSubmitLineForm} className="space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Zap className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-rose-500" />
              <input
                ref={inputRef}
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder={tr('VD: SOI-001 DEN M 0901234567 Minh (SKU MÀU SIZE SĐT [TÊN])', 'e.g. SOI-001 DEN M 0901234567 Minh (SKU COLOR SIZE PHONE [NAME])')}
                aria-label={tr('Nhập cú pháp chốt đơn livestream 1 dòng', 'Enter 1-line livestream order command')}
                className="h-11 w-full rounded-xl border-2 border-slate-900 bg-slate-50 pl-10 pr-4 font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-950"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !commandInput.trim()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {submitting ? tr('Đang giữ kho...', 'Holding...') : tr('Chốt & Giữ kho 15p (Enter)', 'Hold Stock 15m (Enter)')}
            </button>
          </div>

          {parsedPreview && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                parsedPreview.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200'
              }`}
            >
              {parsedPreview.ok && parsedPreview.product ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {tr('Nhận diện:', 'Matched:')} <strong>{parsedPreview.product.name}</strong> ({parsedPreview.sku}) · {tr('Màu', 'Color')}{' '}
                    <strong>{parsedPreview.color}</strong> · Size <strong>{parsedPreview.size}</strong> · {tr('Khách', 'Customer')}{' '}
                    <strong>{parsedPreview.customerName}</strong> ({parsedPreview.customerPhone})
                  </span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatVND(parsedPreview.product.price)} · {tr('Tồn:', 'Stock:')}{' '}
                    {getVariantStock(parsedPreview.product, parsedPreview.color || '', parsedPreview.size || 'M')}
                  </span>
                </div>
              ) : (
                <span>{parsedPreview.error}</span>
              )}
            </div>
          )}
        </form>

        {/* Quick 1-click SKU / Color / Size selector bar */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            {tr('Chọn nhanh SKU / Màu / Size khi đọc comment', 'Quick pick SKU / Color / Size')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {activeProducts.slice(0, 8).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setQuickSku(p.sku);
                  setQuickColor(p.colors?.[0]?.name || 'Mặc định');
                  setQuickSize(p.sizes?.[1] || p.sizes?.[0] || 'M');
                }}
                className={`h-8 rounded-lg border px-2.5 font-mono text-xs font-semibold transition-colors ${
                  selectedQuickProduct?.id === p.id
                    ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500'
                }`}
              >
                {p.sku} · {formatVND(p.price)}
              </button>
            ))}
          </div>

          {selectedQuickProduct && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <div className="flex flex-wrap items-center gap-1.5 lg:col-span-4">
                {(selectedQuickProduct.colors?.length
                  ? selectedQuickProduct.colors
                  : [{ name: 'Mặc định', hex: '#141413' }]
                ).map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setQuickColor(c.name)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                      quickColor === c.name
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8] dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-700 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200'
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full border border-black/20 dark:border-white/25" style={{ backgroundColor: c.hex }} />
                    {c.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 lg:col-span-3">
                {(selectedQuickProduct.sizes || ['S', 'M', 'L', 'XL']).map((sz) => {
                  const qtyLeft = getVariantStock(selectedQuickProduct, quickColor, sz);
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setQuickSize(sz)}
                      className={`h-8 rounded-lg border px-2.5 font-mono text-xs font-bold ${
                        quickSize === sz
                          ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                          : 'border-slate-200 bg-white text-slate-700 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200'
                      }`}
                    >
                      {sz} <span className="font-normal opacity-75">({qtyLeft})</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-2 lg:col-span-5">
                <input
                  type="tel"
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                  placeholder={tr('SĐT khách (09...)', 'Phone (09...)')}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder={tr('Tên (tuỳ chọn)', 'Name (optional)')}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={handleQuickFillAndSubmit}
                  disabled={submitting}
                  className="h-8 shrink-0 rounded-lg bg-[#1D4ED8] px-3 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {quickPhone.trim() ? tr('Tạo ngay', 'Create') : tr('Điền dòng', 'Fill line')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: Active VietQR + Copy Box (left) & Live Holds Table (right) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* VietQR Payment & Copy Card */}
        <div className="xl:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
              <QrCode className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
              {tr('VietQR & Tin chốt đơn Live', 'VietQR & Order Reply')}
            </h3>
            {activeHold && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800 dark:bg-zinc-800 dark:text-zinc-100">
                #{activeHold.holdCode}
              </span>
            )}
          </div>

          {!activeHold ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs text-slate-500 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-400">
              {tr(
                'Nhập 1 dòng chốt đơn ở trên (VD: SOI-001 DEN M 0901234567 Minh) để tự động sinh mã VietQR và tin nhắn chốt đơn.',
                'Enter 1 order line above (e.g. SOI-001 DEN M 0901234567 Minh) to generate VietQR and reply message.',
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                <p className="font-bold text-slate-900 dark:text-zinc-100">
                  {activeHold.customerName} · <span className="font-mono">{activeHold.customerPhone}</span>
                </p>
                <p className="text-slate-600 dark:text-zinc-400">
                  {activeHold.productName} ({activeHold.sku}) — {activeHold.color} / Size {activeHold.size} × {activeHold.quantity}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-base font-extrabold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                    {formatVND(activeHold.totalAmount)}
                  </span>
                  {activeHold.status === 'holding' ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-900 tabular-nums dark:bg-amber-500/20 dark:text-amber-300">
                      <Clock className="h-3.5 w-3.5" />
                      {formatCountdownMmSs(getLiveHoldRemainingMs(activeHold.expiresAt, nowMs))}
                    </span>
                  ) : (
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        activeHold.status === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {activeHold.status === 'confirmed'
                        ? tr('Đã chốt CK', 'Paid & Confirmed')
                        : activeHold.status === 'expired'
                          ? tr('Hết hạn · Đã hoàn kho', 'Expired · Restocked')
                          : tr('Đã hủy · Đã hoàn kho', 'Cancelled · Restocked')}
                    </span>
                  )}
                </div>
              </div>

              {activeQrUrl ? (
                <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                  <div className="rounded-lg bg-white p-2">
                    <img
                      src={activeQrUrl}
                      alt={`VietQR ${activeHold.holdCode}`}
                      className="h-48 w-48 object-contain"
                    />
                  </div>
                  <p className="mt-1.5 text-center font-mono text-[11px] text-slate-600 dark:text-zinc-400">
                    {shopInfo.bankName} · {shopInfo.accountNumber || tr('Chưa cấu hình', 'Not configured')}
                  </p>
                  <p className="font-mono text-[11px] font-bold text-slate-900 dark:text-zinc-100">
                    {tr('ND:', 'Ref:')} {shopInfo.transferPrefix || 'SOI'} {activeHold.holdCode}
                  </p>
                </div>
              ) : (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-300">
                  {tr(
                    'Vui lòng nhập số tài khoản ngân hàng trong Cài đặt shop để hiện mã VietQR tự động.',
                    'Configure your bank account in Shop Settings to display VietQR automatically.',
                  )}
                </p>
              )}

              <button
                type="button"
                onClick={() => handleCopyCloseMessage(activeHold)}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-blue-500 dark:hover:text-white"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                {tr('Sao chép tin chốt đơn (Zalo / Comment)', 'Copy Order Reply (Zalo / Comment)')}
              </button>
            </div>
          )}
        </div>

        {/* Live Holds Queue Table */}
        <div className="xl:col-span-8 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <h3 className="min-w-0 flex-1 font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
              {tr(`Danh sách đơn Live giữ kho (${holds.length})`, `Active Live Holds (${holds.length})`)}
            </h3>
            <span className="self-start text-[11px] text-slate-500 sm:shrink-0 dark:text-zinc-400">
              {tr(
                'Quá 15:00 chưa xác nhận CK hệ thống tự động trả tồn kho biến thể',
                'Unpaid holds automatically release stock after 15:00',
              )}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-zinc-800">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                <tr>
                  <th className="whitespace-nowrap px-3.5 py-3">{tr('Mã / Khách', 'Code / Customer')}</th>
                  <th className="whitespace-nowrap px-3.5 py-3">{tr('Sản phẩm & Biến thể', 'Product & Variant')}</th>
                  <th className="whitespace-nowrap px-3.5 py-3 text-right">{tr('Tổng tiền', 'Total')}</th>
                  <th className="whitespace-nowrap px-3.5 py-3 text-center">{tr('Trạng thái giữ kho', 'Hold Status')}</th>
                  <th className="whitespace-nowrap px-3.5 py-3 text-right">{tr('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {holds.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400 dark:text-zinc-500">
                      {tr(
                        'Chưa có đơn Live nào trong phiên này. Nhập dòng đầu tiên ở trên để bắt đầu giữ kho!',
                        'No live orders in this session yet. Enter a line above to start holding stock.',
                      )}
                    </td>
                  </tr>
                ) : (
                  holds.map((h) => {
                    const remainingMs = getLiveHoldRemainingMs(h.expiresAt, nowMs);
                    const isUrgent = h.status === 'holding' && remainingMs > 0 && remainingMs < 3 * 60 * 1000;
                    const isSelected = activeHold?.id === h.id;
                    return (
                      <tr
                        key={h.id}
                        onClick={() => setSelectedHoldId(h.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-blue-50/60 dark:bg-blue-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-zinc-800/50'
                        }`}
                      >
                        <td className="px-3 py-3">
                          <p className="font-mono font-bold text-slate-900 dark:text-zinc-100">{h.holdCode}</p>
                          <p className="font-medium text-slate-700 dark:text-zinc-300">{h.customerName}</p>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">{h.customerPhone}</p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-slate-900 dark:text-zinc-100">{h.productName}</p>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                            <span className="font-mono font-semibold text-slate-700 dark:text-zinc-300">{h.sku}</span> · {h.color} · Size{' '}
                            <strong>{h.size}</strong> × {h.quantity}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono font-bold text-slate-900 tabular-nums dark:text-zinc-100">
                          {formatVND(h.totalAmount)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-center">
                          {h.status === 'holding' ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums ${
                                isUrgent
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                              }`}
                            >
                              <Clock className="h-3 w-3" />
                              {formatCountdownMmSs(remainingMs)}
                            </span>
                          ) : h.status === 'confirmed' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              {tr('Đã chốt CK', 'Confirmed')}
                            </span>
                          ) : h.status === 'expired' ? (
                            <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                              {tr('Hết 15p · Hoàn kho', 'Expired · Restocked')}
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                              {tr('Đã hủy · Hoàn kho', 'Cancelled · Restocked')}
                            </span>
                          )}
                        </td>
                        <td
                          className="whitespace-nowrap px-3 py-3 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyCloseMessage(h)}
                              title={tr('Sao chép tin chốt đơn', 'Copy reply message')}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-slate-400 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            {h.status === 'holding' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busyHoldId === h.id}
                                  onClick={() => void handleConfirmHold(h)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  {tr('Xác nhận đã CK / Chốt đơn', 'Confirm Paid')}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyHoldId === h.id}
                                  onClick={() => void handleCancelAndRestock(h)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  {tr('Hủy & Hoàn kho', 'Cancel & Restock')}
                                </button>
                              </>
                            )}
                          </div>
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
    </div>
  );
}
