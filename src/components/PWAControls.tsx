import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { resolvePwaPortalId, resolvePwaPortalMeta, type PwaPortalId } from '../utils/pwaAndTheme';

interface PWAInstallButtonProps {
  portal?: PwaPortalId;
  label?: string;
  variant?: 'light' | 'dark' | 'teal' | 'violet';
  compact?: boolean;
  className?: string;
}

const PORTAL_PATH_MAP: Record<PwaPortalId, string> = {
  store: '/',
  admin: '/admin',
  staff: '/staff',
  kol: '/kol',
};

export function PWAInstallButton({
  portal,
  label,
  variant = 'light',
  compact = false,
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const resolvedPortal: PwaPortalId =
    portal || (typeof window !== 'undefined' ? resolvePwaPortalId(window.location.pathname) : 'store');
  const meta = resolvePwaPortalMeta(PORTAL_PATH_MAP[resolvedPortal]);
  const buttonLabel = label || (isIOS && resolvedPortal === 'store' ? 'Cài trên iOS' : meta.installButtonLabel);
  const isDedicatedPortal = resolvedPortal !== 'store';

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  // Auto-hide whenever already launched as a standalone installed PWA
  if (isInstalled) return null;

  // On the storefront, keep minimal visibility (only when Chromium prompt is ready or on iOS)
  if (!isDedicatedPortal && !isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const sizeClasses = compact ? 'h-9 px-3 text-xs rounded-xl' : 'h-12 px-4 text-xs rounded-xl';
  const variantClasses =
    variant === 'dark'
      ? 'border border-white/15 bg-[#111111] text-[#D9FF00] hover:border-[#D9FF00]/60 hover:bg-black'
      : variant === 'teal'
        ? 'border border-teal-400/40 bg-[#0f766e] text-white hover:bg-[#115e59]'
        : variant === 'violet'
          ? 'border border-[#7c3aed]/30 bg-[#7c3aed] text-white hover:bg-[#6d28d9]'
          : 'border border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        data-pwa-install-portal={resolvedPortal}
        className={`inline-flex items-center gap-1.5 font-semibold transition-colors whitespace-nowrap shrink-0 ${sizeClasses} ${variantClasses} ${className}`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{buttonLabel}</span>
      </button>

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 p-4 backdrop-blur-[2px] sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-install-guide-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
          >
          <div className="w-full max-w-sm rounded-2xl border border-[#E4E4E0] bg-white p-6 text-[#141413] shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={meta.favicon}
                  alt={meta.shortName}
                  width={48}
                  height={48}
                  className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover shadow-sm"
                />
                <div className="min-w-0">
                  <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Ứng dụng độc lập · soistore.id.vn
                  </p>
                  <h3
                    id="pwa-install-guide-title"
                    className="truncate font-display text-base font-extrabold text-[#141413]"
                  >
                    Cài đặt {meta.shortName}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Đóng hướng dẫn cài đặt"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F7F7F5] hover:text-[#141413]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                <li className="flex items-start gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#111111] font-mono text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Bấm nút <strong className="inline-flex items-center gap-0.5 text-slate-900"><Share className="h-3.5 w-3.5" aria-hidden="true" /> Chia sẻ</strong> ở thanh dưới trình duyệt Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#111111] font-mono text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Chọn <strong className="text-slate-900">“Thêm vào MH chính”</strong> rồi bấm <strong className="text-slate-900">Thêm</strong> để mở <strong>{meta.shortName}</strong> như app riêng.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                <li className="flex items-start gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#111111] font-mono text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Trên Chrome / Edge / Android: bấm biểu tượng <strong className="text-slate-900">Cài đặt</strong> ở thanh địa chỉ (hoặc menu <strong className="text-slate-900">⋮</strong> góc trên).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#111111] font-mono text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Chọn <strong className="text-slate-900">“Cài đặt ứng dụng”</strong> (hoặc trên iPhone Safari: bấm <strong>Chia sẻ</strong> → <strong>Thêm vào MH chính</strong>) để cài riêng <strong>{meta.shortName}</strong>.
                  </span>
                </li>
              </ol>
            )}

            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
              <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Có thể cài song song cả 4 app: STORE, Admin, Staff và KOL trên cùng 1 máy.
            </p>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 h-10 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              Đã hiểu
            </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 right-4 z-50 flex items-center gap-2 rounded-xl border border-[#27272A] bg-[#141413] px-4 py-2.5 text-xs font-medium text-white shadow-lg sm:bottom-14 sm:left-6 sm:right-auto"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[#60A5FA]" aria-hidden="true" />
      Đang ngoại tuyến — Hiển thị dữ liệu đã lưu gần nhất.
    </div>
  );
}
