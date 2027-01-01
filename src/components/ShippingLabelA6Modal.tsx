import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import QRCode from 'qrcode';
import type { Order } from '../types';
import { useBranding } from '../contexts/BrandingContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatVND } from '../utils/commerce';
import { BodyPortal } from './BodyPortal';

export interface ShippingLabelA6ModalProps {
  open: boolean;
  orders: Order[];
  onClose: () => void;
}

const CARRIER_LABELS: Record<string, string> = {
  ghn: 'GHN',
  ghtk: 'GHTK',
  vtp: 'VIETTEL POST',
  standard: 'GIAO HÀNG TIÊU CHUẨN',
};

function formatOrderDate(value: unknown, locale = 'vi-VN'): string {
  if (!value) return new Date().toLocaleDateString(locale);
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? new Date().toLocaleDateString(locale)
      : d.toLocaleDateString(locale);
  }
  if (typeof value === 'object' && value !== null) {
    const maybe = value as { toDate?: () => Date; toMillis?: () => number; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      return maybe.toDate().toLocaleDateString(locale);
    }
    if (typeof maybe.toMillis === 'function') {
      return new Date(maybe.toMillis()).toLocaleDateString(locale);
    }
    if (typeof maybe.seconds === 'number') {
      return new Date(maybe.seconds * 1000).toLocaleDateString(locale);
    }
  }
  return new Date().toLocaleDateString(locale);
}

function formatCodAmount(amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  return `${safe.toLocaleString('vi-VN')}đ`;
}

function renderTrackingBarcodeBars(code: string): Array<{ x: number; w: number }> {
  const clean = code.trim().toUpperCase();
  if (!clean) return [];
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 4;
  // Quiet start guard
  bars.push({ x: cursor, w: 2 });
  cursor += 4;
  bars.push({ x: cursor, w: 1 });
  cursor += 3;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean.charCodeAt(i);
    const pattern = [
      ((ch >> 0) & 1) + 1,
      ((ch >> 1) & 1) + 1,
      ((ch >> 2) & 1) + 1,
      ((ch >> 3) & 1) + 1,
    ];
    for (let j = 0; j < pattern.length; j += 1) {
      const width = pattern[j];
      if (j % 2 === 0) {
        bars.push({ x: cursor, w: width });
      }
      cursor += width + 1;
    }
  }
  bars.push({ x: cursor, w: 1 });
  cursor += 3;
  bars.push({ x: cursor, w: 2 });
  return bars;
}

