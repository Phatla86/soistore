import { useEffect, useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (!showIOSGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowIOSGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showIOSGuide]);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex h-12 items-center gap-2 rounded-xl border border-[#E4E4E0] bg-white px-4 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        Cài ứng dụng
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex h-12 items-center gap-2 rounded-xl border border-[#E4E4E0] bg-white px-4 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Cài trên iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="w-full max-w-sm rounded-2xl border border-[#E4E4E0] bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 id="ios-install-title" className="font-display text-lg font-bold text-[#141413]">
                  Cài SỢI Studio trên iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Đóng hướng dẫn cài đặt"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F7F7F5] hover:text-[#141413]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[#52525B]">
                <li>1. Nhấn biểu tượng Chia sẻ trên thanh công cụ Safari.</li>
                <li>2. Cuộn xuống và chọn Thêm vào Màn hình chính.</li>
                <li>3. Nhấn Thêm để mở SỢI Studio như ứng dụng di động.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-10 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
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
