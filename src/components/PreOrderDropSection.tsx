import { useEffect, useState } from 'react';
import { Calendar, Check, Clock, Flame, Loader2, PackageCheck, ShieldCheck, Tag, X } from 'lucide-react';
import teeObsidianImg from '../assets/images/tee_heavy_obsidian_1797908459396.jpg';
import { useApp } from '../contexts/AppContext';
import type { SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';
import { formatVND, isSafeImageUrl } from '../utils/commerce';
import {
  computeDropCountdown,
  computePreOrderDeposit,
  getPreOrderSizeRemaining,
  type PreOrderDrop,
  type PreOrderReservation,
} from '../utils/features';
import { PaymentQR } from './PaymentQR';

interface PreOrderDropSectionProps {
  drops: PreOrderDrop[];
  onReserved?: () => Promise<void> | void;
  onOpenLookup?: () => void;
  embedded?: boolean;
}

const ALL_SIZES: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];

export function PreOrderDropSection({ drops, onReserved, onOpenLookup, embedded = false }: PreOrderDropSectionProps) {
  const { user, profile, shopInfo, notify } = useApp();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedSizeByDrop, setSelectedSizeByDrop] = useState<Record<string, SizeOption>>({});
  const [selectedColorByDrop, setSelectedColorByDrop] = useState<Record<string, string>>({});
  const [modalDrop, setModalDrop] = useState<PreOrderDrop | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<'deposit_vietqr' | 'hold_cod'>('deposit_vietqr');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<PreOrderReservation | null>(null);

  useEffect(() => {
    if (drops.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [drops.length]);

  useEffect(() => {
    if (!modalDrop) return;
    setCustomerName((prev) => prev || profile?.displayName || user?.displayName || '');
    setCustomerPhone((prev) => prev || profile?.phone || '');
    setCustomerEmail((prev) => prev || user?.email || '');
  }, [modalDrop, profile?.displayName, profile?.phone, user?.displayName, user?.email]);

  if (!drops || drops.length === 0) return null;

  const getChosenSize = (drop: PreOrderDrop): SizeOption => {
    const picked = selectedSizeByDrop[drop.id];
    if (picked && getPreOrderSizeRemaining(drop, picked) > 0) return picked;
    const firstAvail = ALL_SIZES.find((s) => getPreOrderSizeRemaining(drop, s) > 0);
    return firstAvail || picked || 'M';
  };

  const getChosenColor = (drop: PreOrderDrop): string =>
    selectedColorByDrop[drop.id] || drop.colors[0] || 'Mặc định';

  const openReserveModal = (drop: PreOrderDrop) => {
    setReceipt(null);
    setQuantity(1);
    setPaymentMethod('deposit_vietqr');
    setNote('');
    setModalDrop(drop);
  };

  const handleSubmitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalDrop) return;
    const size = getChosenSize(modalDrop);
    const color = getChosenColor(modalDrop);
    setSubmitting(true);
    try {
      const resp = await fetch('/api/features/pre-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dropId: modalDrop.id,
          size,
          color,
          quantity,
          paymentMethod,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          note: note.trim(),
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        reservation?: PreOrderReservation;
        error?: string;
      };
      if (!resp.ok || !json.reservation) {
        throw new Error(json.error || 'Không thể giữ suất Pre-Order lúc này.');
      }
      setReceipt(json.reservation);
      notify(`Giữ suất thành công! Mã đặt trước: ${json.reservation.reservationCode}`, 'success');
      await onReserved?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi đặt trước Drop.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const Wrapper = embedded ? 'div' : 'section';
  return (
    <Wrapper
      aria-label="Pre-Order Drop Hàng Sắp Về"
      className={
        embedded
          ? ''
          : 'mx-auto max-w-[1680px] border-t border-[#E4E4E0] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16 dark:border-zinc-800'
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
            Pre-Order Drop · Giới hạn từng size
          </p>
          <h2 className="mt-1 font-display text-xl font-extrabold tracking-tight text-[#141413] sm:text-3xl dark:text-zinc-50">
            Đặt trước mẫu sắp mở bán
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-[#52525B] sm:text-sm dark:text-zinc-400">
            Đặt cọc VietQR hoặc giữ size trước cho các đợt dệt giới hạn. Mỗi size có số suất riêng theo từng đợt sản xuất.
          </p>
        </div>

        {onOpenLookup && (
          <button
            type="button"
            onClick={onOpenLookup}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-white px-3.5 text-xs font-semibold text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500"
          >
            <PackageCheck className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" />
            Tra cứu phiếu giữ suất (DROP-...)
          </button>
        )}
      </div>

      <div className="mt-6 space-y-6">
        {drops.map((drop) => {
          const countdown = computeDropCountdown(drop.releaseAt, nowMs);
          const chosenSize = getChosenSize(drop);
          const chosenColor = getChosenColor(drop);
          const totalRemaining = ALL_SIZES.reduce((sum, s) => sum + getPreOrderSizeRemaining(drop, s), 0);
          const totalQuota = ALL_SIZES.reduce((sum, s) => sum + (drop.sizeQuotas?.[s] || 0), 0);
          const chosenRemaining = getPreOrderSizeRemaining(drop, chosenSize);
          const imgSrc =
            drop.imageUrl && isSafeImageUrl(drop.imageUrl) ? drop.imageUrl : teeObsidianImg;

          return (
            <article
              key={drop.id}
              className="soi-bento-card grid grid-cols-1 overflow-hidden rounded-2xl border border-[#E4E4E0] bg-[#FAF8F4] lg:grid-cols-12 dark:border-zinc-800 dark:bg-[#111113]"
            >
              {/* Visual Column */}
              <div className="relative bg-[#F3EFE7] lg:col-span-5 dark:bg-zinc-900">
                <div className="relative aspect-[4/3] w-full overflow-hidden lg:h-full lg:min-h-[340px]">
                  <img
                    src={imgSrc}
                    alt={drop.title}
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                  <div className="absolute left-4 top-4 flex flex-wrap gap-1.5">
                    <span className="soi-acid-badge inline-flex items-center gap-1 rounded border border-[#141413] px-2.5 py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider shadow-xs">
                      <Tag className="h-3 w-3" />
                      PRE-ORDER DROP
                    </span>
                    <span className="rounded border border-[#141413] bg-white/95 px-2.5 py-1 font-mono text-[10px] font-bold text-[#141413] dark:border-zinc-700 dark:bg-zinc-950/90 dark:text-zinc-100">
                      Còn {totalRemaining}/{totalQuota} suất
                    </span>
                  </div>

                  {/* Countdown overlay */}
                  <div className="absolute inset-x-4 bottom-4 rounded-xl border border-white/20 bg-black/70 p-3 text-white backdrop-blur-md">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-semibold text-white/85">
                        <Clock className="h-3.5 w-3.5 text-blue-400" />
                        {countdown.active ? 'Đóng giữ chỗ sau:' : 'Sắp giao đợt sản xuất'}
                      </span>
                      <span className="inline-flex items-center gap-1 text-white/80">
                        <Calendar className="h-3 w-3" />
                        Giao dự kiến: {drop.estimatedShipDate}
                      </span>
                    </div>
                    {countdown.active && (
                      <div className="mt-2 grid grid-cols-4 gap-2 text-center font-mono">
                        {[
                          { val: countdown.days, unit: 'Ngày' },
                          { val: countdown.hours, unit: 'Giờ' },
                          { val: countdown.minutes, unit: 'Phút' },
                          { val: countdown.seconds, unit: 'Giây' },
                        ].map((box) => (
                          <div key={box.unit} className="rounded-lg bg-white/10 py-1.5">
                            <p className="text-base font-extrabold tabular-nums leading-none">
                              {String(box.val).padStart(2, '0')}
                            </p>
                            <p className="mt-0.5 text-[10px] text-white/75">{box.unit}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Controls Column */}
              <div className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-7">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#52525B] dark:text-zinc-400">
                    <span className="font-semibold text-[#141413] dark:text-zinc-100">{drop.material}</span>
                    <span aria-hidden="true">·</span>
                    <span>{drop.fit}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl dark:text-zinc-50">
                    {drop.title}
                  </h3>
                  {drop.subtitle && (
                    <p className="mt-2 text-xs leading-relaxed text-[#52525B] sm:text-sm dark:text-zinc-400">
                      {drop.subtitle}
                    </p>
                  )}

                  {/* Colors */}
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-[#141413] dark:text-zinc-200">
                      Chọn màu đợt này: <span className="text-[#1D4ED8] dark:text-blue-400">{chosenColor}</span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {drop.colors.map((colorName) => {
                        const active = chosenColor === colorName;
                        return (
                          <button
                            key={colorName}
                            type="button"
                            onClick={() => setSelectedColorByDrop((prev) => ({ ...prev, [drop.id]: colorName }))}
                            className={`h-8 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                              active
                                ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                                : 'border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500'
                            }`}
                          >
                            {colorName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Per-size quotas */}
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-[#141413] dark:text-zinc-200">
                      Chọn size giữ suất (cập nhật theo thời gian thực)
                    </p>
                    <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                      {ALL_SIZES.map((sz) => {
                        const rem = getPreOrderSizeRemaining(drop, sz);
                        const soldOut = rem <= 0;
                        const active = chosenSize === sz && !soldOut;
                        return (
                          <button
                            key={sz}
                            type="button"
                            disabled={soldOut}
                            onClick={() => setSelectedSizeByDrop((prev) => ({ ...prev, [drop.id]: sz }))}
                            className={`flex flex-col items-center justify-center rounded-xl border py-2 text-center transition-colors ${
                              soldOut
                                ? 'cursor-not-allowed border-[#E4E4E0] bg-slate-100 text-slate-400 line-through dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-600'
                                : active
                                  ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-xs'
                                  : 'border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500'
                            }`}
                          >
                            <span className="font-mono text-xs font-bold">{sz}</span>
                            <span className={`text-[10px] ${active ? 'text-white/90' : soldOut ? 'text-slate-400 dark:text-zinc-600' : 'text-[#52525B] dark:text-zinc-400'}`}>
                              {soldOut ? 'Hết suất' : `Còn ${rem}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E3DDD2] pt-5 dark:border-zinc-800">
                  <div>
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono text-2xl font-extrabold text-[#141413] tabular-nums dark:text-zinc-50">
                        {formatVND(drop.retailPrice)}
                      </span>
                      <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 font-mono text-[11px] font-bold text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-300">
                        Cọc từ {formatVND(drop.depositAmount)}/áo
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#52525B] dark:text-zinc-400">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Hoàn cọc 100% nếu dời lịch sản xuất quá 7 ngày · Hỗ trợ đổi size khi nhận
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={totalRemaining <= 0 || chosenRemaining <= 0}
                    onClick={() => openReserveModal(drop)}
                    className="inline-flex h-11 items-center justify-center rounded-xl bg-[#1D4ED8] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    {totalRemaining <= 0
                      ? 'Đợt này đã hết suất'
                      : `Đặt trước / Giữ size ${chosenSize}`}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Reservation Modal */}
      {modalDrop && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Đặt trước ${modalDrop.title}`}
          onClick={() => setModalDrop(null)}
        >
          <div
            className="soi-sheet-in max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl border border-[#E3DDD2] bg-[#FAF8F4] p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E3DDD2] pb-3.5 dark:border-zinc-800">
              <div>
                <p className="font-mono text-[11px] font-bold uppercase text-[#1D4ED8] dark:text-blue-400">
                  Pre-Order Reservation
                </p>
                <h3 className="mt-0.5 font-display text-lg font-extrabold text-[#141413] dark:text-zinc-50">
                  {modalDrop.title}
                </h3>
                <p className="text-xs text-[#52525B] dark:text-zinc-400">
                  Màu: <strong className="dark:text-zinc-200">{getChosenColor(modalDrop)}</strong> · Size:{' '}
                  <strong className="font-mono dark:text-zinc-200">{getChosenSize(modalDrop)}</strong> (Còn{' '}
                  {getPreOrderSizeRemaining(modalDrop, getChosenSize(modalDrop))} suất)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalDrop(null)}
                aria-label="Đóng đặt trước"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E3DDD2] bg-white text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {receipt ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/40">
                  <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                    <Check className="h-4 w-4" />
                    Đã giữ suất thành công! Mã phiếu của bạn:
                  </div>
                  <p className="mt-1.5 font-mono text-xl font-extrabold text-[#141413] dark:text-zinc-50">
                    {receipt.reservationCode}
                  </p>
                  <p className="mt-1 text-emerald-900 dark:text-emerald-200">
                    {receipt.color} · Size {receipt.size} × {receipt.quantity} áo · Tổng:{' '}
                    {formatVND(receipt.unitPrice * receipt.quantity)}
                  </p>
                </div>

                {receipt.paymentMethod === 'deposit_vietqr' && receipt.depositTotal > 0 ? (
                  <div className="flex flex-col items-center rounded-xl border border-[#E3DDD2] bg-white p-4 text-center text-xs dark:border-zinc-800 dark:bg-zinc-900">
                    <p className="font-bold text-[#141413] dark:text-zinc-100">
                      Chuyển khoản đặt cọc {formatVND(receipt.depositTotal)} qua VietQR
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#52525B] dark:text-zinc-400">
                      Còn lại thanh toán khi nhận hàng: {formatVND(receipt.remainingTotal)}
                    </p>
                    <div className="mt-3 rounded-xl bg-white p-1.5">
                      <PaymentQR
                        value={`BANK:${shopInfo.bankName}|ACC:${shopInfo.accountNumber}|AMT:${receipt.depositTotal}|NOTE:SOI ${receipt.reservationCode}`}
                        size={164}
                      />
                    </div>
                    <p className="mt-2 font-mono text-[11px] text-[#141413] dark:text-zinc-200">
                      {shopInfo.bankName} · {shopInfo.accountNumber} · {shopInfo.accountName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-bold text-[#1D4ED8] dark:text-blue-400">
                      Nội dung CK: SOI {receipt.reservationCode}
                    </p>
                  </div>
                ) : (
                  <p className="rounded-xl border border-[#E3DDD2] bg-white p-4 text-xs text-[#52525B] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                    Suất size <strong className="font-mono dark:text-zinc-100">{receipt.size}</strong> đã được giữ trước cho bạn. Bạn thanh toán đủ{' '}
                    <strong className="font-mono text-[#141413] dark:text-zinc-100">{formatVND(receipt.remainingTotal)}</strong> khi nhận hàng.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => setModalDrop(null)}
                  className="h-11 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-950"
                >
                  Hoàn tất &amp; đóng
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmitReservation(e)} className="mt-4 space-y-3.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('deposit_vietqr')}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      paymentMethod === 'deposit_vietqr'
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-[#E3DDD2] bg-white text-[#141413] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
                    }`}
                  >
                    <p className="font-bold">Đặt cọc VietQR</p>
                    <p className="mt-0.5 text-[11px] opacity-80">
                      Cọc {formatVND(modalDrop.depositAmount)}/áo · ưu tiên giao đợt 1
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('hold_cod')}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      paymentMethod === 'hold_cod'
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-[#E3DDD2] bg-white text-[#141413] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
                    }`}
                  >
                    <p className="font-bold">Giữ size trước (COD)</p>
                    <p className="mt-0.5 text-[11px] opacity-80">Cọc 0₫ · thanh toán khi nhận áo</p>
                  </button>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-[#E3DDD2] bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                  <span className="font-semibold text-[#141413] dark:text-zinc-100">Số lượng đặt trước</span>
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="h-8 w-8 rounded-lg border border-[#E3DDD2] font-bold dark:border-zinc-700 dark:text-zinc-100"
                    >
                      -
                    </button>
                    <span className="w-8 text-center font-mono text-sm font-bold dark:text-zinc-100">{quantity}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setQuantity((q) =>
                          Math.min(10, getPreOrderSizeRemaining(modalDrop, getChosenSize(modalDrop)), q + 1),
                        )
                      }
                      className="h-8 w-8 rounded-lg border border-[#E3DDD2] font-bold dark:border-zinc-700 dark:text-zinc-100"
                    >
                      +
                    </button>
                  </div>
                </div>

                {(() => {
                  const calc = computePreOrderDeposit(
                    modalDrop.retailPrice,
                    paymentMethod === 'hold_cod' ? 0 : modalDrop.depositAmount,
                    quantity,
                  );
                  return (
                    <div className="space-y-1 rounded-xl border border-[#E3DDD2] bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                      <div className="flex justify-between">
                        <span className="text-[#52525B] dark:text-zinc-400">Tổng giá trị đơn ({quantity} áo):</span>
                        <span className="font-mono font-bold text-[#141413] dark:text-zinc-100">{formatVND(calc.retailTotal)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#52525B] dark:text-zinc-400">Thanh toán đặt cọc trước:</span>
                        <span className="font-mono font-extrabold text-[#1D4ED8] dark:text-blue-400">{formatVND(calc.depositTotal)}</span>
                      </div>
                      <div className="flex justify-between border-t border-[#EFEFEA] pt-1 dark:border-zinc-800">
                        <span className="text-[#52525B] dark:text-zinc-400">Còn lại thanh toán khi nhận:</span>
                        <span className="font-mono font-semibold text-[#141413] dark:text-zinc-100">{formatVND(calc.remainingTotal)}</span>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="block font-semibold text-[#141413] dark:text-zinc-200">Họ tên người nhận *</label>
                    <input
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      required
                      placeholder="Nguyễn Văn A"
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-white px-3 text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#141413] dark:text-zinc-200">Số điện thoại *</label>
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      required
                      placeholder="09xx xxx xxx"
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-white px-3 text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#141413] dark:text-zinc-200">Email nhận thông báo giao hàng</label>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="email@example.com"
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-white px-3 text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#141413] dark:text-zinc-200">Ghi chú thêm (tùy chọn)</label>
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="VD: Giao giờ hành chính..."
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-white px-3 text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {submitting ? 'Đang tạo phiếu giữ size...' : 'Xác nhận giữ suất Pre-Order'}
                </button>
              </form>
            )}
          </div>
        </div>
        </BodyPortal>
      )}
    </Wrapper>
  );
}
