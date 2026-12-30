import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Gift,
  Loader2,
  MapPin,
  Package,
  PackageCheck,
  QrCode,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Store,
  Ticket,
  Truck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useStoreExtensions } from '../hooks/useStoreExtensions';
import { buildVietQrImageUrl } from '../utils/shopInfo';
import { trackGa4BeginCheckout } from '../utils/analytics';
import type { GiftCardRecord } from '../utils/features';
import {
  calculateOrderTotals,
  formatPaymentMethodLabel,
  formatVND,
  generateOrderCode,
  GIFT_WRAP_FEE,
  validateCheckoutForm,
  type CheckoutValidationErrors,
} from '../utils/commerce';
import { formatAttributionLabel, trackStorePixelEvent } from '../utils/attribution';
import {
  calculateCarrierShippingQuote,
  formatCarrierLabel,
  normalizeCarrier,
  SHIPPING_CARRIERS,
  VIETNAM_PROVINCES,
} from '../utils/shipping';
import { formatMobileSummaryCount } from '../utils/mobileLayout';
import type { Order, PaymentMethod, PaymentSessionResponse, ShippingCarrier } from '../types';
import { MobileSheet } from './MobileSheet';
import { PaymentQR } from './PaymentQR';
import { ProductImage } from './ProductImage';

interface CheckoutViewProps {
  onBack: () => void;
  onOrderComplete: (order: Order) => void;
  onOpenLookup?: () => void;
}

