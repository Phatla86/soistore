import { X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { BodyPortal } from './BodyPortal';

export function ToastStack() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <BodyPortal>
      <div
        className="pointer-events-none fixed bottom-[calc(88px+env(safe-area-inset-bottom,0px))] left-3 right-3 z-[70] flex flex-col gap-2 sm:left-5 sm:right-auto sm:w-[360px] lg:bottom-6"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const toneClass =
            t.tone === 'error'
              ? 'border-red-200 bg-red-50/95 text-red-900 dark:border-red-900/60 dark:bg-red-950/95 dark:text-red-100'
              : t.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50/95 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/95 dark:text-emerald-100'
                : 'border-[#E3DDD2] bg-[#FAF8F4]/95 text-[#141413] dark:border-zinc-700 dark:bg-[#18181B]/95 dark:text-zinc-100';
          return (
            <div
              key={t.id}
              className={`soi-toast-in pointer-events-auto flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg backdrop-blur-xs ${toneClass}`}
            >
              <span className="leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Đóng thông báo"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-70 transition-opacity hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </BodyPortal>
  );
}