export function ShippingLabelA6Modal({ open, orders, onClose }: ShippingLabelA6ModalProps) {
  const { branding } = useBranding();
  const { t, language } = useI18n();
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || orders.length === 0) return;
    let active = true;
    Promise.all(
      orders.map(async (order) => {
        const key = order.id || order.orderCode;
        const payload = (order.trackingCode || order.waybillCode || order.orderCode || '').trim();
        if (!payload) return [key, ''] as const;
        try {
          const url = await QRCode.toDataURL(payload, {
            width: 160,
            margin: 1,
            color: { dark: '#000000', light: '#FFFFFF' },
          });
          return [key, url] as const;
        } catch {
          return [key, ''] as const;
        }
      }),
    ).then((pairs) => {
      if (!active) return;
      const next: Record<string, string> = {};
      for (const [k, v] of pairs) {
        if (v) next[k] = v;
      }
      setQrMap(next);
    });
    return () => {
      active = false;
    };
  }, [open, orders]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || orders.length === 0) return null;

  const senderBrand = (branding.brandName || 'SỢI STORE').trim();
  const senderHotline = (branding.hotline || '0938 906 681').trim();
  const senderAddress = (branding.address || 'TP. Hồ Chí Minh').trim();
  const exchangeDays = Math.max(1, Math.round(branding.exchangeDays || 7));

  return (
    <BodyPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          language === 'vi'
            ? `In tem vận chuyển A6 (${orders.length} đơn)`
            : `Print A6 shipping labels (${orders.length})`
        }
        data-testid="shipping-label-a6-modal"
        onClick={onClose}
        className="shipping-label-a6-backdrop fixed inset-0 z-[75] flex items-center justify-center bg-black/65 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:p-5"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="shipping-label-a6-shell flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-display text-sm font-bold text-slate-900 sm:text-base dark:text-zinc-100">
                {language === 'vi'
                  ? 'Tem vận chuyển & Phiếu đóng gói A6 (105 × 148mm)'
                  : 'A6 Shipping Label & Packing Slip (105 × 148mm)'}
              </h3>
              <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums dark:text-zinc-400">
                {language === 'vi'
                  ? `${orders.length} tem in · Chế độ đơn sắc đen trắng tối ưu máy in nhiệt A6`
                  : `${orders.length} label${orders.length === 1 ? '' : 's'} · Monochrome thermal A6 layout`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-black dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                <Printer className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                {t('label.printNow')} ({orders.length})
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('common.close')}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="shipping-label-a6-stage min-h-0 flex-1 space-y-6 overflow-y-auto overflow-x-auto bg-slate-100 px-3 py-5 sm:px-6 dark:bg-zinc-950">
            {orders.map((order, idx) => {
              const items = order.items ?? [];
              const totalQty = items.reduce(
                (sum, item) => sum + Math.max(1, Math.floor(Number(item.quantity) || 1)),
                0,
              );
              const isPaid = order.paymentStatus === 'paid';
              const isCodUnpaid = !isPaid;
              const codAmount = isCodUnpaid ? Math.max(0, Math.round(order.total ?? 0)) : 0;
              const resolvedTrackingCode = (order.trackingCode || order.waybillCode || '').trim();
              const barcodeBars = resolvedTrackingCode
                ? renderTrackingBarcodeBars(resolvedTrackingCode)
                : [];
              const barcodeWidth =
                barcodeBars.length > 0
                  ? barcodeBars[barcodeBars.length - 1].x + barcodeBars[barcodeBars.length - 1].w + 4
                  : 180;
              const carrierKey = (order.carrier || order.shippingCarrier || 'standard').toLowerCase();
              const standardCarrierLabel =
                language === 'vi' ? 'GIAO HÀNG TIÊU CHUẨN' : 'STANDARD SHIPPING';
              const carrierText =
                carrierKey === 'standard'
                  ? standardCarrierLabel
                  : CARRIER_LABELS[carrierKey] ?? standardCarrierLabel;
              const qrSrc = qrMap[order.id || order.orderCode] ?? '';
              const isLast = idx === orders.length - 1;

              return (
                <article
                  key={order.id || `${order.orderCode}-${idx}`}
                  className={`shipping-label-a6-sheet mx-auto ${isLast ? '' : 'shipping-label-a6-break'}`}
                  aria-label={
                    language === 'vi'
                      ? `Tem A6 đơn hàng ${order.orderCode}`
                      : `A6 shipping label for order ${order.orderCode}`
                  }
                >
                  {/* Header: Sender Brand + Hotline + Bold Order Code */}
                  <header className="shipping-label-a6-header">
                    <div className="min-w-0 flex-1">
                      <div className="shipping-label-a6-brand">{senderBrand}</div>
                      <div className="shipping-label-a6-sender-meta tabular-nums">
                        Hotline: {senderHotline}
                      </div>
                      <div className="shipping-label-a6-sender-meta">{senderAddress}</div>
                      <div className="shipping-label-a6-carrier">{carrierText}</div>
                    </div>
                    <div className="shipping-label-a6-code-col">
                      <div className="shipping-label-a6-caption">{t('label.orderCode')}</div>
                      <div className="shipping-label-a6-order-code tabular-nums">
                        {order.orderCode}
                      </div>
                      {qrSrc ? (
                        <img
                          src={qrSrc}
                          alt={`QR ${resolvedTrackingCode || order.orderCode}`}
                          className="shipping-label-a6-qr"
                        />
                      ) : null}
                    </div>
                  </header>

                  {/* Recipient Block */}
                  <section className="shipping-label-a6-box">
                    <div className="shipping-label-a6-caption">{t('label.receiver')}</div>
                    <div className="shipping-label-a6-recipient-top">
                      <span className="shipping-label-a6-recipient-name">
                        {order.customerName || t('receipt.customer')}
                      </span>
                      <span className="shipping-label-a6-recipient-phone tabular-nums">
                        {order.customerPhone || '—'}
                      </span>
                    </div>
                    <div className="shipping-label-a6-address">
                      {order.shippingAddress || '—'}
                    </div>
                    {resolvedTrackingCode ? (
                      <div className="shipping-label-a6-waybill tabular-nums">
                        <div>
                          {t('label.waybill')}: <strong>{resolvedTrackingCode}</strong>
                        </div>
                        <svg
                          role="img"
                          aria-label={`Barcode ${resolvedTrackingCode}`}
                          viewBox={`0 0 ${barcodeWidth} 28`}
                          className="mt-1 h-7 w-full max-w-[220px]"
                          preserveAspectRatio="none"
                        >
                          {barcodeBars.map((bar, barIdx) => (
                            <rect
                              key={barIdx}
                              x={bar.x}
                              y={0}
                              width={bar.w}
                              height={28}
                              fill="#000000"
                            />
                          ))}
                        </svg>
                      </div>
                    ) : null}
                  </section>

                  {/* Payment Callout Box */}
                  <section
                    className={`shipping-label-a6-cod-box ${
                      isCodUnpaid ? 'shipping-label-a6-cod-unpaid' : 'shipping-label-a6-cod-paid'
                    }`}
                  >
                    {isCodUnpaid ? (
                      <div className="shipping-label-a6-cod-main tabular-nums">
                        {t('label.codCollect')}: {formatCodAmount(codAmount)}
                      </div>
                    ) : (
                      <div className="shipping-label-a6-cod-main tabular-nums">
                        {t('label.prepaid')} · 0đ
                      </div>
                    )}
                    <div className="shipping-label-a6-cod-sub tabular-nums">
                      {language === 'vi' ? 'Giá trị đơn:' : 'Order Value:'} {formatVND(order.total ?? 0)} ·{' '}
                      {isPaid
                        ? language === 'vi'
                          ? 'Không thu tiền khách'
                          : 'Do not collect'
                        : language === 'vi'
                          ? 'Thu đúng số tiền khi giao hàng'
                          : 'Collect exact amount upon delivery'}
                    </div>
                  </section>

                  {/* Packing Checklist Table */}
                  <section className="shipping-label-a6-items-wrap">
                    <div className="shipping-label-a6-items-head">
                      <span>{t('label.items')} ({totalQty})</span>
                      <span>{language === 'vi' ? 'ĐỐI CHIẾU MÀU / SIZE' : 'COLOR / SIZE'}</span>
                    </div>
                    <table className="shipping-label-a6-table">
                      <thead>
                        <tr>
                          <th className="w-[18px] text-center" aria-label="#">
                            #
                          </th>
                          <th className="text-left">{t('receipt.item')}</th>
                          <th className="text-center">{language === 'vi' ? 'Màu / Size' : 'Variant'}</th>
                          <th className="w-[34px] text-right">{t('receipt.qty')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-2 text-center">
                              —
                            </td>
                          </tr>
                        ) : (
                          items.map((item, itemIdx) => {
                            const variantText = [
                              item.color || '',
                              item.size ? `Size ${item.size}` : '',
                            ]
                              .filter(Boolean)
                              .join(' / ');
                            return (
                              <tr key={`${item.productId}-${item.size}-${itemIdx}`}>
                                <td className="text-center">
                                  <span className="shipping-label-a6-checkbox" aria-hidden="true" />
                                </td>
                                <td className="font-semibold leading-tight">{item.name}</td>
                                <td className="text-center font-bold whitespace-nowrap">
                                  {variantText || '—'}
                                </td>
                                <td className="text-right font-bold tabular-nums">
                                  x{Math.max(1, Math.floor(Number(item.quantity) || 1))}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </section>

                  {order.note ? (
                    <section className="shipping-label-a6-note">
                      <strong>{t('label.note')}: </strong>
                      <span>{order.note}</span>
                    </section>
                  ) : null}

                  <footer className="shipping-label-a6-footer">
                    <span>{t('label.unboxingNotice', { days: exchangeDays })}</span>
                    <span className="tabular-nums">
                      {formatOrderDate(order.createdAt, language === 'vi' ? 'vi-VN' : 'en-US')}
                    </span>
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
