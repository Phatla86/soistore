import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, X } from 'lucide-react';
import type { Order, ShopInfo } from '../types';
import { formatVND, ORDER_STATUS_LABELS } from '../utils/commerce';
import { formatCarrierLabel } from '../utils/shipping';
import { buildPackingProofUrl } from '../utils/operationsPro';

interface BatchPrintModalProps {
  open: boolean;
  onClose: () => void;
  orders: Order[];
  shopInfo: ShopInfo;
}

export function BatchPrintModal({ open, onClose, orders, shopInfo }: BatchPrintModalProps) {
  const [layout, setLayout] = useState<'a5' | 'a6'>('a6');
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open || orders.length === 0) return;
    let cancelled = false;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    Promise.all(
      orders.map(async (order) => {
        const payload = buildPackingProofUrl(origin, order.orderCode);
        const url = await QRCode.toDataURL(payload, { width: 140, margin: 1 }).catch(() => '');
        return [order.id, url] as const;
      }),
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const [id, url] of pairs) next[id] = url;
      setQrMap(next);
    });
    return () => {
      cancelled = true;
    };
  }, [open, orders]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || orders.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/60 p-3 print:static print:bg-white print:p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="In hàng loạt phiếu giao hàng"
      onClick={onClose}
    >
      <div
        className="my-auto max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-100 p-4 shadow-xl print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 print:hidden">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              In hàng loạt ({orders.length} phiếu)
            </h2>
            <p className="text-xs text-slate-500">
              Mỗi đơn hàng được tách riêng 1 trang kèm mã QR quét nhanh vận đơn.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setLayout('a6')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  layout === 'a6' ? 'bg-white text-[#1D4ED8] shadow-xs' : 'text-slate-600'
                }`}
              >
                Tem A6
              </button>
              <button
                type="button"
                onClick={() => setLayout('a5')}
                className={`rounded-md px-2.5 py-1 transition-colors ${
                  layout === 'a5' ? 'bg-white text-[#1D4ED8] shadow-xs' : 'text-slate-600'
                }`}
              >
                Phiếu A5
              </button>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              In {orders.length} phiếu {layout.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ in hàng loạt"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-slate-400"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="space-y-4 print:space-y-0">
          {orders.map((order) => {
            const qrUrl = qrMap[order.id];
            const isPaid = order.paymentStatus === 'paid';
            return (
              <section
                key={order.id}
                className={`mx-auto rounded-xl border border-slate-300 bg-white p-4 text-slate-900 shadow-xs print:rounded-none print:border print:border-slate-400 print:shadow-none print:break-after-page last:print:break-after-auto ${
                  layout === 'a6' ? 'max-w-[420px]' : 'max-w-[680px] sm:p-5'
                }`}
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div className="min-w-0">
                    <p className="font-display text-base font-extrabold tracking-tight text-slate-900">
                      {shopInfo.brandName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {shopInfo.hotline}
                      {shopInfo.address ? ` · ${shopInfo.address}` : ''}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-[#1D4ED8]">{order.orderCode}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                      {order.shippingCarrier && (
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          {formatCarrierLabel(order.shippingCarrier)}
                        </span>
                      )}
                    </div>
                    {order.waybillCode && (
                      <p className="mt-1 font-mono text-[11px] font-semibold text-slate-700">
                        Vận đơn: {order.waybillCode}
                      </p>
                    )}
                  </div>
                  {qrUrl && (
                    <div className="shrink-0 text-center">
                      <img
                        src={qrUrl}
                        alt={`Mã QR xác nhận đóng gói đơn ${order.orderCode}`}
                        className="h-20 w-20 rounded border border-slate-200 bg-white p-0.5"
                      />
                      <p className="mt-0.5 font-mono text-[8px] font-bold text-slate-500">
                        QUÉT ĐÓNG GÓI
                      </p>
                    </div>
                  )}
                </div>

                <div className={`mt-3 grid gap-2 text-xs ${layout === 'a6' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                  <div className="rounded-lg border border-slate-200 p-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Người nhận</p>
                    <p className="mt-0.5 font-bold text-slate-900">{order.customerName}</p>
                    <p className="font-mono text-slate-700">{order.customerPhone}</p>
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Địa chỉ giao</p>
                    <p className="mt-0.5 leading-snug text-slate-900">{order.shippingAddress}</p>
                  </div>
                </div>

                {order.giftWrap && (
                  <div className="mt-2.5 rounded-lg border border-[#1D4ED8]/30 bg-blue-50/70 px-2.5 py-1.5 text-[11px] text-[#1D4ED8]">
                    <strong>GÓI HỘP QUÀ + THIỆP</strong>
                    {order.giftMessage ? `: "${order.giftMessage}"` : ''}
                  </div>
                )}

                <table className="mt-3 w-full border-y border-slate-200 text-left text-[11px]">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="w-7 py-1.5 pr-1 text-center" aria-label="Tick nhặt hàng">✓</th>
                      <th className="py-1.5 pr-2">Sản phẩm</th>
                      <th className="px-2 py-1.5">Màu / Size</th>
                      <th className="px-1.5 py-1.5 text-center">SL</th>
                      {layout === 'a5' && <th className="py-1.5 pl-2 text-right">Thành tiền</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {order.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-1.5 pr-1 text-center">
                          <span
                            className="inline-block h-3.5 w-3.5 rounded-[3px] border border-slate-500"
                            aria-hidden="true"
                          />
                        </td>
                        <td className="py-1.5 pr-2 font-medium text-slate-900">{item.name}</td>
                        <td className="px-2 py-1.5 font-semibold text-slate-700">
                          {item.color} / <span className="font-mono">{item.size}</span>
                        </td>
                        <td className="px-1.5 py-1.5 text-center font-mono font-bold">{item.quantity}</td>
                        {layout === 'a5' && (
                          <td className="py-1.5 pl-2 text-right font-mono tabular-nums">
                            {formatVND(item.price * item.quantity)}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="mt-3 flex items-end justify-between gap-3">
                  <div className="rounded-lg border-2 border-dashed border-slate-400 bg-slate-50 px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      Tiền thu hộ (COD)
                    </p>
                    <p className="font-mono text-lg font-extrabold text-slate-900 tabular-nums">
                      {isPaid ? '0₫ (ĐÃ TT)' : formatVND(order.total)}
                    </p>
                  </div>
                  <p className="text-right text-[11px] text-slate-600">
                    Tổng số lượng:{' '}
                    <strong className="font-mono text-slate-900">
                      {order.items.reduce((s, i) => s + i.quantity, 0)} áo
                    </strong>
                    {layout === 'a5' && (
                      <>
                        <br />
                        Tổng giá trị:{' '}
                        <strong className="font-mono text-slate-900">{formatVND(order.total)}</strong>
                      </>
                    )}
                  </p>
                </div>

                {order.note && (
                  <p className="mt-2.5 rounded bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-700">
                    Ghi chú khách: {order.note}
                  </p>
                )}

                {shopInfo.invoiceFooter && (
                  <p className="mt-2.5 border-t border-slate-100 pt-2 text-center text-[10px] text-slate-500">
                    {shopInfo.invoiceFooter}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
