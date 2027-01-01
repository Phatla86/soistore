import { useEffect, useState } from 'react';
import { Gift, Minus, Plus, ShoppingBag, Award, Tag, Trash2, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import {
  calculateOrderTotals,
  computeComboDiscount,
  formatColorLabel,
  formatComboTierLabel,
  FREESHIP_THRESHOLD_VND,
  GIFT_WRAP_FEE,
  localizeComboLabel,
  localizeLoyaltyTier,
  recommendCartCrossSell,
} from '../utils/commerce';
import { computeDisplayPricingBreakdown } from '../utils/currency';
import { computeBuyXGetYDiscount, computeGiftProgress, type BuyXGetYRule, type GiftProgressTier } from '../utils/suite100';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';
import { FreeshipUpsellBanner } from '../features/cart/FreeshipUpsellBanner';

interface CartDrawerProps {
  onCheckout: () => void;
}

export function CartDrawer({ onCheckout }: CartDrawerProps) {
  const {
    cart,
    cartCount,
    cartDrawerOpen,
    setCartDrawerOpen,
    giftWrap,
    setGiftWrap,
    updateCartQuantity,
    removeFromCart,
    addToCart,
    products,
    recentlyViewedIds,
    appliedVoucher,
    appliedVoucherCode,
    bestVoucher,
    applyVoucherCode,
    applyBestVoucher,
    clearVoucher,
    vouchers,
    personalVouchers,
    user,
    loyaltyStatus,
    tierBenefits,
    shopInfo,
  } = useApp();
  const { t, language } = useI18n();
  const { formatPrice, currency, exchangeRate } = useCurrency();

  const [codeInput, setCodeInput] = useState(appliedVoucherCode);
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [giftTiers, setGiftTiers] = useState<GiftProgressTier[]>([]);
  const [buyXRules, setBuyXRules] = useState<BuyXGetYRule[]>([]);

  useEffect(() => {
    setCodeInput(appliedVoucherCode);
  }, [appliedVoucherCode]);

  useEffect(() => {
    if (!cartDrawerOpen) return;
    void fetch('/api/suite/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { giftProgressTiers?: GiftProgressTier[]; buyXGetYRules?: BuyXGetYRule[] } | null) => {
        if (j?.giftProgressTiers) setGiftTiers(j.giftProgressTiers);
        if (j?.buyXGetYRules) setBuyXRules(j.buyXGetYRules);
      })
      .catch(() => {});
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCartDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cartDrawerOpen, setCartDrawerOpen]);

  if (!cartDrawerOpen) return null;

  const pricing = {
    shippingFee: shopInfo.shippingFee,
    freeShipThreshold: shopInfo.freeShipThreshold || FREESHIP_THRESHOLD_VND,
    combo2DiscountPct: shopInfo.combo2DiscountPct,
    combo3DiscountPct: shopInfo.combo3DiscountPct,
    wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
    wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
    wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
    ...(user ? {
      memberTier: loyaltyStatus.tier,
      memberDiscountPct: tierBenefits.discountPct,
      memberFreeship: tierBenefits.qualifiesForFreeship,
    } : {}),
    giftWrap,
  };
  const totals = calculateOrderTotals(cart, appliedVoucher, Date.now(), pricing);
  const displayBreakdown = computeDisplayPricingBreakdown({
    subtotalVnd: totals.subtotal,
    discountLines: [
      { key: 'combo', amountVnd: totals.comboDiscount },
      { key: 'wholesale', amountVnd: totals.wholesaleDiscount },
      { key: 'member', amountVnd: totals.memberDiscount },
      { key: 'voucher', amountVnd: totals.discount },
    ],
    giftFeeVnd: totals.giftFee,
    shippingVnd: totals.shippingFee,
    currency,
    lang: language,
    exchangeRate,
  });
  const combo = computeComboDiscount(cart, pricing);
  const comboTierLabel = formatComboTierLabel(combo, language);
  const freeThreshold = shopInfo.freeShipThreshold || FREESHIP_THRESHOLD_VND;
  const remainingForFreeShip = tierBenefits.qualifiesForFreeship
    ? 0
    : freeThreshold > 0
      ? Math.max(0, freeThreshold - totals.subtotal)
      : 0;
  const { crossSell, recentlyViewed } = recommendCartCrossSell(cart, products, recentlyViewedIds, 3);
  const cheapFreeshipAddOns = remainingForFreeShip > 0
    ? [...products]
        .filter((p) => p.active && p.stock > 0 && !cart.some((c) => c.productId === p.id))
        .sort((a, b) => a.price - b.price)
        .slice(0, 2)
    : [];
  const emptyCartBestSellers = cart.length === 0
    ? [...products]
        .filter((p) => p.active && p.stock > 0)
        .sort((a, b) => Number(b.featured) - Number(a.featured) || (b.ratingCount || 0) - (a.ratingCount || 0))
        .slice(0, 4)
    : [];
  const giftProgress = computeGiftProgress(totals.subtotal, giftTiers);
  const buyXPreview = computeBuyXGetYDiscount(
    cart.map((i) => ({ unitPrice: i.price, quantity: i.quantity })),
    buyXRules,
  );
  const bestVoucherDiffers =
    Boolean(bestVoucher.voucher) &&
    bestVoucher.totalSavings > 0 &&
    bestVoucher.voucher!.code !== appliedVoucher?.code &&
    bestVoucher.totalSavings > totals.discount;

  const handleApplyCode = (e: React.FormEvent) => {
    e.preventDefault();
    const res = applyVoucherCode(codeInput);
    setCodeMsg({ ok: res.ok, text: res.message });
  };

  const handleApplyBest = () => {
    const res = applyBestVoucher();
    if (res.ok && bestVoucher.voucher) {
      setCodeInput(bestVoucher.voucher.code);
    }
    setCodeMsg({ ok: res.ok, text: res.message });
  };

  return (
    <BodyPortal>
      <div
        data-drawer="edge"
        className="fixed inset-0 z-50 flex items-end justify-end bg-black/40 backdrop-blur-[2px] sm:items-stretch"
        role="dialog"
        aria-modal="true"
        aria-label={t('cart.dialogAria')}
        onClick={(e) => {
          if (e.target === e.currentTarget) setCartDrawerOpen(false);
        }}
      >
        <div className="soi-drawer-in soi-cart-drawer-shell flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-[#FAFAF8] shadow-2xl dark:border-l dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] sm:h-[100dvh] sm:max-h-none sm:max-w-md sm:rounded-none">
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-black/15 dark:bg-white/20 sm:hidden" aria-hidden="true" />
          {/* Pinned Header */}
          <div className="soi-cart-drawer-header shrink-0 bg-[#FAFAF8] dark:bg-[#111113] sm:pt-[env(safe-area-inset-top,0px)]">
            <div className="flex min-h-[54px] items-center justify-between px-5 py-2.5 sm:py-3.5">
              <h2 className="font-display text-base font-semibold tracking-[-0.01em] text-[#141414] tabular-nums dark:text-[#FAFAFA] sm:text-lg">
                {t('cart.title', { count: cartCount })}
              </h2>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                aria-label={t('cart.closeAria')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#66625C] transition-colors hover:bg-black/5 hover:text-[#141414] dark:text-[#A1A1AA] dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {/* Unified Middle Scroll Area: Freeship/Combo Banner + Items + Cross-sell + Voucher + Gift Wrap + Breakdown */}
          <div
            className={`min-h-0 flex-1 overflow-y-auto overscroll-contain dark:bg-[#111113] ${
              cart.length === 0 ? 'pb-[calc(24px+env(safe-area-inset-bottom,0px))]' : ''
            }`}
          >
            {cart.length > 0 && (
              <div className="space-y-2 border-b border-black/8 bg-white px-5 py-3.5 dark:border-[#27272A] dark:bg-[#111113]">
                {freeThreshold > 0 && (
                  <div>
                    <FreeshipUpsellBanner
                      subtotal={totals.subtotal}
                      totalQty={cartCount}
                      freeShipThreshold={freeThreshold}
                      combo2DiscountPct={shopInfo.combo2DiscountPct ?? 10}
                      comboDiscount={combo.discount}
                      comboTierLabel={comboTierLabel}
                    />
                    {cheapFreeshipAddOns.length > 0 && (
                      <div className="mt-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#141413] dark:text-[#FAFAFA]">
                          {t('cart.freeshipSuggestion', { amount: formatPrice(freeThreshold) })}
                        </p>
                        <div className="grid grid-cols-1 gap-1.5">
                          {cheapFreeshipAddOns.map((addon) => (
                            <div
                              key={addon.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[#E3DDD2] bg-white px-2.5 py-1.5 dark:border-[#27272A] dark:bg-[#18181B]"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="h-9 w-9 shrink-0 overflow-hidden rounded bg-[#F3EFE7] dark:bg-zinc-800">
                                  <ProductImage src={addon.imageUrl} alt={addon.name} className="h-full w-full" />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-[11px] font-semibold text-[#141413] dark:text-[#FAFAFA]">{addon.name}</p>
                                  <p className="font-mono text-[11px] font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                                    {formatPrice(addon.price)}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void addToCart(
                                    addon,
                                    addon.sizes[1] || addon.sizes[0] || 'M',
                                    addon.colors[0]?.name || 'Mặc định',
                                    1,
                                  )
                                }
                                className="inline-flex h-8 shrink-0 items-center rounded-md bg-[#141413] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                              >
                                {t('cart.addQuick')}
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {(shopInfo.combo2DiscountPct > 0 || shopInfo.combo3DiscountPct > 0 || shopInfo.wholesale5DiscountPct > 0) && (
                  <p className={`text-xs font-medium ${combo.discount > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#1D4ED8] dark:text-blue-400'}`}>
                    {combo.discount > 0 ? (
                      <>
                        {combo.isWholesale ? `${t('cart.wholesaleApplied')}: ` : `${t('cart.comboApplied')}: `}
                        {comboTierLabel} (-{formatPrice(combo.discount)})
                        {combo.nextTierQty && combo.nextTierPct
                          ? t('cart.comboNextTier', { count: combo.nextTierQty - combo.totalQty, pct: combo.nextTierPct })
                          : ''}
                      </>
                    ) : combo.nextTierQty && combo.nextTierPct ? (
                      t('cart.comboAddMore', { count: Math.max(1, combo.nextTierQty - combo.totalQty), pct: combo.nextTierPct })
                    ) : null}
                  </p>
                )}
                {giftTiers.length > 0 && (
                  <p className="text-[11px] font-medium text-[#4B4843] dark:text-[#A1A1AA]">
                    {giftProgress.nextTier
                      ? t('cart.giftProgressNext', { amount: formatPrice(giftProgress.remaining), label: giftProgress.nextTier.label })
                      : t('cart.giftProgressDone', { count: giftProgress.unlocked.length })}
                  </p>
                )}
                {buyXPreview.appliedRuleTitle && (
                  <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                    {t('cart.buyXApplied', { title: buyXPreview.appliedRuleTitle, amount: formatPrice(buyXPreview.discount) })}
                  </p>
                )}
              </div>
            )}

            <div className="px-5 py-4">
              {cart.length === 0 ? (
                <div className="space-y-5">
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] px-6 py-9 text-center dark:border-[#27272A] dark:bg-[#18181B]">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E3DDD2] bg-white text-[#1D4ED8] shadow-xs dark:border-[#27272A] dark:bg-[#111113] dark:text-blue-400">
                      <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-3 font-display text-base font-bold text-[#141413] dark:text-[#FAFAFA]">
                      {t('cart.emptyTitle')}
                    </p>
                    <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#5C5C58] dark:text-[#A1A1AA]">
                      {t('cart.emptySub', { brand: shopInfo.brandName || 'SỢI STORE' })}
                    </p>
                    <button
                      type="button"
                      onClick={() => setCartDrawerOpen(false)}
                      className="mt-4 h-10 rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      {t('cart.browseStore')}
                    </button>
                  </div>
                  {emptyCartBestSellers.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-[#5C5C58] dark:text-[#A1A1AA]">
                        {t('cart.bestSellers')}
                      </p>
                      <div className="mt-2.5 grid grid-cols-1 gap-2">
                        {emptyCartBestSellers.map((prod) => (
                          <div
                            key={prod.id}
                            className="flex items-center gap-3 rounded-xl border border-[#E3DDD2] bg-white p-2.5 dark:border-[#27272A] dark:bg-[#18181B]"
                          >
                            <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-[#F3EFE7] dark:bg-zinc-800">
                              <ProductImage src={prod.imageUrl} alt={prod.name} className="h-full w-full" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">{prod.name}</p>
                              <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                                {formatPrice(prod.price)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void addToCart(
                                  prod,
                                  prod.sizes[1] || prod.sizes[0] || 'M',
                                  prod.colors[0]?.name || 'Mặc định',
                                  1,
                                )
                              }
                              className="inline-flex h-9 shrink-0 items-center rounded-lg border border-[#141413] bg-white px-3 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white whitespace-nowrap dark:border-zinc-300 dark:bg-transparent dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                            >
                              {t('cart.addQuick')}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-[#E4E4E0] dark:divide-[#27272A]">
                  {cart.map((item) => (
                    <li key={item.id} className="flex gap-4 py-4 first:pt-0">
                      <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-[#ECECE8] dark:bg-[#18181B]">
                        <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-[#141413] line-clamp-2 dark:text-[#FAFAFA]">
                              {item.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.id)}
                              aria-label={t('cart.removeAria', { name: item.name })}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#5C5C58] hover:bg-[#F7F7F5] hover:text-red-600 dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <p className="mt-0.5 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
                            {formatColorLabel(item.color, language)} · {t('product.selectedSize', { size: item.size })}
                          </p>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="inline-flex items-center rounded-lg border border-[#E4E4E0] dark:border-[#27272A] dark:bg-[#18181B]">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.id, item.quantity - 1)}
                              aria-label={t('cart.decreaseAria', { name: item.name })}
                              className="inline-flex h-9 w-9 items-center justify-center text-[#141413] transition-transform active:scale-[0.92] hover:bg-[#F7F7F5] dark:text-[#FAFAFA] dark:hover:bg-zinc-800"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={200}
                              aria-label={t('cart.qtyAria', { name: item.name })}
                              value={item.quantity}
                              onChange={(e) => {
                                const next = Math.min(200, Math.max(1, Math.floor(Number(e.target.value) || 1)));
                                void updateCartQuantity(item.id, next);
                              }}
                              className="w-10 bg-transparent text-center font-mono text-xs font-semibold text-[#141413] tabular-nums focus:outline-none dark:text-[#FAFAFA]"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.id, Math.min(200, item.quantity + 1))}
                              aria-label={t('cart.increaseAria', { name: item.name })}
                              className="inline-flex h-9 w-9 items-center justify-center text-[#141413] transition-transform active:scale-[0.92] hover:bg-[#F7F7F5] dark:text-[#FAFAFA] dark:hover:bg-zinc-800"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span
                            key={item.quantity}
                            className="soi-badge-pop font-mono text-sm font-semibold text-[#141413] tabular-nums dark:text-[#FAFAFA]"
                          >
                            {formatPrice(item.price * item.quantity)}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {/* Cross-sell Recommendations inside Cart Drawer */}
              {crossSell.length > 0 && (() => {
                const allInCart = crossSell.every((p) => cart.some((item) => item.productId === p.id));
                return (
                  <div className="mt-4 border-t border-[#E3DDD2] pt-4 dark:border-[#27272A]">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#5C5C58] dark:text-[#A1A1AA]">
                      {allInCart
                        ? t('cart.crossSellMore', { label: combo.nextTierPct ? `Combo -${combo.nextTierPct}%` : 'Combo' })
                        : t('cart.crossSellMatch', { label: combo.nextTierQty ? t('cart.crossSellDiscount', { pct: combo.nextTierPct || 10 }) : t('cart.crossSellFit') })}
                    </p>
                    <div className="mt-2.5 space-y-2">
                      {crossSell.map((prod) => {
                        const alreadyInCart = cart.some((item) => item.productId === prod.id);
                        return (
                          <div
                            key={prod.id}
                            className="flex items-center gap-3 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-2.5 dark:border-[#27272A] dark:bg-[#18181B]"
                          >
                            <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-[#F3EFE7] dark:bg-zinc-800">
                              <ProductImage src={prod.imageUrl} alt={prod.name} className="h-full w-full" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">{prod.name}</p>
                              <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                                {formatPrice(prod.price)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void addToCart(
                                  prod,
                                  prod.sizes[1] || prod.sizes[0] || 'M',
                                  prod.colors[0]?.name || 'Mặc định',
                                  1,
                                )
                              }
                              className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[#141413] bg-white px-2.5 text-[11px] font-semibold text-[#141413] transition-colors hover:bg-[#141413] hover:text-white whitespace-nowrap dark:border-zinc-300 dark:bg-transparent dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                            >
                              {alreadyInCart ? t('cart.addOne') : t('cart.addQuick')}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Recently Viewed inside Cart Drawer */}
              {recentlyViewed.length > 0 && (
                <div className="mt-4 border-t border-[#E4E4E0] pt-4 dark:border-[#27272A]">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#5C5C58] dark:text-[#A1A1AA]">
                    {t('hero.recentlyViewed')}
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {recentlyViewed.slice(0, 4).map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-center gap-2 rounded-lg border border-[#E4E4E0] bg-white p-2 dark:border-[#27272A] dark:bg-[#18181B]"
                      >
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-[#ECECE8] dark:bg-zinc-800">
                          <ProductImage src={prod.imageUrl} alt={prod.name} className="h-full w-full" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-semibold text-[#141413] dark:text-[#FAFAFA]">{prod.name}</p>
                          <button
                            type="button"
                            onClick={() =>
                              void addToCart(
                                prod,
                                prod.sizes[1] || prod.sizes[0] || 'M',
                                prod.colors[0]?.name || 'Mặc định',
                                1,
                              )
                            }
                            className="mt-0.5 font-mono text-[11px] font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                          >
                            + {formatPrice(prod.price)}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Voucher, Gift Wrap & Price Breakdown inside Scroll Area */}
            {cart.length > 0 && (
              <div className="border-t border-[#E3DDD2] bg-[#FAF8F4] px-5 py-4 dark:border-[#27272A] dark:bg-[#111113]">
                {bestVoucherDiffers && bestVoucher.voucher && (
                  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-[#1D4ED8]/25 bg-[#EFF6FF] px-3 py-2 text-xs dark:border-blue-500/40 dark:bg-[#172554]">
                    <span className="flex items-center gap-1.5 font-medium text-[#141413] dark:text-[#FAFAFA]">
                      <Award className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                      <span>
                        {t('cart.bestVoucherPrefix')} <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{bestVoucher.voucher.code}</strong> (-{formatPrice(bestVoucher.totalSavings)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyBest}
                      className="shrink-0 rounded bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
                    >
                      {t('cart.applyBestVoucher')}
                    </button>
                  </div>
                )}

                <form onSubmit={handleApplyCode} className="flex gap-2">
                  <label htmlFor="cart-voucher-input" className="sr-only">
                    {t('cart.voucherSrLabel')}
                  </label>
                  <div className="relative flex-1">
                    <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C5C58] dark:text-[#A1A1AA]" />
                    <input
                      id="cart-voucher-input"
                      type="text"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                      placeholder={t('cart.voucherPlaceholder')}
                      className="h-11 w-full rounded-lg border border-[#E4E4E0] bg-white pl-9 pr-3 font-mono text-xs uppercase text-[#141413] placeholder:normal-case placeholder:font-sans focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-400"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 rounded-lg border border-[#141413] bg-white px-4 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white whitespace-nowrap shrink-0 dark:border-[#FAFAFA] dark:bg-transparent dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                  >
                    {t('common.apply')}
                  </button>
                </form>

                {(vouchers.length > 0 || personalVouchers.length > 0) && !appliedVoucher && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
                    {[...personalVouchers.slice(0, 2), ...vouchers].slice(0, 4).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setCodeInput(v.code);
                          const res = applyVoucherCode(v.code);
                          setCodeMsg({ ok: res.ok, text: res.message });
                        }}
                        className="font-mono font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                      >
                        {t('cart.useVoucher', { code: v.code })}
                      </button>
                    ))}
                  </div>
                )}

                {appliedVoucher && (
                  <div className="mt-2 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-400">
                    <span>
                      {t('cart.voucherApplied')} <strong className="font-mono">{appliedVoucher.code}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        clearVoucher();
                        setCodeInput('');
                        setCodeMsg(null);
                      }}
                      className="underline"
                    >
                      {t('common.remove')}
                    </button>
                  </div>
                )}

                {codeMsg && !appliedVoucher && (
                  <p className={`mt-1.5 text-xs ${codeMsg.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-rose-400'}`}>
                    {codeMsg.text}
                  </p>
                )}

                <label className="mt-3 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E4E4E0] bg-white px-3 py-2.5 text-xs dark:border-[#27272A] dark:bg-[#18181B]">
                  <span className="flex items-center gap-2 font-medium text-[#141413] dark:text-[#FAFAFA]">
                    <input
                      type="checkbox"
                      checked={giftWrap}
                      onChange={(e) => setGiftWrap(e.target.checked)}
                      className="h-4 w-4 accent-[#1D4ED8]"
                    />
                    <Gift className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                    <span>{t('cart.giftWrapLabel')}</span>
                  </span>
                  <span className="font-mono font-semibold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                    +{formatPrice(GIFT_WRAP_FEE)}
                  </span>
                </label>

                <dl className="mt-3 space-y-1.5 border-t border-[#E4E4E0] pt-3 text-sm dark:border-[#27272A]">
                  <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
                    <dt>{t('cart.subtotal')}</dt>
                    <dd className="font-mono tabular-nums dark:text-[#FAFAFA]" data-testid="cart-subtotal">
                      {displayBreakdown.formattedSubtotal}
                    </dd>
                  </div>
                  {totals.comboDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <dt>{comboTierLabel}</dt>
                      <dd className="font-mono tabular-nums" data-testid="cart-combo-discount">
                        -{displayBreakdown.formattedDiscounts.combo}
                      </dd>
                    </div>
                  )}
                  {totals.wholesaleDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <dt>{comboTierLabel}</dt>
                      <dd className="font-mono tabular-nums">
                        -{displayBreakdown.formattedDiscounts.wholesale}
                      </dd>
                    </div>
                  )}
                  {totals.memberDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <dt>
                        {totals.memberTierLabel
                          ? localizeComboLabel(totals.memberTierLabel, language)
                          : t('cart.memberDiscount', { tier: localizeLoyaltyTier(loyaltyStatus.tier, language) })}{' '}
                        (-{tierBenefits.discountPct}%)
                      </dt>
                      <dd className="font-mono tabular-nums">
                        -{displayBreakdown.formattedDiscounts.member}
                      </dd>
                    </div>
                  )}
                  {totals.discount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <dt>{t('cart.voucherDiscount')}</dt>
                      <dd className="font-mono tabular-nums">
                        -{displayBreakdown.formattedDiscounts.voucher}
                      </dd>
                    </div>
                  )}
                  {totals.giftFee > 0 && (
                    <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
                      <dt>{t('cart.giftFee')}</dt>
                      <dd className="font-mono tabular-nums dark:text-[#FAFAFA]">{displayBreakdown.formattedGiftFee}</dd>
                    </div>
                  )}
                  <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
                    <dt>{t('cart.shippingFee')}</dt>
                    <dd className="font-mono tabular-nums dark:text-[#FAFAFA]">
                      {totals.shippingFee === 0 ? t('common.free') : displayBreakdown.formattedShippingFee}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>

          {/* Pinned Compact Checkout Footer */}
          {cart.length > 0 && (
            <div className="shrink-0 border-t border-black/8 bg-white px-5 pt-3.5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] dark:border-[#27272A] dark:bg-[#111113]">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium text-[#4B4843] dark:text-[#A1A1AA]">{t('cart.total')}</span>
                <span
                  className="font-mono text-lg font-semibold text-[#141414] tabular-nums dark:text-[#FAFAFA]"
                  data-testid="cart-total"
                >
                  {displayBreakdown.formattedTotal}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCartDrawerOpen(false);
                  onCheckout();
                }}
                className="flex h-12 min-h-[48px] w-full items-center justify-center rounded-md bg-[#141414] px-5 text-[14px] font-medium tracking-[0.01em] text-[#FAFAF8] transition-all duration-150 hover:bg-[#2A2927] active:scale-[0.97] dark:bg-zinc-100 dark:font-bold dark:text-zinc-950 dark:hover:bg-white"
              >
                {t('cart.checkout')}
              </button>
            </div>
          )}
        </div>
      </div>
    </BodyPortal>
  );
}

