import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, RefreshCw, X } from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { BodyPortal } from './BodyPortal';
import { extractQrAttendanceCode } from '../utils/attendanceUi';

interface BarcodeDetectorResult {
  rawValue?: string;
}

interface BarcodeDetectorInstance {
  detect: (source: HTMLCanvasElement) => Promise<BarcodeDetectorResult[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
}

interface WindowWithBarcodeDetector extends Window {
  BarcodeDetector?: BarcodeDetectorConstructor;
}

interface QrAttendanceScannerModalProps {
  open: boolean;
  onClose: () => void;
  onScanCode: (code: string) => void;
}

const SCAN_INTERVAL_MS = 250;

function formatCameraError(err: unknown, language: 'vi' | 'en'): string {
  const isEn = language === 'en';
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return isEn
      ? 'Camera permission is denied. Enable camera access in browser settings and tap Retry, or enter the code manually.'
      : 'Bạn chưa cấp quyền camera cho trình duyệt. Hãy bật quyền camera trong Cài đặt Safari/trình duyệt rồi bấm "Thử lại", hoặc nhập mã thủ công.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return isEn
      ? 'No camera found on this device. Please close the scanner and enter the QR code manually.'
      : 'Không tìm thấy camera trên thiết bị này. Vui lòng đóng khung quét và nhập mã QR thủ công.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return isEn
      ? 'The camera is in use by another app. Close it and tap Retry.'
      : 'Camera đang được sử dụng bởi ứng dụng khác. Hãy tắt ứng dụng đó rồi bấm "Thử lại".';
  }
  return isEn
    ? 'Unable to start camera. Check permissions or enter the code manually.'
    : 'Không thể khởi động camera. Hãy kiểm tra quyền truy cập camera hoặc nhập mã thủ công.';
}

