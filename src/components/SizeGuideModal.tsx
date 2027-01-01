import { useEffect, useMemo, useState } from 'react';
import { Check, Ruler, X } from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { recommendTeeSize } from '../utils/sizeRecommender';
import type { SizeFitPreference, SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';

interface SizeGuideModalProps {
  open: boolean;
  onClose: () => void;
  fit: string;
  availableSizes: SizeOption[];
  onApplySize: (size: SizeOption) => void;
  heightCm?: number;
  weightKg?: number;
  fitStyle?: SizeFitPreference;
  onHeightChange?: (heightCm: number) => void;
  onWeightChange?: (weightKg: number) => void;
  onFitStyleChange?: (fitStyle: SizeFitPreference) => void;
}

type SizeGuideTab = 'recommend' | 'table';

interface SizeSpecRow {
  size: SizeOption;
  chest: string;
  length: string;
  shoulder: string;
}

const SIZE_SPECS: SizeSpecRow[] = [
  { size: 'S', chest: '52 cm', length: '67 cm', shoulder: '47 cm' },
  { size: 'M', chest: '55 cm', length: '70 cm', shoulder: '49 cm' },
  { size: 'L', chest: '58 cm', length: '73 cm', shoulder: '51 cm' },
  { size: 'XL', chest: '61 cm', length: '75 cm', shoulder: '53 cm' },
];

const FIT_CHOICES: Array<{ id: SizeFitPreference; labelVi: string; labelEn: string }> = [
  { id: 'fitted', labelVi: 'Vừa người', labelEn: 'Fitted' },
  { id: 'regular', labelVi: 'Thoải mái', labelEn: 'Regular' },
  { id: 'oversize', labelVi: 'Oversize', labelEn: 'Oversize' },
];

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function SizeGuideModal({
  open,
  onClose,
  fit,
  availableSizes,
  onApplySize,
  heightCm: controlledHeight,
  weightKg: controlledWeight,
  fitStyle: controlledFit,
  onHeightChange,
  onWeightChange,
  onFitStyleChange,
}: SizeGuideModalProps) {
  const { language, tr } = useI18n();
  const safeAvailableSizes = useMemo(
    () =>
      Array.isArray(availableSizes) && availableSizes.length > 0
        ? availableSizes
        : (['S', 'M', 'L', 'XL'] as SizeOption[]),
    [availableSizes],
  );

  const [activeTab, setActiveTab] = useState<SizeGuideTab>('recommend');
  const [internalHeight, setInternalHeight] = useState(170);
  const [internalWeight, setInternalWeight] = useState(63);
  const [internalFit, setInternalFit] = useState<SizeFitPreference>('regular');

  const heightCm = controlledHeight ?? internalHeight;
  const weightKg = controlledWeight ?? internalWeight;
  const fitPreference = controlledFit ?? internalFit;

  const setHeightCm = (next: number) => {
    setInternalHeight(next);
    onHeightChange?.(next);
  };

  const setWeightKg = (next: number) => {
    setInternalWeight(next);
    onWeightChange?.(next);
  };

  const setFitPreference = (next: SizeFitPreference) => {
    setInternalFit(next);
    onFitStyleChange?.(next);
  };

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const recommendation = useMemo(
    () =>
      recommendTeeSize(heightCm, weightKg, {
        fit: fitPreference,
        availableSizes: safeAvailableSizes,
        lang: language,
      }),
    [heightCm, weightKg, fitPreference, safeAvailableSizes, language],
  );

  if (!open) return null;

  const recommendedSize = recommendation.size;
  const canApply = safeAvailableSizes.includes(recommendedSize);
  const fallbackSize = canApply ? recommendedSize : safeAvailableSizes[0];
  const activeFitLabel =
    FIT_CHOICES.find((f) => f.id === fitPreference)?.[language === 'en' ? 'labelEn' : 'labelVi'] ||
    (language === 'en' ? 'Regular' : 'Thoải mái');

  const handleApply = () => {
    onApplySize(fallbackSize);
    onClose();
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="size-guide-title"
        onClick={onClose}
      >
        <div
          className="soi-modal-in relative w-full max-w-md rounded-xl border border-neutral-200 bg-white p-5 text-neutral-900 shadow-xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 sm:p-6"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Đóng hướng dẫn chọn size', 'Close size guide')}
            data-testid="size-guide-close"
            className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white dark:focus-visible:ring-zinc-300"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2.5 pr-12">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-neutral-50 text-neutral-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
              <Ruler className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="size-guide-title"
                className="font-display text-base font-semibold text-neutral-900 dark:text-zinc-100 sm:text-lg"
              >
                {tr('Hướng dẫn chọn size', 'Size Guide')}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-zinc-400">
                {tr('Phom áo:', 'Fit:')} {fit || tr('Tiêu chuẩn', 'Standard')}
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label={tr('Chế độ xem hướng dẫn size', 'Size guide view mode')}
            className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-zinc-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'recommend'}
              onClick={() => setActiveTab('recommend')}
              className={`min-h-[36px] whitespace-nowrap rounded-md px-2 text-xs font-medium transition-colors ${
                activeTab === 'recommend'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-zinc-950 dark:text-white'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {tr('Gợi ý theo dáng người', 'Size Finder')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'table'}
              onClick={() => setActiveTab('table')}
              className={`min-h-[36px] whitespace-nowrap rounded-md px-2 text-xs font-medium transition-colors ${
                activeTab === 'table'
                  ? 'bg-white text-neutral-900 shadow-xs dark:bg-zinc-950 dark:text-white'
                  : 'text-neutral-600 hover:text-neutral-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {tr('Bảng thông số áo', 'Measurement Chart')}
            </button>
          </div>

          {activeTab === 'recommend' ? (
            <div className="mt-5 space-y-5">
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label htmlFor="sg-height-range" className="font-medium text-neutral-800 dark:text-zinc-200">
                      {tr('Chiều cao', 'Height')}
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="sg-height-input"
                        type="number"
                        min={150}
                        max={190}
                        value={heightCm}
                        onChange={(event) => setHeightCm(clampNumber(Number(event.target.value), 150, 190, 170))}
                        aria-label={tr('Nhập chiều cao (cm)', 'Enter height (cm)')}
                        className="h-8 w-[68px] rounded-md border border-neutral-200 bg-neutral-50 px-2.5 text-center font-mono text-xs font-semibold text-neutral-900 tabular-nums [appearance:textfield] focus:border-neutral-900 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <span className="text-neutral-500 dark:text-zinc-400">cm</span>
                    </div>
                  </div>
                  <input
                    id="sg-height-range"
                    type="range"
                    min={150}
                    max={190}
                    step={1}
                    value={Math.min(190, Math.max(150, heightCm))}
                    onChange={(event) => setHeightCm(Number(event.target.value))}
                    className="mt-2 h-1.5 w-full cursor-pointer accent-neutral-900 dark:accent-zinc-100"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-neutral-400 tabular-nums dark:text-zinc-500">
                    <span>150 cm</span>
                    <span>190 cm</span>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label htmlFor="sg-weight-range" className="font-medium text-neutral-800 dark:text-zinc-200">
                      {tr('Cân nặng', 'Weight')}
                    </label>
                    <div className="flex items-center gap-1">
                      <input
                        id="sg-weight-input"
                        type="number"
                        min={40}
                        max={100}
                        value={weightKg}
                        onChange={(event) => setWeightKg(clampNumber(Number(event.target.value), 40, 100, 63))}
                        aria-label={tr('Nhập cân nặng (kg)', 'Enter weight (kg)')}
                        className="h-8 w-[68px] rounded-md border border-neutral-200 bg-neutral-50 px-2.5 text-center font-mono text-xs font-semibold text-neutral-900 tabular-nums [appearance:textfield] focus:border-neutral-900 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <span className="text-neutral-500 dark:text-zinc-400">kg</span>
                    </div>
                  </div>
                  <input
                    id="sg-weight-range"
                    type="range"
                    min={40}
                    max={100}
                    step={1}
                    value={Math.min(100, Math.max(40, weightKg))}
                    onChange={(event) => setWeightKg(Number(event.target.value))}
                    className="mt-2 h-1.5 w-full cursor-pointer accent-neutral-900 dark:accent-zinc-100"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-neutral-400 tabular-nums dark:text-zinc-500">
                    <span>40 kg</span>
                    <span>100 kg</span>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-neutral-800 dark:text-zinc-200">
                    {tr('Độ rộng mong muốn', 'Preferred Fit')}
                  </p>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {FIT_CHOICES.map((option) => {
                      const active = fitPreference === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          data-testid={`size-guide-fit-${option.id}`}
                          onClick={() => setFitPreference(option.id)}
                          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors ${
                            active
                              ? 'border-neutral-900 bg-neutral-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                              : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-500'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />}
                          <span>{language === 'en' ? option.labelEn : option.labelVi}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-neutral-500 dark:text-zinc-400">
                      {heightCm} cm · {weightKg} kg · {activeFitLabel}
                    </p>
                    <p
                      className="mt-0.5 font-display text-xl font-semibold text-neutral-900 tabular-nums dark:text-zinc-100"
                      data-testid="size-guide-modal-result"
                    >
                      {tr(`Gợi ý: Size ${recommendedSize}`, `Recommended: Size ${recommendedSize}`)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleApply}
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-neutral-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                  >
                    {canApply
                      ? tr('Chọn Size này', 'Apply Size')
                      : tr(`Chọn Size ${fallbackSize}`, `Select Size ${fallbackSize}`)}
                  </button>
                </div>
                {!canApply && (
                  <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
                    {tr(
                      `Mẫu này hiện không có size ${recommendedSize}. Hệ thống sẽ chọn size gần nhất (${fallbackSize}).`,
                      `Size ${recommendedSize} is unavailable for this item. Closest available size (${fallbackSize}) will be selected.`,
                    )}
                  </p>
                )}
                <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-zinc-400">
                  {recommendation.reason}
                </p>
              </div>
            </div>
          ) : (
            <div className="mt-5">
              <div className="overflow-hidden rounded-lg border border-neutral-200 dark:border-zinc-800">
                <table className="w-full table-fixed text-left text-xs tabular-nums">
                  <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                    <tr>
                      <th className="w-[16%] px-3 py-2.5 font-semibold">Size</th>
                      <th className="w-[28%] px-2 py-2.5 font-semibold">{tr('Ngang ngực', 'Chest')}</th>
                      <th className="w-[28%] px-2 py-2.5 font-semibold">{tr('Dài áo', 'Length')}</th>
                      <th className="w-[28%] px-2 py-2.5 font-semibold">{tr('Rộng vai', 'Shoulder')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200/80 dark:divide-zinc-800">
                    {SIZE_SPECS.map((row) => {
                      const isRecommended = row.size === recommendedSize;
                      const isAvailable = safeAvailableSizes.includes(row.size);
                      return (
                        <tr
                          key={row.size}
                          className={
                            isRecommended
                              ? 'bg-neutral-900/[0.04] font-semibold text-neutral-900 dark:bg-white/10 dark:text-white'
                              : isAvailable
                                ? 'text-neutral-700 dark:text-zinc-300'
                                : 'text-neutral-400 dark:text-zinc-600'
                          }
                        >
                          <td className="px-3 py-3 font-medium text-neutral-900 dark:text-zinc-100">{row.size}</td>
                          <td className="px-2 py-3">{row.chest}</td>
                          <td className="px-2 py-3">{row.length}</td>
                          <td className="px-2 py-3">{row.shoulder}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-neutral-500 dark:text-zinc-400">
                {tr(
                  'Sai số thực tế ±1–1.5 cm tùy đợt dệt vải. Đổi size miễn phí trong 7 ngày nếu mặc chưa vừa.',
                  'Actual measurements may vary by ±1–1.5 cm across fabric batches. Free 7-day size exchange if the fit is not right.',
                )}
              </p>
            </div>
          )}
        </div>
      </div>
    </BodyPortal>
  );
}
