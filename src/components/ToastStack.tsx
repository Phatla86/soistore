import { X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { BodyPortal } from './BodyPortal';

export function ToastStack() {
  const { tr } = useI18n();
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <BodyPortal>
      <div
        className="pointer-events-none fixed top-[calc(68px+env(safe-area-inset-top,0px))] left-3 right-3 z-[60] flex flex-col gap-2 md:top-auto md:bottom-24 md:left-5 md:right-auto md:w-[360px]"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const dotClass =
            t.tone === 'error'
              ? 'bg-rose-600'
              : t.tone === 'success'
                ? 'bg-emerald-600'
                : 'bg-[#141414] dark:bg-white';
          return (
            <div
              key={t.id}
              role="status"
              className="soi-toast-in pointer-events-auto flex items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white/95 px-3.5 py-2.5 text-[13px] font-medium text-[#141414] shadow-[0_8px_24px_rgba(0,0,0,0.08)] backdrop-blur-md dark:border-zinc-700 dark:bg-[#18181B]/95 dark:text-zinc-100"
            >
              <span className="flex min-w-0 items-center gap-2.5 leading-snug">
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden="true" />
                <span className="min-w-0 break-words">{t.message}</span>
              </span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label={tr('Đóng thông báo', 'Dismiss notification')}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#66625C] transition-colors hover:bg-black/5 hover:text-[#141414] dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          );
        })}
      </div>
    </BodyPortal>
  );
}
