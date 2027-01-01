import React, { useMemo, useState } from 'react';
import { Check, Ruler } from 'lucide-react';
import { useI18n } from '../../contexts/LanguageContext';
import type { SizeFitPreference, SizeOption } from '../../types';
import { recommendTeeSize } from '../../utils/sizeRecommender';

interface SizeRecommenderCardProps {
  availableSizes: SizeOption[];
  selectedSize: SizeOption;
  onSelectSize: (size: SizeOption) => void;
  heightCm?: number;
  weightKg?: number;
  fitStyle?: SizeFitPreference;
  onHeightChange?: (heightCm: number) => void;
  onWeightChange?: (weightKg: number) => void;
  onFitStyleChange?: (fitStyle: SizeFitPreference) => void;
}

const FIT_OPTIONS: Array<{ value: SizeFitPreference; labelVi: string; labelEn: string }> = [
  { value: 'fitted', labelVi: 'Vừa người', labelEn: 'Fitted' },
  { value: 'regular', labelVi: 'Thoải mái', labelEn: 'Regular' },
  { value: 'oversize', labelVi: 'Oversize', labelEn: 'Oversize' },
];

export const SizeRecommenderCard: React.FC<SizeRecommenderCardProps> = ({
  availableSizes,
  selectedSize,
  onSelectSize,
  heightCm: controlledHeight,
  weightKg: controlledWeight,
  fitStyle: controlledFit,
  onHeightChange,
  onWeightChange,
  onFitStyleChange,
}) => {
  const { language, tr } = useI18n();
  const [internalHeight, setInternalHeight] = useState<number>(170);
  const [internalWeight, setInternalWeight] = useState<number>(63);
  const [internalFit, setInternalFit] = useState<SizeFitPreference>('regular');

  const heightCm = controlledHeight ?? internalHeight;
  const weightKg = controlledWeight ?? internalWeight;
  const fit = controlledFit ?? internalFit;

  const setHeightCm = (next: number) => {
    setInternalHeight(next);
    onHeightChange?.(next);
  };

  const setWeightKg = (next: number) => {
    setInternalWeight(next);
    onWeightChange?.(next);
  };

  const setFit = (next: SizeFitPreference) => {
    setInternalFit(next);
    onFitStyleChange?.(next);
  };

  const result = useMemo(
    () =>
      recommendTeeSize(heightCm, weightKg, {
        fit,
        availableSizes,
        lang: language,
      }),
    [heightCm, weightKg, fit, availableSizes, language],
  );

  const isSelected = selectedSize === result.size;

  return (
    <div
      className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50/90 p-4 dark:border-zinc-800 dark:bg-zinc-900"
      data-testid="size-recommender-card"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
            <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-stone-900 dark:text-zinc-100">
              {tr('Chọn Size Theo Dáng', 'Size & Fit Finder')}
            </p>
            <p className="text-[11px] text-stone-500 dark:text-zinc-400">
              {tr(
                'Nhập chiều cao, cân nặng & gu mặc để chọn chuẩn phom ngay',
                'Enter your height, weight & preferred fit for an instant size match',
              )}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-stone-600 dark:text-zinc-400">
            {tr('Chiều cao (cm)', 'Height (cm)')}
          </span>
          <input
            type="number"
            min={140}
            max={210}
            value={heightCm}
            onChange={(e) => setHeightCm(Number(e.target.value) || 140)}
            data-testid="size-rec-height"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-stone-900 tabular-nums focus:border-stone-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-stone-600 dark:text-zinc-400">
            {tr('Cân nặng (kg)', 'Weight (kg)')}
          </span>
          <input
            type="number"
            min={35}
            max={130}
            value={weightKg}
            onChange={(e) => setWeightKg(Number(e.target.value) || 35)}
            data-testid="size-rec-weight"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-stone-900 tabular-nums focus:border-stone-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
          />
        </label>
      </div>

      <div>
        <span className="mb-1.5 block text-[11px] font-semibold text-stone-600 dark:text-zinc-400">
          {tr('Gu mặc của bạn', 'Preferred Fit')}
        </span>
        <div className="grid grid-cols-3 gap-2">
          {FIT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={fit === opt.value}
              onClick={() => setFit(opt.value)}
              data-testid={`size-rec-fit-${opt.value}`}
              className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
                fit === opt.value
                  ? 'border-stone-900 bg-stone-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-500'
              }`}
            >
              {language === 'en' ? opt.labelEn : opt.labelVi}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-3 dark:border-zinc-800 dark:bg-zinc-950 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-xs text-stone-500 dark:text-zinc-400">
              {tr('Đề xuất chuẩn nhất:', 'Recommended fit:')}
            </span>
            <span
              className="inline-flex items-center rounded-md bg-stone-900 px-2.5 py-0.5 text-sm font-extrabold tracking-wider text-white dark:bg-zinc-100 dark:text-zinc-900"
              data-testid="size-rec-result"
            >
              Size {result.size}
            </span>
          </div>
          <p className="text-[11px] text-stone-600 dark:text-zinc-300">{result.reason}</p>
          <p className="font-mono text-[11px] text-stone-500 tabular-nums dark:text-zinc-400">
            {tr(
              `Ngực ~${result.chestEstimateCm} · Dài ~${result.lengthEstimateCm}`,
              `Chest ~${result.chestEstimateCm} · Length ~${result.lengthEstimateCm}`,
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onSelectSize(result.size)}
          disabled={!result.isAvailable}
          data-testid="size-rec-apply"
          className={`inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
            !result.isAvailable
              ? 'cursor-not-allowed bg-stone-200 text-stone-500 dark:bg-zinc-800 dark:text-zinc-500'
              : isSelected
                ? 'bg-emerald-600 text-white'
                : 'bg-stone-900 text-white hover:bg-stone-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200'
          }`}
        >
          {isSelected ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
          {!result.isAvailable
            ? tr(`Size ${result.size} tạm hết`, `Size ${result.size} sold out`)
            : isSelected
              ? tr(`Đang chọn Size ${result.size}`, `Size ${result.size} Selected`)
              : tr(`Chọn nhanh Size ${result.size}`, `Select Size ${result.size}`)}
        </button>
      </div>
    </div>
  );
};
