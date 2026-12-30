import { useEffect, useState } from 'react';
import { Gift, Minus, Plus, ShoppingBag, Sparkles, Tag, Trash2, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  calculateOrderTotals,
  computeComboDiscount,
  formatVND,
  GIFT_WRAP_FEE,
  recommendCartCrossSell,
} from '../utils/commerce';
import { I18N } from '../utils/i18n';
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
    lang,
  } = useApp();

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

  const t = I18N[lang];
  const pricing = {
    shippingFee: shopInfo.shippingFee,
    freeShipThreshold: shopInfo.freeShipThreshold,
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
  const combo = computeComboDiscount(cart, pricing);
  const freeThreshold = shopInfo.freeShipThreshold;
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
        className="fixed inset-0 z-[60] flex justify-end bg-black/45 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="Giỏ hàng của bạn"
        onClick={(e) => {
          if (e.target === e.currentTarget) setCartDrawerOpen(false);
        }}
      >
        <div className="soi-drawer-in flex h-[100dvh] w-full max-w-md flex-col overflow-hidden bg-white shadow-2xl">
          {/* Pinned Header */}
          <div className="shrink-0 border-b border-[#E3DDD2] bg-[#FAF8F4] pt-[env(safe-area-inset-top,0px)]">
            <div className="flex min-h-[56px] items-center justify-between px-5 py-2.5 sm:py-3.5">
              <h2 className="font-display text-lg font-bold text-[#141413] tabular-nums">
                {t.cartLabel} ({cartCount})
              </h2>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                aria-label="Đóng giỏ hàng"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#5C5C58] hover:bg-white hover:text-[#141413]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Unified Middle Scroll Area: Freeship/Combo Banner + Items + Cross-sell + Voucher + Gift Wrap + Breakdown */}
          <div
            className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${
              cart.length === 0 ? 'pb-[calc(24px+env(safe-area-inset-bottom,0px))]' : ''
            }`}
          >
            {cart.length > 0 && (
              <div
                className={`space-y-2 border-b px-5 py-3 transition-colors ${
                  remainingForFreeShip === 0 && freeThreshold > 0
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : 'border-[#E3DDD2] bg-[#FAF8F4]'
                }`}
              >
                {freeThreshold > 0 && (
                  <div>
                    <FreeshipUpsellBanner
                      subtotal={totals.subtotal}
                      totalQty={cartCount}
                      freeShipThreshold={freeThreshold}
                      combo2DiscountPct={shopInfo.combo2DiscountPct || 10}
                      comboDiscount={combo.discount}
                    />
                    {cheapFreeshipAddOns.length > 0 && (
                      <div className="mt-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#141413]">
                          Gợi ý thêm nhanh để đạt Freeship ({formatVND(freeThreshold)}):
                        </p>
                        <div className="grid grid-cols-1 gap-1.5">
                          {cheapFreeshipAddOns.map((addon) => (
                            <div
                              key={addon.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-[#E3DDD2] bg-white px-2.5 py-1.5"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="h-9 w-9 shrink-0 overflow-hidden rounded bg-[#F3EFE7]">
                                  <ProductImage src={addon.imageUrl} alt={addon.name} className="h-full w-full" />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate text-[11px] font-semibold text-[#141413]">{addon.name}</p>
                                  <p className="font-mono text-[11px] font-bold text-[#1D4ED8] tabular-nums">
                                    {formatVND(addon.price)}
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
                                className="inline-flex h-8 shrink-0 items-center rounded-md bg-[#141413] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
                              >
                                + Thêm
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {(shopInfo.combo2DiscountPct > 0 || shopInfo.combo3DiscountPct > 0 || shopInfo.wholesale5DiscountPct > 0) && (
                  <p className={`text-xs font-medium ${combo.discount > 0 ? 'text-emerald-700' : 'text-[#1D4ED8]'}`}>
                    {combo.discount > 0 ? (
                      <>
                        {combo.isWholesale ? 'Giá sỉ tự động: ' : `${t.comboApplied}: `}
                        {combo.label} (-{formatVND(combo.discount)})
                        {combo.nextTierQty && combo.nextTierPct
                          ? ` · Thêm ${combo.nextTierQty - combo.totalQty} áo để giảm ${combo.nextTierPct}%`
                          : ''}
                      </>
                    ) : combo.nextTierQty && combo.nextTierPct ? (
                      `Mua thêm ${Math.max(1, combo.nextTierQty - combo.totalQty)} áo để được giảm ${combo.nextTierPct}%.`
                    ) : null}
                  </p>
                )}
                {giftTiers.length > 0 && (
                  <p className="text-[11px] font-medium text-[#1D4ED8]">
                    {giftProgress.nextTier
                      ? `Quà tặng #33: Thêm ${formatVND(giftProgress.remaining)} để mở khóa ${giftProgress.nextTier.label}.`
                      : `Đã mở khóa trọn bộ ${giftProgress.unlocked.length} mốc quà tặng!`}
                  </p>
                )}
                {buyXPreview.appliedRuleTitle && (
                  <p className="text-[11px] font-semibold text-emerald-700">
                    Ưu đãi gợi ý (#3): {buyXPreview.appliedRuleTitle} (~{formatVND(buyXPreview.discount)})
                  </p>
                )}
              </div>
            )}

            <div className="px-5 py-4">
              {cart.length === 0 ? (
                <div className="space-y-5">
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] px-6 py-9 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E3DDD2] bg-white text-[#1D4ED8] shadow-xs">
                      <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-3 font-display text-base font-bold text-[#141413]">
                      Giỏ hàng đang trống
                    </p>
                    <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#5C5C58]">
                      Chọn một mẫu áo thun yêu thích bên dưới hoặc khám phá bộ sưu tập mới nhất từ {shopInfo.brandName || 'SỢI STORE'}.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCartDrawerOpen(false)}
                      className="mt-4 h-10 rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                    >
                      Xem toàn bộ cửa hàng
                    </button>
                  </div>
                  {emptyCartBestSellers.length > 0 && (
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-[#5C5C58]">
                        Mẫu bán chạy gợi ý cho bạn
                      </p>
                      <div className="mt-2.5 grid grid-cols-1 gap-2">
                        {emptyCartBestSellers.map((prod) => (
                          <div
                            key={prod.id}
                            className="flex items-center gap-3 rounded-xl border border-[#E3DDD2] bg-white p-2.5"
                          >
                            <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-[#F3EFE7]">
                              <ProductImage src={prod.imageUrl} alt={prod.name} className="h-full w-full" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-[#141413]">{prod.name}</p>
                              <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                                {formatVND(prod.price)}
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
                              className="inline-flex h-9 shrink-0 items-center rounded-lg border border-[#141413] bg-white px-3 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white whitespace-nowrap"
                            >
                              + Thêm
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <ul className="divide-y divide-[#E4E4E0]">
                  {cart.map((item) => (
                    <li key={item.id} className="flex gap-4 py-4 first:pt-0">
                      <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-[#ECECE8]">
                        <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-[#141413] line-clamp-2">
                              {item.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => removeFromCart(item.id)}
                              aria-label={`Xóa ${item.name}`}
                              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#5C5C58] hover:bg-[#F7F7F5] hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <p className="mt-0.5 text-xs text-[#5C5C58]">
                            {item.color} · Size {item.size}
                          </p>
                        </div>

                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="inline-flex items-center rounded-lg border border-[#E4E4E0]">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.id, item.quantity - 1)}
                              aria-label={`Giảm số lượng ${item.name}`}
                              className="inline-flex h-9 w-9 items-center justify-center text-[#141413] hover:bg-[#F7F7F5]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={200}
                              aria-label={`Số lượng ${item.name}`}
                              value={item.quantity}
                              onChange={(e) => {
                                const next = Math.min(200, Math.max(1, Math.floor(Number(e.target.value) || 1)));
                                void updateCartQuantity(item.id, next);
                              }}
                              className="w-10 bg-transparent text-center font-mono text-xs font-semibold text-[#141413] tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(item.id, Math.min(200, item.quantity + 1))}
                              aria-label={`Tăng số lượng ${item.name}`}
                              className="inline-flex h-9 w-9 items-center justify-center text-[#141413] hover:bg-[#F7F7F5]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span className="font-mono text-sm font-semibold text-[#141413] tabular-nums">
                            {formatVND(item.price * item.quantity)}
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
                  <div className="mt-4 border-t border-[#E3DDD2] pt-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#5C5C58]">
                      {allInCart
                        ? `Mua thêm để hưởng ${combo.nextTierPct ? `Combo -${combo.nextTierPct}%` : 'ưu đãi'}`
                        : `Gợi ý mua kèm (${combo.nextTierQty ? `thêm để giảm ${combo.nextTierPct}%` : 'hợp phom'})`}
                    </p>
                    <div className="mt-2.5 space-y-2">
                      {crossSell.map((prod) => {
                        const alreadyInCart = cart.some((item) => item.productId === prod.id);
                        return (
                          <div
                            key={prod.id}
                            className="flex items-center gap-3 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-2.5"
                          >
                            <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-[#F3EFE7]">
                              <ProductImage src={prod.imageUrl} alt={prod.name} className="h-full w-full" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-semibold text-[#141413]">{prod.name}</p>
                              <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                                {formatVND(prod.price)}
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
                              className="inline-flex h-8 shrink-0 items-center rounded-lg border border-[#141413] bg-white px-2.5 text-[11px] font-semibold text-[#141413] transition-colors hover:bg-[#141413] hover:text-white whitespace-nowrap"
                            >
                              {alreadyInCart ? '+1 áo' : '+ Thêm'}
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
                <div className="mt-4 border-t border-[#E4E4E0] pt-4">
                  <p className="text-xs font-bold uppercase tracking-wide text-[#5C5C58]">
                    Đã xem gần đây
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {recentlyViewed.slice(0, 4).map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-center gap-2 rounded-lg border border-[#E4E4E0] bg-white p-2"
                      >
                        <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-[#ECECE8]">
                          <ProductImage src={prod.imageUrl} alt={prod.name} className="h-full w-full" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-semibold text-[#141413]">{prod.name}</p>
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
                            className="mt-0.5 font-mono text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                          >
                            + {formatVND(prod.price)}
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
              <div className="border-t border-[#E3DDD2] bg-[#FAF8F4] px-5 py-4">
                {bestVoucherDiffers && bestVoucher.voucher && (
                  <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-[#1D4ED8]/25 bg-[#EFF6FF] px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[#141413]">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                      <span>
                        Mã lợi nhất: <strong className="font-mono text-[#1D4ED8]">{bestVoucher.voucher.code}</strong> (-{formatVND(bestVoucher.totalSavings)})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyBest}
                      className="shrink-0 rounded bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
                    >
                      Chọn mã tốt nhất
                    </button>
                  </div>
                )}

                <form onSubmit={handleApplyCode} className="flex gap-2">
                  <label htmlFor="cart-voucher-input" className="sr-only">
                    Mã giảm giá
                  </label>
                  <div className="relative flex-1">
                    <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C5C58]" />
                    <input
                      id="cart-voucher-input"
                      type="text"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                      placeholder="Nhập mã giảm giá (VD: SOI10)"
                      className="h-11 w-full rounded-lg border border-[#E4E4E0] bg-white pl-9 pr-3 font-mono text-xs uppercase text-[#141413] placeholder:normal-case placeholder:font-sans focus:border-[#1D4ED8] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 rounded-lg border border-[#141413] bg-white px-4 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white whitespace-nowrap shrink-0"
                  >
                    Áp dụng
                  </button>
                </form>

                {(vouchers.length > 0 || personalVouchers.length > 0) && !appliedVoucher && (
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5C5C58]">
                    {[...personalVouchers.slice(0, 2), ...vouchers].slice(0, 4).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setCodeInput(v.code);
                          const res = applyVoucherCode(v.code);
                          setCodeMsg({ ok: res.ok, text: res.message });
                        }}
                        className="font-mono font-semibold text-[#1D4ED8] hover:underline"
                      >
                        Dùng {v.code}
                      </button>
                    ))}
                  </div>
                )}

                {appliedVoucher && (
                  <div className="mt-2 flex items-center justify-between text-xs text-emerald-800">
                    <span>
                      Đang áp dụng <strong className="font-mono">{appliedVoucher.code}</strong>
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
                      Gỡ mã
                    </button>
                  </div>
                )}

                {codeMsg && !appliedVoucher && (
                  <p className={`mt-1.5 text-xs ${codeMsg.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                    {codeMsg.text}
                  </p>
                )}

                <label className="mt-3 flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E4E4E0] bg-white px-3 py-2.5 text-xs">
                  <span className="flex items-center gap-2 font-medium text-[#141413]">
                    <input
                      type="checkbox"
                      checked={giftWrap}
                      onChange={(e) => setGiftWrap(e.target.checked)}
                      className="h-4 w-4 accent-[#1D4ED8]"
                    />
                    <Gift className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    <span>Gói hộp quà &amp; thiệp viết tay</span>
                  </span>
                  <span className="font-mono font-semibold text-[#1D4ED8] tabular-nums">
                    +{formatVND(GIFT_WRAP_FEE)}
                  </span>
                </label>

                <dl className="mt-3 space-y-1.5 border-t border-[#E4E4E0] pt-3 text-sm">
                  <div className="flex justify-between text-[#5C5C58]">
                    <dt>Tạm tính</dt>
                    <dd className="font-mono tabular-nums">{formatVND(totals.subtotal)}</dd>
                  </div>
                  {totals.comboDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>{totals.comboLabel}</dt>
                      <dd className="font-mono tabular-nums">-{formatVND(totals.comboDiscount)}</dd>
                    </div>
                  )}
                  {totals.wholesaleDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>{totals.comboLabel}</dt>
                      <dd className="font-mono tabular-nums">-{formatVND(totals.wholesaleDiscount)}</dd>
                    </div>
                  )}
                  {totals.memberDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>{totals.memberTierLabel || `Ưu đãi hạng ${loyaltyStatus.tier}`} (-{tierBenefits.discountPct}%)</dt>
                      <dd className="font-mono tabular-nums">-{formatVND(totals.memberDiscount)}</dd>
                    </div>
                  )}
                  {totals.discount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>Giảm giá voucher</dt>
                      <dd className="font-mono tabular-nums">-{formatVND(totals.discount)}</dd>
                    </div>
                  )}
                  {totals.giftFee > 0 && (
                    <div className="flex justify-between text-[#5C5C58]">
                      <dt>Hộp quà &amp; Thiệp</dt>
                      <dd className="font-mono tabular-nums">{formatVND(totals.giftFee)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between text-[#5C5C58]">
                    <dt>Phí vận chuyển</dt>
                    <dd className="font-mono tabular-nums">
                      {totals.shippingFee === 0 ? 'Miễn phí' : formatVND(totals.shippingFee)}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </div>

          {/* Pinned Compact Checkout Footer */}
          {cart.length > 0 && (
            <div className="shrink-0 border-t border-[#E3DDD2] bg-white px-5 pt-3.5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(20,20,19,0.06)]">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <span className="text-sm font-bold text-[#141413]">Tổng thanh toán</span>
                <span className="font-mono text-lg font-extrabold text-[#141413] tabular-nums">
                  {formatVND(totals.total)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCartDrawerOpen(false);
                  onCheckout();
                }}
                className="flex h-12 min-h-[48px] w-full items-center justify-center rounded-xl bg-[#1D4ED8] px-5 text-[15px] font-bold text-white shadow-sm transition-colors hover:bg-[#1E40AF] active:scale-[0.99]"
              >
                Tiến hành thanh toán
              </button>
            </div>
          )}
        </div>
      </div>
    </BodyPortal>
  );
}

