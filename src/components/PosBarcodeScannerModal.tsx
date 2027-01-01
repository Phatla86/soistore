import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Barcode,
  Camera,
  CheckCircle2,
  Keyboard,
  RefreshCw,
  ScanLine,
  X,
} from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { useCurrency } from '../contexts/CurrencyContext';
import type { Product } from '../types';
import {
  consumeBarcodeKeyEvent,
  createBarcodeKeyBuffer,
  findProductByBarcodeOrSku,
} from '../utils/posOfflineQueue';
import { BodyPortal } from './BodyPortal';

interface NativeBarcodeDetection {
  rawValue?: string;
}

interface NativeBarcodeDetectorInstance {
  detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<NativeBarcodeDetection[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetectorInstance;
}

function getNativeBarcodeDetector(): NativeBarcodeDetectorConstructor | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor })
    .BarcodeDetector;
  return typeof candidate === 'function' ? candidate : null;
}

function playScanBeep(success: boolean): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = success ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(success ? 880 : 260, ctx.currentTime);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (success ? 0.12 : 0.18));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (success ? 0.13 : 0.2));
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 250);
  } catch {
    // Audio feedback is optional when browser autoplay policy restricts it.
  }
}

export interface PosBarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  products: Product[];
  onProductScanned: (product: Product, rawCode: string) => void;
}

