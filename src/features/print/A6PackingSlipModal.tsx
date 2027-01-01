import React, { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import QRCode from 'qrcode';
import type { Order, ShopInfo } from '../../types';
import { useBranding } from '../../contexts/BrandingContext';
import { useI18n } from '../../contexts/LanguageContext';
import { formatVND } from '../../utils/commerce';
import { BodyPortal } from '../../components/BodyPortal';

interface A6PackingSlipModalProps {
  orders: Order[];
  shopInfo: ShopInfo;
  onClose: () => void;
}

const CARRIER_NAMES: Record<string, string> = {
  ghn: 'GIAO HÀNG NHANH (GHN)',
  ghtk: 'GIAO HÀNG TIẾT KIỆM (GHTK)',
  vtp: 'VIETTEL POST',
  standard: 'GIAO HÀNG TIÊU CHUẨN',
};

export const A6PackingSlipModal: React.FC<A6PackingSlipModalProps> = ({
  orders,
  shopInfo,
  onClose,
}) => {
  const { branding } = useBranding();
  const { tr, language } = useI18n();
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!orders || orders.length === 0) return;
    let cancelled = false;
    Promise.all(
      orders.map(async (order) => {
        const qrText = order.waybillCode || order.orderCode;
        const dataUrl = await QRCode.toDataURL(qrText, { width: 120, margin: 1 }).catch(() => '');
        return [order.id || order.orderCode, dataUrl] as const;
      }),
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [key, url] of pairs) next[key] = url;
      setQrMap(next);
    });
    return () => {
      cancelled = true;
    };
  }, [orders]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!orders || orders.length === 0) return null;

  const displayBrand = (branding.brandName || shopInfo.brandName || 'SỢI STORE').trim();
  const displayHotline = (branding.hotline || shopInfo.hotline || '0938 906 681').trim();
  const displayWebsite = (branding.website || 'soistore.id.vn').trim();
  const displayExchangeDays = Math.max(1, Math.round(branding.exchangeDays || shopInfo.returnDays || 7));
  const dateLocale = language === 'vi' ? 'vi-VN' : 'en-US';

  return (
    <BodyPortal>
      <div
        className="a6-packing-slip-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] print:static print:inset-auto print:block print:bg-white print:p-0"
        role="dialog"
        aria-modal="true"
        aria-label={tr('In phiếu đóng gói và tem giao hàng A6', 'Print A6 packing slip and shipping label')}
        data-testid="a6-packing-slip-modal"
        onClick={onClose}
      >
        <div
          className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-stone-100 shadow-2xl dark:bg-zinc-950 print:max-h-none print:max-w-none print:rounded-none print:bg-white print:shadow-none"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-3 border-b border-stone-200 bg-white px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900 print:hidden">
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-zinc-100">
                {tr(
                  'In phiếu đóng gói & Tem giao hàng khổ A6 (100×150mm)',
                  'A6 Packing Slip & Shipping Label (100×150mm)',
                )}
              </h3>
              <p className="text-xs text-stone-500 tabular-nums dark:text-zinc-400">
                {tr(
                  `Đang chuẩn bị ${orders.length} phiếu in · Tối ưu máy in nhiệt khổ A6 (100×150mm)`,
                  `Preparing ${orders.length} slip${orders.length === 1 ? '' : 's'} · Optimized for A6 thermal printers (100×150mm)`,
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-xs font-bold text-white hover:bg-stone-800 cursor-pointer dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                <Printer className="h-4 w-4" />
                {tr(`In ngay (${orders.length} phiếu A6)`, `Print Now (${orders.length} A6)`)}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
                aria-label={tr('Đóng', 'Close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto p-6 space-y-6 print:overflow-visible print:p-0 print:space-y-0">
            {orders.map((order, idx) => {
              const isPaid = order.paymentStatus === 'paid';
              const codAmount = isPaid ? 0 : Math.max(0, Math.round(order.total || 0));
              const totalQty = (order.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
              const carrierKey = (order.shippingCarrier || 'standard').toLowerCase();
              const carrierLabel =
                carrierKey === 'standard'
                  ? tr('GIAO HÀNG TIÊU CHUẨN', 'STANDARD SHIPPING')
                  : CARRIER_NAMES[carrierKey] || tr('GIAO HÀNG TIÊU CHUẨN', 'STANDARD SHIPPING');
              const qrSrc = qrMap[order.id || order.orderCode];

              return (
                <article
                  key={order.id || `${order.orderCode}-${idx}`}
                  className="a6-packing-slip mx-auto w-[100mm] min-h-[146mm] bg-white border border-stone-300 text-stone-950 p-[4mm] flex flex-col justify-between shadow-sm print:mx-0 print:w-[100mm] print:min-h-[148mm] print:border-none print:shadow-none"
                  style={{ pageBreakAfter: idx < orders.length - 1 ? 'always' : 'auto' }}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2 border-b-2 border-stone-950 pb-2">
                      <div>
                        <div className="text-[15px] font-black tracking-[0.18em] uppercase leading-none">
                          {displayBrand}
                        </div>
                        <div className="mt-1 text-[9px] font-semibold text-stone-600 tabular-nums">
                          {displayWebsite} · Hotline: {displayHotline}
                        </div>
                        <div className="mt-1 inline-block rounded bg-stone-950 px-1.5 py-0.5 text-[8.5px] font-bold tracking-wider text-white">
                          {carrierLabel}
                        </div>
                      </div>
                      {qrSrc ? (
                        <div className="shrink-0 rounded border border-stone-300 p-1 bg-white">
                          <img src={qrSrc} alt={`QR ${order.orderCode}`} className="h-[52px] w-[52px] block" />
                        </div>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 rounded border border-stone-900 px-2 py-1.5 bg-stone-50 text-[10px]">
                      <div>
                        <div className="text-[8px] uppercase text-stone-500 font-bold">
                          {tr('Mã đơn hàng', 'Order Code')}
                        </div>
                        <div className="font-mono text-[12px] font-black tracking-wide tabular-nums">{order.orderCode}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-[8px] uppercase text-stone-500 font-bold">
                          {tr('Mã vận đơn', 'Waybill')}
                        </div>
                        <div className="font-mono text-[11px] font-black tracking-wide tabular-nums">
                          {order.waybillCode || tr('CHƯA CẤP', 'PENDING')}
                        </div>
                      </div>
                    </div>

                    <div className="rounded border border-stone-300 p-2 text-[10px] leading-snug">
                      <div className="text-[8px] font-bold uppercase tracking-wider text-stone-500">
                        {tr('Người nhận hàng', 'Recipient')}
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-2">
                        <span className="text-[12px] font-extrabold text-stone-950">{order.customerName}</span>
                        <span className="font-mono text-[11px] font-bold text-stone-900 tabular-nums">{order.customerPhone}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-stone-800">{order.shippingAddress}</div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between text-[8.5px] font-bold uppercase tracking-wider text-stone-600 tabular-nums">
                        <span>{tr(`Bảng kiểm hàng (${totalQty} sản phẩm)`, `Packing Checklist (${totalQty} items)`)}</span>
                        <span>{tr('Kiểm đủ trước khi dán tem', 'Verify before sealing')}</span>
                      </div>
                      <table className="w-full border-collapse text-[9.5px]">
                        <thead>
                          <tr className="border-y border-stone-900 bg-stone-100 text-left">
                            <th className="py-1 px-1 font-bold">{tr('Sản phẩm', 'Item')}</th>
                            <th className="py-1 px-1 font-bold text-center">{tr('Màu', 'Color')}</th>
                            <th className="py-1 px-1 font-bold text-center">Size</th>
                            <th className="py-1 px-1 font-bold text-right">{tr('SL', 'Qty')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(order.items || []).map((item, itemIdx) => (
                            <tr key={`${item.productId}-${item.size}-${itemIdx}`} className="border-b border-stone-200">
                              <td className="py-1 px-1 font-semibold leading-tight">{item.name}</td>
                              <td className="py-1 px-1 text-center text-stone-700">{item.color}</td>
                              <td className="py-1 px-1 text-center font-black">{item.size}</td>
                              <td className="py-1 px-1 text-right font-black tabular-nums">x{item.quantity}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {order.note ? (
                      <div className="rounded border border-dashed border-stone-400 bg-amber-50/50 px-2 py-1 text-[9.5px]">
                        <span className="font-bold">{tr('Ghi chú:', 'Note:')} </span>
                        <span>{order.note}</span>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-3 space-y-2 border-t-2 border-stone-950 pt-2">
                    <div
                      className={`rounded-md border-2 px-2.5 py-2 text-center ${
                        isPaid
                          ? 'border-stone-900 bg-stone-100 text-stone-950'
                          : 'border-stone-950 bg-stone-950 text-white'
                      }`}
                    >
                      {isPaid ? (
                        <div className="text-[12px] font-black tracking-wider uppercase">
                          {tr('ĐÃ THANH TOÁN - THU 0Đ', 'PREPAID - COLLECT 0Đ')}
                        </div>
                      ) : (
                        <>
                          <div className="text-[8.5px] font-bold uppercase tracking-widest opacity-80">
                            {tr('Tiền thu hộ người nhận (COD)', 'Cash on Delivery (COD)')}
                          </div>
                          <div className="text-[16px] font-black tracking-wide leading-tight tabular-nums">
                            {formatVND(codAmount)}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[8px] text-stone-600 tabular-nums">
                      <span>
                        {tr(
                          `Quay video khui hàng · Đổi size ${displayExchangeDays} ngày`,
                          `Record unboxing video · ${displayExchangeDays}-day size exchange`,
                        )}
                      </span>
                      <span className="font-mono">{new Date().toLocaleDateString(dateLocale)}</span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </BodyPortal>
  );
};
