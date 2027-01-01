import { useEffect, useRef, useState } from 'react';
import { Ban, Camera, CheckCircle2, Edit3, ExternalLink, ImagePlus, PackageSearch, Phone, RotateCcw, Search, Truck, Upload, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import {
  canCustomerCancelOrder,
  CUSTOMER_CANCEL_LOCKED_NOTE,
  formatPaymentMethodLabel,
  formatVND,
  isSafeImageUrl,
  normalizePhoneForLookup,
  ORDER_STATUS_LABELS,
  shouldShowOrderConfirmedLockNote,
} from '../utils/commerce';
import { formatCarrierLabel, getCarrierTrackingUrl } from '../utils/shipping';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import type { PreOrderReservation } from '../utils/features';
import type { OrderStatus, PublicOrderLookupItem, ReturnRequest, ReturnRequestStatus, SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';

interface OrderLookupModalProps {
  open: boolean;
  onClose: () => void;
}

const PROGRESS_STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: 'pending', label: 'Chờ xác nhận' },
  { status: 'confirmed', label: 'Đã xác nhận' },
  { status: 'shipping', label: 'Đang giao' },
  { status: 'delivered', label: 'Đã giao' },
];

function getStepIndex(status: OrderStatus): number {
  return PROGRESS_STEPS.findIndex((s) => s.status === status);
}

const RMA_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  completed: 'Hoàn tất',
};

const SIZES: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];

