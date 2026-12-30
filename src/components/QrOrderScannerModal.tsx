import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Check, Phone, Printer, Search, X } from 'lucide-react';
import { BodyPortal } from './BodyPortal';
import type { Order, OrderStatus, PaymentStatus } from '../types';
import { findOrderByScan, getNextOrderStatus } from '../utils/adminOps';
import { getOrderStatusBadgeClass, ORDER_STATUS_SHORT_LABELS } from '../utils/adminMobile';
import { formatVND, ORDER_STATUS_LABELS } from '../utils/commerce';

interface QrOrderScannerModalProps {
  open: boolean;
  onClose: () => void;
  orders: Order[];
  onUpdateStatus: (orderId: string, status: OrderStatus, paymentStatus: PaymentStatus, trackingNote: string) => Promise<void> | void;
  onOpenInvoice: (order: Order) => void;
  onOpenPackingProof?: (order: Order) => void;
}

export function QrOrderScannerModal({
  open,
  onClose,
  orders,
  onUpdateStatus,
  onOpenInvoice,
  onOpenPackingProof,
}: QrOrderScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [scannedRaw, setScannedRaw] = useState('');
  const [matchedOrderId, setMatchedOrderId] = useState<string | null>(null);
  const [notFoundCode, setNotFoundCode] = useState('');
  const [updating, setUpdating] = useState(false);

  const matchedOrder = matchedOrderId ? orders.find((o) => o.id === matchedOrderId) || null : null;

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const handleLookup = useCallback(
    (raw: string) => {
      const clean = raw.trim();
      if (!clean) return;
      setScannedRaw(clean);
      const found = findOrderByScan(orders, clean);
      if (found) {
        setMatchedOrderId(found.id);
        setNotFoundCode('');
        stopCamera();
      } else {
        setMatchedOrderId(null);
        setNotFoundCode(clean);
      }
    },
    [orders, stopCamera],
  );

  const startCamera = useCallback(async () => {
    setCameraError('');
    setNotFoundCode('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Trình duyệt không hỗ trợ mở camera trực tiếp. Hãy nhập mã đơn hoặc mã vận đơn bên dưới.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError('Không thể truy cập camera. Vui lòng cấp quyền camera hoặc nhập mã thủ công.');
    }
  }, []);

  useEffect(() => {
    if (!cameraActive) return;
    let active = true;
    const scanLoop = () => {
      if (!active) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (w > 0 && h > 0) {
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h);
            const decoded = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
            if (decoded && decoded.data) {
              handleLookup(decoded.data);
              return;
            }
          }
        }
      }
      rafRef.current = requestAnimationFrame(scanLoop);
    };
    rafRef.current = requestAnimationFrame(scanLoop);
    return () => {
      active = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [cameraActive, handleLookup]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraError('');
      setScannedRaw('');
      setMatchedOrderId(null);
      setNotFoundCode('');
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [open, onClose, stopCamera]);

  if (!open) return null;

  const nextAction = matchedOrder ? getNextOrderStatus(matchedOrder.status) : null;

  const runQuickUpdate = async (status: OrderStatus, paymentStatus: PaymentStatus) => {
    if (!matchedOrder) return;
    setUpdating(true);
    try {
      await onUpdateStatus(matchedOrder.id, status, paymentStatus, matchedOrder.trackingNote);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-end justify-center bg-black/55 pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quét QR vận đơn"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="soi-sheet-in flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1rem)] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:max-h-[90dvh] sm:max-w-lg sm:rounded-2xl sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">Quét QR vận đơn</h2>
            <p className="text-xs text-slate-500">Quét tem gói hàng hoặc nhập mã đơn / mã vận đơn.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng quét QR"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 hover:border-slate-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Manual search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleLookup(manualInput);
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Nhập mã đơn (SOI-...) hoặc vận đơn..."
                className="h-10 w-full rounded-lg border border-slate-200 pl-9 pr-3 text-xs font-mono uppercase focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="h-10 shrink-0 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              Tìm
            </button>
          </form>

          {/* Camera area */}
          {!matchedOrder && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900">
              <div className="relative aspect-[4/3] w-full">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                <canvas ref={canvasRef} className="hidden" />
                {!cameraActive && (
                  <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-slate-200">
                    <Camera className="h-10 w-10 text-slate-400" />
                    <p className="text-xs leading-relaxed text-slate-300">
                      Mở camera sau để quét trực tiếp mã QR in trên phiếu gói hàng A5/A6.
                    </p>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      <Camera className="h-4 w-4" />
                      Bật camera quét QR
                    </button>
                  </div>
                )}
                {cameraActive && (
                  <>
                    <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/80 shadow-[0_0_0_999px_rgba(15,23,42,0.35)]" />
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-4 py-1.5 text-xs font-semibold text-white"
                    >
                      Tạm dừng camera
                    </button>
                  </>
                )}
              </div>
              {cameraError && (
                <p className="bg-amber-950/90 px-3 py-2 text-xs text-amber-200">{cameraError}</p>
              )}
            </div>
          )}

          {notFoundCode && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              Không tìm thấy đơn hàng khớp với mã <strong className="font-mono">{notFoundCode}</strong>.
            </p>
          )}

          {matchedOrder && (
            <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-bold text-[#1D4ED8]">{matchedOrder.orderCode}</p>
                  {matchedOrder.waybillCode && (
                    <p className="font-mono text-[11px] text-slate-600">Vận đơn: {matchedOrder.waybillCode}</p>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-bold ${getOrderStatusBadgeClass(matchedOrder.status)}`}
                    >
                      {ORDER_STATUS_LABELS[matchedOrder.status]}
                    </span>
                    {matchedOrder.packingProofUrl && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                        <Check className="h-3 w-3" /> Đã chụp đóng gói
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-base font-bold text-slate-900 tabular-nums">
                    {formatVND(matchedOrder.total)}
                  </p>
                  <p className="text-[11px] font-medium text-slate-600">
                    {matchedOrder.paymentStatus === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán (COD)'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200/80 pt-2.5 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{matchedOrder.customerName}</p>
                  <p className="text-slate-600">{matchedOrder.customerPhone} · {matchedOrder.items.reduce((s, i) => s + i.quantity, 0)} áo</p>
                </div>
                <a
                  href={`tel:${matchedOrder.customerPhone}`}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 font-semibold text-emerald-700"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Gọi
                </a>
              </div>

              {scannedRaw && (
                <p className="truncate rounded bg-white px-2 py-1 font-mono text-[10px] text-slate-500">
                  Mã vừa quét: {scannedRaw}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                {nextAction && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void runQuickUpdate(nextAction.status, matchedOrder.paymentStatus)}
                    className="col-span-2 inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                  >
                    <Check className="h-4 w-4" />
                    Chuyển sang {ORDER_STATUS_SHORT_LABELS[nextAction.status]} ({nextAction.label})
                  </button>
                )}
                {matchedOrder.paymentStatus !== 'paid' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => void runQuickUpdate(matchedOrder.status, 'paid')}
                    className="h-10 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                  >
                    Đánh dấu Đã TT
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onOpenInvoice(matchedOrder);
                    onClose();
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:border-slate-500"
                >
                  <Printer className="h-3.5 w-3.5" />
                  In phiếu A5/A6
                </button>
                {onOpenPackingProof && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenPackingProof(matchedOrder);
                      onClose();
                    }}
                    className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold ${
                      matchedOrder.packingProofUrl
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                    }`}
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {matchedOrder.packingProofUrl ? 'Xem / chụp lại gói' : 'Chụp ảnh đóng gói'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMatchedOrderId(null);
                    setScannedRaw('');
                    setManualInput('');
                    void startCamera();
                  }}
                  className="col-span-2 h-9 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Quét đơn khác
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
    </BodyPortal>
  );
}
