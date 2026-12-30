import React, { useMemo, useState } from 'react';
import { Check, Ruler } from 'lucide-react';
import type { SizeFitPreference, SizeOption } from '../../types';
import { recommendTShirtSize } from '../../utils/sizeRecommender';

interface SizeRecommenderCardProps {
  availableSizes: SizeOption[];
  selectedSize: SizeOption;
  onSelectSize: (size: SizeOption) => void;
}

const FIT_OPTIONS: Array<{ value: SizeFitPreference; label: string }> = [
  { value: 'fitted', label: 'Vừa người' },
  { value: 'regular', label: 'Thoải mái' },
  { value: 'oversize', label: 'Oversize' },
];

export const SizeRecommenderCard: React.FC<SizeRecommenderCardProps> = ({
  availableSizes,
  selectedSize,
  onSelectSize,
}) => {
  const [heightCm, setHeightCm] = useState<number>(170);
  const [weightKg, setWeightKg] = useState<number>(63);
  const [fit, setFit] = useState<SizeFitPreference>('regular');

  const result = useMemo(
    () =>
      recommendTShirtSize({
        heightCm,
        weightKg,
        fit,
        availableSizes,
      }),
    [heightCm, weightKg, fit, availableSizes],
  );

  const isSelected = selectedSize === result.size;

  return (
    <div
      className="rounded-2xl border border-stone-200 bg-stone-50/90 p-4 space-y-3"
      data-testid="size-recommender-card"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-900 text-white">
            <Ruler className="h-3.5 w-3.5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-stone-900">
              Gợi ý chọn Size tự động
            </p>
            <p className="text-[11px] text-stone-500">
              Nhập chiều cao, cân nặng &amp; gu mặc để chọn chuẩn phom ngay
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-stone-600">Chiều cao (cm)</span>
          <input
            type="number"
            min={140}
            max={210}
            value={heightCm}
            onChange={(e) => setHeightCm(Number(e.target.value) || 140)}
            data-testid="size-rec-height"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-900 focus:border-stone-900 focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[11px] font-semibold text-stone-600">Cân nặng (kg)</span>
          <input
            type="number"
            min={35}
            max={130}
            value={weightKg}
            onChange={(e) => setWeightKg(Number(e.target.value) || 35)}
            data-testid="size-rec-weight"
            className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-semibold text-stone-900 focus:border-stone-900 focus:outline-none"
          />
        </label>
      </div>

      <div>
        <span className="mb-1.5 block text-[11px] font-semibold text-stone-600">Gu mặc của bạn</span>
        <div className="grid grid-cols-3 gap-2">
          {FIT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setFit(opt.value)}
              data-testid={`size-rec-fit-${opt.value}`}
              className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                fit === opt.value
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-stone-400'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-xs text-stone-500">Đề xuất chuẩn nhất:</span>
            <span
              className="inline-flex items-center rounded-md bg-stone-900 px-2.5 py-0.5 text-sm font-extrabold tracking-wider text-white"
              data-testid="size-rec-result"
            >
              Size {result.size}
            </span>
          </div>
          <p className="text-[11px] text-stone-600">{result.reason}</p>
          <p className="text-[11px] font-mono text-stone-500">
            Ngực ~{result.chestEstimateCm} · Dài ~{result.lengthEstimateCm}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onSelectSize(result.size)}
          disabled={!result.isAvailable}
          data-testid="size-rec-apply"
          className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
            !result.isAvailable
              ? 'bg-stone-200 text-stone-500 cursor-not-allowed'
              : isSelected
                ? 'bg-emerald-600 text-white'
                : 'bg-stone-900 text-white hover:bg-stone-800'
          }`}
        >
          {isSelected ? <Check className="h-3.5 w-3.5" /> : null}
          {!result.isAvailable
            ? `Size ${result.size} tạm hết`
            : isSelected
              ? `Đang chọn Size ${result.size}`
              : `Chọn nhanh Size ${result.size}`}
        </button>
      </div>
    </div>
  );
};
