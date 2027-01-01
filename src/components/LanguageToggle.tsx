import { useI18n } from '../contexts/LanguageContext';
import type { AppLanguage } from '../utils/localeDetection';

export interface LanguageToggleProps {
  className?: string;
  compact?: boolean;
  tone?: 'light' | 'dark';
  onChange?: (next: AppLanguage) => void;
}

export function LanguageToggle({
  className = '',
  compact = false,
  tone = 'light',
  onChange,
}: LanguageToggleProps) {
  const { language, setLanguage, t } = useI18n();

  const handleSelect = (next: AppLanguage) => {
    if (next === language) return;
    setLanguage(next);
    onChange?.(next);
  };

  const containerTone =
    tone === 'dark'
      ? 'border-white/20 bg-white/10'
      : 'border-black/15 bg-white dark:border-[#27272A] dark:bg-[#18181B]';

  const getButtonTone = (active: boolean) => {
    if (tone === 'dark') {
      return active
        ? 'bg-white text-[#141414]'
        : 'text-zinc-200 hover:bg-white/10 hover:text-white';
    }
    return active
      ? 'bg-[#141414] text-[#FAFAF8] dark:bg-[#FAFAFA] dark:text-[#09090B]'
      : 'text-[#5C5C58] hover:text-[#141414] dark:text-zinc-400 dark:hover:text-[#FAFAFA]';
  };

  return (
    <div
      role="group"
      aria-label={t('common.switchLanguage')}
      className={`${className || 'inline-flex'} min-h-[32px] shrink-0 items-center rounded-md border p-0.5 text-xs font-medium leading-none transition-colors duration-150 ${containerTone}`}
    >
      <button
        type="button"
        onClick={() => handleSelect('vi')}
        aria-pressed={language === 'vi'}
        aria-label={t('common.languageVi')}
        className={`inline-flex min-h-[26px] items-center justify-center rounded-[4px] font-medium transition-colors duration-150 tabular-nums ${
          compact ? 'px-1.5 text-[11px]' : 'px-2 text-xs'
        } ${getButtonTone(language === 'vi')}`}
      >
        VI
      </button>
      <button
        type="button"
        onClick={() => handleSelect('en')}
        aria-pressed={language === 'en'}
        aria-label={t('common.languageEn')}
        className={`inline-flex min-h-[26px] items-center justify-center rounded-[4px] font-medium transition-colors duration-150 tabular-nums ${
          compact ? 'px-1.5 text-[11px]' : 'px-2 text-xs'
        } ${getButtonTone(language === 'en')}`}
      >
        EN
      </button>
    </div>
  );
}
