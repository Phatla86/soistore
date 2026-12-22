import { X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

export function ToastStack() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed right-4 top-16 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2 sm:top-20"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const toneClass =
          t.tone === 'error'
            ? 'border-red-200 bg-red-50 text-red-900'
            : t.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
              : 'border-[#E4E4E0] bg-white text-[#141413]';
        return (
          <div
            key={t.id}
            className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-sm ${toneClass}`}
          >
            <span className="leading-snug">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Đóng thông báo"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
