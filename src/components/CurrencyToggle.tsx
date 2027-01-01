import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import type { CurrencyCode } from '../utils/currency';

export interface CurrencyToggleProps {
  className?: string;
  compact?: boolean;
  tone?: 'light' | 'dark';
  onChange?: (next: CurrencyCode) => void;
}

export function CurrencyToggle({
  className = '',
  compact = false,
  tone = 'light',
  onChange,
}: CurrencyToggleProps) {
  const { currency, setCurrency } = useCurrency();
  const { tr } = useI18n();

  const handleSelect = (next: CurrencyCode) => {
    if (next === currency) return;
    setCurrency(next);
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
      aria-label={tr('Chuyển đơn vị tiền tệ', 'Switch currency')}
      className={`${className || 'inline-flex'} min-h-[32px] shrink-0 items-center rounded-md border p-0.5 text-xs font-medium leading-none transition-colors duration-150 ${containerTone}`}
    >
      <button
        type="button"
        onClick={() => handleSelect('VND')}
        aria-pressed={currency === 'VND'}
        aria-label={tr('Hiển thị giá bằng VND', 'Show prices in VND')}
        className={`inline-flex min-h-[26px] items-center justify-center rounded-[4px] font-medium transition-colors duration-150 tabular-nums whitespace-nowrap ${
          compact ? 'px-1.5 text-[11px]' : 'px-2 text-xs'
        } ${getButtonTone(currency === 'VND')}`}
      >
        VND
      </button>
      <button
        type="button"
        onClick={() => handleSelect('USD')}
        aria-pressed={currency === 'USD'}
        aria-label={tr('Hiển thị giá bằng USD', 'Show prices in USD')}
        className={`inline-flex min-h-[26px] items-center justify-center rounded-[4px] font-medium transition-colors duration-150 tabular-nums whitespace-nowrap ${
          compact ? 'px-1.5 text-[11px]' : 'px-2 text-xs'
        } ${getButtonTone(currency === 'USD')}`}
      >
        USD
      </button>
    </div>
  );
}
