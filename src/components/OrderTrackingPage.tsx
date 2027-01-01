import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { useBranding } from '../contexts/BrandingContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useDemoMode } from '../contexts/DemoContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatColorLabel, formatPaymentMethodLabel } from '../utils/commerce';
import {
  DEMO_SAMPLE_TRACKING_CODE,
  DEMO_SAMPLE_TRACKING_CONTACT,
  buildDemoTrackingResult,
} from '../utils/demoData';
import {
  TRACKING_TIMELINE_STEPS,
  formatTrackingStepLabel,
  getTrackingStepIndex,
  normalizeContactForTracking,
  type VerifiedOrderTrackingResponse,
} from '../utils/orderTracking';
import { formatCarrierLabel, getCarrierTrackingUrl } from '../utils/shipping';
import { BrandLogo } from './BrandLogo';
import { CurrencyToggle } from './CurrencyToggle';
import { LanguageToggle } from './LanguageToggle';
import { StorefrontThemeToggle } from './PortalThemeToggle';
import { ProductImage } from './ProductImage';

interface OrderTrackingPageProps {
  onBackToStore: () => void;
}

export function OrderTrackingPage({ onBackToStore }: OrderTrackingPageProps) {
  const { branding } = useBranding();
  const { formatPrice, currency } = useCurrency();
  const { isDemoMode } = useDemoMode();
  const { language, tr } = useI18n();

  const [orderCode, setOrderCode] = useState('');
  const [contact, setContact] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<VerifiedOrderTrackingResponse | null>(null);
  const [copiedWaybill, setCopiedWaybill] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const exchangeDays = branding.exchangeDays || 7;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qCode = params.get('code') || params.get('orderCode') || '';
      const qContact = params.get('contact') || '';
      if (qCode) setOrderCode(qCode.toUpperCase());
      if (qContact) setContact(qContact);
    } catch {
      // Ignore query parse error
    }
  }, []);

  const runLookup = async (codeRaw: string, contactRaw: string) => {
    const cleanCode = codeRaw.trim().toUpperCase();
    const cleanContact = contactRaw.trim();

    if (!cleanCode || cleanCode.length < 4) {
      setErrorMsg(
        tr(
          'Vui lòng nhập mã đơn hàng hợp lệ (VD: SOI-ABC123).',
          'Please enter a valid order code (e.g. SOI-ABC123).',
        ),
      );
      setResult(null);
      return;
    }

    const parsedContact = normalizeContactForTracking(cleanContact);
    if (parsedContact.kind === 'invalid') {
      setErrorMsg(
        tr(
          'Vui lòng nhập số điện thoại hoặc email đã dùng khi đặt đơn.',
          'Please enter the phone number or email used when placing the order.',
        ),
      );
      setResult(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setErrorMsg('');
    setLoading(true);
    setCopiedWaybill(false);
    try {
      if (
        isDemoMode &&
        (cleanCode.startsWith('SOI-DEMO') ||
          parsedContact.normalized === DEMO_SAMPLE_TRACKING_CONTACT)
      ) {
        setResult(buildDemoTrackingResult(cleanCode));
        return;
      }

      const params = new URLSearchParams({
        orderCode: cleanCode,
        contact: cleanContact,
      });
      const resp = await fetch(`/api/orders/track?${params.toString()}`, {
        signal: controller.signal,
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        order?: VerifiedOrderTrackingResponse;
        error?: string;
        errorVi?: string;
      };

      if (controller.signal.aborted) return;

      if (!resp.ok || !json.ok || !json.order) {
        setResult(null);
        setErrorMsg(
          language === 'en'
            ? json.error || 'Order not found or verification details do not match.'
            : json.errorVi || 'Không tìm thấy đơn hàng hoặc thông tin xác minh chưa khớp.',
        );
        return;
      }

      setResult(json.order);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setResult(null);
      setErrorMsg(
        tr(
          'Không thể kết nối máy chủ tra cứu lúc này. Vui lòng thử lại.',
          'Unable to reach the tracking service right now. Please try again.',
        ),
      );
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runLookup(orderCode, contact);
  };

  const handleTryDemoOrder = () => {
    setOrderCode(DEMO_SAMPLE_TRACKING_CODE);
    setContact(DEMO_SAMPLE_TRACKING_CONTACT);
    setErrorMsg('');
    setResult(buildDemoTrackingResult(DEMO_SAMPLE_TRACKING_CODE));
  };

  const handleCopyWaybill = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedWaybill(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedWaybill(false);
      }, 2400);
    } catch {
      setCopiedWaybill(false);
    }
  };

  const activeStepIdx = result ? getTrackingStepIndex(result.trackingStep) : -1;
  const trackingUrl =
    result && result.waybillCode
      ? getCarrierTrackingUrl(result.shippingCarrier, result.waybillCode)
      : null;

  const formatTimestamp = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#141414] dark:bg-[#09090B] dark:text-[#FAFAFA]">
      <header className="sticky top-0 z-30 border-b border-black/10 bg-[#FAFAF8]/95 backdrop-blur-md print:hidden dark:border-[#27272A] dark:bg-[#09090B]/95">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#52525B] transition-colors hover:text-[#141414] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            <span className="hidden sm:inline">{tr('Về cửa hàng', 'Back to Store')}</span>
          </button>

          <button
            type="button"
            onClick={onBackToStore}
            aria-label={branding.brandName}
            className="inline-flex items-center"
          >
            <BrandLogo brandName={branding.brandName} size="default" />
          </button>

          <div className="flex items-center gap-1.5">
            <LanguageToggle compact />
            <CurrencyToggle compact />
            <StorefrontThemeToggle compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 dark:bg-[#09090B] dark:text-[#FAFAFA] sm:px-6 sm:py-14">
        <div className="text-center">
          <p className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
            {tr('Cập nhật hành trình thời gian thực', 'Verified Real-Time Fulfillment')}
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl [text-wrap:balance]">
            {tr('Tra cứu đơn hàng', 'Track Your Order')}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#52525B] dark:text-[#A1A1AA]">
            {tr(
              'Nhập mã đơn hàng cùng số điện thoại hoặc email đặt hàng để xem tiến độ xử lý, mã vận đơn và tóm tắt thanh toán bảo mật.',
              'Enter your order code along with your order phone number or email to view live fulfillment progress, carrier tracking, and a masked summary.',
            )}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="mt-8 rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-6 print:hidden dark:border-[#27272A] dark:bg-[#111113]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="track-order-code"
                className="block text-xs font-semibold text-[#141414] dark:text-zinc-200"
              >
                {tr('Mã đơn hàng', 'Order Code')}
              </label>
              <input
                id="track-order-code"
                type="text"
                value={orderCode}
                onChange={(e) => {
                  setOrderCode(e.target.value.toUpperCase());
                  setErrorMsg('');
                }}
                placeholder={tr('VD: SOI-ABC123', 'e.g. SOI-ABC123')}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] px-3.5 font-mono text-sm uppercase text-[#141414] focus:border-[#141414] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>

            <div>
              <label
                htmlFor="track-contact"
                className="block text-xs font-semibold text-[#141414] dark:text-zinc-200"
              >
                {tr('Số điện thoại hoặc Email', 'Phone Number or Email')}
              </label>
              <input
                id="track-contact"
                type="text"
                value={contact}
                onChange={(e) => {
                  setContact(e.target.value);
                  setErrorMsg('');
                }}
                placeholder={tr('VD: 0912345678 hoặc email@domain.com', 'e.g. 0912345678 or you@domain.com')}
                className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] px-3.5 text-sm text-[#141414] focus:border-[#141414] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
              />
            </div>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </p>
          )}

          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
              {tr(
                'Thông tin địa chỉ và liên hệ được ẩn bớt để bảo vệ quyền riêng tư.',
                'Address and contact details are masked for customer privacy.',
              )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {isDemoMode && (
                <button
                  type="button"
                  onClick={handleTryDemoOrder}
                  className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] px-4 text-xs font-semibold text-[#141414] hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
                >
                  {tr('Xem đơn mẫu Demo', 'Load Sample Demo Order')}
                </button>
              )}
              <button
                type="submit"
                disabled={loading}
                className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#141414] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#2A2927] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
              >
                <Search className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                {loading
                  ? tr('Đang kiểm tra...', 'Verifying...')
                  : tr('Tra cứu ngay', 'Track Order')}
              </button>
            </div>
          </div>
        </form>

        {result && (
          <div className="mt-8 space-y-6">
            <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-7 dark:border-[#27272A] dark:bg-[#111113]">
              <div className="flex flex-col gap-4 border-b border-[#E4E4E0] pb-5 sm:flex-row sm:items-start sm:justify-between dark:border-[#27272A]">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#52525B] dark:text-zinc-400">
                    <span>{tr('Mã đơn hàng', 'Order Code')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{formatTimestamp(result.createdAtIso)}</span>
                    {result.isDemo && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-amber-700 dark:text-amber-400">
                          {tr('Dữ liệu mô phỏng Demo', 'Simulated Demo Order')}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-1 font-mono text-2xl font-bold text-[#141414] dark:text-white">
                    {result.orderCode}
                  </h2>
                  <p className="mt-1 text-xs font-medium text-[#52525B] dark:text-zinc-300">
                    {tr('Trạng thái hiện tại:', 'Current Status:')}{' '}
                    <strong className={result.status === 'cancelled' ? 'text-red-600' : 'text-[#141414] dark:text-white'}>
                      {formatTrackingStepLabel(result.trackingStep, language)}
                    </strong>
                    {' · '}
                    <span>{tr('Cập nhật:', 'Updated:')} {formatTimestamp(result.updatedAtIso)}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141414] hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    <Printer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    {tr('In tóm tắt', 'Print Summary')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void runLookup(
                        orderCode || result.orderCode,
                        contact || (isDemoMode ? DEMO_SAMPLE_TRACKING_CONTACT : ''),
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141414] hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    {tr('Làm mới', 'Refresh')}
                  </button>
                </div>
              </div>

              {result.trackingStep === 'cancelled' ? (
                <div className="mt-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      {tr('Đơn hàng đã bị hủy', 'This order has been cancelled')}
                    </p>
                    <p className="mt-1 text-xs">
                      {result.trackingNote ||
                        tr(
                          'Nếu bạn cần hỗ trợ đặt lại hoặc kiểm tra hoàn tiền, vui lòng liên hệ hotline cửa hàng.',
                          'If you need assistance reordering or checking a refund, please reach out to our store hotline.',
                        )}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-7">
                  <ol className="grid grid-cols-1 gap-4 md:grid-cols-5 md:gap-2">
                    {TRACKING_TIMELINE_STEPS.map((step, idx) => {
                      const isDone = activeStepIdx > idx;
                      const isCurrent = activeStepIdx === idx;
                      const isReached = activeStepIdx >= idx;
                      return (
                        <li
                          key={step.key}
                          aria-current={isCurrent ? 'step' : undefined}
                          className="relative flex items-start gap-3 md:flex-col md:items-center md:text-center"
                        >
                          {idx < TRACKING_TIMELINE_STEPS.length - 1 && (
                            <span
                              aria-hidden="true"
                              className={`absolute left-[15px] top-8 hidden h-0.5 w-[calc(100%-2rem)] md:left-[calc(50%+1.1rem)] md:top-[15px] md:block ${
                                activeStepIdx > idx
                                  ? 'bg-[#141414] dark:bg-white'
                                  : 'bg-[#E4E4E0] dark:bg-zinc-700'
                              }`}
                            />
                          )}
                          <span
                            className={`relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums transition-colors ${
                              isDone
                                ? 'border-[#141414] bg-[#141414] text-white dark:border-white dark:bg-white dark:text-[#141414]'
                                : isCurrent
                                  ? 'border-[#141414] bg-white text-[#141414] ring-4 ring-[#141414]/10 dark:border-white dark:bg-zinc-900 dark:text-white dark:ring-white/15'
                                  : 'border-[#E4E4E0] bg-[#FAF8F4] text-[#71717A] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                            }`}
                          >
                            {isDone ? <Check className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" /> : idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-semibold ${
                                isReached ? 'text-[#141414] dark:text-white' : 'text-[#71717A] dark:text-zinc-500'
                              }`}
                            >
                              {language === 'en' ? step.labelEn : step.labelVi}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#52525B] dark:text-zinc-400">
                              {language === 'en' ? step.descEn : step.descVi}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              <div className="mt-7 grid grid-cols-1 gap-4 border-t border-[#E4E4E0] pt-5 md:grid-cols-2 dark:border-zinc-800">
                <div className="space-y-1.5 text-xs">
                  <p className="font-semibold text-[#141414] dark:text-white">
                    {tr('Thông tin giao nhận (đã che bảo mật)', 'Shipping Details (Masked)')}
                  </p>
                  <p className="text-[#52525B] dark:text-zinc-300">
                    {tr('Người nhận:', 'Recipient:')} {result.maskedName} · {result.maskedPhone}
                  </p>
                  <p className="text-[#52525B] dark:text-zinc-300">
                    {tr('Email:', 'Email:')} {result.maskedEmail}
                  </p>
                  <p className="text-[#52525B] dark:text-zinc-300">
                    {tr('Địa chỉ:', 'Address:')} {result.maskedAddress}
                  </p>
                </div>

                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-[#141414] dark:text-white">
                    {tr('Đơn vị vận chuyển & Mã vận đơn', 'Carrier & Tracking Code')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#141414] dark:text-zinc-200">
                      <Truck className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      {formatCarrierLabel(result.shippingCarrier, language)}
                    </span>
                    {result.waybillCode ? (
                      <>
                        <code className="rounded bg-[#FAF8F4] px-2 py-0.5 font-mono font-semibold text-[#141414] dark:bg-zinc-800 dark:text-white">
                          {result.waybillCode}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyWaybill(result.waybillCode)}
                          className="inline-flex items-center gap-1 font-medium text-[#141414] underline-offset-2 hover:underline dark:text-zinc-200"
                        >
                          {copiedWaybill ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              {tr('Đã sao chép', 'Copied')}
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              {tr('Sao chép mã', 'Copy code')}
                            </>
                          )}
                        </button>
                      </>
                    ) : (
                      <span className="text-[#71717A]">
                        {tr('Sẽ cập nhật khi xuất kho', 'Assigned upon dispatch')}
                      </span>
                    )}
                  </div>
                  {trackingUrl && (
                    <a
                      href={trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#141414] underline underline-offset-4 hover:opacity-75 dark:text-white"
                    >
                      {tr('Theo dõi trực tiếp trên trang hãng vận chuyển', 'Open carrier tracking page')}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                  {result.trackingNote && (
                    <p className="text-[#52525B] dark:text-zinc-400">
                      {tr('Ghi chú:', 'Note:')} {result.trackingNote}
                    </p>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 sm:p-7 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between border-b border-[#E4E4E0] pb-4 dark:border-zinc-800">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#141414] dark:text-white">
                  <Package className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  {tr('Tóm tắt đơn hàng', 'Order Summary')}
                </h3>
                <span className="text-xs text-[#52525B] dark:text-zinc-400">
                  {formatPaymentMethodLabel(result.paymentMethod, language)} ·{' '}
                  {result.paymentStatus === 'paid'
                    ? tr('Đã thanh toán', 'Paid')
                    : result.paymentStatus === 'refunded'
                      ? tr('Đã hoàn tiền', 'Refunded')
                      : tr('Chưa thanh toán', 'Unpaid')}
                </span>
              </div>

              <ul className="divide-y divide-[#ECEAE4] dark:divide-zinc-800">
                {result.items.map((item, idx) => (
                  <li key={`${item.productId}-${idx}`} className="flex items-center gap-4 py-3.5">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] dark:border-zinc-700 dark:bg-zinc-800">
                      <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[#141414] dark:text-white">
                        {item.name}
                      </p>
                      <p className="mt-0.5 text-xs text-[#52525B] dark:text-zinc-400">
                        {formatColorLabel(item.color, language)} · Size {item.size} · ×{item.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 font-mono text-sm font-semibold text-[#141414] tabular-nums dark:text-white">
                      {formatPrice(item.price * item.quantity)}
                    </p>
                  </li>
                ))}
              </ul>

              <div className="mt-4 space-y-2 border-t border-[#E4E4E0] pt-4 text-xs dark:border-zinc-800">
                <div className="flex justify-between text-[#52525B] dark:text-zinc-400">
                  <span>{tr('Tạm tính', 'Subtotal')}</span>
                  <span className="font-mono tabular-nums">{formatPrice(result.subtotal)}</span>
                </div>
                {result.comboDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>{tr('Giảm giá Pack / Combo', 'Pack / Combo Discount')}</span>
                    <span className="font-mono tabular-nums">-{formatPrice(result.comboDiscount)}</span>
                  </div>
                )}
                {result.wholesaleDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>{tr('Chiết khấu giá sỉ', 'Wholesale Discount')}</span>
                    <span className="font-mono tabular-nums">-{formatPrice(result.wholesaleDiscount)}</span>
                  </div>
                )}
                {result.memberDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>{tr('Ưu đãi thành viên', 'Member Discount')}</span>
                    <span className="font-mono tabular-nums">-{formatPrice(result.memberDiscount)}</span>
                  </div>
                )}
                {result.voucherDiscount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>
                      {tr('Mã giảm giá', 'Promo Code')}
                      {result.voucherCode ? ` (${result.voucherCode})` : ''}
                    </span>
                    <span className="font-mono tabular-nums">-{formatPrice(result.voucherDiscount)}</span>
                  </div>
                )}
                {result.giftFee > 0 && (
                  <div className="flex justify-between text-[#52525B] dark:text-zinc-400">
                    <span>{tr('Gói hộp quà & thiệp', 'Gift Wrap & Note')}</span>
                    <span className="font-mono tabular-nums">{formatPrice(result.giftFee)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#52525B] dark:text-zinc-400">
                  <span>{tr('Phí vận chuyển', 'Shipping Fee')}</span>
                  <span className="font-mono tabular-nums">
                    {result.shippingFee === 0 ? tr('Miễn phí', 'Free') : formatPrice(result.shippingFee)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E4E4E0] pt-3 text-base font-bold text-[#141414] dark:border-zinc-800 dark:text-white">
                  <span>{tr('Tổng cộng', 'Total')}</span>
                  <span className="font-mono tabular-nums">{formatPrice(result.total)}</span>
                </div>
                {currency === 'USD' && (
                  <p className="pt-1 text-[11px] text-[#71717A] dark:text-zinc-400">
                    {tr(
                      'Giá USD mang tính tham khảo theo tỷ giá cửa hàng; thanh toán thực tế qua VietQR hoặc COD bằng VND.',
                      'USD figures are converted for reference using the store exchange rate; settlement uses VND via VietQR or COD.',
                    )}
                  </p>
                )}
              </div>

              <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] p-3.5 text-xs text-[#3F3F46] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#141414] dark:text-white" strokeWidth={1.75} aria-hidden="true" />
                <p>
                  <strong className="font-semibold text-[#141414] dark:text-white">
                    {tr(
                      `Chính sách đổi size miễn phí ${exchangeDays} ngày`,
                      `${exchangeDays}-Day Free Size Exchange Policy`,
                    )}
                  </strong>
                  {' — '}
                  {tr(
                    `Hỗ trợ đổi size tận nơi trong vòng ${exchangeDays} ngày kể từ khi nhận hàng khi sản phẩm còn nguyên tem mác. Hotline: ${branding.hotline}.`,
                    `Free doorstep size exchanges within ${exchangeDays} days of delivery for unworn items with original tags. Hotline: ${branding.hotline}.`,
                  )}
                </p>
              </div>
            </section>
          </div>
        )}
      </main>

      {copiedWaybill && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-[65] -translate-x-1/2 rounded-lg border border-emerald-700/30 bg-[#141413] px-4 py-2.5 text-xs font-semibold text-white shadow-lg print:hidden"
        >
          {tr('Đã sao chép mã vận đơn vào bộ nhớ tạm.', 'Tracking code copied to clipboard.')}
        </div>
      )}
    </div>
  );
}
