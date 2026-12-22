import { useState } from 'react';
import { ArrowLeft, CheckCircle2, CreditCard, QrCode, Truck } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  calculateOrderTotals,
  formatVND,
  generateOrderCode,
  validateCheckoutForm,
  type CheckoutValidationErrors,
} from '../utils/commerce';
import type { Order, PaymentMethod, PaymentSessionResponse } from '../types';
import { PaymentQR } from './PaymentQR';
import { ProductImage } from './ProductImage';

interface CheckoutViewProps {
  onBack: () => void;
  onOrderComplete: (order: Order) => void;
}

export function CheckoutView({ onBack, onOrderComplete }: CheckoutViewProps) {
  const {
    user,
    profile,
    cart,
    savedAddresses,
    appliedVoucher,
    signInWithGoogle,
    createPaymentSession,
    placeOrder,
    notify,
  } = useApp();

  const defaultAddr = savedAddresses.find((a) => a.isDefault) || savedAddresses[0];
  const [customerName, setCustomerName] = useState(defaultAddr?.recipientName || profile?.displayName || user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState(defaultAddr?.phone || profile?.phone || '');
  const [shippingAddress, setShippingAddress] = useState(defaultAddr?.address || profile?.address || '');
  const [referralCode, setReferralCode] = useState(profile?.referredBy || '');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('vietqr');
  const [errors, setErrors] = useState<CheckoutValidationErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const [pendingSession, setPendingSession] = useState<{
    orderCode: string;
    session: PaymentSessionResponse;
  } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const totals = calculateOrderTotals(cart, appliedVoucher);

  if (confirmedOrder) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 pb-24 sm:px-6">
        <div className="rounded-xl border border-[#E4E4E0] bg-white p-8 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden="true" />
          <h1 className="mt-4 font-display text-2xl font-bold text-[#141413]">
            Đặt hàng thành công
          </h1>
          <p className="mt-2 text-sm text-[#5C5C58]">
            Mã đơn <strong className="font-mono text-[#141413]">{confirmedOrder.orderCode}</strong> đã được ghi nhận và đồng bộ tới bộ phận xử lý.
          </p>

          <dl className="mt-6 space-y-2 border-y border-[#E4E4E0] py-4 text-left text-sm">
            <div className="flex justify-between">
              <dt className="text-[#5C5C58]">Người nhận</dt>
              <dd className="font-medium text-[#141413]">{confirmedOrder.customerName} · {confirmedOrder.customerPhone}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5C5C58]">Địa chỉ</dt>
              <dd className="max-w-[60%] text-right text-[#141413]">{confirmedOrder.shippingAddress}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5C5C58]">Thanh toán</dt>
              <dd className="font-medium text-[#141413]">
                {confirmedOrder.paymentMethod === 'cod'
                  ? 'Thanh toán khi nhận hàng (COD)'
                  : `Đã thanh toán (${confirmedOrder.paymentMethod.toUpperCase()})`}
              </dd>
            </div>
            <div className="flex justify-between pt-2 text-base font-bold text-[#141413]">
              <dt>Tổng cộng</dt>
              <dd className="font-mono tabular-nums">{formatVND(confirmedOrder.total)}</dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => onOrderComplete(confirmedOrder)}
            className="mt-6 h-12 w-full rounded-lg bg-[#141413] text-sm font-semibold text-white hover:bg-[#1D4ED8]"
          >
            Xem đơn hàng của tôi
          </button>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#141413]">Giỏ hàng đang trống</h1>
        <p className="mt-2 text-sm text-[#5C5C58]">Hãy thêm sản phẩm vào giỏ trước khi thanh toán.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Về trang mua sắm
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateCheckoutForm({ customerName, customerPhone, shippingAddress });
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    if (!user) {
      notify('Vui lòng đăng nhập Google để hoàn tất đơn hàng.', 'info');
      return;
    }

    setSubmitting(true);
    try {
      const orderCode = generateOrderCode();
      if (paymentMethod === 'cod') {
        const created = await placeOrder({
          customerName,
          customerPhone,
          shippingAddress,
          note,
          paymentMethod: 'cod',
          orderCode,
          referralCode,
        });
        setConfirmedOrder(created);
      } else {
        const session = await createPaymentSession(paymentMethod, orderCode);
        setPendingSession({ orderCode, session });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xử lý thanh toán.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmOnlinePayment = async () => {
    if (!pendingSession) return;
    setSubmitting(true);
    try {
      const resp = await fetch('/api/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken: pendingSession.session.sessionToken }),
      });
      if (!resp.ok) throw new Error('Xác nhận thanh toán thất bại.');
      const confirmed = (await resp.json()) as { paymentRef: string };

      const created = await placeOrder({
        customerName,
        customerPhone,
        shippingAddress,
        note,
        paymentMethod,
        paymentRef: confirmed.paymentRef,
        paymentStatus: 'paid',
        orderCode: pendingSession.orderCode,
        referralCode,
      });
      setPendingSession(null);
      setConfirmedOrder(created);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xác nhận thanh toán.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 md:py-10 lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#5C5C58] hover:text-[#141413]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Quay lại cửa hàng
      </button>

      <h1 className="font-display text-2xl font-bold text-[#141413] sm:text-3xl">
        Thanh toán đơn hàng
      </h1>

      {!user && (
        <div className="mt-5 flex flex-col justify-between gap-4 rounded-xl border border-[#E4E4E0] bg-white p-5 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold text-[#141413]">
              Đăng nhập Google để đặt hàng & theo dõi vận đơn theo thời gian thực
            </p>
            <p className="mt-0.5 text-xs text-[#5C5C58]">
              Giỏ hàng của bạn sẽ tự động đồng bộ ngay sau khi đăng nhập.
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="h-11 rounded-lg bg-[#1D4ED8] px-5 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-[#1E40AF]"
          >
            Đăng nhập với Google
          </button>
        </div>
      )}

      {pendingSession ? (
        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
          <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 text-center">
            <h2 className="font-display text-lg font-bold text-[#141413]">
              {paymentMethod === 'vietqr' ? 'Quét mã VietQR để thanh toán' : 'Xác nhận thanh toán thẻ Online'}
            </h2>
            <p className="mt-1 text-xs text-[#5C5C58]">
              Mã giao dịch: <span className="font-mono font-semibold text-[#141413]">{pendingSession.session.paymentRef}</span>
            </p>
            <div className="mt-5 flex justify-center">
              <PaymentQR value={pendingSession.session.qrPayload} size={196} />
            </div>
            <p className="mt-4 font-mono text-2xl font-bold text-[#1D4ED8] tabular-nums">
              {formatVND(pendingSession.session.total)}
            </p>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[#E4E4E0] bg-white p-6">
            <div>
              <h3 className="text-sm font-bold text-[#141413]">Thông tin chuyển khoản</h3>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-4 border-b border-[#E4E4E0] pb-2.5">
                  <dt className="text-[#5C5C58]">Ngân hàng</dt>
                  <dd className="font-medium text-[#141413]">{pendingSession.session.bankInfo.bankName}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#E4E4E0] pb-2.5">
                  <dt className="text-[#5C5C58]">Số tài khoản</dt>
                  <dd className="font-mono font-semibold text-[#141413]">{pendingSession.session.bankInfo.accountNumber}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#E4E4E0] pb-2.5">
                  <dt className="text-[#5C5C58]">Chủ tài khoản</dt>
                  <dd className="font-medium text-[#141413]">{pendingSession.session.bankInfo.accountName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C58]">Nội dung CK</dt>
                  <dd className="font-mono font-semibold text-[#1D4ED8]">{pendingSession.session.bankInfo.transferContent}</dd>
                </div>
              </dl>
              <p className="mt-4 text-xs leading-relaxed text-[#5C5C58]">
                Phiên thanh toán đã được ký xác thực từ máy chủ Node.js. Sau khi hoàn tất chuyển khoản thử nghiệm, nhấn xác nhận bên dưới để tạo đơn hàng.
              </p>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setPendingSession(null)}
                className="h-12 flex-1 rounded-lg border border-[#E4E4E0] text-sm font-semibold text-[#141413] hover:bg-[#F7F7F5]"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmOnlinePayment}
                className="h-12 flex-1 rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {submitting ? 'Đang xác nhận...' : 'Tôi đã thanh toán'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12" noValidate>
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-xl border border-[#E4E4E0] bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#141413]">
                1. Thông tin giao hàng
              </h2>
              {savedAddresses.length > 0 && (
                <div className="mt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C5C58]">Chọn nhanh địa chỉ đã lưu</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {savedAddresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setCustomerName(addr.recipientName);
                          setCustomerPhone(addr.phone);
                          setShippingAddress(addr.address);
                        }}
                        className="rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-1.5 text-left text-xs hover:border-[#1D4ED8]"
                      >
                        <span className="font-semibold text-[#141413]">{addr.label}</span>
                        <span className="ml-1.5 text-[#5C5C58]">{addr.phone}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="chk-name" className="block text-xs font-semibold text-[#141413]">
                    Họ và tên người nhận *
                  </label>
                  <input
                    id="chk-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nguyễn Minh Anh"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                  {errors.customerName && <p className="mt-1 text-xs text-red-600">{errors.customerName}</p>}
                </div>
                <div>
                  <label htmlFor="chk-phone" className="block text-xs font-semibold text-[#141413]">
                    Số điện thoại *
                  </label>
                  <input
                    id="chk-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0912345678"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                  {errors.customerPhone && <p className="mt-1 text-xs text-red-600">{errors.customerPhone}</p>}
                </div>
                <div>
                  <label htmlFor="chk-address" className="block text-xs font-semibold text-[#141413]">
                    Địa chỉ nhận hàng *
                  </label>
                  <input
                    id="chk-address"
                    type="text"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                  {errors.shippingAddress && <p className="mt-1 text-xs text-red-600">{errors.shippingAddress}</p>}
                </div>
                <div>
                  <label htmlFor="chk-note" className="block text-xs font-semibold text-[#141413]">
                    Ghi chú giao hàng
                  </label>
                  <textarea
                    id="chk-note"
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Giờ hành chính, gọi trước khi giao..."
                    className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="chk-ref" className="block text-xs font-semibold text-[#141413]">
                    Mã giới thiệu bạn bè (không bắt buộc)
                  </label>
                  <input
                    id="chk-ref"
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="VD: SOI-REF-AB12CD"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 font-mono text-xs uppercase text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E4E4E0] bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#141413]">
                2. Phương thức thanh toán
              </h2>
              <div className="mt-4 space-y-2.5">
                {[
                  { id: 'vietqr' as const, icon: QrCode, title: 'Chuyển khoản VietQR Online', desc: 'Xác thực phiên tự động, hỗ trợ mọi ứng dụng ngân hàng.' },
                  { id: 'card' as const, icon: CreditCard, title: 'Thẻ thanh toán trực tuyến', desc: 'Xử lý bảo mật qua cổng Node.js API.' },
                  { id: 'cod' as const, icon: Truck, title: 'Thanh toán khi nhận hàng (COD)', desc: 'Kiểm tra áo trước khi thanh toán cho đơn vị vận chuyển.' },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`flex w-full items-start gap-3.5 rounded-lg border p-4 text-left transition-colors ${
                        active ? 'border-[#1D4ED8] bg-[#EFF6FF]/60' : 'border-[#E4E4E0] bg-white hover:border-[#141413]'
                      }`}
                    >
                      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-[#5C5C58]'}`} />
                      <div>
                        <span className="block text-sm font-semibold text-[#141413]">{opt.title}</span>
                        <span className="mt-0.5 block text-xs text-[#5C5C58]">{opt.desc}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className="lg:col-span-5">
            <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 lg:sticky lg:top-24">
              <h2 className="font-display text-lg font-bold text-[#141413]">Tóm tắt đơn hàng</h2>
              <ul className="mt-4 divide-y divide-[#E4E4E0]">
                {cart.map((item) => (
                  <li key={item.id} className="flex gap-3 py-3">
                    <div className="h-16 w-14 shrink-0 overflow-hidden rounded-md bg-[#ECECE8]">
                      <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[#141413]">{item.name}</p>
                      <p className="text-xs text-[#5C5C58]">
                        {item.color} · Size {item.size} · SL {item.quantity}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-medium text-[#141413] tabular-nums">
                      {formatVND(item.price * item.quantity)}
                    </span>
                  </li>
                ))}
              </ul>

              <dl className="mt-4 space-y-2 border-t border-[#E4E4E0] pt-4 text-sm">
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
                    <dt>Voucher ({appliedVoucher?.code})</dt>
                    <dd className="font-mono tabular-nums">-{formatVND(totals.discount)}</dd>
                  </div>
                )}
                <div className="flex justify-between text-[#5C5C58]">
                  <dt>Phí giao hàng</dt>
                  <dd className="font-mono tabular-nums">
                    {totals.shippingFee === 0 ? 'Miễn phí' : formatVND(totals.shippingFee)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[#E4E4E0] pt-3 text-base font-bold text-[#141413]">
                  <dt>Tổng thanh toán</dt>
                  <dd className="font-mono tabular-nums">{formatVND(totals.total)}</dd>
                </div>
              </dl>

              <button
                type="submit"
                disabled={submitting}
                className="mt-6 h-12 w-full rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {submitting
                  ? 'Đang xử lý...'
                  : paymentMethod === 'cod'
                    ? `Đặt hàng · ${formatVND(totals.total)}`
                    : `Thanh toán trực tuyến · ${formatVND(totals.total)}`}
              </button>
            </div>
          </aside>
        </form>
      )}
    </div>
  );
}
