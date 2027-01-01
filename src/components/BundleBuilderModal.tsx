import { useEffect, useMemo, useState } from 'react';
import { Check, Layers, Paintbrush, ShoppingBag, Tag, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { computeComboDiscount, formatColorLabel } from '../utils/commerce';
import type { SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface BundleBuilderModalProps {
  open: boolean;
  onClose: () => void;
  onOpenPrintStudio?: () => void;
}

interface BundleSlot {
  productId: string;
  color: string;
  size: SizeOption;
}

const ALL_SIZES: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];

export function BundleBuilderModal({
  open,
  onClose,
  onOpenPrintStudio,
}: BundleBuilderModalProps) {
  const { language } = useI18n();
  const { formatPrice } = useCurrency();
  const isEn = language === 'en';
  const { products, shopInfo, addToCart, notify } = useApp();

  const availableProducts = useMemo(() => {
    const active = products.filter((p) => p.active !== false);
    const inStock = active.filter((p) => p.stock > 0);
    return inStock.length > 0 ? inStock : active;
  }, [products]);

  const [bundleCount, setBundleCount] = useState<2 | 3>(3);
  const [slots, setSlots] = useState<BundleSlot[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || availableProducts.length === 0) return;
    setSlots((prev) => {
      if (prev.length === 3 && prev.every((s) => availableProducts.some((p) => p.id === s.productId))) {
        return prev;
      }
      return [0, 1, 2].map((idx) => {
        const p = availableProducts[idx % availableProducts.length];
        return {
          productId: p.id,
          color: p.colors[idx % Math.max(1, p.colors.length)]?.name || p.colors[0]?.name || 'Mặc định',
          size: (p.sizes.includes('L') ? 'L' : p.sizes[0]) || 'M',
        };
      });
    });
  }, [open, availableProducts]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeSlots = slots.slice(0, bundleCount);
  const resolvedSlots = activeSlots.map((slot) => {
    const product =
      availableProducts.find((p) => p.id === slot.productId) || availableProducts[0] || null;
    return { slot, product };
  });

  const lineItems = resolvedSlots
    .filter((r) => Boolean(r.product))
    .map((r) => ({ price: r.product!.price, quantity: 1 }));

  const subtotal = lineItems.reduce((s, l) => s + l.price, 0);
  const combo = computeComboDiscount(lineItems, shopInfo);
  const finalTotal = Math.max(0, subtotal - combo.discount);

  const updateSlot = (idx: number, patch: Partial<BundleSlot>) => {
    setSlots((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const nextProductId = patch.productId ?? s.productId;
        const prod = availableProducts.find((p) => p.id === nextProductId);
        let nextColor = patch.color ?? s.color;
        let nextSize = patch.size ?? s.size;
        if (patch.productId && prod) {
          if (prod.colors.length > 0 && !prod.colors.some((c) => c.name === nextColor)) {
            nextColor = prod.colors[0].name;
          }
          if (prod.sizes.length > 0 && !prod.sizes.includes(nextSize)) {
            nextSize = prod.sizes[0];
          }
        }
        return {
          productId: nextProductId,
          color: nextColor,
          size: nextSize,
        };
      }),
    );
  };

  const handleAddBundle = async () => {
    if (resolvedSlots.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      for (const r of resolvedSlots) {
        if (!r.product) continue;
        await addToCart(r.product, r.slot.size, r.slot.color, 1);
      }
      notify(
        isEn
          ? `Added ${bundleCount}-Tee Combo (saved ${formatPrice(combo.discount)}) to bag.`
          : `Đã thêm Combo ${bundleCount} áo (tiết kiệm ${formatPrice(combo.discount)}) vào giỏ hàng.`,
        'success',
      );
      onClose();
    } catch {
      notify(
        isEn
          ? 'Could not add combo to bag. Please try again.'
          : 'Không thể thêm Combo vào giỏ. Vui lòng thử lại.',
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bundle-builder-title"
      >
        <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white text-[#141413] shadow-2xl dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E0] px-6 py-4 dark:border-zinc-800">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Mix &amp; Match Combo Builder
              </p>
              <h2 id="bundle-builder-title" className="mt-0.5 font-display text-xl font-extrabold dark:text-zinc-50">
                {isEn
                  ? `Build Your ${bundleCount}-Tee Combo · Save ${bundleCount === 2 ? shopInfo.combo2DiscountPct : shopInfo.combo3DiscountPct}%`
                  : `Tự Phối Combo ${bundleCount} Áo · Giảm ngay ${bundleCount === 2 ? shopInfo.combo2DiscountPct : shopInfo.combo3DiscountPct}%`}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close combo builder' : 'Đóng trình phối combo'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#52525B] hover:border-[#141413] hover:text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Mode Switcher */}
          <div className="border-b border-[#E4E4E0] bg-[#F7F7F5] px-6 py-3 dark:border-zinc-800 dark:bg-[#18181B]">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setBundleCount(2)}
                className={`flex h-11 items-center justify-between rounded-xl border px-4 text-xs font-bold transition-colors ${
                  bundleCount === 2
                    ? 'border-[#141413] bg-[#141413] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                    : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500'
                }`}
              >
                <span>{isEn ? '2-Tee Combo' : 'Combo 2 Áo Tự Chọn'}</span>
                <span className={`font-mono ${bundleCount === 2 ? 'text-[#60A5FA] dark:text-blue-600' : 'text-[#1D4ED8] dark:text-blue-400'}`}>-{shopInfo.combo2DiscountPct}%</span>
              </button>
              <button
                type="button"
                onClick={() => setBundleCount(3)}
                className={`flex h-11 items-center justify-between rounded-xl border px-4 text-xs font-bold transition-colors ${
                  bundleCount === 3
                    ? 'border-[#141413] bg-[#141413] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                    : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500'
                }`}
              >
                <span>{isEn ? '3-Tee Combo' : 'Combo 3 Áo Tự Chọn'}</span>
                <span className={`font-mono ${bundleCount === 3 ? 'text-[#60A5FA] dark:text-blue-600' : 'text-[#1D4ED8] dark:text-blue-400'}`}>-{shopInfo.combo3DiscountPct}%</span>
              </button>
            </div>
          </div>

          {/* Slot Rows */}
          <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
            {resolvedSlots.map(({ slot, product }, idx) => {
              if (!product) return null;
              const sizesForProduct = product.sizes.length > 0 ? product.sizes : ALL_SIZES;
              return (
                <div
                  key={`bundle-slot-${idx}`}
                  className="flex flex-col gap-3 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 sm:flex-row sm:items-center dark:border-zinc-800 dark:bg-[#18181B]"
                >
                  <div className="flex items-center gap-3 sm:w-5/12">
                    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E0] bg-white dark:border-zinc-700 dark:bg-zinc-900">
                      <ProductImage
                        src={product.imageUrl}
                        alt={product.name}
                        className="h-full w-full"
                      />
                      <span className="absolute left-1 top-1 rounded bg-[#141413] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-zinc-950">
                        #{idx + 1}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <label className="block text-[11px] font-semibold text-[#52525B] dark:text-zinc-400">
                        {isEn ? `Tee #${idx + 1}` : `Mẫu áo #${idx + 1}`}
                      </label>
                      <select
                        value={product.id}
                        onChange={(e) => updateSlot(idx, { productId: e.target.value })}
                        aria-label={isEn ? `Select tee #${idx + 1}` : `Chọn mẫu áo số ${idx + 1}`}
                        className="mt-1 h-9 w-full rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs font-semibold text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        {availableProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} — {formatPrice(p.price)}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                        {formatPrice(product.price)}
                      </p>
                    </div>
                  </div>

                  {/* Color & Size Pickers */}
                  <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <span className="block text-[11px] font-semibold text-[#52525B] dark:text-zinc-400">
                        {isEn ? 'Color:' : 'Màu:'}{' '}
                        <strong className="text-[#141413] dark:text-zinc-100">{formatColorLabel(slot.color, language)}</strong>
                      </span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {product.colors.map((c) => {
                          const selected = slot.color === c.name;
                          const label = formatColorLabel(c.name, language);
                          return (
                            <button
                              key={c.name}
                              type="button"
                              onClick={() => updateSlot(idx, { color: c.name })}
                              title={label}
                              aria-label={isEn ? `Tee #${idx + 1} color ${label}` : `Áo #${idx + 1} màu ${label}`}
                              className={`inline-flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform ${
                                selected ? 'scale-105 border-[#1D4ED8] dark:border-blue-400' : 'border-[#E4E4E0] dark:border-zinc-700'
                              }`}
                              style={{ backgroundColor: c.hex }}
                            >
                              {selected && (
                                <Check
                                  className={`h-3.5 w-3.5 ${
                                    c.hex.toLowerCase() === '#ffffff' || c.hex.toLowerCase() === '#f4f4f0'
                                      ? 'text-[#141413]'
                                      : 'text-white'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <span className="block text-[11px] font-semibold text-[#52525B] dark:text-zinc-400">
                        {isEn ? 'Size' : 'Kích cỡ'}
                      </span>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {sizesForProduct.map((sz) => {
                          const selected = slot.size === sz;
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => updateSlot(idx, { size: sz })}
                              className={`inline-flex h-8 min-w-[2.25rem] items-center justify-center rounded-lg border px-2 font-mono text-xs font-bold transition-colors ${
                                selected
                                  ? 'border-[#141413] bg-[#141413] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                                  : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500'
                              }`}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}

            {onOpenPrintStudio && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#E4E4E0] bg-white px-4 py-3 text-xs dark:border-zinc-700 dark:bg-zinc-900/60">
                <span className="text-[#52525B] dark:text-zinc-400">
                  {isEn
                    ? 'Want to print a custom name, slogan, or logo?'
                    : 'Muốn in tên, câu slogan hoặc logo riêng lên áo?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPrintStudio();
                  }}
                  className="inline-flex items-center gap-1.5 font-bold text-[#1D4ED8] hover:underline dark:text-blue-400"
                >
                  <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? 'Open Custom Print Studio' : 'Mở Studio In Theo Yêu Cầu'}
                </button>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="border-t border-[#E4E4E0] bg-white px-6 py-4 dark:border-zinc-800 dark:bg-[#111113]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#52525B] dark:text-zinc-400">
                  <span>{isEn ? `Subtotal (${bundleCount} tees):` : `Tạm tính (${bundleCount} áo):`}</span>
                  <span className="font-mono line-through tabular-nums">{formatPrice(subtotal)}</span>
                  {combo.discount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#EFF6FF] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1D4ED8] tabular-nums dark:bg-blue-950/50 dark:text-blue-400">
                      <Tag className="h-3 w-3" aria-hidden="true" />
                      {isEn ? `Save ${formatPrice(combo.discount)}` : `Giảm ${formatPrice(combo.discount)}`}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 font-mono text-2xl font-extrabold text-[#141413] tabular-nums dark:text-zinc-50">
                  {formatPrice(finalTotal)}
                </p>
              </div>

              <button
                type="button"
                disabled={submitting || resolvedSlots.length === 0}
                onClick={() => void handleAddBundle()}
                className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#141413] px-6 text-sm font-bold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                {submitting
                  ? isEn
                    ? 'Adding to bag...'
                    : 'Đang thêm vào giỏ...'
                  : isEn
                    ? `Add ${bundleCount}-Tee Combo to Bag`
                    : `Thêm Combo ${bundleCount} áo vào giỏ`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