export function QrAttendanceScannerModal({
  open,
  onClose,
  onScanCode,
}: QrAttendanceScannerModalProps) {
  const { language, tr } = useI18n();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<number | null>(null);
  const sessionRef = useRef(0);
  const hasScannedRef = useRef(false);
  const scanningFrameRef = useRef(false);

  const onScanCodeRef = useRef(onScanCode);
  const onCloseRef = useRef(onClose);
  onScanCodeRef.current = onScanCode;
  onCloseRef.current = onClose;

  const [starting, setStarting] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const cleanupMedia = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    scanningFrameRef.current = false;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
  }, []);

  const stopCamera = useCallback(() => {
    sessionRef.current += 1;
    cleanupMedia();
    setCameraActive(false);
    setStarting(false);
  }, [cleanupMedia]);

  const startCamera = useCallback(async () => {
    const activeSession = sessionRef.current + 1;
    sessionRef.current = activeSession;
    cleanupMedia();
    hasScannedRef.current = false;
    setCameraError('');
    setCameraActive(false);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setStarting(false);
      setCameraError(
        tr(
          'Trình duyệt không hỗ trợ camera trực tiếp. Hãy đóng và nhập mã QR thủ công.',
          'Camera is not supported in this browser. Close and enter the QR code manually.',
        ),
      );
      return;
    }

    setStarting(true);

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 640 },
          height: { ideal: 640 },
        },
        audio: false,
      });

      if (sessionRef.current !== activeSession) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        setStarting(false);
        return;
      }

      streamRef.current = stream;
      video.srcObject = stream;
      video.playsInline = true;
      video.muted = true;
      await video.play();

      if (sessionRef.current !== activeSession) {
        cleanupMedia();
        return;
      }

      setCameraActive(true);
      setStarting(false);

      const BarcodeDetectorCtor = (window as WindowWithBarcodeDetector).BarcodeDetector;
      let detector: BarcodeDetectorInstance | null = null;
      if (BarcodeDetectorCtor) {
        try {
          detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
        } catch {
          detector = null;
        }
      }

      const scanFrame = async () => {
        if (
          sessionRef.current !== activeSession ||
          hasScannedRef.current ||
          scanningFrameRef.current
        ) {
          return;
        }
        const currentVideo = videoRef.current;
        const canvas = canvasRef.current;
        if (!currentVideo || !canvas || currentVideo.readyState < currentVideo.HAVE_CURRENT_DATA) {
          return;
        }
        const width = currentVideo.videoWidth;
        const height = currentVideo.videoHeight;
        if (width <= 0 || height <= 0) return;

        scanningFrameRef.current = true;
        try {
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(currentVideo, 0, 0, width, height);

          let rawValue = '';
          if (detector) {
            try {
              const results = await detector.detect(canvas);
              rawValue = results.find((item) => Boolean(item.rawValue))?.rawValue || '';
            } catch {
              rawValue = '';
            }
          }

          if (!rawValue) {
            const imageData = ctx.getImageData(0, 0, width, height);
            const decoded = jsQR(imageData.data, width, height, {
              inversionAttempts: 'dontInvert',
            });
            rawValue = decoded?.data || '';
          }

          if (rawValue && sessionRef.current === activeSession && !hasScannedRef.current) {
            const code = extractQrAttendanceCode(rawValue);
            if (code) {
              hasScannedRef.current = true;
              sessionRef.current += 1;
              cleanupMedia();
              setCameraActive(false);
              onScanCodeRef.current(code);
              onCloseRef.current();
            }
          }
        } finally {
          scanningFrameRef.current = false;
        }
      };

      intervalRef.current = window.setInterval(() => {
        void scanFrame();
      }, SCAN_INTERVAL_MS);
    } catch (err) {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (sessionRef.current !== activeSession) return;
      cleanupMedia();
      setCameraActive(false);
      setStarting(false);
      setCameraError(formatCameraError(err, language));
    }
  }, [cleanupMedia, language]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraError('');
      return;
    }

    void startCamera();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      sessionRef.current += 1;
      cleanupMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <BodyPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('Quét mã QR chấm công', 'Scan Attendance QR')}
        className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        onClick={() => onCloseRef.current()}
      >
        <div
          className="soi-sheet-in w-full max-w-md overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl dark:bg-zinc-900 dark:text-zinc-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <Camera className="h-5 w-5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                {tr('Quét QR chấm công', 'Scan Attendance QR')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onCloseRef.current()}
              aria-label={tr('Đóng trình quét QR', 'Close QR scanner')}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
            <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[#141413]">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className={`h-full w-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
              />
              <canvas ref={canvasRef} className="hidden" />

              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-52 w-52 rounded-2xl border-2 border-[#D9FF00] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                </div>
              )}

              {starting && !cameraActive && !cameraError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm font-medium text-white">
                  <RefreshCw className="h-6 w-6 animate-spin text-[#D9FF00]" aria-hidden="true" />
                  <span>{tr('Đang mở camera...', 'Opening camera...')}</span>
                </div>
              )}

              {cameraError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
                  <p className="leading-relaxed text-slate-200">{cameraError}</p>
                  <div className="flex w-full flex-col gap-2 pt-1 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="inline-flex min-h-[46px] items-center justify-center rounded-xl bg-[#D9FF00] px-5 text-sm font-bold text-[#141413]"
                    >
                      {tr('Thử lại', 'Retry')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onCloseRef.current()}
                      className="inline-flex min-h-[46px] items-center justify-center rounded-xl border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white hover:bg-white/20"
                    >
                      {tr('Đóng và nhập mã tay', 'Close & enter manually')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <p className="text-center text-sm text-slate-600 dark:text-zinc-400">
              {tr(
                'Hướng camera vào mã QR 30 giây đang hiển thị tại quầy thu ngân hoặc kho.',
                'Point the camera at the 30-second QR code displayed at the counter or warehouse.',
              )}
            </p>

            <button
              type="button"
              onClick={() => onCloseRef.current()}
              className="flex min-h-[48px] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              {tr('Đóng và nhập mã tay', 'Close & enter manually')}
            </button>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
