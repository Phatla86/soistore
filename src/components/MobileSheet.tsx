import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { BodyPortal } from './BodyPortal';

interface MobileSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function MobileSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: MobileSheetProps) {
  const { tr } = useI18n();
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] box-border flex max-w-[100vw] items-end justify-center overflow-x-hidden bg-black/50 pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-[2px] sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className="soi-sheet-in box-border flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1rem)] w-full max-w-[100vw] flex-col overflow-hidden rounded-t-3xl border border-[#E3DDD2] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111113] sm:max-h-[86dvh] sm:max-w-lg sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="shrink-0 border-b border-[#E4E4E0] bg-[#FAF8F4] px-4 pb-3 pt-2.5 dark:border-[#27272A] dark:bg-[#18181B] sm:px-5 sm:pt-4">
            <div
              aria-hidden="true"
              className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#D4D4CF] dark:bg-zinc-700 sm:hidden"
            />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="break-words font-display text-base font-bold leading-snug text-[#141413] dark:text-[#FAFAFA] sm:text-lg">
                  {title}
                </h2>
                {subtitle && (
                  <p className="mt-0.5 break-words text-xs text-[#52525B] dark:text-[#A1A1AA]">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={tr(`Đóng ${title}`, `Close ${title}`)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="box-border flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:px-5">
            {children}
          </div>

          {footer && (
            <div className="box-border shrink-0 border-t border-[#E4E4E0] bg-[#FAF8F4] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] dark:border-[#27272A] dark:bg-[#18181B] sm:px-5">
              {footer}
            </div>
          )}
        </div>
      </div>
    </BodyPortal>
  );
}
