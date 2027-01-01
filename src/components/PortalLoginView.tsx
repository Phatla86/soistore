import type { ReactNode } from 'react';
import { useI18n } from '../contexts/LanguageContext';
import { BrandLogo } from './BrandLogo';
import { LanguageToggle } from './LanguageToggle';

export interface PortalLoginViewProps {
  title: string;
  subtitle: string;
  brandName?: string;
  onExitToStore?: () => void;
  exitLabel?: string;
  topSlot?: ReactNode;
  footerSlot?: ReactNode;
  children: ReactNode;
}

export function PortalLoginView({
  title,
  subtitle,
  brandName = 'SỢI STORE',
  onExitToStore,
  exitLabel,
  topSlot,
  footerSlot,
  children,
}: PortalLoginViewProps) {
  const { t } = useI18n();
  const resolvedExitLabel = exitLabel ?? t('common.backToStorefront');

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F8] px-4 py-10 text-neutral-900 dark:bg-zinc-950 dark:text-zinc-100">
      <div className="relative w-full max-w-sm rounded-xl border border-gray-200 bg-white p-6 pt-12 shadow-xs dark:border-zinc-800 dark:bg-zinc-900 sm:p-8 sm:pt-12">
        <div className="absolute right-3 top-3">
          <LanguageToggle compact />
        </div>

        <div className="flex justify-center">
          <BrandLogo brandName={brandName} size="sm" />
        </div>

        <div className="mt-6 text-center">
          <h1 className="font-display text-xl font-semibold tracking-tight text-neutral-900 dark:text-zinc-100">
            {title}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-neutral-500 dark:text-zinc-400">
            {subtitle}
          </p>
        </div>

        {topSlot ? <div className="mt-5">{topSlot}</div> : null}

        <div className="mt-6">{children}</div>

        {footerSlot ? (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 border-t border-gray-100 pt-4 dark:border-zinc-800">
            {footerSlot}
          </div>
        ) : null}

        {onExitToStore ? (
          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={onExitToStore}
              className="text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              ← {resolvedExitLabel}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