export function CheckoutView({ onBack, onOrderComplete, onOpenLookup }: CheckoutViewProps) {
  const {
    user,
    profile,
    cart,
    giftWrap,
    setGiftWrap,
    giftMessage,
    setGiftMessage,
    savedAddresses,
    appliedVoucher,
    bestVoucher,
    loyaltyStatus,
    tierBenefits,
    applyBestVoucher,
    shopInfo,
    latestPaymentEvent,
    signInWithGoogle,
    createPaymentSession,
    placeOrder,
    checkCodRisk,
    notify,
  } = useApp();
  const { cms } = useStoreExtensions();

  const availableMethods: Array<{ id: PaymentMethod; icon: typeof QrCode; title: string; desc: string }> = [];
  if (shopInfo.enableVietQR) {
    availableMethods.push({
      id: 'vietqr',
      icon: QrCode,
      title: 'Chuyển khoản VietQR Online',
      desc: `${shopInfo.bankName} · Xác thực phiên tự động, hỗ trợ mọi ứng dụng ngân hàng.`,
    });
  }
  if (shopInfo.enableSecondaryBank) {
    availableMethods.push({
      id: 'bank2',
      icon: QrCode,
      title: shopInfo.secondaryBankLabel || `Chuyển khoản ${shopInfo.secondaryBankName}`,
      desc: `${shopInfo.secondaryBankName} · STK ${shopInfo.secondaryAccountNumber || 'Đang cập nhật'}`,
    });
  }
  if (shopInfo.enableCard) {
    availableMethods.push({
      id: 'card',
      icon: CreditCard,
      title: 'Thẻ thanh toán trực tuyến',
      desc: 'Xử lý bảo mật qua cổng Node.js API.',
    });
  }
  if (shopInfo.enableCOD) {
    availableMethods.push({
      id: 'cod',
      icon: Truck,
      title: 'Thanh toán khi nhận hàng (COD)',
      desc: shopInfo.shippingNote || 'Kiểm tra áo trước khi thanh toán cho đơn vị vận chuyển.',
    });
  }

  const defaultAddr = savedAddresses.find((a) => a.isDefault) || savedAddresses[0];
  const [customerName, setCustomerName] = useState(defaultAddr?.recipientName || profile?.displayName || user?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState(defaultAddr?.phone || profile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(profile?.email || user?.email || '');
  const [shippingAddress, setShippingAddress] = useState(defaultAddr?.address || profile?.address || '');
  const [shippingProvince, setShippingProvince] = useState('TP. Hồ Chí Minh');
  const [shippingDistrict, setShippingDistrict] = useState('');
  const [deliverySlot, setDeliverySlot] = useState('Giờ hành chính (08:00–17:30)');
  const [hidePriceReceipt, setHidePriceReceipt] = useState(false);
  const [shippingCarrier, setShippingCarrier] = useState<ShippingCarrier>(() => normalizeCarrier(shopInfo.defaultCarrier));
  const [referralCode, setReferralCode] = useState(() => {
    if (profile?.referredBy) return profile.referredBy;
    try {
      return localStorage.getItem('soi_ref_code') || '';
    } catch {
      return '';
    }
  });
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => availableMethods[0]?.id || 'cod');
  const [liveQrFailed, setLiveQrFailed] = useState(false);
  const [errors, setErrors] = useState<CheckoutValidationErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [codRiskWarning, setCodRiskWarning] = useState<{
    level: string;
    reasons: string[];
    openCodOrdersCount: number;
    cancelledOrders: number;
  } | null>(null);
  const [codRiskConfirmed, setCodRiskConfirmed] = useState(false);
  const initiateCheckoutFiredRef = useRef(false);

  // Click & Collect pickup
  const [deliveryMode, setDeliveryMode] = useState<'delivery' | 'pickup'>('delivery');
  const [pickupStoreId, setPickupStoreId] = useState('');
  const activePickupStores = cms.pickupEnabled ? cms.pickupStores : [];
  const selectedPickupStore =
    activePickupStores.find((s) => s.id === pickupStoreId) || activePickupStores[0] || null;

  // Gift card redemption
  const [giftCardInput, setGiftCardInput] = useState('');
  const [appliedGiftCard, setAppliedGiftCard] = useState<GiftCardRecord | null>(null);
  const [checkingGiftCard, setCheckingGiftCard] = useState(false);
  const [giftCardMsg, setGiftCardMsg] = useState('');

  // Direct loyalty points redemption (1 điểm = 1.000₫, tối đa 30% tạm tính)
  const [redeemPointsEnabled, setRedeemPointsEnabled] = useState(false);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);

  // VAT invoice request
  const [needVat, setNeedVat] = useState(false);
  const [vatCompany, setVatCompany] = useState('');
  const [vatTaxCode, setVatTaxCode] = useState('');
  const [vatAddress, setVatAddress] = useState('');
  const [vatEmail, setVatEmail] = useState('');
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [mobileExtrasOpen, setMobileExtrasOpen] = useState(false);
  const [copiedSuccessKey, setCopiedSuccessKey] = useState<string | null>(null);
  const [showSuccessQr, setShowSuccessQr] = useState(false);
  const abandonedSessionKeyRef = useRef<string>('');
  const orderCompletedRef = useRef(false);

  if (!abandonedSessionKeyRef.current) {
    try {
      const existing = sessionStorage.getItem('soi_checkout_session_key');
      if (existing) {
        abandonedSessionKeyRef.current = existing;
      } else {
        const fresh = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        sessionStorage.setItem('soi_checkout_session_key', fresh);
        abandonedSessionKeyRef.current = fresh;
      }
    } catch {
      abandonedSessionKeyRef.current = `chk-${Date.now()}`;
    }
  }

  useEffect(() => {
    setCodRiskWarning(null);
    setCodRiskConfirmed(false);
  }, [customerPhone, paymentMethod]);

  useEffect(() => {
    setShippingCarrier(normalizeCarrier(shopInfo.defaultCarrier));
  }, [shopInfo.defaultCarrier]);

  useEffect(() => {
    if (availableMethods.length > 0 && !availableMethods.some((m) => m.id === paymentMethod)) {
      setPaymentMethod(availableMethods[0].id);
    }
  }, [
    availableMethods.length,
    shopInfo.enableVietQR,
    shopInfo.enableSecondaryBank,
    shopInfo.enableCard,
    shopInfo.enableCOD,
    paymentMethod,
  ]);

  const rawSubtotal = useMemo(
    () => cart.reduce((s, i) => s + i.price * i.quantity, 0),
    [cart],
  );
  const totalCartQty = useMemo(
    () => cart.reduce((s, i) => s + i.quantity, 0),
    [cart],
  );

  const shippingQuote = useMemo(() => {
    if (deliveryMode === 'pickup' || !shopInfo.enableCarrierShipping) return null;
    return calculateCarrierShippingQuote({
      subtotal: rawSubtotal,
      carrier: shippingCarrier,
      province: shippingProvince,
      baseShippingFee: shopInfo.shippingFee,
      freeShipThreshold: shopInfo.freeShipThreshold,
      voucher: appliedVoucher,
    });
  }, [
    deliveryMode,
    shopInfo.enableCarrierShipping,
    shopInfo.shippingFee,
    shopInfo.freeShipThreshold,
    rawSubtotal,
    shippingCarrier,
    shippingProvince,
    appliedVoucher,
  ]);

  const totals = calculateOrderTotals(cart, appliedVoucher, Date.now(), {
    shippingFee: deliveryMode === 'pickup' ? 0 : shopInfo.shippingFee,
    ...(deliveryMode === 'pickup' ? { shippingFeeOverride: 0 } : shippingQuote ? { shippingFeeOverride: shippingQuote.rawFee } : {}),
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
  });

  const maxRedeemablePoints = user
    ? Math.max(
        0,
        Math.min(
          loyaltyStatus.points || 0,
          Math.floor((totals.subtotal * 0.3) / 1000),
          Math.floor(totals.total / 1000),
        ),
      )
    : 0;
  const activePointsUsed = redeemPointsEnabled
    ? Math.max(0, Math.min(maxRedeemablePoints, Math.round(pointsToRedeem || maxRedeemablePoints)))
    : 0;
  const pointsDiscount = activePointsUsed * 1000;
  const afterPointsTotal = Math.max(0, totals.total - pointsDiscount);
  const giftCardDiscount = appliedGiftCard
    ? Math.min(afterPointsTotal, appliedGiftCard.balance)
    : 0;
  const finalPayableTotal = Math.max(0, afterPointsTotal - giftCardDiscount);
  const codDepositThreshold = shopInfo.codDepositThreshold || 0;
  const codDepositPct = shopInfo.codDepositPct || 20;
  const requiresCodDeposit =
    paymentMethod === 'cod' && codDepositThreshold > 0 && finalPayableTotal >= codDepositThreshold;
  const codDepositAmount = requiresCodDeposit
    ? Math.max(20000, Math.round((finalPayableTotal * codDepositPct) / 100))
    : 0;

  const submitPostOrderExtras = useCallback(
    async (createdOrder: Order) => {
      if (appliedGiftCard && giftCardDiscount > 0) {
        await fetch('/api/features/gift-cards/redeem', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: appliedGiftCard.code, amount: giftCardDiscount }),
        }).catch(() => {});
      }
      if (needVat && vatCompany.trim() && vatTaxCode.trim()) {
        await fetch('/api/features/vat-invoices', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderCode: createdOrder.orderCode,
            companyName: vatCompany.trim(),
            taxCode: vatTaxCode.trim(),
            companyAddress: vatAddress.trim(),
            invoiceEmail: vatEmail.trim() || customerEmail.trim(),
            amount: finalPayableTotal,
          }),
        }).catch(() => {});
      }
      orderCompletedRef.current = true;
      void fetch('/api/features/abandoned-carts/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionKey: abandonedSessionKeyRef.current,
          customerPhone: createdOrder.customerPhone || customerPhone,
          customerEmail: createdOrder.customerEmail || customerEmail,
          orderCode: createdOrder.orderCode,
        }),
      }).catch(() => {});
    },
    [appliedGiftCard, giftCardDiscount, needVat, vatCompany, vatTaxCode, vatAddress, vatEmail, customerEmail, customerPhone, finalPayableTotal],
  );

  const handleCheckGiftCard = async () => {
    const code = giftCardInput.trim().toUpperCase();
    if (!code) return;
    setCheckingGiftCard(true);
    setGiftCardMsg('');
    try {
      const resp = await fetch('/api/features/gift-cards/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await resp.json().catch(() => ({}))) as { giftCard?: GiftCardRecord; error?: string };
      if (!resp.ok || !data.giftCard) {
        setAppliedGiftCard(null);
        setGiftCardMsg(data.error || 'Mã thẻ quà tặng không hợp lệ.');
      } else {
        setAppliedGiftCard(data.giftCard);
        setGiftCardMsg(`Đã áp dụng thẻ còn số dư ${formatVND(data.giftCard.balance)}.`);
      }
    } catch {
      setGiftCardMsg('Không thể kiểm tra mã thẻ lúc này.');
    } finally {
      setCheckingGiftCard(false);
    }
  };

  const bestVoucherDiffers =
    Boolean(bestVoucher.voucher) &&
    bestVoucher.totalSavings > 0 &&
    bestVoucher.voucher!.code !== appliedVoucher?.code &&
    bestVoucher.totalSavings > totals.discount;

  useEffect(() => {
    if (!initiateCheckoutFiredRef.current && cart.length > 0) {
      initiateCheckoutFiredRef.current = true;
      trackStorePixelEvent(shopInfo, 'InitiateCheckout', {
        value: totals.total,
        contentName: `Giỏ ${cart.length} sản phẩm`,
      });
      trackGa4BeginCheckout(shopInfo, {
        value: totals.total,
        coupon: appliedVoucher?.code || undefined,
        items: cart,
      });
    }
  }, [appliedVoucher?.code, cart, shopInfo, totals.total]);

  // Auto-capture Abandoned Cart once customer enters phone or email and leaves before ordering
  const abandonedDraftRef = useRef<{
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    subtotal: number;
    total: number;
    items: Array<{
      productId: string;
      name: string;
      color: string;
      size: string;
      quantity: number;
      price: number;
    }>;
  } | null>(null);

  useEffect(() => {
    const cleanPhone = customerPhone.replace(/\D/g, '');
    const cleanEmail = customerEmail.trim();
    const hasContact = cleanPhone.length >= 9 || (cleanEmail.includes('@') && cleanEmail.includes('.'));
    if (!hasContact || cart.length === 0 || orderCompletedRef.current) {
      abandonedDraftRef.current = null;
      return;
    }
    const payload = {
      customerName: customerName.trim() || 'Khách ghé thăm',
      customerPhone: customerPhone.trim(),
      customerEmail: cleanEmail,
      subtotal: totals.subtotal,
      total: finalPayableTotal,
      items: cart.map((item) => ({
        productId: item.productId,
        name: item.name,
        color: item.color,
        size: item.size,
        quantity: item.quantity,
        price: item.price,
      })),
    };
    abandonedDraftRef.current = payload;

    const timer = window.setTimeout(() => {
      if (orderCompletedRef.current || !abandonedDraftRef.current) return;
      void fetch('/api/features/abandoned-carts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionKey: abandonedSessionKeyRef.current,
          ...abandonedDraftRef.current,
        }),
      }).catch(() => {});
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [customerName, customerPhone, customerEmail, cart, totals.subtotal, finalPayableTotal]);

  useEffect(() => {
    const flushAbandoned = () => {
      if (orderCompletedRef.current || !abandonedDraftRef.current) return;
      void fetch('/api/features/abandoned-carts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          sessionKey: abandonedSessionKeyRef.current,
          ...abandonedDraftRef.current,
        }),
      }).catch(() => {});
    };
    window.addEventListener('beforeunload', flushAbandoned);
    return () => {
      window.removeEventListener('beforeunload', flushAbandoned);
      flushAbandoned();
    };
  }, []);

  const [pendingSession, setPendingSession] = useState<{
    orderCode: string;
    session: PaymentSessionResponse;
  } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const autoCompletingRef = useRef(false);
  const pendingRef = useRef(pendingSession);
  useEffect(() => {
    pendingRef.current = pendingSession;
  }, [pendingSession]);

  const finalizePaidOnlineSession = useCallback(
    async (
      sessionData: { orderCode: string; session: PaymentSessionResponse },
      verifiedPaymentRef: string,
    ) => {
      if (autoCompletingRef.current) return;
      autoCompletingRef.current = true;
      setSubmitting(true);
      try {
        const effectiveAddress =
          deliveryMode === 'pickup' && selectedPickupStore
            ? `Nhận tại shop: ${selectedPickupStore.name} (${selectedPickupStore.address})`
            : shippingAddress;
        const created = await placeOrder({
          customerName,
          customerPhone,
          customerEmail,
          shippingAddress: effectiveAddress,
          shippingCarrier,
          shippingProvince,
          shippingDistrict,
          note: [
            note.trim(),
            deliveryMode === 'pickup' ? 'Khách nhận tại cửa hàng (Click & Collect)' : '',
            activePointsUsed > 0 ? `Đổi ${activePointsUsed} điểm thành viên (-${formatVND(pointsDiscount)})` : '',
            appliedGiftCard ? `Thẻ quà tặng ${appliedGiftCard.code} (-${formatVND(giftCardDiscount)})` : '',
            needVat && vatTaxCode ? `Yêu cầu hóa đơn VAT MST ${vatTaxCode}` : '',
            deliverySlot ? `Khung giờ giao: ${deliverySlot}` : '',
            giftWrap && hidePriceReceipt ? 'Ẩn giá trên phiếu giao (Quà tặng)' : '',
          ].filter(Boolean).join(' · '),
          paymentMethod,
          paymentRef: verifiedPaymentRef,
          paymentStatus: 'paid',
          sessionToken: sessionData.session.sessionToken,
          orderCode: sessionData.orderCode,
          referralCode,
          giftWrap,
          giftMessage,
          ...(activePointsUsed > 0 ? { pointsUsed: activePointsUsed, pointsDiscount } : {}),
        });
        await submitPostOrderExtras(created);
        setPendingSession(null);
        setConfirmedOrder(created);
      } catch (err) {
        autoCompletingRef.current = false;
        notify(err instanceof Error ? err.message : 'Không thể hoàn tất đơn hàng.', 'error');
      } finally {
        setSubmitting(false);
      }
    },
    [
      deliveryMode,
      selectedPickupStore,
      appliedGiftCard,
      giftCardDiscount,
      needVat,
      vatTaxCode,
      submitPostOrderExtras,
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      shippingCarrier,
      shippingProvince,
      shippingDistrict,
      note,
      paymentMethod,
      referralCode,
      giftWrap,
      giftMessage,
      deliverySlot,
      hidePriceReceipt,
      placeOrder,
      notify,
    ],
  );

  const isAutoReconcileProvider = Boolean(
    pendingSession &&
      (pendingSession.session.provider === 'payos' ||
        pendingSession.session.provider === 'sepay' ||
        pendingSession.session.provider === 'casso'),
  );

  // Instant completion when PayOS / SePay / Casso webhook broadcasts payment:status over WebSocket
  useEffect(() => {
    if (!pendingSession || !isAutoReconcileProvider) return;
    if (!latestPaymentEvent) return;
    if (
      latestPaymentEvent.paymentRef === pendingSession.session.paymentRef &&
      latestPaymentEvent.status === 'paid'
    ) {
      void finalizePaidOnlineSession(
        pendingSession,
        pendingSession.session.paymentRef,
      );
    }
  }, [latestPaymentEvent, pendingSession, isAutoReconcileProvider, finalizePaidOnlineSession]);

  // Background polling fallback every 3.5s for PayOS / SePay / Casso status
  useEffect(() => {
    if (!pendingSession || !isAutoReconcileProvider) return;
    let active = true;
    const { paymentRef, sessionToken } = pendingSession.session;

    const pollStatus = async () => {
      if (!active || autoCompletingRef.current) return;
      try {
        const resp = await fetch(
          `/api/payments/status/${encodeURIComponent(paymentRef)}?sessionToken=${encodeURIComponent(sessionToken)}`,
        );
        if (!resp.ok || !active) return;
        const data = (await resp.json()) as {
          status?: string;
          verified?: boolean;
          transactionRef?: string;
        };
        const current = pendingRef.current;
        if (!current || current.session.paymentRef !== paymentRef) return;
        if (data.verified && data.status === 'paid') {
          await finalizePaidOnlineSession(current, current.session.paymentRef);
        } else if (data.status === 'cancelled' || data.status === 'expired') {
          setPendingSession(null);
          notify('Mã thanh toán đã hết hạn hoặc bị hủy. Vui lòng tạo lại mã mới.', 'info');
        }
      } catch {
        // silent retry on next poll interval
      }
    };

    const timer = window.setInterval(pollStatus, 3500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pendingSession?.session.paymentRef, isAutoReconcileProvider, finalizePaidOnlineSession, notify]);

  useEffect(() => {
    if (confirmedOrder && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [confirmedOrder]);

  if (confirmedOrder) {
    const copySuccessCode = (key: string, value: string, label: string) => {
      navigator.clipboard?.writeText(value).catch(() => {});
      setCopiedSuccessKey(key);
      notify(`Đã sao chép ${label}: ${value}`, 'success');
      window.setTimeout(() => setCopiedSuccessKey((prev) => (prev === key ? null : prev)), 2200);
    };

    const isSecondaryBank = confirmedOrder.paymentMethod === 'bank2';
    const codDeposit = confirmedOrder.codDepositRequired || 0;
    const isUnpaidTransfer =
      ((confirmedOrder.paymentMethod === 'vietqr' || confirmedOrder.paymentMethod === 'bank2') &&
        confirmedOrder.paymentStatus !== 'paid') ||
      (confirmedOrder.paymentMethod === 'cod' &&
        codDeposit > 0 &&
        confirmedOrder.paymentStatus !== 'paid');
    const remainingTransferAmount =
      confirmedOrder.paymentMethod === 'cod' && codDeposit > 0
        ? codDeposit
        : confirmedOrder.total;
    const qrBankCode = isSecondaryBank ? shopInfo.secondaryBankCode : shopInfo.bankCode;
    const qrBankName = isSecondaryBank ? shopInfo.secondaryBankName : shopInfo.bankName;
    const qrAccountNumber = isSecondaryBank ? shopInfo.secondaryAccountNumber : shopInfo.accountNumber;
    const qrAccountName = isSecondaryBank ? shopInfo.secondaryAccountName : shopInfo.accountName;
    const qrTransferNote = `${(isSecondaryBank ? shopInfo.secondaryTransferPrefix : shopInfo.transferPrefix) || 'SOI'} ${confirmedOrder.orderCode}`;
    const successQrUrl =
      isUnpaidTransfer && qrBankCode && qrAccountNumber
        ? buildVietQrImageUrl({
            bankCode: qrBankCode,
            accountNumber: qrAccountNumber,
            accountName: qrAccountName,
            amount: remainingTransferAmount,
            transferContent: qrTransferNote,
          })
        : '';

    const itemsSubtotal =
      confirmedOrder.subtotal > 0
        ? confirmedOrder.subtotal
        : confirmedOrder.items.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const totalDiscount =
      (confirmedOrder.discount || 0) +
      (confirmedOrder.memberDiscount || 0) +
      (confirmedOrder.comboDiscount || 0) +
      (confirmedOrder.wholesaleDiscount || 0) +
      (confirmedOrder.pointsDiscount || 0);
    const giftFeeAmount = confirmedOrder.giftWrap ? confirmedOrder.giftFee || GIFT_WRAP_FEE : 0;
    const returnDays = shopInfo.returnDays || 7;
    const primaryTrackAction = user
      ? () => onOrderComplete(confirmedOrder)
      : onOpenLookup || (() => onOrderComplete(confirmedOrder));

    return (
      <div className="mx-auto max-w-2xl px-4 py-6 pb-28 sm:px-6 sm:py-10">
        <div className="space-y-4">
          {/* Hero Bento Card */}
          <div className="relative overflow-hidden rounded-3xl border border-[#E4E4E0] bg-white p-6 text-center shadow-sm sm:p-8">
            <div
              className="pointer-events-none absolute -top-16 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-emerald-400/15 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 ring-8 ring-emerald-500/10">
              <CheckCircle2 className="h-9 w-9 text-emerald-600" aria-hidden="true" />
            </div>

            <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-[#141413] sm:text-[28px]">
              Đặt hàng thành công!
            </h1>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#5C5C58]">
              Cảm ơn <strong className="text-[#141413]">{confirmedOrder.customerName}</strong> đã đặt hàng tại{' '}
              <strong className="text-[#141413]">{shopInfo.brandName || 'SỢI STORE'}</strong>. Đơn của bạn đã được đồng bộ tới kho xử lý.
            </p>

            {/* Order & Waybill Code Badges + Copy Buttons */}
            <div className="mt-5 flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="inline-flex items-center justify-between gap-2 rounded-2xl border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 py-2 sm:justify-center">
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5C58]">Mã đơn</span>
                  <strong className="font-mono text-sm font-bold text-[#141413]">{confirmedOrder.orderCode}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => copySuccessCode('orderCode', confirmedOrder.orderCode, 'mã đơn')}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-[#D4D4CE] bg-white px-2.5 py-1 text-xs font-semibold text-[#141413] transition hover:border-[#141413]"
                >
                  {copiedSuccessKey === 'orderCode' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      Đã chép
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Sao chép
                    </>
                  )}
                </button>
              </div>

              {confirmedOrder.waybillCode && (
                <div className="inline-flex items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 sm:justify-center">
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">Vận đơn</span>
                    <strong className="font-mono text-xs font-bold text-[#1D4ED8]">{confirmedOrder.waybillCode}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => copySuccessCode('waybillCode', confirmedOrder.waybillCode || '', 'mã vận đơn')}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] transition hover:bg-blue-50"
                  >
                    {copiedSuccessKey === 'waybillCode' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        Sao chép
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* 3-Step Order Progress Tracker */}
            <div className="mt-6 rounded-2xl border border-[#ECECE7] bg-[#FAFAF8] p-4">
              <div className="grid grid-cols-3 gap-2 text-left sm:gap-4">
                <div className="flex flex-col items-center text-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white shadow-xs">
                    1
                  </span>
                  <p className="mt-2 text-xs font-bold text-[#141413]">Đã tiếp nhận</p>
                  <p className="mt-0.5 text-[11px] text-emerald-700">Đang xác nhận</p>
                </div>
                <div className="flex flex-col items-center text-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#D4D4CE] bg-white text-xs font-bold text-[#5C5C58]">
                    2
                  </span>
                  <p className="mt-2 text-xs font-semibold text-[#5C5C58]">Đóng gói &amp; giao hãng</p>
                  <p className="mt-0.5 text-[11px] text-[#8A8A84]">Trong 24h làm việc</p>
                </div>
                <div className="flex flex-col items-center text-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#D4D4CE] bg-white text-xs font-bold text-[#5C5C58]">
                    3
                  </span>
                  <p className="mt-2 text-xs font-semibold text-[#5C5C58]">Giao tận tay</p>
                  <p className="mt-0.5 text-[11px] text-[#8A8A84]">Dự kiến 2–4 ngày</p>
                </div>
              </div>
            </div>
          </div>

          {/* Ordered Items Summary Card */}
          <div className="rounded-3xl border border-[#E4E4E0] bg-white p-5 shadow-xs sm:p-6">
            <div className="flex items-center justify-between border-b border-[#ECECE7] pb-3">
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#141413]">
                <Package className="h-4 w-4 text-[#5C5C58]" aria-hidden="true" />
                Sản phẩm đã đặt ({confirmedOrder.items.reduce((s, it) => s + it.quantity, 0)} món)
              </h2>
              <span className="font-mono text-xs font-semibold text-[#5C5C58]">
                {formatVND(confirmedOrder.total)}
              </span>
            </div>

            <ul className="divide-y divide-[#F0F0EC]">
              {confirmedOrder.items.map((item, idx) => (
                <li key={`${item.productId}-${item.size}-${item.color}-${idx}`} className="flex items-center gap-3.5 py-3">
                  <div className="h-14 w-12 shrink-0 overflow-hidden rounded-xl border border-[#ECECE7] bg-[#F7F7F5]">
                    <ProductImage
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#141413]">{item.name}</p>
                    <p className="mt-0.5 text-xs text-[#5C5C58]">
                      {item.color} · Size {item.size} · SL: <strong className="text-[#141413]">{item.quantity}</strong>
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#141413]">
                    {formatVND(item.price * item.quantity)}
                  </p>
                </li>
              ))}
            </ul>

            {/* Price Breakdown */}
            <dl className="mt-3 space-y-1.5 border-t border-[#ECECE7] pt-3 text-sm">
              <div className="flex justify-between text-[#5C5C58]">
                <dt>Tạm tính</dt>
                <dd className="font-mono tabular-nums text-[#141413]">{formatVND(itemsSubtotal)}</dd>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>Giảm giá{confirmedOrder.voucherCode ? ` (${confirmedOrder.voucherCode})` : ''}</dt>
                  <dd className="font-mono font-semibold tabular-nums">-{formatVND(totalDiscount)}</dd>
                </div>
              )}
              <div className="flex justify-between text-[#5C5C58]">
                <dt>Phí vận chuyển</dt>
                <dd className="font-mono tabular-nums text-[#141413]">
                  {confirmedOrder.shippingFee > 0 ? formatVND(confirmedOrder.shippingFee) : 'Miễn phí'}
                </dd>
              </div>
              {giftFeeAmount > 0 && (
                <div className="flex justify-between text-[#5C5C58]">
                  <dt>
                    Hộp quà &amp; thiệp
                    {confirmedOrder.giftMessage ? ` · "${confirmedOrder.giftMessage}"` : ''}
                  </dt>
                  <dd className="font-mono tabular-nums text-[#141413]">+{formatVND(giftFeeAmount)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-[#ECECE7] pt-2.5 text-base font-extrabold text-[#141413]">
                <dt>Tổng cộng</dt>
                <dd className="font-mono tabular-nums">{formatVND(confirmedOrder.total)}</dd>
              </div>
            </dl>
          </div>

          {/* Shipping & Payment Info Card */}
          <div className="rounded-3xl border border-[#E4E4E0] bg-white p-5 shadow-xs sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#141413]">
              <Truck className="h-4 w-4 text-[#5C5C58]" aria-hidden="true" />
              Thông tin giao nhận &amp; thanh toán
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-[#5C5C58]">Người nhận</dt>
                <dd className="text-right font-medium text-[#141413]">
                  {confirmedOrder.customerName} · {confirmedOrder.customerPhone}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-[#5C5C58]">Địa chỉ</dt>
                <dd className="max-w-[68%] text-right text-[#141413]">{confirmedOrder.shippingAddress}</dd>
              </div>
              {(confirmedOrder.shippingCarrier || confirmedOrder.waybillCode) && (
                <div className="flex justify-between gap-4">
                  <dt className="shrink-0 text-[#5C5C58]">Đơn vị vận chuyển</dt>
                  <dd className="text-right font-medium text-[#141413]">
                    {formatCarrierLabel(confirmedOrder.shippingCarrier)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-[#5C5C58]">Thanh toán</dt>
                <dd className="text-right font-medium text-[#141413]">
                  {confirmedOrder.paymentMethod === 'cod'
                    ? 'Thanh toán khi nhận hàng (COD)'
                    : confirmedOrder.paymentStatus === 'paid'
                      ? `Đã thanh toán (${formatPaymentMethodLabel(confirmedOrder.paymentMethod)})`
                      : `Chờ chuyển khoản (${formatPaymentMethodLabel(confirmedOrder.paymentMethod)})`}
                </dd>
              </div>
              {confirmedOrder.attribution && confirmedOrder.attribution.utmSource !== 'direct' && (
                <div className="flex justify-between gap-4">
                  <dt className="shrink-0 text-[#5C5C58]">Nguồn chiến dịch</dt>
                  <dd className="text-right text-xs text-[#5C5C58]">{formatAttributionLabel(confirmedOrder.attribution)}</dd>
                </div>
              )}
            </dl>

            {/* Payment / COD Notice */}
            {isUnpaidTransfer ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-left">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-amber-900">
                      {confirmedOrder.paymentMethod === 'cod'
                        ? `Cần chuyển khoản cọc trước ${formatVND(remainingTransferAmount)}`
                        : `Số tiền cần chuyển khoản: ${formatVND(remainingTransferAmount)}`}
                    </p>
                    <p className="mt-0.5 text-xs text-amber-800">
                      Nội dung chuyển khoản: <strong className="font-mono">{qrTransferNote}</strong>
                    </p>
                  </div>
                  {successQrUrl && (
                    <button
                      type="button"
                      onClick={() => setShowSuccessQr((prev) => !prev)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#141413] px-3.5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      {showSuccessQr ? 'Ẩn mã QR' : 'Xem lại mã QR'}
                    </button>
                  )}
                </div>
                {showSuccessQr && successQrUrl && (
                  <div className="mt-3 flex flex-col items-center rounded-2xl border border-amber-200 bg-white p-4 text-center sm:flex-row sm:text-left sm:gap-4">
                    <img
                      src={successQrUrl}
                      alt={`Mã VietQR thanh toán đơn ${confirmedOrder.orderCode}`}
                      className="h-44 w-44 rounded-xl border border-slate-200 object-contain"
                    />
                    <div className="mt-3 space-y-1 text-xs text-slate-700 sm:mt-0">
                      <p className="font-bold text-slate-900">{qrBankName}</p>
                      <p>
                        STK: <strong className="font-mono text-slate-900">{qrAccountNumber}</strong>
                      </p>
                      <p>
                        Chủ TK: <strong className="text-slate-900">{qrAccountName}</strong>
                      </p>
                      <p>
                        Số tiền: <strong className="font-mono text-[#1D4ED8]">{formatVND(remainingTransferAmount)}</strong>
                      </p>
                      <button
                        type="button"
                        onClick={() => copySuccessCode('stk', qrAccountNumber, 'số tài khoản')}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        {copiedSuccessKey === 'stk' ? 'Đã chép STK' : 'Sao chép STK'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-900">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <p>
                  <strong>An tâm nhận hàng:</strong> Bạn được kiểm tra sản phẩm (đồng kiểm) trước khi thanh toán và được hỗ trợ đổi size/mẫu trong{' '}
                  <strong>{returnDays} ngày</strong> tại {shopInfo.brandName || 'SỢI STORE'}.
                </p>
              </div>
            )}
          </div>

          {/* Primary & Secondary Action Buttons (iPhone-safe, never squished) */}
          <div className="flex flex-col gap-3 pt-1 sm:flex-row-reverse">
            <button
              type="button"
              onClick={primaryTrackAction}
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-[#141413] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1D4ED8] sm:flex-1"
            >
              Theo dõi trạng thái đơn
            </button>
            <button
              type="button"
              onClick={onBack}
              className="flex h-12 w-full items-center justify-center rounded-2xl border border-[#141413] bg-white px-5 text-sm font-bold text-[#141413] transition hover:bg-[#F7F7F5] sm:flex-1"
            >
              Tiếp tục mua sắm
            </button>
          </div>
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

  const submitCodOrder = async () => {
    const orderCode = generateOrderCode();
    const effectiveAddress =
      deliveryMode === 'pickup' && selectedPickupStore
        ? `Nhận tại shop: ${selectedPickupStore.name} (${selectedPickupStore.address})`
        : shippingAddress;
    const created = await placeOrder({
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress: effectiveAddress,
      shippingCarrier,
      shippingProvince,
      shippingDistrict,
      note: [
        note.trim(),
        deliveryMode === 'pickup' ? 'Khách nhận tại cửa hàng (Click & Collect)' : '',
        activePointsUsed > 0 ? `Đổi ${activePointsUsed} điểm thành viên (-${formatVND(pointsDiscount)})` : '',
        appliedGiftCard ? `Thẻ quà tặng ${appliedGiftCard.code} (-${formatVND(giftCardDiscount)})` : '',
        codDepositAmount > 0 ? `Đơn COD vượt ngưỡng — yêu cầu cọc VietQR ${formatVND(codDepositAmount)} (${codDepositPct}%)` : '',
        needVat && vatTaxCode ? `Yêu cầu hóa đơn VAT MST ${vatTaxCode}` : '',
        deliverySlot ? `Khung giờ giao: ${deliverySlot}` : '',
        giftWrap && hidePriceReceipt ? 'Ẩn giá trên phiếu giao (Quà tặng)' : '',
      ].filter(Boolean).join(' · '),
      paymentMethod: 'cod',
      orderCode,
      referralCode,
      giftWrap,
      giftMessage,
      ...(activePointsUsed > 0 ? { pointsUsed: activePointsUsed, pointsDiscount } : {}),
      ...(codDepositAmount > 0 ? { codDepositRequired: codDepositAmount } : {}),
    });
    await submitPostOrderExtras(created);
    setConfirmedOrder(created);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveAddress =
      deliveryMode === 'pickup' && selectedPickupStore
        ? `${selectedPickupStore.name} - ${selectedPickupStore.address}`
        : shippingAddress;
    const validation = validateCheckoutForm({ customerName, customerPhone, shippingAddress: effectiveAddress });
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSubmitting(true);
    try {
      const orderCode = generateOrderCode();
      if (paymentMethod === 'cod') {
        if (!codRiskConfirmed) {
          const risk = await checkCodRisk(customerPhone, 'cod');
          if (risk.requiresConfirmation) {
            setCodRiskWarning(risk);
            setSubmitting(false);
            return;
          }
        }
        await submitCodOrder();
      } else {
        autoCompletingRef.current = false;
        const session = await createPaymentSession(paymentMethod, orderCode, {
          shippingCarrier,
          shippingProvince,
          giftWrap,
        });
        setPendingSession({ orderCode, session });
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xử lý thanh toán.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmOnlinePayment = async () => {
    if (!pendingSession || autoCompletingRef.current) return;
    setSubmitting(true);
    try {
      const resp = await fetch('/api/payments/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionToken: pendingSession.session.sessionToken }),
      });
      const payload = (await resp.json().catch(() => ({}))) as { error?: string; paymentRef?: string };
      if (!resp.ok || !payload.paymentRef) {
        throw new Error(payload.error || 'Chưa ghi nhận được giao dịch chuyển khoản.');
      }

      await finalizePaidOnlineSession(pendingSession, payload.paymentRef);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể xác nhận thanh toán.', 'info');
      setSubmitting(false);
    }
  };

  const renderGiftWrapCard = (idSuffix = '') => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6">
      <label className="flex cursor-pointer items-start justify-between gap-3">
        <span className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={giftWrap}
            onChange={(e) => setGiftWrap(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#1D4ED8]"
          />
          <span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-[#141413]">
              <Gift className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              Gói hộp quà cao cấp &amp; Thiệp viết tay
            </span>
            <span className="mt-0.5 block text-xs text-[#5C5C58]">
              Hộp cứng giấy kraft mỹ thuật kèm giấy nến, nơ tối giản và thiệp in/viết tay lời nhắn riêng.
            </span>
          </span>
        </span>
        <span className="shrink-0 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
          +{formatVND(GIFT_WRAP_FEE)}
        </span>
      </label>

      {giftWrap && (
        <div className="mt-3.5 border-t border-[#E4E4E0] pt-3.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor={`chk-gift-msg${idSuffix}`} className="font-semibold text-[#141413]">
              Lời nhắn trên thiệp (tối đa 200 ký tự)
            </label>
            <span className="font-mono text-[11px] text-[#5C5C58] tabular-nums">
              {giftMessage.length}/200
            </span>
          </div>
          <textarea
            id={`chk-gift-msg${idSuffix}`}
            rows={2}
            maxLength={200}
            value={giftMessage}
            onChange={(e) => setGiftMessage(e.target.value)}
            placeholder="VD: Chúc mừng sinh nhật! Mong bạn luôn tự tin và thoải mái trong từng ngày mới..."
            className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
          />
          <label className="mt-2.5 flex items-center gap-2 text-xs text-[#5C5C58]">
            <input
              type="checkbox"
              checked={hidePriceReceipt}
              onChange={(e) => setHidePriceReceipt(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#1D4ED8]"
            />
            Ẩn giá tiền trên phiếu giao hàng (khi mua tặng)
          </label>
        </div>
      )}

      <div className="mt-3.5 border-t border-[#E4E4E0] pt-3.5">
        <label htmlFor={`chk-delivery-slot${idSuffix}`} className="block text-xs font-semibold text-[#141413]">
          Khung giờ hẹn giao mong muốn
        </label>
        <select
          id={`chk-delivery-slot${idSuffix}`}
          value={deliverySlot}
          onChange={(e) => setDeliverySlot(e.target.value)}
          className="mt-1.5 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413]"
        >
          <option value="Giờ hành chính (08:00–17:30)">Giờ hành chính (08:00–17:30)</option>
          <option value="Buổi sáng (08:00–12:00)">Buổi sáng (08:00–12:00)</option>
          <option value="Buổi chiều (13:30–17:30)">Buổi chiều (13:30–17:30)</option>
          <option value="Buổi tối (18:00–21:00)">Buổi tối (18:00–21:00)</option>
          <option value="Cuối tuần (Thứ 7 / CN)">Cuối tuần (Thứ 7 / CN)</option>
        </select>
      </div>
    </div>
  );

  const renderVatCard = () => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6">
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={needVat}
            onChange={(e) => setNeedVat(e.target.checked)}
            className="h-4 w-4 accent-[#1D4ED8]"
          />
          <Receipt className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
          <span className="font-display text-sm font-bold text-[#141413]">
            Yêu cầu xuất hóa đơn đỏ / VAT doanh nghiệp
          </span>
        </span>
        <span className="text-[11px] text-[#5C5C58]">Tùy chọn</span>
      </label>
      {needVat && (
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#E4E4E0] pt-4 sm:grid-cols-2">
          <input
            type="text"
            value={vatCompany}
            onChange={(e) => setVatCompany(e.target.value)}
            placeholder="Tên công ty *"
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs"
          />
          <input
            type="text"
            value={vatTaxCode}
            onChange={(e) => setVatTaxCode(e.target.value)}
            placeholder="Mã số thuế (MST) *"
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs"
          />
          <input
            type="text"
            value={vatAddress}
            onChange={(e) => setVatAddress(e.target.value)}
            placeholder="Địa chỉ đăng ký kinh doanh"
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs"
          />
          <input
            type="email"
            value={vatEmail}
            onChange={(e) => setVatEmail(e.target.value)}
            placeholder="Email nhận hóa đơn điện tử"
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs"
          />
        </div>
      )}
    </div>
  );

  const renderOrderSummaryContent = (idSuffix = '') => (
    <>
      <ul className="divide-y divide-[#E4E4E0]">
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

      {bestVoucherDiffers && bestVoucher.voucher && (
        <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-[#1D4ED8]/25 bg-[#EFF6FF] px-3 py-2.5 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-[#141413]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <span>
              Mã tốt nhất: <strong className="font-mono text-[#1D4ED8]">{bestVoucher.voucher.code}</strong> (-{formatVND(bestVoucher.totalSavings)})
            </span>
          </span>
          <button
            type="button"
            onClick={() => applyBestVoucher()}
            className="shrink-0 rounded bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
          >
            Áp dụng ngay
          </button>
        </div>
      )}

      {/* Direct Loyalty Points Redemption */}
      {user && maxRedeemablePoints > 0 && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs">
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold text-emerald-950">
              <input
                type="checkbox"
                checked={redeemPointsEnabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setRedeemPointsEnabled(checked);
                  if (checked && pointsToRedeem <= 0) {
                    setPointsToRedeem(maxRedeemablePoints);
                  }
                }}
                className="h-4 w-4 accent-emerald-600"
              />
              Đổi điểm thành viên ({loyaltyStatus.points} điểm)
            </span>
            <span className="font-mono font-bold text-emerald-700">
              Tối đa -{formatVND(maxRedeemablePoints * 1000)}
            </span>
          </label>
          {redeemPointsEnabled && (
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={maxRedeemablePoints}
                aria-label="Số điểm muốn đổi"
                value={activePointsUsed}
                onChange={(e) =>
                  setPointsToRedeem(Math.max(1, Math.min(maxRedeemablePoints, Math.round(Number(e.target.value) || 0))))
                }
                className="h-8 w-24 rounded-lg border border-emerald-300 bg-white px-2.5 font-mono text-xs text-[#141413]"
              />
              <span className="text-[11px] text-emerald-900">
                điểm = <strong className="font-mono">-{formatVND(pointsDiscount)}</strong> (1 điểm = 1.000₫)
              </span>
            </div>
          )}
        </div>
      )}

      {/* Gift Card Code Input */}
      <div className="mt-4 border-t border-[#E4E4E0] pt-4">
        <label htmlFor={`chk-giftcard${idSuffix}`} className="flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
          <Ticket className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
          Áp dụng Thẻ quà tặng (E-Gift Card)
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id={`chk-giftcard${idSuffix}`}
            type="text"
            value={giftCardInput}
            onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
            placeholder="SOIGIFT-..."
            className="h-9 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs uppercase"
          />
          <button
            type="button"
            disabled={checkingGiftCard}
            onClick={() => void handleCheckGiftCard()}
            className="h-9 rounded-lg border border-[#141413] bg-white px-3 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white"
          >
            {checkingGiftCard ? '...' : 'Áp dụng'}
          </button>
        </div>
        {giftCardMsg && (
          <p className={`mt-1 text-[11px] ${appliedGiftCard ? 'text-emerald-700' : 'text-rose-600'}`}>
            {giftCardMsg}
          </p>
        )}
      </div>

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
            <dt>Voucher ({appliedVoucher?.code})</dt>
            <dd className="font-mono tabular-nums">-{formatVND(totals.discount)}</dd>
          </div>
        )}
        {pointsDiscount > 0 && (
          <div className="flex justify-between text-emerald-700">
            <dt>Đổi điểm thành viên ({activePointsUsed} điểm)</dt>
            <dd className="font-mono tabular-nums">-{formatVND(pointsDiscount)}</dd>
          </div>
        )}
        {giftCardDiscount > 0 && appliedGiftCard && (
          <div className="flex justify-between text-emerald-700">
            <dt>Thẻ quà tặng ({appliedGiftCard.code})</dt>
            <dd className="font-mono tabular-nums">-{formatVND(giftCardDiscount)}</dd>
          </div>
        )}
        {totals.giftFee > 0 && (
          <div className="flex justify-between text-[#5C5C58]">
            <dt>Gói hộp quà &amp; Thiệp</dt>
            <dd className="font-mono tabular-nums">{formatVND(totals.giftFee)}</dd>
          </div>
        )}
        <div className="flex justify-between text-[#5C5C58]">
          <dt>
            Phí giao hàng
            {deliveryMode === 'pickup'
              ? ' (Nhận tại shop)'
              : shopInfo.enableCarrierShipping
                ? ` (${formatCarrierLabel(shippingCarrier)})`
                : ''}
          </dt>
          <dd className="font-mono tabular-nums">
            {totals.shippingFee === 0 ? 'Miễn phí' : formatVND(totals.shippingFee)}
          </dd>
        </div>
        <div className="flex justify-between border-t border-[#E4E4E0] pt-3 text-base font-bold text-[#141413]">
          <dt>Tổng thanh toán</dt>
          <dd className="font-mono tabular-nums">{formatVND(finalPayableTotal)}</dd>
        </div>
      </dl>
    </>
  );

  const renderCodRiskBanner = () =>
    codRiskWarning && paymentMethod === 'cod' && !codRiskConfirmed ? (
      <div
        role="alert"
        className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-amber-950">
              Xác nhận đặt đơn COD ({codRiskWarning.level === 'high' ? 'Cảnh báo trùng đơn / tỷ lệ hủy' : 'Cần xác nhận'})
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-900">
              {codRiskWarning.reasons.map((r, idx) => (
                <li key={idx}>{r}</li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  setCodRiskConfirmed(true);
                  setSubmitting(true);
                  try {
                    await submitCodOrder();
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Không thể đặt đơn COD.', 'error');
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="h-9 rounded-lg bg-amber-700 px-3 text-[11px] font-semibold text-white hover:bg-amber-800"
              >
                Xác nhận vẫn đặt COD
              </button>
              {shopInfo.enableVietQR && (
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('vietqr');
                    setCodRiskWarning(null);
                  }}
                  className="h-9 rounded-lg border border-amber-700 bg-white px-3 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Chuyển sang VietQR
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-6 pb-24 sm:px-6 md:py-10 lg:px-10 xl:px-12 2xl:px-16">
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
        <div className="mt-5 flex flex-col justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold text-[#141413]">
              Đặt hàng nhanh không cần đăng nhập — Theo dõi đơn qua Số điện thoại bất kỳ lúc nào
            </p>
            <p className="mt-0.5 text-xs text-[#5C5C58]">
              Bạn có thể điền địa chỉ và đặt đơn ngay bên dưới, hoặc đăng nhập Google nếu muốn tích điểm thành viên.
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="h-10 rounded-lg border border-[#141413] bg-white px-4 text-xs font-semibold text-[#141413] whitespace-nowrap shrink-0 hover:bg-[#141413] hover:text-white"
          >
            Đăng nhập Google (tùy chọn)
          </button>
        </div>
      )}

      {pendingSession ? (
        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
          <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 text-center">
            <h2 className="font-display text-lg font-bold text-[#141413]">
              {paymentMethod === 'vietqr' || paymentMethod === 'bank2'
                ? 'Quét mã VietQR để thanh toán'
                : 'Xác nhận thanh toán thẻ Online'}
            </h2>
            <p className="mt-1 text-xs text-[#5C5C58]">
              Mã giao dịch: <span className="font-mono font-semibold text-[#141413]">{pendingSession.session.paymentRef}</span>
            </p>
            <div className="mt-5 flex justify-center">
              {pendingSession.session.vietQrImageUrl && !liveQrFailed ? (
                <img
                  src={pendingSession.session.vietQrImageUrl}
                  alt="Mã QR chuyển khoản VietQR"
                  onError={() => setLiveQrFailed(true)}
                  className="h-56 w-56 rounded-lg border border-[#E4E4E0] bg-white object-contain p-2"
                />
              ) : (
                <PaymentQR value={pendingSession.session.qrPayload} size={196} />
              )}
            </div>
            <p className="mt-4 font-mono text-2xl font-bold text-[#1D4ED8] tabular-nums">
              {formatVND(pendingSession.session.total)}
            </p>
            {isAutoReconcileProvider && (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span>
                  Đang tự động chờ tiền về từ {pendingSession.session.provider?.toUpperCase()}...
                </span>
              </div>
            )}
            {pendingSession.session.checkoutUrl && /^https?:\/\//i.test(pendingSession.session.checkoutUrl) && (
              <a
                href={pendingSession.session.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Mở trang thanh toán PayOS
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[#E4E4E0] bg-white p-6">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#141413]">Thông tin chuyển khoản</h3>
                {isAutoReconcileProvider && (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {pendingSession.session.provider?.toUpperCase()} Tự động
                  </span>
                )}
              </div>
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
                {pendingSession.session.paymentNote ||
                  (paymentMethod === 'bank2' ? shopInfo.secondaryPaymentNote : shopInfo.paymentNote) ||
                  'Phiên thanh toán đã được ký xác thực từ máy chủ Node.js. Sau khi hoàn tất chuyển khoản, nhấn xác nhận bên dưới để tạo đơn hàng.'}
              </p>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => {
                  autoCompletingRef.current = false;
                  setPendingSession(null);
                }}
                className="h-12 flex-1 rounded-lg border border-[#E4E4E0] text-sm font-semibold text-[#141413] hover:bg-[#F7F7F5]"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmOnlinePayment}
                className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-3 text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {isAutoReconcileProvider && (
                  <RefreshCw className={`h-4 w-4 ${submitting ? 'animate-spin' : ''}`} aria-hidden="true" />
                )}
                {submitting
                  ? 'Đang kiểm tra...'
                  : isAutoReconcileProvider
                    ? 'Kiểm tra giao dịch ngay'
                    : 'Tôi đã thanh toán'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-5 md:mt-8 md:gap-8 lg:grid-cols-12" noValidate>
          <div className="space-y-4 md:space-y-6 lg:col-span-7">
            {/* Mobile Compact Order Summary Bar (popup sheet replaces bottom scroll) */}
            <button
              type="button"
              onClick={() => setMobileSummaryOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#1D4ED8]/25 bg-[#FAF8F4] px-4 py-3 text-left md:hidden"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#141413]">
                  {formatMobileSummaryCount(totalCartQty, cart.length)}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">
                  {appliedVoucher
                    ? `Đã áp mã ${appliedVoucher.code}`
                    : bestVoucherDiffers && bestVoucher.voucher
                      ? `Có mã ${bestVoucher.voucher.code} (-${formatVND(bestVoucher.totalSavings)})`
                      : 'Chạm để xem chi tiết & nhập mã ưu đãi'}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono text-sm font-bold text-[#1D4ED8] tabular-nums">
                  {formatVND(finalPayableTotal)}
                </p>
                <p className="text-[11px] font-semibold text-[#1D4ED8]">Chi tiết &amp; Mã</p>
              </div>
            </button>

            <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-[#141413]">
                1. Thông tin giao hàng
              </h2>
              {activePickupStores.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('delivery')}
                    className={`flex h-11 items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition-colors ${
                      deliveryMode === 'delivery'
                        ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8]'
                        : 'border-[#E4E4E0] bg-white text-[#141413]'
                    }`}
                  >
                    <Truck className="h-4 w-4" aria-hidden="true" />
                    Giao hàng tận nơi
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('pickup')}
                    className={`flex h-11 items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition-colors ${
                      deliveryMode === 'pickup'
                        ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8]'
                        : 'border-[#E4E4E0] bg-white text-[#141413]'
                    }`}
                  >
                    <Store className="h-4 w-4" aria-hidden="true" />
                    Nhận tại shop (0₫)
                  </button>
                </div>
              )}
              {deliveryMode === 'pickup' && activePickupStores.length > 0 && (
                <div className="mt-4 space-y-2 rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-3.5">
                  <p className="text-xs font-semibold text-[#141413]">Chọn cửa hàng nhận áo (Click &amp; Collect)</p>
                  {activePickupStores.map((st) => {
                    const active = (selectedPickupStore?.id || '') === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setPickupStoreId(st.id)}
                        className={`block w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                          active ? 'border-[#1D4ED8] bg-white' : 'border-[#E4E4E0] bg-white/70 hover:border-[#141413]'
                        }`}
                      >
                        <p className="font-bold text-[#141413]">{st.name}</p>
                        <p className="mt-0.5 text-[#5C5C58]">{st.address}</p>
                        <p className="mt-0.5 text-[11px] text-[#1D4ED8]">{st.hours}{st.phone ? ` · ${st.phone}` : ''}</p>
                      </button>
                    );
                  })}
                </div>
              )}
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
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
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
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none sm:px-3.5"
                    />
                    {errors.customerPhone && <p className="mt-1 text-xs text-red-600">{errors.customerPhone}</p>}
                  </div>
                  <div>
                    <label htmlFor="chk-email" className="block truncate text-xs font-semibold text-[#141413]">
                      Email (tùy chọn)
                    </label>
                    <input
                      id="chk-email"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="email@domain.com"
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none sm:px-3.5"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label htmlFor="chk-province" className="block text-xs font-semibold text-[#141413]">
                      Tỉnh / Thành phố
                    </label>
                    <select
                      id="chk-province"
                      value={shippingProvince}
                      onChange={(e) => setShippingProvince(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none sm:px-3"
                    >
                      {VIETNAM_PROVINCES.map((prov) => (
                        <option key={prov.code} value={prov.name}>
                          {prov.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="chk-district" className="block text-xs font-semibold text-[#141413]">
                      Quận / Huyện
                    </label>
                    <input
                      id="chk-district"
                      type="text"
                      value={shippingDistrict}
                      onChange={(e) => setShippingDistrict(e.target.value)}
                      placeholder="Quận 1, Cầu Giấy..."
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none sm:px-3.5"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="chk-address" className="block text-xs font-semibold text-[#141413]">
                    Địa chỉ nhận hàng cụ thể *
                  </label>
                  <input
                    id="chk-address"
                    type="text"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Số nhà, tên đường, phường/xã..."
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                  />
                  {errors.shippingAddress && <p className="mt-1 text-xs text-red-600">{errors.shippingAddress}</p>}
                </div>
                <div className="hidden space-y-4 md:block">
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
                      Mã giới thiệu / KOL · CTV (không bắt buộc)
                    </label>
                    <input
                      id="chk-ref"
                      type="text"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      placeholder="VD: KOL-LINHCHI hoặc SOI-REF-AB12CD"
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 font-mono text-xs uppercase text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile 1-Row Popup Trigger for Gift Wrap, VAT & Notes (md:hidden) */}
            <button
              type="button"
              onClick={() => setMobileExtrasOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E4E4E0] bg-white px-4 py-3.5 text-left md:hidden"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Gift className="h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#141413]">Ghi chú, Hộp quà &amp; VAT</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">
                    {giftWrap || needVat || note.trim() || referralCode.trim()
                      ? [
                          giftWrap ? `Gói quà (+${formatVND(GIFT_WRAP_FEE)})` : '',
                          needVat ? 'VAT' : '',
                          note.trim() ? 'Có ghi chú' : '',
                          referralCode.trim() ? referralCode.trim() : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : 'Tùy chọn ghi chú giao hàng, thiệp quà, mã GT, VAT'}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-[#1D4ED8]">Thiết lập</span>
            </button>

            {/* Desktop Inline Gift Wrap & VAT Cards */}
            <div className="hidden space-y-6 md:block">
              {renderGiftWrapCard('')}
              {renderVatCard()}
            </div>

            {deliveryMode === 'delivery' && shopInfo.enableCarrierShipping && (
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#141413]">
                    2. Đơn vị vận chuyển ({shippingProvince})
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs text-[#5C5C58]">
                    <MapPin className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    Tính phí theo khu vực
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(Object.keys(SHIPPING_CARRIERS) as ShippingCarrier[]).map((cKey) => {
                    const carrierMeta = SHIPPING_CARRIERS[cKey];
                    const quote = calculateCarrierShippingQuote({
                      subtotal: rawSubtotal,
                      carrier: cKey,
                      province: shippingProvince,
                      baseShippingFee: shopInfo.shippingFee,
                      freeShipThreshold: shopInfo.freeShipThreshold,
                      voucher: appliedVoucher,
                    });
                    const active = shippingCarrier === cKey;
                    return (
                      <button
                        key={cKey}
                        type="button"
                        onClick={() => setShippingCarrier(cKey)}
                        className={`flex items-start justify-between gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                          active ? 'border-[#1D4ED8] bg-[#1D4ED8]/5' : 'border-[#E4E4E0] bg-white hover:border-[#141413]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <PackageCheck className={`h-4 w-4 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-[#5C5C58]'}`} />
                            <span className="truncate text-xs font-bold text-[#141413]">{carrierMeta.name}</span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#5C5C58]">Dự kiến: {quote.etaText}</p>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#141413] tabular-nums shrink-0">
                          {quote.shippingFee === 0 ? 'Miễn phí' : formatVND(quote.shippingFee)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 sm:p-6">
              <h2 className="font-display text-lg font-bold text-[#141413]">
                {shopInfo.enableCarrierShipping ? '3. Phương thức thanh toán' : '2. Phương thức thanh toán'}
              </h2>
              <div className="mt-4 space-y-2.5">
                {availableMethods.map((opt) => {
                  const Icon = opt.icon;
                  const active = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setPaymentMethod(opt.id);
                        setLiveQrFailed(false);
                      }}
                      className={`relative flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition-all ${
                        active
                          ? 'border-[#1D4ED8] bg-[#FAF8F4] ring-1 ring-[#1D4ED8]/20'
                          : 'border-[#E4E4E0] bg-white hover:border-[#141413]'
                      }`}
                    >
                      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${active ? 'text-[#1D4ED8]' : 'text-[#5C5C58]'}`} />
                      <div className="min-w-0 flex-1 pr-6">
                        <span className="block text-sm font-semibold text-[#141413]">{opt.title}</span>
                        <span className="mt-0.5 block text-xs text-[#5C5C58]">{opt.desc}</span>
                      </div>
                      {active && (
                        <CheckCircle2
                          className="absolute right-3.5 top-3.5 h-4 w-4 text-[#1D4ED8]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
              {requiresCodDeposit && (
                <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50/90 p-4 text-xs text-amber-950">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="font-bold">
                        Đơn COD từ {formatVND(codDepositThreshold)} cần cọc trước {codDepositPct}% ({formatVND(codDepositAmount)})
                      </p>
                      <p className="leading-relaxed text-amber-900">
                        Chính sách xác thực đơn giá trị cao của {shopInfo.brandName || 'SỢI STORE'}. Sau khi đặt đơn, bạn chỉ cần chuyển cọc{' '}
                        <strong className="font-mono">{formatVND(codDepositAmount)}</strong> qua VietQR ({shopInfo.bankName} · STK{' '}
                        <strong className="font-mono">{shopInfo.accountNumber}</strong>) — phần còn lại{' '}
                        <strong className="font-mono">{formatVND(finalPayableTotal - codDepositAmount)}</strong> thanh toán khi nhận hàng.
                      </p>
                      {shopInfo.enableVietQR && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('vietqr')}
                          className="mt-1 inline-flex h-8 items-center rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-semibold text-white hover:bg-[#1E40AF]"
                        >
                          Chuyển sang thanh toán VietQR toàn bộ (Nhanh hơn)
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            {/* Mobile Submit CTA & COD Risk Warning */}
            <div className="md:hidden">
              {renderCodRiskBanner()}
              <button
                type="submit"
                disabled={submitting}
                className="mt-4 h-12 w-full rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {submitting
                  ? 'Đang xử lý...'
                  : paymentMethod === 'cod'
                    ? `Đặt hàng · ${formatVND(finalPayableTotal)}`
                    : `Thanh toán trực tuyến · ${formatVND(finalPayableTotal)}`}
              </button>
            </div>
          </div>

          <aside className="hidden md:block lg:col-span-5">
            <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 lg:sticky lg:top-24">
              <h2 className="mb-4 font-display text-lg font-bold text-[#141413]">Tóm tắt đơn hàng</h2>
              {renderOrderSummaryContent('')}
              {renderCodRiskBanner()}

              <button
                type="submit"
                disabled={submitting}
                className="mt-6 h-12 w-full rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {submitting
                  ? 'Đang xử lý...'
                  : paymentMethod === 'cod'
                    ? `Đặt hàng · ${formatVND(finalPayableTotal)}`
                    : `Thanh toán trực tuyến · ${formatVND(finalPayableTotal)}`}
              </button>
            </div>
          </aside>
        </form>
      )}

      <MobileSheet
        open={mobileSummaryOpen}
        onClose={() => setMobileSummaryOpen(false)}
        title="Chi tiết đơn hàng & Mã giảm giá"
        subtitle={formatMobileSummaryCount(totalCartQty, cart.length)}
        footer={(
          <button
            type="button"
            onClick={() => setMobileSummaryOpen(false)}
            className="h-11 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white"
          >
            Tiếp tục thanh toán · {formatVND(finalPayableTotal)}
          </button>
        )}
      >
        {renderOrderSummaryContent('-mob')}
      </MobileSheet>

      <MobileSheet
        open={mobileExtrasOpen}
        onClose={() => setMobileExtrasOpen(false)}
        title="Ghi chú, Hộp quà & Hóa đơn VAT"
        subtitle="Tùy chọn ghi chú giao hàng, quà tặng và hóa đơn"
        footer={(
          <button
            type="button"
            onClick={() => setMobileExtrasOpen(false)}
            className="h-11 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white"
          >
            Xong
          </button>
        )}
      >
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-[#E4E4E0] bg-white p-4">
            <div>
              <label htmlFor="chk-note-mob" className="block text-xs font-semibold text-[#141413]">
                Ghi chú giao hàng
              </label>
              <textarea
                id="chk-note-mob"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Giờ hành chính, gọi trước khi giao..."
                className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="chk-ref-mob" className="block text-xs font-semibold text-[#141413]">
                Mã giới thiệu bạn bè (không bắt buộc)
              </label>
              <input
                id="chk-ref-mob"
                type="text"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                placeholder="VD: SOI-REF-AB12CD"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs uppercase text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
          {renderGiftWrapCard('-mob')}
          {renderVatCard()}
        </div>
      </MobileSheet>
    </div>
  );
}
