import { useState } from 'react';
import { Minus, Plus, Tag, Trash2, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { calculateOrderTotals, computeComboDiscount, formatVND, FREE_SHIPPING_THRESHOLD } from '../utils/commerce';
import { I18N } from '../utils/i18n';
import { ProductImage } from './ProductImage';

interface CartDrawerProps {
  onCheckout: () => void;
}

export function CartDrawer({ onCheckout }: CartDrawerProps) {
  const {
    cart,
    cartCount,
    cartDrawerOpen,
    setCartDrawerOpen,
    updateCartQuantity,
    removeFromCart,
    appliedVoucher,
    appliedVoucherCode,
    applyVoucherCode,
    clearVoucher,
    vouchers,
    lang,
  } = useApp();

  const [codeInput, setCodeInput] = useState(appliedVoucherCode);
  const [codeMsg, setCodeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!cartDrawerOpen) return null;

  const t = I18N[lang];
  const totals = calculateOrderTotals(cart, appliedVoucher);
  const combo = computeComboDiscount(cart);
  const remainingForFreeShip = Math.max(0, FREE_SHIPPING_THRESHOLD - totals.subtotal);
  const progressPct = Math.min(100, Math.round((totals.subtotal / FREE_SHIPPING_THRESHOLD) * 100));

  const handleApplyCode = (e: React.FormEvent) => {
    e.preventDefault();
    const res = applyVoucherCode(codeInput);
    setCodeMsg({ ok: res.ok, text: res.message });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Giỏ hàng của bạn"
      onClick={(e) => {
        if (e.target === e.currentTarget) setCartDrawerOpen(false);
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E4E4E0] px-5 py-4">
          <h2 className="font-display text-lg font-bold text-[#141413] tabular-nums">
            {t.cartLabel} ({cartCount})
          </h2>
          <button
            type="button"
            onClick={() => setCartDrawerOpen(false)}
            aria-label="Đóng giỏ hàng"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#5C5C58] hover:bg-[#F7F7F5] hover:text-[#141413]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {cart.length > 0 && (
          <div className="space-y-2 border-b border-[#E4E4E0] bg-[#F7F7F5] px-5 py-3">
            <div>
              <p className="text-xs text-[#5C5C58]">
                {remainingForFreeShip > 0
                  ? `Mua thêm ${formatVND(remainingForFreeShip)} để được miễn phí vận chuyển.`
                  : 'Đơn hàng đã đủ điều kiện miễn phí vận chuyển.'}
              </p>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E4E0]">
                <div
                  className="h-full bg-[#1D4ED8] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
            <p className={`text-xs font-medium ${combo.discount > 0 ? 'text-emerald-700' : 'text-[#1D4ED8]'}`}>
              {combo.totalQty === 1
                ? t.comboHint1
                : combo.totalQty === 2
                  ? `${t.comboApplied}: ${combo.label} · ${t.comboHint2}`
                  : `${t.comboApplied}: ${combo.label} (-${formatVND(combo.discount)})`}
            </p>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <p className="font-display text-base font-semibold text-[#141413]">
                Giỏ hàng đang trống
              </p>
              <p className="mt-1.5 max-w-xs text-sm text-[#5C5C58]">
                Chọn một mẫu áo thun yêu thích để bắt đầu đặt hàng và đồng bộ trên mọi thiết bị.
              </p>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                className="mt-6 rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2a2a28]"
              >
                Tiếp tục xem áo
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#E4E4E0]">
              {cart.map((item) => (
                <li key={item.id} className="flex gap-4 py-4">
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
                        <span className="w-8 text-center font-mono text-xs font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQuantity(item.id, item.quantity + 1)}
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
        </div>

        {cart.length > 0 && (
          <div className="border-t border-[#E4E4E0] bg-white px-5 py-4">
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
                  className="h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] pl-9 pr-3 font-mono text-xs uppercase text-[#141413] placeholder:normal-case placeholder:font-sans focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="h-11 rounded-lg border border-[#141413] px-4 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white whitespace-nowrap shrink-0"
              >
                Áp dụng
              </button>
            </form>

            {vouchers.length > 0 && !appliedVoucher && (
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#5C5C58]">
                {vouchers.slice(0, 3).map((v) => (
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
                <button type="button" onClick={() => { clearVoucher(); setCodeInput(''); setCodeMsg(null); }} className="underline">
                  Gỡ mã
                </button>
              </div>
            )}

            {codeMsg && !appliedVoucher && (
              <p className={`mt-1.5 text-xs ${codeMsg.ok ? 'text-emerald-700' : 'text-red-600'}`}>
                {codeMsg.text}
              </p>
            )}

            <dl className="mt-4 space-y-1.5 text-sm">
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
              {totals.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Giảm giá voucher</dt>
                  <dd className="font-mono tabular-nums">-{formatVND(totals.discount)}</dd>
                </div>
              )}
              <div className="flex justify-between text-[#5C5C58]">
                <dt>Phí vận chuyển</dt>
                <dd className="font-mono tabular-nums">
                  {totals.shippingFee === 0 ? 'Miễn phí' : formatVND(totals.shippingFee)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-[#E4E4E0] pt-2.5 text-base font-bold text-[#141413]">
                <dt>Tổng thanh toán</dt>
                <dd className="font-mono tabular-nums">{formatVND(totals.total)}</dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={() => {
                setCartDrawerOpen(false);
                onCheckout();
              }}
              className="mt-4 h-12 w-full rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
            >
              Tiến hành thanh toán
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