export function PosBarcodeScannerModal({
  open,
  onClose,
  products,
  onProductScanned,
}: PosBarcodeScannerModalProps) {
  const { tr } = useI18n();
  const { formatPrice } = useCurrency();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const keyBufferRef = useRef(createBarcodeKeyBuffer());
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const openRef = useRef(open);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [detectorMode, setDetectorMode] = useState<'native' | 'jsqr' | 'manual'>('manual');
  const [manualCode, setManualCode] = useState('');
  const [scanFlash, setScanFlash] = useState<'idle' | 'hit' | 'miss'>('idle');
  const [lastFeedback, setLastFeedback] = useState<{
    ok: boolean;
    code: string;
    productName?: string;
  } | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const scheduleFlashReset = useCallback((ms: number) => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      setScanFlash('idle');
    }, ms);
  }, []);

  const handleResolvedCode = useCallback(
    (rawCode: string, fromCamera: boolean) => {
      const clean = rawCode.trim();
      if (!clean) return;
      const now = Date.now();
      if (
        fromCamera &&
        lastScanRef.current.code === clean &&
        now - lastScanRef.current.time < 1500
      ) {
        return;
      }
      lastScanRef.current = { code: clean, time: now };

      const matched = findProductByBarcodeOrSku(products, clean);
      if (matched) {
        playScanBeep(true);
        setScanFlash('hit');
        setLastFeedback({ ok: true, code: clean, productName: matched.name });
        onProductScanned(matched, clean);
        scheduleFlashReset(500);
        return;
      }

      playScanBeep(false);
      setScanFlash('miss');
      setLastFeedback({ ok: false, code: clean });
      scheduleFlashReset(600);
    },
    [onProductScanned, products, scheduleFlashReset],
  );

  const startCamera = useCallback(async () => {
    setCameraError('');
    setCameraDenied(false);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setDetectorMode('manual');
      setCameraError(
        tr(
          'Trình duyệt hiện tại không hỗ trợ truy cập camera. Vui lòng nhập mã SKU thủ công hoặc dùng súng quét USB.',
          'This browser does not support camera access. Please enter the SKU manually or use a USB barcode scanner.',
        ),
      );
      return;
    }

    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      if (!openRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      if (!openRef.current) {
        stopCamera();
        return;
      }
      setCameraActive(true);

      const NativeDetector = getNativeBarcodeDetector();
      let detectorInstance: NativeBarcodeDetectorInstance | null = null;
      if (NativeDetector) {
        try {
          detectorInstance = new NativeDetector({
            formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'],
          });
          setDetectorMode('native');
        } catch {
          detectorInstance = null;
          setDetectorMode('jsqr');
        }
      } else {
        setDetectorMode('jsqr');
      }

      let detecting = false;
      const scanFrame = () => {
        const currentVideo = videoRef.current;
        const canvas = canvasRef.current;
        if (!currentVideo || !streamRef.current) return;

        if (currentVideo.readyState >= 2 && !detecting) {
          if (detectorInstance) {
            detecting = true;
            void detectorInstance
              .detect(currentVideo)
              .then((barcodes) => {
                const value = barcodes.find((b) => typeof b.rawValue === 'string' && b.rawValue.trim())?.rawValue;
                if (value) {
                  handleResolvedCode(value, true);
                }
              })
              .catch(() => {
                // Keep scanning on transient decode errors.
              })
              .finally(() => {
                detecting = false;
              });
          } else if (canvas) {
            const width = currentVideo.videoWidth;
            const height = currentVideo.videoHeight;
            if (width > 0 && height > 0) {
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(currentVideo, 0, 0, width, height);
                const imgData = ctx.getImageData(0, 0, width, height);
                const decoded = jsQR(imgData.data, width, height, { inversionAttempts: 'dontInvert' });
                if (decoded?.data) {
                  handleResolvedCode(decoded.data, true);
                }
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      stopCamera();
      setDetectorMode('manual');
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraDenied(true);
        setCameraError(
          tr(
            'Quyền truy cập camera đã bị từ chối. Mở cài đặt trình duyệt để cấp quyền Camera, hoặc quét trực tiếp bằng súng mã vạch USB / nhập SKU bên dưới.',
            'Camera permission was denied. Allow Camera access in browser settings, or use a USB barcode gun / manual SKU entry below.',
          ),
        );
      } else {
        setCameraError(
          tr(
            'Không thể khởi động camera trên thiết bị này. Bạn vẫn có thể nhập mã SKU hoặc quét bằng súng mã vạch USB.',
            'Unable to start camera on this device. You can still enter a SKU manually or scan with a USB barcode gun.',
          ),
        );
      }
    }
  }, [handleResolvedCode, stopCamera, tr]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setManualCode('');
      setLastFeedback(null);
      setScanFlash('idle');
      return;
    }
    void startCamera();
    return () => {
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      const target = event.target as HTMLElement | null;
      const isInputFocused =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;
      if (isInputFocused) return;
      const { nextState, scannedCode } = consumeBarcodeKeyEvent(
        keyBufferRef.current,
        event.key,
        Date.now(),
      );
      keyBufferRef.current = nextState;
      if (scannedCode) {
        event.preventDefault();
        handleResolvedCode(scannedCode, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleResolvedCode, onClose, open]);

  if (!open) return null;

  const quickProducts = products.slice(0, 6);

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label={tr('Quét mã vạch / QR sản phẩm', 'Scan Product Barcode / QR')}
        onClick={onClose}
      >
        <div
          className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-stone-200 bg-[#FAF8F4] px-4 py-3 sm:px-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#141413] text-[#D9FF00] dark:bg-zinc-800 dark:border dark:border-[#D9FF00]/30">
                <Barcode className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="text-sm font-black tracking-tight text-[#141413] dark:text-zinc-100">
                  {tr('Quét mã vạch / QR POS', 'POS Barcode / QR Scanner')}
                </h2>
                <p className="text-[11px] font-medium text-stone-500 dark:text-zinc-400">
                  {detectorMode === 'native'
                    ? tr('Đang dùng BarcodeDetector gốc (mã vạch + QR)', 'Using native BarcodeDetector (barcode + QR)')
                    : detectorMode === 'jsqr'
                      ? tr('Đang dùng chế độ QR (jsQR) + súng quét USB', 'Using QR fallback (jsQR) + USB gun')
                      : tr('Chế độ nhập SKU / súng quét mã vạch USB', 'Manual SKU / USB barcode gun mode')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng trình quét', 'Close scanner')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:border-stone-400 hover:text-stone-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 p-4 sm:p-5">
            <div
              className={`relative aspect-[16/10] w-full overflow-hidden rounded-xl border-2 bg-[#141413] transition-colors ${
                scanFlash === 'hit'
                  ? 'border-emerald-400 ring-4 ring-emerald-400/25'
                  : scanFlash === 'miss'
                    ? 'border-rose-400 ring-4 ring-rose-400/25'
                    : 'border-stone-200 dark:border-zinc-700'
              }`}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
              />
              <canvas ref={canvasRef} className="hidden" />

              {cameraActive ? (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="relative h-36 w-56 rounded-xl border-2 border-[#D9FF00]/80 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]">
                    <ScanLine className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 text-[#D9FF00]/80 animate-pulse" />
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white">
                  {cameraDenied ? (
                    <AlertCircle className="h-8 w-8 text-amber-300" />
                  ) : (
                    <Camera className="h-8 w-8 text-stone-400" />
                  )}
                  <p className="max-w-sm text-xs leading-relaxed text-stone-200">
                    {cameraError ||
                      tr(
                        'Đang kết nối camera thiết bị...',
                        'Connecting to device camera...',
                      )}
                  </p>
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D9FF00] px-3 py-1.5 text-xs font-bold text-[#141413] transition hover:brightness-95"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {tr('Thử mở lại camera', 'Retry camera')}
                  </button>
                </div>
              )}
            </div>

            {lastFeedback ? (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                  lastFeedback.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {lastFeedback.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                )}
                <span className="truncate">
                  {lastFeedback.ok
                    ? tr(
                        `Đã thêm vào giỏ: ${lastFeedback.productName} (${lastFeedback.code})`,
                        `Added to cart: ${lastFeedback.productName} (${lastFeedback.code})`,
                      )
                    : tr(
                        `Không tìm thấy sản phẩm với mã: ${lastFeedback.code}`,
                        `No product matched code: ${lastFeedback.code}`,
                      )}
                </span>
              </div>
            ) : null}

            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualCode.trim()) return;
                handleResolvedCode(manualCode, false);
                setManualCode('');
                manualInputRef.current?.focus();
              }}
            >
              <label className="relative flex-1">
                <span className="sr-only">
                  {tr('Nhập SKU hoặc quét bằng súng USB', 'Enter SKU or scan with USB gun')}
                </span>
                <Keyboard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400 dark:text-zinc-500" />
                <input
                  ref={manualInputRef}
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder={tr('Nhập SKU (vd: SOI-001) hoặc quét USB...', 'Enter SKU (e.g. SOI-001) or USB scan...')}
                  className="h-10 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-3 text-sm font-medium text-[#141413] outline-none transition focus:border-[#1D4ED8] focus:ring-2 focus:ring-[#1D4ED8]/15 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                />
              </label>
              <button
                type="submit"
                className="h-10 shrink-0 rounded-xl bg-[#141413] px-4 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-stone-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                {tr('Thêm mã', 'Add SKU')}
              </button>
            </form>

            {quickProducts.length > 0 ? (
              <div className="space-y-1.5 border-t border-stone-100 pt-3 dark:border-zinc-800">
                <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500 dark:text-zinc-400">
                  {tr('Chạm nhanh SKU có sẵn', 'Quick SKU tap')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {quickProducts.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => handleResolvedCode(product.sku, false)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-[11px] font-semibold text-stone-800 transition hover:border-[#141413] hover:bg-[#D9FF00]/30 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:bg-zinc-700"
                    >
                      <span className="font-mono font-bold text-[#141413] dark:text-zinc-100">{product.sku}</span>
                      <span className="text-stone-400 dark:text-zinc-500">·</span>
                      <span className="tabular-nums text-stone-600 dark:text-zinc-400">{formatPrice(product.price)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