export function OrderLookupModal({ open, onClose }: OrderLookupModalProps) {
  const { language, t } = useI18n();
  const { user, myOrders, isAdmin, adminOrders, shopInfo, lookupPublicOrders, cancelOrder, submitGuestReturnRequest, notify } = useApp();
  const [orderCode, setOrderCode] = useState('');
  const [phone, setPhone] = useState('');
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [matchedOrders, setMatchedOrders] = useState<PublicOrderLookupItem[]>([]);
  const [matchedDrops, setMatchedDrops] = useState<PreOrderReservation[]>([]);
  const [matchedRmas, setMatchedRmas] = useState<ReturnRequest[]>([]);
  const [expandedProofId, setExpandedProofId] = useState('');

  // Inline RMA drawer state for a matched order
  const [rmaTargetOrder, setRmaTargetOrder] = useState<PublicOrderLookupItem | null>(null);
  const [rmaPhone, setRmaPhone] = useState('');
  const [rmaType, setRmaType] = useState<'exchange' | 'return'>('exchange');
  const [rmaSize, setRmaSize] = useState<SizeOption>('L');
  const [rmaReason, setRmaReason] = useState('');
  const [rmaImageUrl, setRmaImageUrl] = useState('');
  const [rmaUploading, setRmaUploading] = useState(false);
  const [rmaSubmitting, setRmaSubmitting] = useState(false);
  const [rmaError, setRmaError] = useState('');
  const rmaFileRef = useRef<HTMLInputElement | null>(null);

  // Self-service edit address / cancel while order is pending
  const [selfServiceTarget, setSelfServiceTarget] = useState<{
    order: PublicOrderLookupItem;
    mode: 'edit' | 'cancel';
  } | null>(null);
  const [ssPhone, setSsPhone] = useState('');
  const [ssAddress, setSsAddress] = useState('');
  const [ssNote, setSsNote] = useState('');
  const [ssReason, setSsReason] = useState('');
  const [ssBusy, setSsBusy] = useState(false);
  const [ssError, setSsError] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const pool = isAdmin ? adminOrders : myOrders;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const codeNorm = orderCode.trim().toUpperCase();
    const phoneNorm = normalizePhoneForLookup(phone);

    if (!codeNorm && !phoneNorm) {
      setFormError('Vui lòng nhập số điện thoại hoặc mã đơn hàng để kiểm tra.');
      setSearched(false);
      return;
    }

    if (!codeNorm && phoneNorm.length < 8) {
      setFormError('Số điện thoại cần tối thiểu 8 chữ số để tra cứu chính xác.');
      setSearched(false);
      return;
    }

    setFormError('');
    setLoading(true);
    setRmaTargetOrder(null);
    try {
      const results = await lookupPublicOrders({ orderCode: codeNorm, phone: phoneNorm });
      setMatchedOrders(results);

      const dropParams = new URLSearchParams();
      if (codeNorm) dropParams.set('code', codeNorm);
      if (phoneNorm.length >= 8) dropParams.set('phone', phoneNorm);
      const dropRes = await fetch(`/api/features/pre-orders/lookup?${dropParams.toString()}`).catch(() => null);
      if (dropRes?.ok) {
        const dd = (await dropRes.json().catch(() => ({}))) as { items?: PreOrderReservation[] };
        setMatchedDrops(Array.isArray(dd.items) ? dd.items : []);
      } else {
        setMatchedDrops([]);
      }

      setSearched(true);

      // Load existing RMAs when phone is provided
      if (phoneNorm.length >= 8) {
        const params = new URLSearchParams({ phone: phoneNorm });
        if (codeNorm) params.set('orderCode', codeNorm);
        const rmaRes = await fetch(`/api/return-requests/lookup?${params.toString()}`).catch(() => null);
        if (rmaRes?.ok) {
          const d = (await rmaRes.json().catch(() => ({}))) as { items?: ReturnRequest[] };
          setMatchedRmas(Array.isArray(d.items) ? d.items : []);
        } else {
          setMatchedRmas([]);
        }
      } else {
        setMatchedRmas([]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUploadRmaPhoto = async (file: File | undefined) => {
    if (!file) return;
    setRmaError('');
    setRmaUploading(true);
    try {
      const dataUrl = await prepareImageDataUrlForUpload(file, { maxDim: 1200, quality: 0.85 });
      const uploaded = await uploadImageDataUrl(dataUrl);
      setRmaImageUrl(uploaded.url);
      notify('Đã đính kèm ảnh tình trạng sản phẩm.', 'success');
    } catch (err) {
      setRmaError(err instanceof Error ? err.message : 'Lỗi tải ảnh.');
    } finally {
      setRmaUploading(false);
      if (rmaFileRef.current) rmaFileRef.current.value = '';
    }
  };

  const handleOpenRmaForm = (order: PublicOrderLookupItem) => {
    setRmaTargetOrder(order);
    setRmaPhone(normalizePhoneForLookup(phone).length >= 8 ? phone : '');
    setRmaType('exchange');
    setRmaSize('L');
    setRmaReason('');
    setRmaImageUrl('');
    setRmaError('');
  };

  const handleSubmitGuestRma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rmaTargetOrder) return;
    const cleanPhone = normalizePhoneForLookup(rmaPhone);
    if (cleanPhone.length < 8) {
      setRmaError('Vui lòng nhập đầy đủ số điện thoại đặt hàng để xác minh.');
      return;
    }
    if (rmaReason.trim().length < 5) {
      setRmaError('Vui lòng mô tả lý do đổi/trả (ít nhất 5 ký tự).');
      return;
    }
    setRmaError('');
    setRmaSubmitting(true);
    try {
      const created = await submitGuestReturnRequest({
        orderCode: rmaTargetOrder.orderCode,
        customerPhone: cleanPhone,
        type: rmaType,
        reason: rmaReason.trim(),
        requestedSize: rmaType === 'exchange' ? rmaSize : undefined,
        itemSummary: rmaTargetOrder.itemSummary,
        ...(rmaImageUrl ? { imageUrl: rmaImageUrl } : {}),
      });
      setMatchedRmas((prev) => [created, ...prev]);
      setRmaTargetOrder(null);
      setRmaReason('');
      setRmaImageUrl('');
    } catch (err) {
      setRmaError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đổi/trả.');
    } finally {
      setRmaSubmitting(false);
    }
  };

  const handleOpenSelfService = (order: PublicOrderLookupItem, mode: 'edit' | 'cancel') => {
    setRmaTargetOrder(null);
    setSelfServiceTarget({ order, mode });
    setSsPhone(normalizePhoneForLookup(phone).length >= 8 ? phone : '');
    setSsAddress('');
    setSsNote('');
    setSsReason('');
    setSsError('');
  };

  const handleSubmitSelfService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selfServiceTarget) return;
    const { order, mode } = selfServiceTarget;
    const cleanPhone = normalizePhoneForLookup(ssPhone);
    if (cleanPhone.length < 8) {
      setSsError('Vui lòng nhập đầy đủ số điện thoại đặt hàng để xác minh.');
      return;
    }
    if (mode === 'edit' && ssAddress.trim().length < 8) {
      setSsError('Vui lòng nhập địa chỉ giao hàng đầy đủ (ít nhất 8 ký tự).');
      return;
    }
    setSsError('');
    setSsBusy(true);
    try {
      const resp = await fetch('/api/orders/guest-self-service', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: order.orderCode,
          customerPhone: cleanPhone,
          action: mode === 'edit' ? 'update_shipping' : 'cancel',
          ...(mode === 'edit' ? { shippingAddress: ssAddress.trim(), note: ssNote.trim() } : { cancelReason: ssReason.trim() }),
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        status?: OrderStatus;
        currentStatus?: OrderStatus;
        trackingNote?: string;
        notInGuestStore?: boolean;
        error?: string;
      };
      const latestStatus = json.currentStatus || json.status;
      if (resp.status === 404 && json.notInGuestStore && mode === 'cancel' && user && order.userId === user.uid) {
        const cancelRes = await cancelOrder(order.orderId, {
          orderCode: order.orderCode,
          cancelReason: ssReason.trim(),
        });
        if (!cancelRes.ok) {
          if (cancelRes.currentStatus) {
            setMatchedOrders((prev) =>
              prev.map((o) =>
                o.orderId === order.orderId
                  ? {
                      ...o,
                      status: cancelRes.currentStatus!,
                      ...(cancelRes.trackingNote ? { trackingNote: cancelRes.trackingNote } : {}),
                    }
                  : o,
              ),
            );
            if (!canCustomerCancelOrder(cancelRes.currentStatus)) {
              setSelfServiceTarget(null);
              return;
            }
          }
          setSsError(cancelRes.error || 'Chưa thể hủy đơn hàng.');
          return;
        }
        setMatchedOrders((prev) =>
          prev.map((o) =>
            o.orderId === order.orderId
              ? {
                  ...o,
                  status: 'cancelled',
                  trackingNote: cancelRes.trackingNote || 'Khách tự hủy đơn khi đang chờ xác nhận',
                }
              : o,
          ),
        );
        setSelfServiceTarget(null);
        return;
      }
      if (!resp.ok || !json.ok) {
        if (latestStatus) {
          setMatchedOrders((prev) =>
            prev.map((o) =>
              o.orderId === order.orderId
                ? {
                    ...o,
                    status: latestStatus,
                    ...(json.trackingNote ? { trackingNote: json.trackingNote } : {}),
                  }
                : o,
            ),
          );
          if (!canCustomerCancelOrder(latestStatus)) {
            const errText =
              json.error ||
              'Đơn hàng đã được xác nhận nên không thể tự hủy. Vui lòng liên hệ SỢI STORE để được hỗ trợ.';
            notify(errText, 'error');
            setSelfServiceTarget(null);
            return;
          }
        }
        throw new Error(json.error || 'Chưa thể cập nhật đơn hàng.');
      }
      setMatchedOrders((prev) =>
        prev.map((o) =>
          o.orderId === order.orderId
            ? {
                ...o,
                ...(latestStatus ? { status: latestStatus } : {}),
                ...(json.trackingNote ? { trackingNote: json.trackingNote } : {}),
              }
            : o,
        ),
      );
      notify(
        mode === 'edit'
          ? `Đã cập nhật địa chỉ giao hàng cho đơn ${order.orderCode}.`
          : `Đã hủy đơn hàng ${order.orderCode}.`,
        'success',
      );
      setSelfServiceTarget(null);
    } catch (err) {
      setSsError(err instanceof Error ? err.message : 'Lỗi cập nhật đơn hàng.');
    } finally {
      setSsBusy(false);
    }
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-lookup-title"
      onClick={onClose}
    >
      <div
        className="soi-modal-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#E4E4E0] bg-white p-6 text-[#141413] shadow-2xl dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E0] pb-4 dark:border-[#27272A]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-400">
              <PackageSearch className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="order-lookup-title" className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
                {t('tracking.title')}
              </h2>
              <p className="mt-0.5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                {language === 'vi'
                  ? 'Tra cứu nhanh không cần đăng nhập bằng số điện thoại hoặc mã đơn.'
                  : 'Quick guest lookup with your phone number or order code.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F7F7F5] hover:text-[#141413] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <form onSubmit={handleLookup} noValidate className="mt-5 space-y-3.5">
          <div>
            <label htmlFor="lookup-phone" className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
              <Phone className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" strokeWidth={1.5} aria-hidden="true" />
              {t('checkout.phone')}
            </label>
            <input
              id="lookup-phone"
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setFormError('');
                setSearched(false);
              }}
              placeholder={language === 'vi' ? 'VD: 0912345678 (dùng khi không nhớ mã đơn)' : 'e.g. 0912345678'}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
            />
          </div>

          <div>
            <label htmlFor="lookup-code" className="block text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA]">
              {language === 'vi' ? 'Mã đơn hàng (không bắt buộc)' : 'Order Code (optional)'}
            </label>
            <input
              id="lookup-code"
              value={orderCode}
              onChange={(e) => {
                setOrderCode(e.target.value);
                setFormError('');
                setSearched(false);
              }}
              placeholder={language === 'vi' ? 'VD: SOI-ABC123 — bỏ trống nếu bạn không nhớ' : 'e.g. SOI-ABC123'}
              className="mt-1.5 h-11 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 font-mono text-sm uppercase text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
            />
          </div>

          {formError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-500/35 dark:bg-red-950/40 dark:text-red-300">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            <Search className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            {loading ? (language === 'vi' ? 'Đang kiểm tra...' : 'Checking...') : t('tracking.search')}
          </button>

          <p className="text-center text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
            {user
              ? language === 'vi'
                ? `Đang đăng nhập (${pool.length} đơn trong tài khoản) — hỗ trợ tìm cả đơn trên thiết bị khác qua SĐT hoặc mã đơn.`
                : `Signed in (${pool.length} orders) — search across devices by phone or order code.`
              : language === 'vi'
                ? 'Chỉ cần nhập số điện thoại đã đặt hàng hoặc mã đơn để xem tiến độ vận chuyển.'
                : 'Enter your phone number or order code to view shipping progress.'}
          </p>
        </form>

        {searched && (
          <div className="mt-5 space-y-3">
            {matchedOrders.length > 0 ? (
              <>
                <p className="text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                  Tìm thấy {matchedOrders.length} đơn hàng phù hợp
                </p>
                {matchedOrders.map((order) => {
                  const stepIdx = getStepIndex(order.status);
                  return (
                    <article
                      key={order.orderId}
                      className="space-y-2.5 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 text-xs dark:border-[#27272A] dark:bg-[#18181B]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4E4E0] pb-2.5 dark:border-[#27272A]">
                        <span className="font-mono text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">{order.orderCode}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            order.status === 'cancelled'
                              ? 'border border-red-200 bg-red-50 text-red-700 dark:border-red-500/35 dark:bg-red-950/40 dark:text-red-300'
                              : order.status === 'delivered'
                                ? 'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'border border-[#1D4ED8]/30 bg-white text-[#1D4ED8] dark:border-blue-500/35 dark:bg-[#111113] dark:text-blue-400'
                          }`}
                        >
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </div>

                      {order.status !== 'cancelled' && (
                        <div className="relative pt-1">
                          <div className="absolute left-[12.5%] right-[12.5%] top-[11px] h-[2px] bg-[#E3DDD2] dark:bg-[#27272A]" aria-hidden="true">
                            <div
                              className="h-full bg-[#1D4ED8] transition-all duration-300"
                              style={{ width: `${Math.max(0, Math.min(100, (Math.max(0, stepIdx) / 3) * 100))}%` }}
                            />
                          </div>
                          <div className="relative grid grid-cols-4 gap-1 text-center">
                            {PROGRESS_STEPS.map((st, idx) => {
                              const active = stepIdx >= idx;
                              const isCurrent = stepIdx === idx;
                              return (
                                <div key={st.status} className="flex flex-col items-center gap-1">
                                  <span
                                    className={`h-3.5 w-3.5 rounded-full border-2 transition-colors ${
                                      active
                                        ? isCurrent
                                          ? 'border-[#1D4ED8] bg-white ring-2 ring-[#1D4ED8]/25 dark:border-blue-400 dark:bg-[#111113]'
                                          : 'border-[#1D4ED8] bg-[#1D4ED8]'
                                        : 'border-[#E3DDD2] bg-white dark:border-zinc-700 dark:bg-[#111113]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <p className={`text-[10px] leading-tight ${active ? 'font-semibold text-[#141413] dark:text-[#FAFAFA]' : 'text-[#52525B] dark:text-[#A1A1AA]'}`}>
                                    {st.label}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <p className="text-[#52525B] dark:text-[#A1A1AA]">
                        Người nhận: <strong className="text-[#141413] dark:text-[#FAFAFA]">{order.maskedName}</strong> · {order.maskedPhone}
                      </p>
                      <p className="text-[#52525B] dark:text-[#A1A1AA]">
                        Sản phẩm: {order.itemSummary}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-sm font-bold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                          Tổng: {formatVND(order.total)}
                        </span>
                        <span className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                          {order.paymentStatus === 'paid'
                            ? `Đã thanh toán · ${formatPaymentMethodLabel(order.paymentMethod)}`
                            : formatPaymentMethodLabel(order.paymentMethod)}
                        </span>
                      </div>
                      <div className="space-y-1.5 border-t border-[#E4E4E0] pt-2 text-[#3F3F3C] dark:border-[#27272A] dark:text-zinc-300">
                        {(order.shippingCarrier || order.waybillCode) && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-medium text-[#141413] dark:text-[#FAFAFA]">
                              <Truck className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                              {formatCarrierLabel(order.shippingCarrier)}
                              {order.waybillCode && (
                                <span className="font-mono text-[11px] text-[#1D4ED8] dark:text-blue-400">{order.waybillCode}</span>
                              )}
                            </span>
                            {order.waybillCode && getCarrierTrackingUrl(order.shippingCarrier, order.waybillCode) && (
                              <a
                                href={getCarrierTrackingUrl(order.shippingCarrier, order.waybillCode)!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                              >
                                Tra hành trình
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        )}
                        <p>
                          Ghi chú vận đơn: {order.trackingNote || `Đang xử lý tại kho ${shopInfo.brandName}`}
                        </p>
                      </div>

                      {order.packingProofUrl && isSafeImageUrl(order.packingProofUrl) && (
                        <div className="rounded-lg border border-emerald-200 bg-white p-2.5 dark:border-emerald-500/35 dark:bg-[#111113]">
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedProofId((prev) => (prev === order.orderId ? '' : order.orderId))
                              }
                              className="shrink-0 overflow-hidden rounded-md border border-emerald-200 dark:border-emerald-500/35"
                              title="Nhấn để phóng to ảnh đóng gói"
                            >
                              <img
                                src={order.packingProofUrl}
                                alt={`Ảnh đóng gói đơn ${order.orderCode}`}
                                className="h-16 w-16 object-cover"
                              />
                            </button>
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                Ảnh xác nhận đóng gói tại kho
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                                Kho đã chụp đối chiếu đúng mẫu &amp; size trước khi bàn giao shipper.
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                                {order.packedBy ? `Người soạn: ${order.packedBy}` : 'Kho SỢI STORE'}
                                {order.packingProofAt
                                  ? ` · ${new Date(order.packingProofAt).toLocaleString('vi-VN')}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          {expandedProofId === order.orderId && (
                            <img
                              src={order.packingProofUrl}
                              alt={`Ảnh phóng to đóng gói đơn ${order.orderCode}`}
                              className="mt-2.5 max-h-72 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] object-contain dark:border-[#27272A] dark:bg-[#09090B]"
                            />
                          )}
                        </div>
                      )}

                      {/* Existing RMAs for this order */}
                      {matchedRmas
                        .filter((r) => r.orderCode.toUpperCase() === order.orderCode.toUpperCase())
                        .map((rma) => (
                          <div
                            key={rma.id}
                            className="rounded-lg border border-[#1D4ED8]/25 bg-white p-2.5 text-[11px] dark:border-blue-500/35 dark:bg-[#111113]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#141413] dark:text-[#FAFAFA]">
                                Yêu cầu {rma.type === 'exchange' ? `đổi size ${rma.requestedSize || ''}` : 'trả hàng'}
                              </span>
                              <span className="rounded bg-[#EFF6FF] px-2 py-0.5 font-semibold text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-300">
                                {RMA_STATUS_LABELS[rma.status]}
                              </span>
                            </div>
                            <p className="mt-1 text-[#52525B] dark:text-[#A1A1AA]">{rma.reason}</p>
                            {rma.adminNote && (
                              <p className="mt-1 italic text-[#1D4ED8] dark:text-blue-400">Phản hồi shop: {rma.adminNote}</p>
                            )}
                          </div>
                        ))}

                      {/* 1-Tap Return / Size Exchange Trigger & Form */}
                      {order.status !== 'cancelled' && (
                        <div className="border-t border-[#E4E4E0] pt-2.5 dark:border-[#27272A]">
                          {rmaTargetOrder?.orderId === order.orderId ? (
                            <form
                              onSubmit={handleSubmitGuestRma}
                              className="space-y-2.5 rounded-lg border border-[#E4E4E0] bg-white p-3 dark:border-[#27272A] dark:bg-[#111113]"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[#141413] dark:text-[#FAFAFA]">
                                  Yêu cầu đổi size / trả hàng ({order.orderCode})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setRmaTargetOrder(null)}
                                  className="text-[11px] font-medium text-[#52525B] hover:text-[#141413] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                                >
                                  Đóng
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setRmaType('exchange')}
                                  className={`h-8 rounded-md border text-[11px] font-semibold ${
                                    rmaType === 'exchange'
                                      ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                                      : 'border-[#E4E4E0] bg-[#F7F7F5] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7]'
                                  }`}
                                >
                                  Đổi size ({shopInfo.returnDays} ngày)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRmaType('return')}
                                  className={`h-8 rounded-md border text-[11px] font-semibold ${
                                    rmaType === 'return'
                                      ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                                      : 'border-[#E4E4E0] bg-[#F7F7F5] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7]'
                                  }`}
                                >
                                  Trả hàng / Hoàn tiền
                                </button>
                              </div>

                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                <div>
                                  <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                    Xác minh SĐT đặt hàng *
                                  </label>
                                  <input
                                    type="tel"
                                    required
                                    value={rmaPhone}
                                    onChange={(e) => setRmaPhone(e.target.value)}
                                    placeholder="Nhập SĐT đã đặt đơn"
                                    className="mt-1 h-8 w-full rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 font-mono text-[11px] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                                  />
                                </div>
                                {rmaType === 'exchange' && (
                                  <div>
                                    <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                      Size muốn đổi sang
                                    </label>
                                    <select
                                      value={rmaSize}
                                      onChange={(e) => setRmaSize(e.target.value as SizeOption)}
                                      className="mt-1 h-8 w-full rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 text-[11px] font-semibold text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                                    >
                                      {SIZES.map((sz) => (
                                        <option key={sz} value={sz}>
                                          Size {sz}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </div>

                              <div>
                                <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                  Lý do đổi / trả *
                                </label>
                                <textarea
                                  rows={2}
                                  required
                                  value={rmaReason}
                                  onChange={(e) => setRmaReason(e.target.value)}
                                  placeholder="VD: Áo mặc hơi ôm, muốn đổi từ M sang L..."
                                  className="mt-1 w-full rounded border border-[#E4E4E0] bg-[#F7F7F5] p-2 text-[11px] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                                />
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <input
                                  ref={rmaFileRef}
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  className="hidden"
                                  onChange={(e) => void handleUploadRmaPhoto(e.target.files?.[0])}
                                />
                                <button
                                  type="button"
                                  disabled={rmaUploading}
                                  onClick={() => rmaFileRef.current?.click()}
                                  className="inline-flex h-8 items-center gap-1 rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 text-[11px] font-medium text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7] dark:hover:border-zinc-500"
                                >
                                  {rmaImageUrl ? <ImagePlus className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" /> : <Upload className="h-3.5 w-3.5" />}
                                  {rmaUploading ? 'Đang tải...' : rmaImageUrl ? 'Đã đính kèm ảnh' : 'Đính kèm ảnh (tùy chọn)'}
                                </button>
                                {rmaImageUrl && isSafeImageUrl(rmaImageUrl) && (
                                  <img
                                    src={rmaImageUrl}
                                    alt="Ảnh minh họa đổi trả"
                                    onError={(e) => {
                                      e.currentTarget.style.display = 'none';
                                    }}
                                    className="h-8 w-8 rounded border border-[#E4E4E0] object-cover dark:border-[#27272A]"
                                  />
                                )}
                              </div>

                              {rmaError && (
                                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{rmaError}</p>
                              )}

                              <button
                                type="submit"
                                disabled={rmaSubmitting}
                                className="h-9 w-full rounded-lg bg-[#1D4ED8] text-[11px] font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                              >
                                {rmaSubmitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu đổi / trả'}
                              </button>
                            </form>
                          ) : selfServiceTarget?.order.orderId === order.orderId ? (
                            <form
                              onSubmit={handleSubmitSelfService}
                              className="space-y-2.5 rounded-lg border border-[#E4E4E0] bg-white p-3 dark:border-[#27272A] dark:bg-[#111113]"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-[#141413] dark:text-[#FAFAFA]">
                                  {selfServiceTarget.mode === 'edit'
                                    ? `Đổi địa chỉ nhận (${order.orderCode})`
                                    : `Xác nhận hủy đơn (${order.orderCode})`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSelfServiceTarget(null)}
                                  className="text-[11px] font-medium text-[#52525B] hover:text-[#141413] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                                >
                                  Đóng
                                </button>
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                  Xác minh SĐT đặt hàng *
                                </label>
                                <input
                                  type="tel"
                                  required
                                  value={ssPhone}
                                  onChange={(e) => setSsPhone(e.target.value)}
                                  placeholder="Nhập lại SĐT đã đặt đơn"
                                  className="mt-1 h-8 w-full rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 font-mono text-[11px] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                                />
                              </div>
                              {selfServiceTarget.mode === 'edit' ? (
                                <>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                      Địa chỉ giao hàng mới *
                                    </label>
                                    <input
                                      type="text"
                                      required
                                      value={ssAddress}
                                      onChange={(e) => setSsAddress(e.target.value)}
                                      placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh..."
                                      className="mt-1 h-8 w-full rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 text-[11px] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                      Ghi chú cho shipper (tùy chọn)
                                    </label>
                                    <input
                                      type="text"
                                      value={ssNote}
                                      onChange={(e) => setSsNote(e.target.value)}
                                      placeholder="VD: Giao sau 17h, gọi trước khi tới..."
                                      className="mt-1 h-8 w-full rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 text-[11px] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                                    />
                                  </div>
                                </>
                              ) : (
                                <div>
                                  <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                                    Lý do hủy đơn (tùy chọn)
                                  </label>
                                  <input
                                    type="text"
                                    value={ssReason}
                                    onChange={(e) => setSsReason(e.target.value)}
                                    placeholder="VD: Đổi size / đặt lại đơn khác..."
                                    className="mt-1 h-8 w-full rounded border border-[#E4E4E0] bg-[#F7F7F5] px-2 text-[11px] text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                                  />
                                </div>
                              )}
                              {ssError && (
                                <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{ssError}</p>
                              )}
                              <button
                                type="submit"
                                disabled={ssBusy}
                                className={`h-9 w-full rounded-lg text-[11px] font-bold text-white disabled:opacity-50 ${
                                  selfServiceTarget.mode === 'cancel'
                                    ? 'bg-red-600 hover:bg-red-700'
                                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
                                }`}
                              >
                                {ssBusy
                                  ? 'Đang xử lý...'
                                  : selfServiceTarget.mode === 'edit'
                                    ? 'Lưu địa chỉ mới'
                                    : 'Xác nhận hủy đơn hàng'}
                              </button>
                            </form>
                          ) : (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => handleOpenRmaForm(order)}
                                  className="inline-flex items-center gap-1.5 font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                  Đổi size / Trả hàng nhanh ({shopInfo.returnDays} ngày)
                                </button>
                                {canCustomerCancelOrder(order.status) && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenSelfService(order, 'edit')}
                                      className="inline-flex items-center gap-1 font-semibold text-[#141413] hover:text-[#1D4ED8] hover:underline dark:text-[#FAFAFA] dark:hover:text-blue-400"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                      Đổi địa chỉ
                                    </button>
                                    {order.paymentStatus !== 'paid' && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenSelfService(order, 'cancel')}
                                        className="inline-flex items-center gap-1 font-semibold text-red-600 hover:underline dark:text-red-400"
                                      >
                                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                                        Hủy đơn
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                              {shouldShowOrderConfirmedLockNote(order.status) && (
                                <p className="rounded-lg border border-amber-200/80 bg-amber-50/90 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
                                  {CUSTOMER_CANCEL_LOCKED_NOTE}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </>
            ) : matchedDrops.length === 0 ? (
              <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 text-center text-xs text-[#52525B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                {t('tracking.notFound')}
              </div>
            ) : null}

            {matchedDrops.length > 0 && (
              <div className="space-y-2.5 border-t border-[#E4E4E0] pt-3 dark:border-[#27272A]">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Phiếu giữ chỗ Pre-Order Drop ({matchedDrops.length})
                </p>
                {matchedDrops.map((dp) => (
                  <article key={dp.id} className="rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-3.5 text-xs dark:border-blue-500/35 dark:bg-blue-950/25">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#141413] dark:text-[#FAFAFA]">{dp.reservationCode}</span>
                      <span className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8] dark:bg-[#111113] dark:text-blue-400">
                        {dp.status === 'deposit_paid'
                          ? 'Đã xác nhận cọc'
                          : dp.status === 'fulfilled'
                            ? 'Đã giao đợt Drop'
                            : dp.status === 'cancelled'
                              ? 'Đã hủy'
                              : 'Đang giữ suất'}
                      </span>
                    </div>
                    <p className="mt-1 font-semibold text-[#141413] dark:text-[#FAFAFA]">{dp.dropTitle}</p>
                    <p className="mt-0.5 text-[#52525B] dark:text-[#A1A1AA]">
                      {dp.color} · Size {dp.size} × {dp.quantity} · Đã cọc {formatVND(dp.depositTotal)} · Còn lại {formatVND(dp.remainingTotal)}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </BodyPortal>
  );
}
