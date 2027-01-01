import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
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
  Award,
  Store,
  Ticket,
  Truck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { useBranding } from '../contexts/BrandingContext';
import { useStoreExtensions } from '../hooks/useStoreExtensions';
import { buildVietQrImageUrl } from '../utils/shopInfo';
import { trackGa4BeginCheckout } from '../utils/analytics';
import type { GiftCardRecord } from '../utils/features';
import {
  calculateOrderTotals,
  formatColorLabel,
  formatPaymentMethodLabel,
  formatVND,
  FREESHIP_THRESHOLD_VND,
  generateOrderCode,
  GIFT_WRAP_FEE,
  localizeComboLabel,
  localizeLoyaltyTier,
  validateCheckoutForm,
  type CheckoutValidationErrors,
} from '../utils/commerce';
import { formatAttributionLabel, trackStorePixelEvent } from '../utils/attribution';
import { computeDisplayPricingBreakdown } from '../utils/currency';
import {
  calculateCarrierShippingQuote,
  formatCarrierLabel,
  getProvinceDisplayName,
  normalizeCarrier,
  SHIPPING_CARRIERS,
  VIETNAM_PROVINCES,
} from '../utils/shipping';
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
  const { branding } = useBranding();
  const { t, language } = useI18n();
  const { currency, formatPrice, exchangeRate } = useCurrency();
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

  const isEn = language === 'en';
  const effectiveFreeShipThreshold =
    Number.isFinite(shopInfo.freeShipThreshold) && shopInfo.freeShipThreshold > 0
      ? shopInfo.freeShipThreshold
      : FREESHIP_THRESHOLD_VND;

  const availableMethods: Array<{ id: PaymentMethod; icon: typeof QrCode; title: string; desc: string }> = [];
  if (shopInfo.enableVietQR) {
    availableMethods.push({
      id: 'vietqr',
      icon: QrCode,
      title: isEn ? 'VietQR Bank Transfer' : 'Chuyển khoản VietQR Online',
      desc: isEn
        ? `${shopInfo.bankName} · Instant session verification, supported by all Vietnam banking apps.`
        : `${shopInfo.bankName} · Xác thực phiên tự động, hỗ trợ mọi ứng dụng ngân hàng.`,
    });
  }
  if (shopInfo.enableSecondaryBank) {
    availableMethods.push({
      id: 'bank2',
      icon: QrCode,
      title: isEn
        ? `Bank Transfer (${shopInfo.secondaryBankName})`
        : shopInfo.secondaryBankLabel || `Chuyển khoản ${shopInfo.secondaryBankName}`,
      desc: isEn
        ? `${shopInfo.secondaryBankName} · Account ${shopInfo.secondaryAccountNumber || 'Updating'}`
        : `${shopInfo.secondaryBankName} · STK ${shopInfo.secondaryAccountNumber || 'Đang cập nhật'}`,
    });
  }
  if (shopInfo.enableCard) {
    availableMethods.push({
      id: 'card',
      icon: CreditCard,
      title: isEn ? 'Online Card Payment' : 'Thẻ thanh toán trực tuyến',
      desc: isEn
        ? 'Processed securely via our encrypted payment gateway.'
        : 'Xử lý bảo mật qua cổng Node.js API.',
    });
  }
  if (shopInfo.enableCOD) {
    availableMethods.push({
      id: 'cod',
      icon: Truck,
      title: isEn ? 'Cash on Delivery (COD)' : 'Thanh toán khi nhận hàng (COD)',
      desc: isEn
        ? 'Inspect your items upon arrival before paying the courier.'
        : shopInfo.shippingNote || 'Kiểm tra áo trước khi thanh toán cho đơn vị vận chuyển.',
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
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [useStripeUsd, setUseStripeUsd] = useState(false);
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

  const envStripeFlag = import.meta.env.VITE_STRIPE_ENABLED;
  const showStripeUsdOption =
    currency === 'USD' && stripeEnabled && envStripeFlag !== 'false';

  useEffect(() => {
    let active = true;
    fetch('/api/config/integrations', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { stripeEnabled?: boolean } | null) => {
        if (!active || !data) return;
        setStripeEnabled(data.stripeEnabled === true);
      })
      .catch(() => {
        // Keep graceful fallback when endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!showStripeUsdOption && useStripeUsd) {
      setUseStripeUsd(false);
    }
  }, [showStripeUsdOption, useStripeUsd]);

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
  const [mobileInlineSummaryOpen, setMobileInlineSummaryOpen] = useState(false);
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
      freeShipThreshold: effectiveFreeShipThreshold,
      voucher: appliedVoucher,
      lang: language,
    });
  }, [
    deliveryMode,
    shopInfo.enableCarrierShipping,
    shopInfo.shippingFee,
    effectiveFreeShipThreshold,
    rawSubtotal,
    shippingCarrier,
    shippingProvince,
    appliedVoucher,
    language,
  ]);

  const totals = calculateOrderTotals(cart, appliedVoucher, Date.now(), {
    shippingFee: deliveryMode === 'pickup' ? 0 : shopInfo.shippingFee,
    ...(deliveryMode === 'pickup' ? { shippingFeeOverride: 0 } : shippingQuote ? { shippingFeeOverride: shippingQuote.rawFee } : {}),
    freeShipThreshold: effectiveFreeShipThreshold,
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
  const checkoutBreakdown = useMemo(
    () =>
      computeDisplayPricingBreakdown({
        subtotalVnd: totals.subtotal,
        discountLines: [
          { key: 'combo', amountVnd: totals.comboDiscount },
          { key: 'wholesale', amountVnd: totals.wholesaleDiscount },
          { key: 'member', amountVnd: totals.memberDiscount },
          { key: 'voucher', amountVnd: totals.discount },
          { key: 'points', amountVnd: pointsDiscount },
          { key: 'giftCard', amountVnd: giftCardDiscount },
        ],
        giftFeeVnd: totals.giftFee,
        shippingVnd: totals.shippingFee,
        currency,
        lang: language,
        exchangeRate,
      }),
    [
      totals.subtotal,
      totals.comboDiscount,
      totals.wholesaleDiscount,
      totals.memberDiscount,
      totals.discount,
      pointsDiscount,
      giftCardDiscount,
      totals.giftFee,
      totals.shippingFee,
      currency,
      language,
      exchangeRate,
    ],
  );
  const discountLineFormatted = (key: string, fallbackVnd: number): string =>
    checkoutBreakdown.formattedDiscounts[key] ?? formatPrice(fallbackVnd);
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
        setGiftCardMsg(data.error || (isEn ? 'Invalid gift card code.' : 'Mã thẻ quà tặng không hợp lệ.'));
      } else {
        setAppliedGiftCard(data.giftCard);
        setGiftCardMsg(
          isEn
            ? `Gift card applied (${formatPrice(data.giftCard.balance)} balance).`
            : `Đã áp dụng thẻ còn số dư ${formatPrice(data.giftCard.balance)}.`,
        );
      }
    } catch {
      setGiftCardMsg(isEn ? 'Unable to verify gift card right now.' : 'Không thể kiểm tra mã thẻ lúc này.');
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
        notify(
          err instanceof Error
            ? err.message
            : isEn
              ? 'Unable to complete your order.'
              : 'Không thể hoàn tất đơn hàng.',
          'error',
        );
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
          notify(
            isEn
              ? 'Payment session expired or was cancelled. Please generate a new QR code.'
              : 'Mã thanh toán đã hết hạn hoặc bị hủy. Vui lòng tạo lại mã mới.',
            'info',
          );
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
      notify(isEn ? `Copied ${label}: ${value}` : `Đã sao chép ${label}: ${value}`, 'success');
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
    const qrBankCode = isSecondaryBank
      ? shopInfo.secondaryBankCode
      : branding.bankCode || shopInfo.bankCode;
    const qrBankName = isSecondaryBank ? shopInfo.secondaryBankName : shopInfo.bankName;
    const qrAccountNumber = isSecondaryBank
      ? shopInfo.secondaryAccountNumber
      : branding.bankAccountNo || shopInfo.accountNumber;
    const qrAccountName = isSecondaryBank
      ? shopInfo.secondaryAccountName
      : branding.bankAccountName || shopInfo.accountName;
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
    const returnDays = branding.exchangeDays || (shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7);
    const primaryTrackAction = user
      ? () => onOrderComplete(confirmedOrder)
      : onOpenLookup || (() => onOrderComplete(confirmedOrder));

    return (
      <div className="mx-auto max-w-2xl px-4 py-6 pb-28 sm:px-6 sm:py-10">
        <div className="space-y-4">
          {/* Hero Bento Card */}
          <div className="relative overflow-hidden rounded-3xl border border-[#E4E4E0] bg-white p-6 text-center shadow-sm dark:border-[#27272A] dark:bg-[#111113] sm:p-8">
            <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 ring-8 ring-emerald-500/10 dark:bg-emerald-950/60 dark:ring-emerald-400/15">
              <CheckCircle2 className="h-9 w-9 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            </div>

            <h1 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-[#141413] dark:text-[#FAFAFA] sm:text-[28px]">
              {isEn ? 'Order Confirmed!' : 'Đặt hàng thành công!'}
            </h1>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-[#5C5C58] dark:text-[#A1A1AA]">
              {isEn ? (
                <>
                  Thank you <strong className="text-[#141413] dark:text-[#FAFAFA]">{confirmedOrder.customerName}</strong> for ordering from{' '}
                  <strong className="text-[#141413] dark:text-[#FAFAFA]">{branding.brandName || shopInfo.brandName || 'SỢI STORE'}</strong>. Your order has been synced with our fulfillment team.
                </>
              ) : (
                <>
                  Cảm ơn <strong className="text-[#141413] dark:text-[#FAFAFA]">{confirmedOrder.customerName}</strong> đã đặt hàng tại{' '}
                  <strong className="text-[#141413] dark:text-[#FAFAFA]">{branding.brandName || shopInfo.brandName || 'SỢI STORE'}</strong>. Đơn của bạn đã được đồng bộ tới kho xử lý.
                </>
              )}
            </p>

            {/* Order & Waybill Code Badges + Copy Buttons */}
            <div className="mt-5 flex flex-col items-stretch justify-center gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="inline-flex items-center justify-between gap-2 rounded-2xl border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 py-2 dark:border-[#27272A] dark:bg-[#18181B] sm:justify-center">
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5C58] dark:text-[#A1A1AA]">
                    {isEn ? 'Order ID' : 'Mã đơn'}
                  </span>
                  <strong className="font-mono text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">{confirmedOrder.orderCode}</strong>
                </div>
                <button
                  type="button"
                  onClick={() => copySuccessCode('orderCode', confirmedOrder.orderCode, isEn ? 'order ID' : 'mã đơn')}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-[#D4D4CE] bg-white px-2.5 py-1 text-xs font-semibold text-[#141413] transition hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
                >
                  {copiedSuccessKey === 'orderCode' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      {isEn ? 'Copied' : 'Đã chép'}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {isEn ? 'Copy' : 'Sao chép'}
                    </>
                  )}
                </button>
              </div>

              {confirmedOrder.waybillCode && (
                <div className="inline-flex items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 dark:border-blue-500/35 dark:bg-blue-950/35 sm:justify-center">
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                      {isEn ? 'Tracking' : 'Vận đơn'}
                    </span>
                    <strong className="font-mono text-xs font-bold text-[#1D4ED8] dark:text-blue-400">{confirmedOrder.waybillCode}</strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => copySuccessCode('waybillCode', confirmedOrder.waybillCode || '', isEn ? 'tracking number' : 'mã vận đơn')}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] transition hover:bg-blue-50 dark:border-blue-500/40 dark:bg-[#111113] dark:text-blue-400 dark:hover:bg-blue-950/50"
                  >
                    {copiedSuccessKey === 'waybillCode' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        {isEn ? 'Copied' : 'Đã chép'}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        {isEn ? 'Copy' : 'Sao chép'}
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* 3-Step Order Progress Tracker */}
            <div className="mt-6 rounded-2xl border border-[#ECECE7] bg-[#FAFAF8] p-4 dark:border-[#27272A] dark:bg-[#09090B]">
              <div className="grid grid-cols-3 gap-2 text-left sm:gap-4">
                <div className="flex flex-col items-center text-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white shadow-xs">
                    1
                  </span>
                  <p className="mt-2 text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">{isEn ? 'Received' : 'Đã tiếp nhận'}</p>
                  <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">{isEn ? 'Confirming' : 'Đang xác nhận'}</p>
                </div>
                <div className="flex flex-col items-center text-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#D4D4CE] bg-white text-xs font-bold text-[#5C5C58] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                    2
                  </span>
                  <p className="mt-2 text-xs font-semibold text-[#5C5C58] dark:text-[#D4D4D8]">{isEn ? 'Packing & Handover' : 'Đóng gói & giao hãng'}</p>
                  <p className="mt-0.5 text-[11px] text-[#8A8A84] dark:text-[#71717A]">{isEn ? 'Within 24 business hrs' : 'Trong 24h làm việc'}</p>
                </div>
                <div className="flex flex-col items-center text-center">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#D4D4CE] bg-white text-xs font-bold text-[#5C5C58] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                    3
                  </span>
                  <p className="mt-2 text-xs font-semibold text-[#5C5C58] dark:text-[#D4D4D8]">{isEn ? 'Delivered' : 'Giao tận tay'}</p>
                  <p className="mt-0.5 text-[11px] text-[#8A8A84] dark:text-[#71717A]">{isEn ? 'Est. 2–4 days' : 'Dự kiến 2–4 ngày'}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Ordered Items Summary Card */}
          <div className="rounded-3xl border border-[#E4E4E0] bg-white p-5 shadow-xs dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
            <div className="flex items-center justify-between border-b border-[#ECECE7] pb-3 dark:border-[#27272A]">
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
                <Package className="h-4 w-4 text-[#5C5C58] dark:text-[#A1A1AA]" aria-hidden="true" />
                {isEn
                  ? `Ordered Items (${confirmedOrder.items.reduce((s, it) => s + it.quantity, 0)})`
                  : `Sản phẩm đã đặt (${confirmedOrder.items.reduce((s, it) => s + it.quantity, 0)} món)`}
              </h2>
              <span className="font-mono text-xs font-semibold text-[#5C5C58] dark:text-[#A1A1AA]">
                {formatPrice(confirmedOrder.total)}
              </span>
            </div>

            <ul className="divide-y divide-[#F0F0EC] dark:divide-[#27272A]">
              {confirmedOrder.items.map((item, idx) => (
                <li key={`${item.productId}-${item.size}-${item.color}-${idx}`} className="flex items-center gap-3.5 py-3">
                  <div className="h-14 w-12 shrink-0 overflow-hidden rounded-xl border border-[#ECECE7] bg-[#F7F7F5] dark:border-[#27272A] dark:bg-[#18181B]">
                    <ProductImage
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-[#141413] dark:text-[#FAFAFA]">{item.name}</p>
                    <p className="mt-0.5 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
                      {formatColorLabel(item.color, language)} · Size {item.size} · {isEn ? 'Qty' : 'SL'}: <strong className="text-[#141413] dark:text-[#FAFAFA]">{item.quantity}</strong>
                    </p>
                  </div>
                  <p className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#141413] dark:text-[#FAFAFA]">
                    {formatPrice(item.price * item.quantity)}
                  </p>
                </li>
              ))}
            </ul>

            {/* Price Breakdown */}
            <dl className="mt-3 space-y-1.5 border-t border-[#ECECE7] pt-3 text-sm dark:border-[#27272A]">
              <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
                <dt>{isEn ? 'Subtotal' : 'Tạm tính'}</dt>
                <dd className="font-mono tabular-nums text-[#141413] dark:text-[#FAFAFA]">{formatPrice(itemsSubtotal)}</dd>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <dt>{isEn ? 'Discount' : 'Giảm giá'}{confirmedOrder.voucherCode ? ` (${confirmedOrder.voucherCode})` : ''}</dt>
                  <dd className="font-mono font-semibold tabular-nums">-{formatPrice(totalDiscount)}</dd>
                </div>
              )}
              <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
                <dt>{isEn ? 'Shipping' : 'Phí vận chuyển'}</dt>
                <dd className="font-mono tabular-nums text-[#141413] dark:text-[#FAFAFA]">
                  {confirmedOrder.shippingFee > 0 ? formatPrice(confirmedOrder.shippingFee) : isEn ? 'Free' : 'Miễn phí'}
                </dd>
              </div>
              {giftFeeAmount > 0 && (
                <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
                  <dt>
                    {isEn ? 'Gift Box & Card' : 'Hộp quà & thiệp'}
                    {confirmedOrder.giftMessage ? ` · "${confirmedOrder.giftMessage}"` : ''}
                  </dt>
                  <dd className="font-mono tabular-nums text-[#141413] dark:text-[#FAFAFA]">+{formatPrice(giftFeeAmount)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-[#ECECE7] pt-2.5 text-base font-extrabold text-[#141413] dark:border-[#27272A] dark:text-[#FAFAFA]">
                <dt>{isEn ? 'Total' : 'Tổng cộng'}</dt>
                <dd className="font-mono tabular-nums">{formatPrice(confirmedOrder.total)}</dd>
              </div>
            </dl>
          </div>

          {/* Shipping & Payment Info Card */}
          <div className="rounded-3xl border border-[#E4E4E0] bg-white p-5 shadow-xs dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
              <Truck className="h-4 w-4 text-[#5C5C58] dark:text-[#A1A1AA]" aria-hidden="true" />
              {isEn ? 'Shipping & Payment Details' : 'Thông tin giao nhận & thanh toán'}
            </h2>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Recipient' : 'Người nhận'}</dt>
                <dd className="text-right font-medium text-[#141413] dark:text-[#FAFAFA]">
                  {confirmedOrder.customerName} · {confirmedOrder.customerPhone}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Address' : 'Địa chỉ'}</dt>
                <dd className="max-w-[68%] text-right text-[#141413] dark:text-[#FAFAFA]">{confirmedOrder.shippingAddress}</dd>
              </div>
              {(confirmedOrder.shippingCarrier || confirmedOrder.waybillCode) && (
                <div className="flex justify-between gap-4">
                  <dt className="shrink-0 text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Shipping Carrier' : 'Đơn vị vận chuyển'}</dt>
                  <dd className="text-right font-medium text-[#141413] dark:text-[#FAFAFA]">
                    {formatCarrierLabel(confirmedOrder.shippingCarrier, language)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4">
                <dt className="shrink-0 text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Payment' : 'Thanh toán'}</dt>
                <dd className="text-right font-medium text-[#141413] dark:text-[#FAFAFA]">
                  {confirmedOrder.paymentMethod === 'cod'
                    ? isEn
                      ? 'Cash on Delivery (COD)'
                      : 'Thanh toán khi nhận hàng (COD)'
                    : confirmedOrder.paymentStatus === 'paid'
                      ? isEn
                        ? `Paid (${formatPaymentMethodLabel(confirmedOrder.paymentMethod, language)})`
                        : `Đã thanh toán (${formatPaymentMethodLabel(confirmedOrder.paymentMethod, language)})`
                      : isEn
                        ? `Awaiting Transfer (${formatPaymentMethodLabel(confirmedOrder.paymentMethod, language)})`
                        : `Chờ chuyển khoản (${formatPaymentMethodLabel(confirmedOrder.paymentMethod, language)})`}
                </dd>
              </div>
              {confirmedOrder.attribution && confirmedOrder.attribution.utmSource !== 'direct' && (
                <div className="flex justify-between gap-4">
                  <dt className="shrink-0 text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Campaign Source' : 'Nguồn chiến dịch'}</dt>
                  <dd className="text-right text-xs text-[#5C5C58] dark:text-[#A1A1AA]">{formatAttributionLabel(confirmedOrder.attribution)}</dd>
                </div>
              )}
            </dl>

            {/* Payment / COD Notice */}
            {isUnpaidTransfer ? (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-left dark:border-amber-500/35 dark:bg-amber-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-300">
                      {confirmedOrder.paymentMethod === 'cod'
                        ? isEn
                          ? `Deposit required before dispatch: ${formatPrice(remainingTransferAmount)}`
                          : `Cần chuyển khoản cọc trước ${formatPrice(remainingTransferAmount)}`
                        : isEn
                          ? `Transfer amount due: ${formatPrice(remainingTransferAmount)}`
                          : `Số tiền cần chuyển khoản: ${formatPrice(remainingTransferAmount)}`}
                    </p>
                    <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200">
                      {isEn ? 'Transfer reference:' : 'Nội dung chuyển khoản:'}{' '}
                      <strong className="font-mono">{qrTransferNote}</strong>
                    </p>
                  </div>
                  {successQrUrl && (
                    <button
                      type="button"
                      onClick={() => setShowSuccessQr((prev) => !prev)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#141413] px-3.5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      {showSuccessQr
                        ? isEn
                          ? 'Hide QR Code'
                          : 'Ẩn mã QR'
                        : isEn
                          ? 'View QR Code'
                          : 'Xem lại mã QR'}
                    </button>
                  )}
                </div>
                {showSuccessQr && successQrUrl && (
                  <div className="mt-3 flex flex-col items-center rounded-2xl border border-amber-200 bg-white p-4 text-center dark:border-[#27272A] dark:bg-[#18181B] sm:flex-row sm:text-left sm:gap-4">
                    <img
                      src={successQrUrl}
                      alt={isEn ? `VietQR code for order ${confirmedOrder.orderCode}` : `Mã VietQR thanh toán đơn ${confirmedOrder.orderCode}`}
                      className="h-44 w-44 rounded-xl border border-slate-200 bg-white object-contain p-1.5"
                    />
                    <div className="mt-3 space-y-1 text-xs text-slate-700 dark:text-[#D4D4D8] sm:mt-0">
                      <p className="font-bold text-slate-900 dark:text-[#FAFAFA]">{qrBankName}</p>
                      <p>
                        {isEn ? 'Account No.:' : 'STK:'} <strong className="font-mono text-slate-900 dark:text-[#FAFAFA]">{qrAccountNumber}</strong>
                      </p>
                      <p>
                        {isEn ? 'Account Holder:' : 'Chủ TK:'} <strong className="text-slate-900 dark:text-[#FAFAFA]">{qrAccountName}</strong>
                      </p>
                      <p>
                        {isEn ? 'Amount:' : 'Số tiền:'} <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{formatPrice(remainingTransferAmount)}</strong>
                      </p>
                      <button
                        type="button"
                        onClick={() => copySuccessCode('stk', qrAccountNumber, isEn ? 'account number' : 'số tài khoản')}
                        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 dark:border-[#27272A] dark:text-[#FAFAFA] dark:hover:bg-zinc-800"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        {copiedSuccessKey === 'stk'
                          ? isEn
                            ? 'Account Copied'
                            : 'Đã chép STK'
                          : isEn
                            ? 'Copy Account No.'
                            : 'Sao chép STK'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 dark:border-emerald-500/35 dark:bg-emerald-950/30 dark:text-emerald-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <p>
                  {isEn ? (
                    <>
                      <strong>Worry-free delivery:</strong> Inspect your items before paying upon delivery, backed by a{' '}
                      <strong>{returnDays}-day</strong> size &amp; style exchange guarantee at {shopInfo.brandName || 'SỢI STORE'}.
                    </>
                  ) : (
                    <>
                      <strong>An tâm nhận hàng:</strong> Bạn được kiểm tra sản phẩm (đồng kiểm) trước khi thanh toán và được hỗ trợ đổi size/mẫu trong{' '}
                      <strong>{returnDays} ngày</strong> tại {shopInfo.brandName || 'SỢI STORE'}.
                    </>
                  )}
                </p>
              </div>
            )}
          </div>

          {/* Primary & Secondary Action Buttons (iPhone-safe, never squished) */}
          <div className="flex flex-col gap-3 pt-1 sm:flex-row-reverse">
            <button
              type="button"
              onClick={primaryTrackAction}
              className="flex h-12 w-full items-center justify-center rounded-2xl bg-[#141413] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200 sm:flex-1"
            >
              {isEn ? 'Track Order Status' : 'Theo dõi trạng thái đơn'}
            </button>
            <button
              type="button"
              onClick={onBack}
              className="flex h-12 w-full items-center justify-center rounded-2xl border border-[#141413] bg-white px-5 text-sm font-bold text-[#141413] transition hover:bg-[#F7F7F5] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:hover:bg-[#18181B] sm:flex-1"
            >
              {isEn ? 'Continue Shopping' : 'Tiếp tục mua sắm'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#141413] dark:text-[#FAFAFA]">
          {isEn ? 'Your bag is empty' : 'Giỏ hàng đang trống'}
        </h1>
        <p className="mt-2 text-sm text-[#5C5C58] dark:text-[#A1A1AA]">
          {isEn
            ? 'Add items to your shopping bag before checking out.'
            : 'Hãy thêm sản phẩm vào giỏ trước khi thanh toán.'}
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-semibold text-white dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          {isEn ? 'Return to Shop' : 'Về trang mua sắm'}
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
    const validation = validateCheckoutForm(
      { customerName, customerPhone, shippingAddress: effectiveAddress },
      language,
    );
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSubmitting(true);
    try {
      const orderCode = generateOrderCode();
      if (useStripeUsd && showStripeUsdOption) {
        const stripeOrder = await placeOrder({
          customerName,
          customerPhone,
          customerEmail,
          shippingAddress:
            deliveryMode === 'pickup' && selectedPickupStore
              ? `Nhận tại shop: ${selectedPickupStore.name} (${selectedPickupStore.address})`
              : shippingAddress,
          shippingCarrier,
          shippingProvince,
          shippingDistrict,
          note: [
            note.trim(),
            'Stripe USD Card Checkout',
            deliverySlot ? `Khung giờ giao: ${deliverySlot}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
          paymentMethod: 'card',
          paymentStatus: 'unpaid',
          orderCode,
          referralCode,
          giftWrap,
          giftMessage,
          ...(activePointsUsed > 0 ? { pointsUsed: activePointsUsed, pointsDiscount } : {}),
        });
        await submitPostOrderExtras(stripeOrder);

        const stripeResp = await fetch('/api/payments/stripe/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: stripeOrder.id,
            orderCode: stripeOrder.orderCode,
            items: cart.map((item) => ({ productId: item.productId, price: item.price, quantity: item.quantity })),
            voucher: appliedVoucher,
            shippingCarrier,
            shippingProvince,
            giftWrap,
            customerEmail,
            ...(user
              ? {
                  memberTier: loyaltyStatus.tier,
                  memberDiscountPct: tierBenefits.discountPct,
                  memberFreeship: tierBenefits.qualifiesForFreeship,
                }
              : {}),
          }),
        });
        const stripeData = (await stripeResp.json().catch(() => ({}))) as {
          url?: string;
          error?: string;
        };
        if (!stripeResp.ok || !stripeData.url) {
          throw new Error(
            stripeData.error ||
              (isEn
                ? 'Unable to initialize Stripe USD Checkout.'
                : 'Không thể khởi tạo phiên thanh toán Stripe USD.'),
          );
        }
        window.location.assign(stripeData.url);
        return;
      }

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
      notify(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Unable to process payment.'
            : 'Không thể xử lý thanh toán.',
        'error',
      );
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
        throw new Error(
          payload.error ||
            (isEn ? 'Bank transfer not detected yet.' : 'Chưa ghi nhận được giao dịch chuyển khoản.'),
        );
      }

      await finalizePaidOnlineSession(pendingSession, payload.paymentRef);
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Unable to verify payment.'
            : 'Không thể xác nhận thanh toán.',
        'info',
      );
      setSubmitting(false);
    }
  };

  const renderGiftWrapCard = (idSuffix = '') => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
      <label className="flex cursor-pointer items-start justify-between gap-3">
        <span className="flex items-start gap-3">
          <input
            type="checkbox"
            checked={giftWrap}
            onChange={(e) => setGiftWrap(e.target.checked)}
            className="mt-1 h-4 w-4 accent-[#1D4ED8]"
          />
          <span>
            <span className="flex items-center gap-1.5 font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
              <Gift className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              {isEn ? 'Premium Gift Box & Handwritten Card' : 'Gói hộp quà cao cấp & Thiệp viết tay'}
            </span>
            <span className="mt-0.5 block text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
              {isEn
                ? 'Rigid kraft gift box with tissue paper, minimalist ribbon, and personalized message card.'
                : 'Hộp cứng giấy kraft mỹ thuật kèm giấy nến, nơ tối giản và thiệp in/viết tay lời nhắn riêng.'}
            </span>
          </span>
        </span>
        <span className="shrink-0 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
          +{formatPrice(GIFT_WRAP_FEE)}
        </span>
      </label>

      {giftWrap && (
        <div className="mt-3.5 border-t border-[#E4E4E0] pt-3.5 dark:border-[#27272A]">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor={`chk-gift-msg${idSuffix}`} className="font-semibold text-[#141413] dark:text-[#FAFAFA]">
              {isEn ? 'Gift card message (max 200 characters)' : 'Lời nhắn trên thiệp (tối đa 200 ký tự)'}
            </label>
            <span className="font-mono text-[11px] text-[#5C5C58] tabular-nums dark:text-[#A1A1AA]">
              {giftMessage.length}/200
            </span>
          </div>
          <textarea
            id={`chk-gift-msg${idSuffix}`}
            rows={2}
            maxLength={200}
            value={giftMessage}
            onChange={(e) => setGiftMessage(e.target.value)}
            placeholder={
              isEn
                ? 'e.g. Happy Birthday! Wishing you comfort and confidence every day...'
                : 'VD: Chúc mừng sinh nhật! Mong bạn luôn tự tin và thoải mái trong từng ngày mới...'
            }
            className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-400 dark:focus:bg-[#09090B]"
          />
          <label className="mt-2.5 flex items-center gap-2 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
            <input
              type="checkbox"
              checked={hidePriceReceipt}
              onChange={(e) => setHidePriceReceipt(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#1D4ED8]"
            />
            {isEn ? 'Hide prices on delivery slip (for gifts)' : 'Ẩn giá tiền trên phiếu giao hàng (khi mua tặng)'}
          </label>
        </div>
      )}

      <div className="mt-3.5 border-t border-[#E4E4E0] pt-3.5 dark:border-[#27272A]">
        <label htmlFor={`chk-delivery-slot${idSuffix}`} className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
          {isEn ? 'Preferred Delivery Time Window' : 'Khung giờ hẹn giao mong muốn'}
        </label>
        <select
          id={`chk-delivery-slot${idSuffix}`}
          value={deliverySlot}
          onChange={(e) => setDeliverySlot(e.target.value)}
          className="mt-1.5 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
        >
          <option value="Giờ hành chính (08:00–17:30)">
            {isEn ? 'Business hours (08:00–17:30)' : 'Giờ hành chính (08:00–17:30)'}
          </option>
          <option value="Buổi sáng (08:00–12:00)">
            {isEn ? 'Morning (08:00–12:00)' : 'Buổi sáng (08:00–12:00)'}
          </option>
          <option value="Buổi chiều (13:30–17:30)">
            {isEn ? 'Afternoon (13:30–17:30)' : 'Buổi chiều (13:30–17:30)'}
          </option>
          <option value="Buổi tối (18:00–21:00)">
            {isEn ? 'Evening (18:00–21:00)' : 'Buổi tối (18:00–21:00)'}
          </option>
          <option value="Cuối tuần (Thứ 7 / CN)">
            {isEn ? 'Weekend (Sat / Sun)' : 'Cuối tuần (Thứ 7 / CN)'}
          </option>
        </select>
      </div>
    </div>
  );

  const renderVatCard = () => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="flex items-center gap-2.5">
          <input
            type="checkbox"
            checked={needVat}
            onChange={(e) => setNeedVat(e.target.checked)}
            className="h-4 w-4 accent-[#1D4ED8]"
          />
          <Receipt className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          <span className="font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
            {isEn ? 'Request Company VAT Invoice' : 'Yêu cầu xuất hóa đơn đỏ / VAT doanh nghiệp'}
          </span>
        </span>
        <span className="text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Optional' : 'Tùy chọn'}</span>
      </label>
      {needVat && (
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#E4E4E0] pt-4 dark:border-[#27272A] sm:grid-cols-2">
          <input
            type="text"
            value={vatCompany}
            onChange={(e) => setVatCompany(e.target.value)}
            placeholder={isEn ? 'Company Name *' : 'Tên công ty *'}
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A]"
          />
          <input
            type="text"
            value={vatTaxCode}
            onChange={(e) => setVatTaxCode(e.target.value)}
            placeholder={isEn ? 'Tax ID *' : 'Mã số thuế (MST) *'}
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A]"
          />
          <input
            type="text"
            value={vatAddress}
            onChange={(e) => setVatAddress(e.target.value)}
            placeholder={isEn ? 'Registered Business Address' : 'Địa chỉ đăng ký kinh doanh'}
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A]"
          />
          <input
            type="email"
            value={vatEmail}
            onChange={(e) => setVatEmail(e.target.value)}
            placeholder={isEn ? 'Email for E-Invoice' : 'Email nhận hóa đơn điện tử'}
            className="h-10 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A]"
          />
        </div>
      )}
    </div>
  );

  const renderOrderSummaryContent = (idSuffix = '') => (
    <>
      <ul className="divide-y divide-[#E4E4E0] dark:divide-[#27272A]">
        {cart.map((item) => (
          <li key={item.id} className="flex gap-3 py-3">
            <div className="h-16 w-14 shrink-0 overflow-hidden rounded-md bg-[#ECECE8] dark:bg-[#18181B]">
              <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-[#141413] dark:text-[#FAFAFA]">{item.name}</p>
              <p className="text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
                {formatColorLabel(item.color, language)} · Size {item.size} · {isEn ? 'Qty' : 'SL'} {item.quantity}
              </p>
            </div>
            <span className="font-mono text-sm font-medium text-[#141413] tabular-nums dark:text-[#FAFAFA]">
              {formatPrice(item.price * item.quantity)}
            </span>
          </li>
        ))}
      </ul>

      {bestVoucherDiffers && bestVoucher.voucher && (
        <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-[#1D4ED8]/25 bg-[#EFF6FF] px-3 py-2.5 text-xs dark:border-blue-500/35 dark:bg-blue-950/30">
          <span className="flex items-center gap-1.5 font-medium text-[#141413] dark:text-[#FAFAFA]">
            <Award className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            <span>
              {isEn ? 'Best voucher:' : 'Mã tốt nhất:'}{' '}
              <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{bestVoucher.voucher.code}</strong> (-{formatPrice(bestVoucher.totalSavings)})
            </span>
          </span>
          <button
            type="button"
            onClick={() => applyBestVoucher()}
            className="shrink-0 rounded bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
          >
            {isEn ? 'Apply' : 'Áp dụng ngay'}
          </button>
        </div>
      )}

      {/* Direct Loyalty Points Redemption */}
      {user && maxRedeemablePoints > 0 && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 text-xs dark:border-emerald-500/35 dark:bg-emerald-950/30">
          <label className="flex cursor-pointer items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-semibold text-emerald-950 dark:text-emerald-300">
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
              {isEn
                ? `Redeem member points (${loyaltyStatus.points} pts)`
                : `Đổi điểm thành viên (${loyaltyStatus.points} điểm)`}
            </span>
            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
              {isEn ? 'Up to' : 'Tối đa'} -{formatPrice(maxRedeemablePoints * 1000)}
            </span>
          </label>
          {redeemPointsEnabled && (
            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={maxRedeemablePoints}
                aria-label={isEn ? 'Points to redeem' : 'Số điểm muốn đổi'}
                value={activePointsUsed}
                onChange={(e) =>
                  setPointsToRedeem(Math.max(1, Math.min(maxRedeemablePoints, Math.round(Number(e.target.value) || 0))))
                }
                className="h-8 w-24 rounded-lg border border-emerald-300 bg-white px-2.5 font-mono text-xs text-[#141413] dark:border-emerald-500/40 dark:bg-[#18181B] dark:text-[#FAFAFA]"
              />
              <span className="text-[11px] text-emerald-900 dark:text-emerald-300">
                {isEn ? (
                  <>
                    pts = <strong className="font-mono">-{formatPrice(pointsDiscount)}</strong> (1 pt = {formatPrice(1000)})
                  </>
                ) : (
                  <>
                    điểm = <strong className="font-mono">-{formatPrice(pointsDiscount)}</strong> (1 điểm = {formatPrice(1000)})
                  </>
                )}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Gift Card Code Input */}
      <div className="mt-4 border-t border-[#E4E4E0] pt-4 dark:border-[#27272A]">
        <label htmlFor={`chk-giftcard${idSuffix}`} className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
          <Ticket className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
          {isEn ? 'Apply E-Gift Card' : 'Áp dụng Thẻ quà tặng (E-Gift Card)'}
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id={`chk-giftcard${idSuffix}`}
            type="text"
            value={giftCardInput}
            onChange={(e) => setGiftCardInput(e.target.value.toUpperCase())}
            placeholder="SOIGIFT-..."
            className="h-9 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs uppercase text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A]"
          />
          <button
            type="button"
            disabled={checkingGiftCard}
            onClick={() => void handleCheckGiftCard()}
            className="h-9 rounded-lg border border-[#141413] bg-white px-3 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white dark:border-[#FAFAFA] dark:bg-transparent dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
          >
            {checkingGiftCard ? '...' : isEn ? 'Apply' : 'Áp dụng'}
          </button>
        </div>
        {giftCardMsg && (
          <p className={`mt-1 text-[11px] ${appliedGiftCard ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {giftCardMsg}
          </p>
        )}
      </div>

      <dl className="mt-4 space-y-2 border-t border-[#E4E4E0] pt-4 text-sm dark:border-[#27272A]">
        <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
          <dt>{isEn ? 'Subtotal' : 'Tạm tính'}</dt>
          <dd className="font-mono tabular-nums dark:text-[#FAFAFA]">{checkoutBreakdown.formattedSubtotal}</dd>
        </div>
        {totals.comboDiscount > 0 && (
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
            <dt>{localizeComboLabel(totals.comboLabel, language)}</dt>
            <dd className="font-mono tabular-nums">-{discountLineFormatted('combo', totals.comboDiscount)}</dd>
          </div>
        )}
        {totals.wholesaleDiscount > 0 && (
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
            <dt>{localizeComboLabel(totals.comboLabel, language)}</dt>
            <dd className="font-mono tabular-nums">-{discountLineFormatted('wholesale', totals.wholesaleDiscount)}</dd>
          </div>
        )}
        {totals.memberDiscount > 0 && (
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
            <dt>
              {isEn
                ? `${localizeLoyaltyTier(loyaltyStatus.tier, language)} Member (-${tierBenefits.discountPct}%)`
                : `${totals.memberTierLabel || `Ưu đãi hạng ${loyaltyStatus.tier}`} (-${tierBenefits.discountPct}%)`}
            </dt>
            <dd className="font-mono tabular-nums">-{discountLineFormatted('member', totals.memberDiscount)}</dd>
          </div>
        )}
        {totals.discount > 0 && (
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
            <dt>Voucher ({appliedVoucher?.code})</dt>
            <dd className="font-mono tabular-nums">-{discountLineFormatted('voucher', totals.discount)}</dd>
          </div>
        )}
        {pointsDiscount > 0 && (
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
            <dt>
              {isEn
                ? `Loyalty Points (${activePointsUsed} pts)`
                : `Đổi điểm thành viên (${activePointsUsed} điểm)`}
            </dt>
            <dd className="font-mono tabular-nums">-{discountLineFormatted('points', pointsDiscount)}</dd>
          </div>
        )}
        {giftCardDiscount > 0 && appliedGiftCard && (
          <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
            <dt>
              {isEn ? 'Gift Card' : 'Thẻ quà tặng'} ({appliedGiftCard.code})
            </dt>
            <dd className="font-mono tabular-nums">-{discountLineFormatted('giftCard', giftCardDiscount)}</dd>
          </div>
        )}
        {totals.giftFee > 0 && (
          <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
            <dt>{isEn ? 'Gift Box & Card' : 'Gói hộp quà & Thiệp'}</dt>
            <dd className="font-mono tabular-nums dark:text-[#FAFAFA]">{checkoutBreakdown.formattedGiftFee}</dd>
          </div>
        )}
        <div className="flex justify-between text-[#5C5C58] dark:text-[#A1A1AA]">
          <dt>
            {isEn ? 'Shipping' : 'Phí giao hàng'}
            {deliveryMode === 'pickup'
              ? isEn
                ? ' (Store Pickup)'
                : ' (Nhận tại shop)'
              : shopInfo.enableCarrierShipping
                ? ` (${formatCarrierLabel(shippingCarrier, language)})`
                : ''}
          </dt>
          <dd className="font-mono tabular-nums dark:text-[#FAFAFA]">
            {totals.shippingFee === 0 ? (isEn ? 'Free' : 'Miễn phí') : checkoutBreakdown.formattedShippingFee}
          </dd>
        </div>
        <div className="flex justify-between border-t border-[#E4E4E0] pt-3 text-base font-bold text-[#141413] dark:border-[#27272A] dark:text-[#FAFAFA]">
          <dt>{isEn ? 'Total' : 'Tổng thanh toán'}</dt>
          <dd className="font-mono tabular-nums">{checkoutBreakdown.formattedTotal}</dd>
        </div>
      </dl>
      {currency === 'USD' && (
        <p className="mt-2.5 rounded-lg border border-black/8 bg-[#FAFAF8] px-3 py-2 text-[11px] leading-relaxed text-[#5C5C58] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
          {isEn
            ? `Estimated USD equivalent at 1 USD ≈ ${exchangeRate.toLocaleString('en-US')} VND. Final settlement uses the configured store currency (${formatVND(finalPayableTotal, 'en')}) via VietQR or COD.`
            : `Giá USD quy đổi tham khảo (1 USD ≈ ${exchangeRate.toLocaleString('vi-VN')}₫). Thanh toán thực tế được ghi nhận theo đơn vị tiền tệ cửa hàng (${formatVND(finalPayableTotal, 'vi')}) qua VietQR hoặc COD.`}
        </p>
      )}
    </>
  );

  const renderCodRiskBanner = () =>
    codRiskWarning && paymentMethod === 'cod' && !codRiskConfirmed ? (
      <div
        role="alert"
        className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-200"
      >
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-amber-950 dark:text-amber-300">
              {isEn
                ? `Confirm COD Order (${codRiskWarning.level === 'high' ? 'Duplicate / cancellation alert' : 'Confirmation needed'})`
                : `Xác nhận đặt đơn COD (${codRiskWarning.level === 'high' ? 'Cảnh báo trùng đơn / tỷ lệ hủy' : 'Cần xác nhận'})`}
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-900 dark:text-amber-200">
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
                    notify(
                      err instanceof Error
                        ? err.message
                        : isEn
                          ? 'Unable to place COD order.'
                          : 'Không thể đặt đơn COD.',
                      'error',
                    );
                  } finally {
                    setSubmitting(false);
                  }
                }}
                className="h-9 rounded-lg bg-amber-700 px-3 text-[11px] font-semibold text-white hover:bg-amber-800"
              >
                {isEn ? 'Confirm COD Order' : 'Xác nhận vẫn đặt COD'}
              </button>
              {shopInfo.enableVietQR && (
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('vietqr');
                    setCodRiskWarning(null);
                  }}
                  className="h-9 rounded-lg border border-amber-700 bg-white px-3 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-[#18181B] dark:text-amber-300 dark:hover:bg-amber-950/50"
                >
                  {isEn ? 'Switch to VietQR' : 'Chuyển sang VietQR'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-6 pb-40 sm:px-6 md:py-10 md:pb-24 lg:px-10 xl:px-12 2xl:px-16">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#5C5C58] hover:text-[#141413] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {isEn ? 'Back to Store' : 'Quay lại cửa hàng'}
      </button>

      <h1 className="font-display text-2xl font-bold text-[#141413] dark:text-[#FAFAFA] sm:text-3xl">
        {isEn ? 'Checkout' : 'Thanh toán đơn hàng'}
      </h1>

      {!user && (
        <div className="mt-5 flex flex-col justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/35 dark:bg-emerald-950/30 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold text-[#141413] dark:text-[#FAFAFA]">
              {isEn
                ? 'Express Guest Checkout — Track your order anytime by phone number'
                : 'Đặt hàng nhanh không cần đăng nhập — Theo dõi đơn qua Số điện thoại bất kỳ lúc nào'}
            </p>
            <p className="mt-0.5 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
              {isEn
                ? 'Fill in your shipping details below to place an order right away, or sign in with Google to earn loyalty points.'
                : 'Bạn có thể điền địa chỉ và đặt đơn ngay bên dưới, hoặc đăng nhập Google nếu muốn tích điểm thành viên.'}
            </p>
          </div>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="h-10 rounded-lg border border-[#141413] bg-white px-4 text-xs font-semibold text-[#141413] whitespace-nowrap shrink-0 hover:bg-[#141413] hover:text-white dark:border-[#FAFAFA] dark:bg-transparent dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
          >
            {isEn ? 'Sign in with Google (Optional)' : 'Đăng nhập Google (tùy chọn)'}
          </button>
        </div>
      )}

      {pendingSession ? (
        <div className="mt-8 grid grid-cols-1 gap-8 md:grid-cols-2">
          <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 text-center dark:border-[#27272A] dark:bg-[#111113]">
            <h2 className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
              {paymentMethod === 'vietqr' || paymentMethod === 'bank2'
                ? isEn
                  ? 'Scan VietQR Code to Pay'
                  : 'Quét mã VietQR để thanh toán'
                : isEn
                  ? 'Confirm Online Card Payment'
                  : 'Xác nhận thanh toán thẻ Online'}
            </h2>
            <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
              {isEn ? 'Transaction ID:' : 'Mã giao dịch:'}{' '}
              <span className="font-mono font-semibold text-[#141413] dark:text-[#FAFAFA]">{pendingSession.session.paymentRef}</span>
            </p>
            <div className="mt-5 flex justify-center">
              {pendingSession.session.vietQrImageUrl && !liveQrFailed ? (
                <img
                  src={pendingSession.session.vietQrImageUrl}
                  alt={isEn ? 'VietQR payment code' : 'Mã QR chuyển khoản VietQR'}
                  onError={() => setLiveQrFailed(true)}
                  className="h-56 w-56 rounded-lg border border-[#E4E4E0] bg-white object-contain p-2 dark:border-[#27272A]"
                />
              ) : (
                <div className="rounded-lg bg-white p-2">
                  <PaymentQR value={pendingSession.session.qrPayload} size={196} />
                </div>
              )}
            </div>
            <p className="mt-4 font-mono text-2xl font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
              {formatPrice(pendingSession.session.total)}
            </p>
            {isAutoReconcileProvider && (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span>
                  {isEn
                    ? `Waiting for automatic confirmation from ${pendingSession.session.provider?.toUpperCase()}...`
                    : `Đang tự động chờ tiền về từ ${pendingSession.session.provider?.toUpperCase()}...`}
                </span>
              </div>
            )}
            {pendingSession.session.checkoutUrl && /^https?:\/\//i.test(pendingSession.session.checkoutUrl) && (
              <a
                href={pendingSession.session.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
              >
                {isEn ? 'Open PayOS Payment Page' : 'Mở trang thanh toán PayOS'}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-[#E4E4E0] bg-white p-6 dark:border-[#27272A] dark:bg-[#111113]">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {isEn ? 'Bank Transfer Details' : 'Thông tin chuyển khoản'}
                </h3>
                {isAutoReconcileProvider && (
                  <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {pendingSession.session.provider?.toUpperCase()} {isEn ? 'Auto' : 'Tự động'}
                  </span>
                )}
              </div>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-4 border-b border-[#E4E4E0] pb-2.5 dark:border-[#27272A]">
                  <dt className="text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Bank' : 'Ngân hàng'}</dt>
                  <dd className="font-medium text-[#141413] dark:text-[#FAFAFA]">{pendingSession.session.bankInfo.bankName}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#E4E4E0] pb-2.5 dark:border-[#27272A]">
                  <dt className="text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Account Number' : 'Số tài khoản'}</dt>
                  <dd className="font-mono font-semibold text-[#141413] dark:text-[#FAFAFA]">{pendingSession.session.bankInfo.accountNumber}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-[#E4E4E0] pb-2.5 dark:border-[#27272A]">
                  <dt className="text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Account Holder' : 'Chủ tài khoản'}</dt>
                  <dd className="font-medium text-[#141413] dark:text-[#FAFAFA]">{pendingSession.session.bankInfo.accountName}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Transfer Note' : 'Nội dung CK'}</dt>
                  <dd className="font-mono font-semibold text-[#1D4ED8] dark:text-blue-400">{pendingSession.session.bankInfo.transferContent}</dd>
                </div>
              </dl>
              <p className="mt-4 text-xs leading-relaxed text-[#5C5C58] dark:text-[#A1A1AA]">
                {isEn
                  ? 'This payment session is securely verified by our server. After completing your transfer, click confirm below to create your order.'
                  : pendingSession.session.paymentNote ||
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
                className="h-12 flex-1 rounded-lg border border-[#E4E4E0] text-sm font-semibold text-[#141413] hover:bg-[#F7F7F5] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:bg-[#27272A]"
              >
                {isEn ? 'Back' : 'Quay lại'}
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
                  ? isEn
                    ? 'Verifying...'
                    : 'Đang kiểm tra...'
                  : isAutoReconcileProvider
                    ? isEn
                      ? 'Check Payment Now'
                      : 'Kiểm tra giao dịch ngay'
                    : isEn
                      ? 'I Have Paid'
                      : 'Tôi đã thanh toán'}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-5 md:mt-8 md:gap-8 lg:grid-cols-12" noValidate>
          <div className="space-y-4 md:space-y-6 lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-[#27272A] dark:bg-[#111113] md:hidden">
              <button
                type="button"
                aria-expanded={mobileInlineSummaryOpen}
                aria-controls="mobile-inline-order-summary"
                onClick={() => setMobileInlineSummaryOpen((open) => !open)}
                className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-[#18181B]"
              >
                <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-neutral-900 dark:text-[#FAFAFA]">
                  <span className="truncate">
                    {isEn
                      ? `Order Summary (${totalCartQty} ${totalCartQty === 1 ? 'item' : 'items'})`
                      : `Tóm tắt đơn (${totalCartQty} món)`}
                  </span>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-zinc-600">·</span>
                  <span className="shrink-0 font-semibold text-neutral-900 tabular-nums dark:text-[#FAFAFA]">
                    {formatPrice(finalPayableTotal)}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-200 dark:text-[#A1A1AA] ${
                    mobileInlineSummaryOpen ? 'rotate-180 text-neutral-900 dark:text-[#FAFAFA]' : ''
                  }`}
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
              {mobileInlineSummaryOpen && (
                <div
                  id="mobile-inline-order-summary"
                  className="border-t border-neutral-200 bg-neutral-50/40 px-4 pb-4 pt-2 dark:border-[#27272A] dark:bg-[#09090B]/60"
                >
                  {renderOrderSummaryContent('-mob-inline')}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
              <h2 className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
                1. {t('checkout.shippingDetails')}
              </h2>
              {activePickupStores.length > 0 && (
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('delivery')}
                    className={`flex h-11 items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition-colors ${
                      deliveryMode === 'delivery'
                        ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8] dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7]'
                    }`}
                  >
                    <Truck className="h-4 w-4" aria-hidden="true" />
                    {isEn ? 'Home Delivery' : 'Giao hàng tận nơi'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('pickup')}
                    className={`flex h-11 items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition-colors ${
                      deliveryMode === 'pickup'
                        ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 text-[#1D4ED8] dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-300'
                        : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7]'
                    }`}
                  >
                    <Store className="h-4 w-4" aria-hidden="true" />
                    {isEn ? 'Store Pickup (Free)' : 'Nhận tại shop (0₫)'}
                  </button>
                </div>
              )}
              {deliveryMode === 'pickup' && activePickupStores.length > 0 && (
                <div className="mt-4 space-y-2 rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-3.5 dark:border-blue-500/30 dark:bg-blue-950/25">
                  <p className="text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                    {isEn ? 'Select pickup location (Click & Collect)' : 'Chọn cửa hàng nhận áo (Click & Collect)'}
                  </p>
                  {activePickupStores.map((st) => {
                    const active = (selectedPickupStore?.id || '') === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setPickupStoreId(st.id)}
                        className={`block w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                          active
                            ? 'border-[#1D4ED8] bg-white dark:border-blue-400 dark:bg-[#18181B]'
                            : 'border-[#E4E4E0] bg-white/70 hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-500'
                        }`}
                      >
                        <p className="font-bold text-[#141413] dark:text-[#FAFAFA]">{st.name}</p>
                        <p className="mt-0.5 text-[#5C5C58] dark:text-[#A1A1AA]">{st.address}</p>
                        <p className="mt-0.5 text-[11px] text-[#1D4ED8] dark:text-blue-400">{st.hours}{st.phone ? ` · ${st.phone}` : ''}</p>
                      </button>
                    );
                  })}
                </div>
              )}
              {savedAddresses.length > 0 && (
                <div className="mt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5C5C58] dark:text-[#A1A1AA]">
                    {isEn ? 'Saved Addresses' : 'Chọn nhanh địa chỉ đã lưu'}
                  </p>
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
                        className="rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 py-1.5 text-left text-xs hover:border-[#1D4ED8] dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-blue-400"
                      >
                        <span className="font-semibold text-[#141413] dark:text-[#FAFAFA]">{addr.label}</span>
                        <span className="ml-1.5 text-[#5C5C58] dark:text-[#A1A1AA]">{addr.phone}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="chk-name" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                    {t('checkout.fullName')} *
                  </label>
                  <input
                    id="chk-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={language === 'vi' ? 'Nguyễn Hoàng Anh' : 'Alex Nguyen'}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
                  />
                  {errors.customerName && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.customerName}</p>}
                </div>
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label htmlFor="chk-phone" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                      {t('checkout.phone')} *
                    </label>
                    <input
                      id="chk-phone"
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="0912345678"
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B] sm:px-3.5"
                    />
                    {errors.customerPhone && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.customerPhone}</p>}
                  </div>
                  <div>
                    <label htmlFor="chk-email" className="block truncate text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                      {t('checkout.email')}
                    </label>
                    <input
                      id="chk-email"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="email@domain.com"
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B] sm:px-3.5"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:gap-4">
                  <div>
                    <label htmlFor="chk-province" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                      {isEn ? 'City / Province' : 'Tỉnh / Thành phố'}
                    </label>
                    <select
                      id="chk-province"
                      value={shippingProvince}
                      onChange={(e) => setShippingProvince(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:focus:border-blue-500 dark:focus:bg-[#18181B] sm:px-3"
                    >
                      {VIETNAM_PROVINCES.map((prov) => (
                        <option key={prov.code} value={prov.name}>
                          {isEn ? prov.nameEn : prov.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="chk-district" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                      {isEn ? 'District' : 'Quận / Huyện'}
                    </label>
                    <input
                      id="chk-district"
                      type="text"
                      value={shippingDistrict}
                      onChange={(e) => setShippingDistrict(e.target.value)}
                      placeholder={isEn ? 'District 1, Cau Giay...' : 'Quận 1, Cầu Giấy...'}
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B] sm:px-3.5"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="chk-address" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                    {t('checkout.address')} *
                  </label>
                  <input
                    id="chk-address"
                    type="text"
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder={isEn ? 'House number, street name, ward...' : 'Số nhà, tên đường, phường/xã...'}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
                  />
                  {errors.shippingAddress && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.shippingAddress}</p>}
                </div>
                <div className="hidden space-y-4 md:block">
                  <div>
                    <label htmlFor="chk-note" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                      {isEn ? 'Delivery Note' : 'Ghi chú giao hàng'}
                    </label>
                    <textarea
                      id="chk-note"
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={isEn ? 'Office hours, please call before delivery...' : 'Giờ hành chính, gọi trước khi giao...'}
                      className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
                    />
                  </div>
                  <div>
                    <label htmlFor="chk-ref" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                      {isEn ? 'Referral / Creator Code (Optional)' : 'Mã giới thiệu / KOL · CTV (không bắt buộc)'}
                    </label>
                    <input
                      id="chk-ref"
                      type="text"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      placeholder={isEn ? 'e.g. SOI-CREATOR-01 or SOI-REF-AB12CD' : 'VD: SOI-CREATOR-01 hoặc SOI-REF-AB12CD'}
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3.5 font-mono text-xs uppercase text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile 1-Row Popup Trigger for Gift Wrap, VAT & Notes (md:hidden) */}
            <button
              type="button"
              onClick={() => setMobileExtrasOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E4E4E0] bg-white px-4 py-3.5 text-left dark:border-[#27272A] dark:bg-[#111113] md:hidden"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Gift className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                    {isEn ? 'Notes, Gift Box & VAT Invoice' : 'Ghi chú, Hộp quà & VAT'}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
                    {giftWrap || needVat || note.trim() || referralCode.trim()
                      ? [
                          giftWrap ? (isEn ? `Gift Box (+${formatPrice(GIFT_WRAP_FEE)})` : `Gói quà (+${formatPrice(GIFT_WRAP_FEE)})`) : '',
                          needVat ? 'VAT' : '',
                          note.trim() ? (isEn ? 'Has note' : 'Có ghi chú') : '',
                          referralCode.trim() ? referralCode.trim() : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')
                      : isEn
                        ? 'Optional delivery notes, gift card, referral code, VAT'
                        : 'Tùy chọn ghi chú giao hàng, thiệp quà, mã GT, VAT'}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">{isEn ? 'Edit' : 'Thiết lập'}</span>
            </button>

            {/* Desktop Inline Gift Wrap & VAT Cards */}
            <div className="hidden space-y-6 md:block">
              {renderGiftWrapCard('')}
              {renderVatCard()}
            </div>

            {deliveryMode === 'delivery' && shopInfo.enableCarrierShipping && (
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
                    2. {isEn ? 'Shipping Carrier' : 'Đơn vị vận chuyển'} ({getProvinceDisplayName(shippingProvince, language)})
                  </h2>
                  <span className="inline-flex items-center gap-1 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
                    <MapPin className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                    {isEn ? 'Zone-based rates' : 'Tính phí theo khu vực'}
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
                      freeShipThreshold: effectiveFreeShipThreshold,
                      voucher: appliedVoucher,
                      lang: language,
                    });
                    const active = shippingCarrier === cKey;
                    return (
                      <button
                        key={cKey}
                        type="button"
                        onClick={() => setShippingCarrier(cKey)}
                        className={`flex items-start justify-between gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 dark:border-blue-400 dark:bg-blue-950/35'
                            : 'border-[#E4E4E0] bg-white hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:hover:border-zinc-500'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <PackageCheck className={`h-4 w-4 shrink-0 ${active ? 'text-[#1D4ED8] dark:text-blue-400' : 'text-[#5C5C58] dark:text-[#A1A1AA]'}`} />
                            <span className="truncate text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                              {isEn ? carrierMeta.nameEn : carrierMeta.name}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
                            {isEn ? 'Est.:' : 'Dự kiến:'} {quote.etaText}
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-[#141413] tabular-nums shrink-0 dark:text-[#FAFAFA]">
                          {quote.shippingFee === 0 ? (isEn ? 'Free' : 'Miễn phí') : formatPrice(quote.shippingFee)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 dark:border-[#27272A] dark:bg-[#111113] sm:p-6">
              <h2 className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
                {shopInfo.enableCarrierShipping ? `3. ${t('checkout.paymentMethod')}` : `2. ${t('checkout.paymentMethod')}`}
              </h2>
              <div className="mt-4 space-y-2.5" role="radiogroup" aria-label={t('checkout.paymentMethod')}>
                {showStripeUsdOption && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={useStripeUsd}
                    data-testid="stripe-usd-option"
                    onClick={() => {
                      setUseStripeUsd(true);
                      setPaymentMethod('card');
                      setLiveQrFailed(false);
                    }}
                    className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                      useStripeUsd
                        ? 'border-neutral-900 bg-neutral-50/60 dark:border-[#FAFAFA] dark:bg-[#18181B]'
                        : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-600'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        useStripeUsd
                          ? 'border-neutral-900 bg-neutral-900 dark:border-[#FAFAFA] dark:bg-[#FAFAFA]'
                          : 'border-neutral-300 bg-white dark:border-zinc-600 dark:bg-[#18181B]'
                      }`}
                    >
                      {useStripeUsd && <span className="h-1.5 w-1.5 rounded-full bg-white dark:bg-[#09090B]" />}
                    </span>
                    <CreditCard
                      className={`mt-0.5 h-4 w-4 shrink-0 ${useStripeUsd ? 'text-neutral-900 dark:text-[#FAFAFA]' : 'text-neutral-500 dark:text-[#A1A1AA]'}`}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-neutral-900 dark:text-[#FAFAFA]">
                        Pay with Card (Stripe USD)
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-neutral-500 dark:text-[#A1A1AA]">
                        {isEn
                          ? 'Visa, Mastercard, Apple Pay & Google Pay in USD via Stripe Checkout.'
                          : 'Visa, Mastercard, Apple Pay & Google Pay bằng USD qua cổng Stripe Checkout.'}
                      </span>
                    </div>
                  </button>
                )}
                {availableMethods.map((opt) => {
                  const Icon = opt.icon;
                  const active = !useStripeUsd && paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setUseStripeUsd(false);
                        setPaymentMethod(opt.id);
                        setLiveQrFailed(false);
                      }}
                      className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors ${
                        active
                          ? 'border-neutral-900 bg-neutral-50/60 dark:border-[#FAFAFA] dark:bg-[#18181B]'
                          : 'border-neutral-200 bg-white hover:border-neutral-400 dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-600'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                          active
                            ? 'border-neutral-900 bg-neutral-900 dark:border-[#FAFAFA] dark:bg-[#FAFAFA]'
                            : 'border-neutral-300 bg-white dark:border-zinc-600 dark:bg-[#18181B]'
                        }`}
                      >
                        {active && <span className="h-1.5 w-1.5 rounded-full bg-white dark:bg-[#09090B]" />}
                      </span>
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-neutral-900 dark:text-[#FAFAFA]' : 'text-neutral-500 dark:text-[#A1A1AA]'}`}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-neutral-900 dark:text-[#FAFAFA]">{opt.title}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-neutral-500 dark:text-[#A1A1AA]">{opt.desc}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
              {requiresCodDeposit && (
                <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50/90 p-4 text-xs text-amber-950 dark:border-amber-500/35 dark:bg-amber-950/35 dark:text-amber-200">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="font-bold">
                        {isEn
                          ? `COD orders from ${formatPrice(codDepositThreshold)} require a ${codDepositPct}% deposit (${formatPrice(codDepositAmount)})`
                          : `Đơn COD từ ${formatPrice(codDepositThreshold)} cần cọc trước ${codDepositPct}% (${formatPrice(codDepositAmount)})`}
                      </p>
                      <p className="leading-relaxed text-amber-900 dark:text-amber-200/90">
                        {isEn ? (
                          <>
                            High-value order verification policy by {shopInfo.brandName || 'SỢI STORE'}. After placing your order, please transfer{' '}
                            <strong className="font-mono">{formatPrice(codDepositAmount)}</strong> via VietQR ({shopInfo.bankName} · Acct{' '}
                            <strong className="font-mono">{shopInfo.accountNumber}</strong>) — pay the remaining{' '}
                            <strong className="font-mono">{formatPrice(finalPayableTotal - codDepositAmount)}</strong> upon delivery.
                          </>
                        ) : (
                          <>
                            Chính sách xác thực đơn giá trị cao của {shopInfo.brandName || 'SỢI STORE'}. Sau khi đặt đơn, bạn chỉ cần chuyển cọc{' '}
                            <strong className="font-mono">{formatPrice(codDepositAmount)}</strong> qua VietQR ({shopInfo.bankName} · STK{' '}
                            <strong className="font-mono">{shopInfo.accountNumber}</strong>) — phần còn lại{' '}
                            <strong className="font-mono">{formatPrice(finalPayableTotal - codDepositAmount)}</strong> thanh toán khi nhận hàng.
                          </>
                        )}
                      </p>
                      {shopInfo.enableVietQR && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('vietqr')}
                          className="mt-1 inline-flex h-8 items-center rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-semibold text-white hover:bg-[#1E40AF]"
                        >
                          {isEn
                            ? 'Pay Full Amount via VietQR Instead (Faster)'
                            : 'Chuyển sang thanh toán VietQR toàn bộ (Nhanh hơn)'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="md:hidden">
              {renderCodRiskBanner()}
            </div>
            <div className="fixed bottom-[calc(55px+max(env(safe-area-inset-bottom,0px),12px))] left-0 right-0 z-30 border-t border-black/10 bg-white/95 px-4 py-2.5 backdrop-blur-md dark:border-[#27272A] dark:bg-[#09090B]/95 md:hidden">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-neutral-500 dark:text-[#A1A1AA]">{t('cart.total')}</p>
                  <p className="font-semibold text-sm text-neutral-900 tabular-nums dark:text-[#FAFAFA]">
                    {formatPrice(finalPayableTotal)}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-neutral-900 px-6 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 disabled:opacity-50 whitespace-nowrap dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  {submitting
                    ? t('checkout.processing')
                    : t('checkout.placeOrder')}
                </button>
              </div>
            </div>
          </div>

          <aside className="hidden md:block lg:col-span-5">
            <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 dark:border-[#27272A] dark:bg-[#111113] lg:sticky lg:top-24">
              <h2 className="mb-4 font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">{t('checkout.orderSummary')}</h2>
              {renderOrderSummaryContent('')}
              {renderCodRiskBanner()}

              <button
                type="submit"
                disabled={submitting}
                className="mt-6 h-12 w-full rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-50"
              >
                {submitting
                  ? t('checkout.processing')
                  : `${t('checkout.placeOrder')} · ${checkoutBreakdown.formattedTotal}`}
              </button>
            </div>
          </aside>
        </form>
      )}

      <MobileSheet
        open={mobileExtrasOpen}
        onClose={() => setMobileExtrasOpen(false)}
        title={isEn ? 'Notes, Gift Box & VAT Invoice' : 'Ghi chú, Hộp quà & Hóa đơn VAT'}
        subtitle={isEn ? 'Optional delivery notes, gift wrapping & invoice' : 'Tùy chọn ghi chú giao hàng, quà tặng và hóa đơn'}
        footer={(
          <button
            type="button"
            onClick={() => setMobileExtrasOpen(false)}
            className="h-11 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white dark:bg-[#FAFAFA] dark:text-[#09090B]"
          >
            {isEn ? 'Done' : 'Xong'}
          </button>
        )}
      >
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border border-[#E4E4E0] bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
            <div>
              <label htmlFor="chk-note-mob" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                {isEn ? 'Delivery Note' : 'Ghi chú giao hàng'}
              </label>
              <textarea
                id="chk-note-mob"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isEn ? 'Office hours, please call before delivery...' : 'Giờ hành chính, gọi trước khi giao...'}
                className="mt-1.5 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
              />
            </div>
            <div>
              <label htmlFor="chk-ref-mob" className="block text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                {isEn ? 'Referral Code (Optional)' : 'Mã giới thiệu bạn bè (không bắt buộc)'}
              </label>
              <input
                id="chk-ref-mob"
                type="text"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                placeholder={isEn ? 'e.g. SOI-REF-AB12CD' : 'VD: SOI-REF-AB12CD'}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs uppercase text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-500 dark:focus:bg-[#18181B]"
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
