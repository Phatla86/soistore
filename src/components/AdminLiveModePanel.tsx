import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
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
          notify(`Đơn Live #${hold.holdCode} quá 15 phút chưa CK — đã tự hoàn ${hold.quantity} áo về kho.`, 'info');
        }
        if (Array.isArray(data.holds)) {
          setHolds(data.holds);
        }
      } catch {
        autoRestoredIdsRef.current.delete(hold.id);
      }
    },
    [getAdminAuthHeaders, recordInventoryAdjustment, notify],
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
      notify(parsed.error || 'Cú pháp chốt đơn chưa hợp lệ.', 'error');
      return;
    }

    const stockLeft = getVariantStock(parsed.product, parsed.color, parsed.size);
    if (stockLeft <= 0) {
      notify(
        `Biến thể ${parsed.product.sku} (${parsed.color} / Size ${parsed.size}) đã hết tồn kho!`,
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
        throw new Error(data.error || 'Không thể tạo đơn giữ kho Live.');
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
        `Đã giữ kho 15 phút cho #${data.hold.holdCode} (${parsed.product.sku} · ${parsed.color} · ${parsed.size})!`,
        'success',
      );
      inputRef.current?.focus();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi tạo đơn Live.', 'error');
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
      notify('Đã điền SKU/Màu/Size — nhập thêm SĐT khách rồi bấm Enter!', 'info');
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
        throw new Error(data.error || 'Không thể xác nhận đơn Live.');
      }
      if (Array.isArray(data.holds)) setHolds(data.holds);
      notify(`Đã xác nhận CK & chốt đơn #${data.hold.holdCode} (Phiếu ${data.hold.receiptCode}).`, 'success');
      onOrderConfirmed?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi xác nhận đơn.', 'error');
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
        throw new Error(data.error || 'Không thể hủy đơn giữ chỗ.');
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
      notify(`Đã hủy #${hold.holdCode} và hoàn ${hold.quantity} áo về kho ${hold.color} / ${hold.size}.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi hủy đơn.', 'error');
    } finally {
      setBusyHoldId(null);
    }
  };

  const handleCopyCloseMessage = (hold: LiveOrderHold) => {
    const msg = buildLiveOrderCloseMessage(hold, shopInfo);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(msg)
        .then(() => notify(`Đã sao chép tin chốt đơn #${hold.holdCode} để dán vào Zalo/comment!`, 'success'))
        .catch(() => notify('Không thể sao chép tự động, vui lòng thử lại.', 'error'));
    } else {
      notify('Trình duyệt không hỗ trợ sao chép tự động.', 'error');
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
      bankCode: shopInfo.bankCode || 'VCB',
      accountNumber: shopInfo.accountNumber || '',
      accountName: shopInfo.accountName || shopInfo.brandName || 'SOI STORE',
      amount: activeHold.totalAmount,
      transferContent: `${shopInfo.transferPrefix || 'SOI'} ${activeHold.holdCode}`,
    });
  }, [activeHold, shopInfo]);

  return (
    <div className="space-y-5">
      {/* High-speed Live Mode Header & 1-line command bar */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex w-full min-w-0 flex-1 items-start gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs">
              <Radio className="h-4.5 w-4.5 animate-pulse" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-base font-bold text-slate-900 break-words">
                Chế độ Chốt đơn Livestream (Giữ kho 15 phút)
              </h2>
              <p className="text-xs text-slate-500">
                Nhập 1 dòng rồi bấm <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold">Enter</kbd> để trừ kho tạm, bật đồng hồ 15:00 &amp; tạo VietQR tức thì.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-bold text-amber-800">
              Đang giữ kho: {holdingCount}
            </span>
            <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-bold text-emerald-800">
              Đã chốt CK: {confirmedCount}
            </span>
            <button
              type="button"
              onClick={() => void loadHolds()}
              disabled={loading}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 font-semibold text-slate-700 hover:border-slate-400"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Đồng bộ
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
                placeholder="VD: SOI-001 DEN M 0901234567 Minh (SKU MÀU SIZE SĐT [TÊN])"
                aria-label="Nhập cú pháp chốt đơn livestream 1 dòng"
                className="h-11 w-full rounded-xl border-2 border-slate-900 bg-slate-50 pl-10 pr-4 font-mono text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || !commandInput.trim()}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Đang giữ kho...' : 'Chốt & Giữ kho 15p (Enter)'}
            </button>
          </div>

          {parsedPreview && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                parsedPreview.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {parsedPreview.ok && parsedPreview.product ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Nhận diện: <strong>{parsedPreview.product.name}</strong> ({parsedPreview.sku}) · Màu{' '}
                    <strong>{parsedPreview.color}</strong> · Size <strong>{parsedPreview.size}</strong> · Khách{' '}
                    <strong>{parsedPreview.customerName}</strong> ({parsedPreview.customerPhone})
                  </span>
                  <span className="font-mono font-bold">
                    {formatVND(parsedPreview.product.price)} · Tồn:{' '}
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
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Chọn nhanh SKU / Màu / Size khi đọc comment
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
                    ? 'border-[#141413] bg-[#141413] text-[#D9FF00]'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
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
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    <span className="h-3 w-3 rounded-full border border-black/20" style={{ backgroundColor: c.hex }} />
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
                          ? 'border-[#141413] bg-[#141413] text-white'
                          : 'border-slate-200 bg-white text-slate-700'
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
                  placeholder="SĐT khách (09...)"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-xs"
                />
                <input
                  type="text"
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Tên (tuỳ chọn)"
                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleQuickFillAndSubmit}
                  disabled={submitting}
                  className="h-8 shrink-0 rounded-lg bg-[#1D4ED8] px-3 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {quickPhone.trim() ? 'Tạo ngay' : 'Điền dòng'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Main Split: Active VietQR + Copy Box (left) & Live Holds Table (right) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* VietQR Payment & Copy Card */}
        <div className="xl:col-span-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
              <QrCode className="h-4 w-4 text-[#1D4ED8]" />
              VietQR &amp; Tin chốt đơn Live
            </h3>
            {activeHold && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800">
                #{activeHold.holdCode}
              </span>
            )}
          </div>

          {!activeHold ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs text-slate-500">
              Nhập 1 dòng chốt đơn ở trên (VD: <span className="font-mono font-semibold text-slate-700">SOI-001 DEN M 0901234567 Minh</span>) để tự động sinh mã VietQR và tin nhắn chốt đơn.
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <p className="font-bold text-slate-900">
                  {activeHold.customerName} · <span className="font-mono">{activeHold.customerPhone}</span>
                </p>
                <p className="text-slate-600">
                  {activeHold.productName} ({activeHold.sku}) — {activeHold.color} / Size {activeHold.size} × {activeHold.quantity}
                </p>
                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-base font-extrabold text-[#1D4ED8]">
                    {formatVND(activeHold.totalAmount)}
                  </span>
                  {activeHold.status === 'holding' ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 font-mono text-xs font-bold text-amber-900">
                      <Clock className="h-3.5 w-3.5" />
                      {formatCountdownMmSs(getLiveHoldRemainingMs(activeHold.expiresAt, nowMs))}
                    </span>
                  ) : (
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        activeHold.status === 'confirmed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {activeHold.status === 'confirmed'
                        ? 'Đã chốt CK'
                        : activeHold.status === 'expired'
                          ? 'Hết hạn · Đã hoàn kho'
                          : 'Đã hủy · Đã hoàn kho'}
                    </span>
                  )}
                </div>
              </div>

              {activeQrUrl ? (
                <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3">
                  <img
                    src={activeQrUrl}
                    alt={`VietQR đơn Live ${activeHold.holdCode}`}
                    className="h-52 w-52 object-contain"
                  />
                  <p className="mt-1.5 text-center font-mono text-[11px] text-slate-600">
                    {shopInfo.bankName} · STK {shopInfo.accountNumber || 'Chưa cấu hình'}
                  </p>
                  <p className="font-mono text-[11px] font-bold text-slate-900">
                    ND: {shopInfo.transferPrefix || 'SOI'} {activeHold.holdCode}
                  </p>
                </div>
              ) : (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  Vui lòng nhập số tài khoản ngân hàng trong Cài đặt shop để hiện mã VietQR tự động.
                </p>
              )}

              <button
                type="button"
                onClick={() => handleCopyCloseMessage(activeHold)}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8]"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                Sao chép tin chốt đơn (Zalo / Comment)
              </button>
            </div>
          )}
        </div>

        {/* Live Holds Queue Table */}
        <div className="xl:col-span-8 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <h3 className="min-w-0 flex-1 font-display text-sm font-bold text-slate-900 break-words">
              Danh sách đơn Live giữ kho ({holds.length})
            </h3>
            <span className="self-start text-[11px] text-slate-500 sm:shrink-0">
              Quá 15:00 chưa xác nhận CK hệ thống tự động trả tồn kho biến thể
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-100">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="whitespace-nowrap px-3.5 py-3">Mã / Khách</th>
                  <th className="whitespace-nowrap px-3.5 py-3">Sản phẩm &amp; Biến thể</th>
                  <th className="whitespace-nowrap px-3.5 py-3 text-right">Tổng tiền</th>
                  <th className="whitespace-nowrap px-3.5 py-3 text-center">Trạng thái giữ kho</th>
                  <th className="whitespace-nowrap px-3.5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {holds.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      Chưa có đơn Live nào trong phiên này. Nhập dòng đầu tiên ở trên để bắt đầu giữ kho!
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
                          isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-3 py-3">
                          <p className="font-mono font-bold text-slate-900">{h.holdCode}</p>
                          <p className="font-medium text-slate-700">{h.customerName}</p>
                          <p className="font-mono text-[11px] text-slate-500">{h.customerPhone}</p>
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-semibold text-slate-900">{h.productName}</p>
                          <p className="text-[11px] text-slate-500">
                            <span className="font-mono font-semibold text-slate-700">{h.sku}</span> · {h.color} · Size{' '}
                            <strong>{h.size}</strong> × {h.quantity}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {formatVND(h.totalAmount)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-center">
                          {h.status === 'holding' ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-extrabold ${
                                isUrgent
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              <Clock className="h-3 w-3" />
                              {formatCountdownMmSs(remainingMs)}
                            </span>
                          ) : h.status === 'confirmed' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              Đã chốt CK
                            </span>
                          ) : h.status === 'expired' ? (
                            <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                              Hết 15p · Hoàn kho
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
                              Đã hủy · Hoàn kho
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
                              title="Sao chép tin chốt đơn"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-slate-400"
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
                                  Xác nhận đã CK / Chốt đơn
                                </button>
                                <button
                                  type="button"
                                  disabled={busyHoldId === h.id}
                                  onClick={() => void handleCancelAndRestock(h)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  Hủy &amp; Hoàn kho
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
