import { useEffect, useMemo, useState } from 'react';
import { Check, Layers, ShoppingBag, Truck } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useDemoMode } from '../contexts/DemoContext';
import { useI18n } from '../contexts/LanguageContext';
import { FREESHIP_THRESHOLD_VND, formatColorLabel } from '../utils/commerce';
import { computeDisplayPricingBreakdown } from '../utils/currency';
import { DEMO_SHOWCASE_PRODUCTS } from '../utils/demoData';
import type { Product, SizeOption } from '../types';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { clampStaggerIndex } from '../utils/motionMath';
import { ProductImage } from './ProductImage';

interface PackSlot {
  productId: string;
  color: string;
  size: SizeOption;
}

const PACK_SIZES: readonly SizeOption[] = ['S', 'M', 'L', 'XL'];

const PACK_DISCOUNT_PCT: Record<2 | 3, number> = {
  2: 5,
  3: 10,
};

export function PackBuilderSection() {
  const { products, shopInfo, addToCart, setCartDrawerOpen, notify } = useApp();
  const { formatPrice, currency, exchangeRate } = useCurrency();
  const { isDemoMode } = useDemoMode();
  const { language, tr } = useI18n();

  const availableProducts = useMemo<Product[]>(() => {
    const active = products.filter((p) => p.active !== false);
    const inStock = active.filter((p) => p.stock > 0);
    if (inStock.length > 0) return inStock;
    if (active.length > 0) return active;
    return isDemoMode ? DEMO_SHOWCASE_PRODUCTS : [];
  }, [products, isDemoMode]);

  const [packCount, setPackCount] = useState<2 | 3>(3);
  const [slots, setSlots] = useState<PackSlot[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const reveal = useScrollReveal<HTMLElement>();

  useEffect(() => {
    if (availableProducts.length === 0) return;
    setSlots((prev) => {
      if (
        prev.length === 3 &&
        prev.every((s) => availableProducts.some((p) => p.id === s.productId))
      ) {
        return prev;
      }
      return [0, 1, 2].map((idx) => {
        const p = availableProducts[idx % availableProducts.length];
        const defaultColor =
          p.colors[idx % Math.max(1, p.colors.length)]?.name || p.colors[0]?.name || 'Mặc định';
        const defaultSize: SizeOption = p.sizes.includes('L')
          ? 'L'
          : PACK_SIZES.find((sz) => p.sizes.includes(sz)) || 'M';
        return {
          productId: p.id,
          color: defaultColor,
          size: defaultSize,
        };
      });
    });
  }, [availableProducts]);

  if (availableProducts.length === 0) return null;

  const activeSlots = slots.slice(0, packCount);
  const resolvedSlots = activeSlots.map((slot) => {
    const product =
      availableProducts.find((p) => p.id === slot.productId) || availableProducts[0];
    return { slot, product };
  });

  const subtotal = resolvedSlots.reduce((sum, item) => sum + item.product.price, 0);
  const discountPct = PACK_DISCOUNT_PCT[packCount];
  const discountAmount = Math.round((subtotal * discountPct) / 100);
  const packBreakdown = computeDisplayPricingBreakdown({
    subtotalVnd: subtotal,
    discountVnd: discountAmount,
    currency,
    lang: language,
    exchangeRate,
  });
  const freeshipThreshold =
    shopInfo.freeShipThreshold > 0 ? shopInfo.freeShipThreshold : FREESHIP_THRESHOLD_VND;
  const freeshipUnlocked = subtotal >= freeshipThreshold;
  const remainingForFreeship = Math.max(0, freeshipThreshold - subtotal);
  const progressPct = Math.min(100, Math.round((subtotal / Math.max(1, freeshipThreshold)) * 100));

  const updateSlot = (idx: number, patch: Partial<PackSlot>) => {
    setSlots((prev) =>
      prev.map((slot, i) => {
        if (i !== idx) return slot;
        const nextProductId = patch.productId ?? slot.productId;
        const prod = availableProducts.find((p) => p.id === nextProductId);
        let nextColor = patch.color ?? slot.color;
        let nextSize = patch.size ?? slot.size;
        if (patch.productId && prod) {
          if (prod.colors.length > 0 && !prod.colors.some((c) => c.name === nextColor)) {
            nextColor = prod.colors[0].name;
          }
          if (prod.sizes.length > 0 && !prod.sizes.includes(nextSize)) {
            nextSize = PACK_SIZES.find((sz) => prod.sizes.includes(sz)) || prod.sizes[0];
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

  const handleAddPackToBag = async () => {
    if (resolvedSlots.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      for (const entry of resolvedSlots) {
        await addToCart(entry.product, entry.slot.size, entry.slot.color, 1);
      }
      notify(
        tr(
          `Đã thêm Pack ${packCount} áo (tiết kiệm ${formatPrice(discountAmount)}) vào giỏ hàng.`,
          `Added ${packCount}-Tee Pack (saved ${formatPrice(discountAmount)}) to your bag.`,
        ),
        'success',
      );
      setCartDrawerOpen(true);
    } catch {
      notify(
        tr(
          'Chưa thể thêm trọn Pack vào giỏ. Vui lòng thử lại.',
          'Unable to add pack to bag. Please try again.',
        ),
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="build-your-pack"
      ref={reveal.ref}
      data-visible={reveal.visible ? 'true' : 'false'}
      aria-labelledby="pack-builder-heading"
      className="soi-reveal border-t border-[#E4E4E0] bg-[#FAF8F4] py-14 sm:py-20 dark:border-zinc-800 dark:bg-[#111113]"
    >
      <div className="mx-auto max-w-[1680px] px-4 sm:px-6 lg:px-10 xl:px-12 2xl:px-16">
        <div className="flex flex-col gap-5 border-b border-[#E4E4E0] pb-6 md:flex-row md:items-end md:justify-between dark:border-zinc-800">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] dark:text-zinc-400">
              <Layers className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              {tr('Mix & Match Essentials · Tiết kiệm tự động', 'Mix & Match Essentials · Automatic Savings')}
            </p>
            <h2
              id="pack-builder-heading"
              className="mt-2 font-display text-2xl font-bold tracking-tight text-[#141414] sm:text-4xl dark:text-white [text-wrap:balance]"
            >
              {tr('Tự phối Pack áo thun của bạn', 'Build Your Pack')}
            </h2>
            <p className="mt-2 text-sm text-[#52525B] dark:text-zinc-400">
              {tr(
                `Chọn riêng mẫu áo, màu sắc và size cho từng vị trí. Miễn phí vận chuyển cho đơn từ ${formatPrice(freeshipThreshold)}.`,
                `Pick each tee, color, and size independently. Free shipping unlocks at ${formatPrice(freeshipThreshold)}.`,
              )}
            </p>
          </div>

          <div
            role="group"
            aria-label={tr('Chọn kích thước Pack', 'Select pack size')}
            className="inline-flex w-full shrink-0 items-center gap-1 rounded-lg border border-[#E4E4E0] bg-white p-1 sm:w-auto dark:border-zinc-700 dark:bg-zinc-900"
          >
            <button
              type="button"
              onClick={() => setPackCount(2)}
              aria-pressed={packCount === 2}
              className={`flex-1 whitespace-nowrap rounded-md px-4 py-2 text-xs font-semibold transition-colors tabular-nums sm:flex-none ${
                packCount === 2
                  ? 'bg-[#141414] text-white dark:bg-white dark:text-[#141414]'
                  : 'text-[#52525B] hover:text-[#141414] dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              {tr('Pack 2 Áo (-5%)', '2-Tee Pack (-5%)')}
            </button>
            <button
              type="button"
              onClick={() => setPackCount(3)}
              aria-pressed={packCount === 3}
              className={`flex-1 whitespace-nowrap rounded-md px-4 py-2 text-xs font-semibold transition-colors tabular-nums sm:flex-none ${
                packCount === 3
                  ? 'bg-[#141414] text-white dark:bg-white dark:text-[#141414]'
                  : 'text-[#52525B] hover:text-[#141414] dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              {tr('Pack 3 Áo (-10%)', '3-Tee Pack (-10%)')}
            </button>
          </div>
        </div>

        <div
          className={`mt-8 grid grid-cols-1 gap-5 ${
            packCount === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'
          }`}
        >
          {resolvedSlots.map(({ slot, product }, idx) => {
            const slotNumber = idx + 1;
            const availableColors = product.colors.length > 0 ? product.colors : [{ name: 'Mặc định', hex: '#18181B' }];
            const selectedColorObj =
              availableColors.find((c) => c.name === slot.color) || availableColors[0];
            const previewImage = selectedColorObj.imageUrl || product.imageUrl;
            const selectableSizes = PACK_SIZES.filter(
              (sz) => product.sizes.length === 0 || product.sizes.includes(sz),
            );
            const sizesToRender = selectableSizes.length > 0 ? selectableSizes : PACK_SIZES;

            return (
              <article
                key={`pack-slot-${slotNumber}`}
                style={{ '--soi-stagger-index': clampStaggerIndex(idx, 6) } as React.CSSProperties}
                className="soi-stagger-item flex flex-col rounded-xl border border-[#E4E4E0] bg-white p-4 transition-colors dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="mb-3 flex items-center justify-between text-xs text-[#52525B] dark:text-zinc-400">
                  <span className="font-semibold text-[#141414] dark:text-white">
                    {tr(`Vị trí ${slotNumber}`, `Slot ${slotNumber}`)}
                  </span>
                  <span className="font-mono font-semibold text-[#141414] tabular-nums dark:text-white">
                    {formatPrice(product.price)}
                  </span>
                </div>

                <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-[#F4F3EF] dark:bg-zinc-800">
                  <ProductImage
                    src={previewImage}
                    alt={product.name}
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="mt-4 flex-1 space-y-3.5">
                  <div>
                    <label
                      htmlFor={`pack-product-${slotNumber}`}
                      className="block text-[11px] font-medium text-[#52525B] dark:text-zinc-400"
                    >
                      {tr('Mẫu áo', 'Silhouette')}
                    </label>
                    <select
                      id={`pack-product-${slotNumber}`}
                      value={product.id}
                      onChange={(e) => updateSlot(idx, { productId: e.target.value })}
                      className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] px-3 text-xs font-medium text-[#141414] focus:border-[#141414] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                    >
                      {availableProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — {formatPrice(p.price)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#52525B] dark:text-zinc-400">
                      {tr('Màu sắc', 'Color')}{' '}
                      <span className="text-[#141414] dark:text-zinc-200">
                        · {formatColorLabel(slot.color, language)}
                      </span>
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {availableColors.map((color) => {
                        const isSelected = slot.color === color.name;
                        const isLight =
                          color.hex.toLowerCase() === '#ffffff' ||
                          color.hex.toLowerCase() === '#faf8f4' ||
                          color.hex.toLowerCase() === '#f4f1ea';
                        return (
                          <button
                            key={color.name}
                            type="button"
                            onClick={() => updateSlot(idx, { color: color.name })}
                            aria-label={tr(
                              `Vị trí ${slotNumber} màu ${formatColorLabel(color.name, language)}`,
                              `Slot ${slotNumber} color ${formatColorLabel(color.name, language)}`,
                            )}
                            aria-pressed={isSelected}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-full border transition-transform ${
                              isSelected
                                ? 'scale-105 border-[#141414] ring-2 ring-[#141414]/20 dark:border-white dark:ring-white/25'
                                : 'border-black/15 hover:scale-105 dark:border-zinc-600'
                            }`}
                            style={{ backgroundColor: color.hex }}
                          >
                            {isSelected && (
                              <Check
                                className={`h-3.5 w-3.5 ${isLight ? 'text-[#141414]' : 'text-white'}`}
                                strokeWidth={2.5}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium text-[#52525B] dark:text-zinc-400">
                      {tr('Kích cỡ', 'Size')}
                    </p>
                    <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                      {sizesToRender.map((sz) => {
                        const isSelected = slot.size === sz;
                        return (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => updateSlot(idx, { size: sz })}
                            aria-pressed={isSelected}
                            className={`inline-flex h-9 items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                              isSelected
                                ? 'border-[#141414] bg-[#141414] text-white dark:border-white dark:bg-white dark:text-[#141414]'
                                : 'border-[#E4E4E0] bg-white text-[#141414] hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-white'
                            }`}
                          >
                            {sz}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-6 flex flex-col gap-5 rounded-xl border border-[#E4E4E0] bg-white p-5 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800 dark:bg-zinc-900">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#52525B] dark:text-zinc-400">
              <span>
                {tr(`Tạm tính (${packCount} áo)`, `Subtotal (${packCount} tees)`)}{' '}
                <strong className="ml-1 font-mono font-medium text-[#141414] line-through tabular-nums dark:text-zinc-300">
                  {packBreakdown.formattedSubtotal}
                </strong>
              </span>
              <span>
                {tr(`Tiết kiệm Pack (-${discountPct}%)`, `Pack Savings (-${discountPct}%)`)}{' '}
                <strong className="ml-1 font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  -{packBreakdown.formattedDiscountTotal}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-2.5">
              <span className="font-mono text-2xl font-bold text-[#141414] tabular-nums sm:text-3xl dark:text-white">
                {packBreakdown.formattedTotal}
              </span>
              <span className="text-xs text-[#52525B] dark:text-zinc-400">
                {tr('ước tính sau ưu đãi Pack', 'estimated pack total')}
              </span>
              {(packCount === 2 ? shopInfo.combo2DiscountPct : shopInfo.combo3DiscountPct) !==
                discountPct && (
                <span className="w-full text-[11px] text-[#71717A] dark:text-zinc-400">
                  {tr(
                    `Giỏ hàng áp dụng mức chiết khấu combo cửa hàng hiện hành (-${packCount === 2 ? shopInfo.combo2DiscountPct : shopInfo.combo3DiscountPct}%).`,
                    `Store combo rate (-${packCount === 2 ? shopInfo.combo2DiscountPct : shopInfo.combo3DiscountPct}%) applies automatically in bag.`,
                  )}
                </span>
              )}
            </div>

            <div className="max-w-md space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium">
                <Truck className="h-3.5 w-3.5 shrink-0 text-[#141414] dark:text-white" strokeWidth={1.5} aria-hidden="true" />
                {freeshipUnlocked ? (
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {tr(
                      `Đã mở khóa Freeship (ngưỡng ${formatPrice(freeshipThreshold)})`,
                      `Free shipping unlocked (over ${formatPrice(freeshipThreshold)})`,
                    )}
                  </span>
                ) : (
                  <span className="text-[#52525B] dark:text-zinc-300">
                    {tr(
                      `Thêm ${formatPrice(remainingForFreeship)} để mở khóa Freeship (${formatPrice(freeshipThreshold)})`,
                      `Add ${formatPrice(remainingForFreeship)} more to unlock free shipping (${formatPrice(freeshipThreshold)})`,
                    )}
                  </span>
                )}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEAE4] dark:bg-zinc-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    freeshipUnlocked ? 'bg-emerald-600' : 'bg-[#141414] dark:bg-white'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleAddPackToBag()}
            className="inline-flex h-12 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#141414] px-7 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#2A2927] active:scale-[0.97] disabled:opacity-50 dark:bg-white dark:text-[#141414] dark:hover:bg-zinc-200"
          >
            <ShoppingBag className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {submitting
              ? tr('Đang thêm Pack...', 'Adding Pack...')
              : tr('Thêm trọn Pack vào giỏ', 'Add Pack to Bag')}
          </button>
        </div>
      </div>
    </section>
  );
}
