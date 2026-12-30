import { useEffect, useMemo, useState } from 'react';
import { Ruler, X } from 'lucide-react';
import { recommendSize } from '../utils/commerce';
import type { SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';

interface SizeGuideModalProps {
  open: boolean;
  onClose: () => void;
  fit: string;
  availableSizes: SizeOption[];
  onApplySize: (size: SizeOption) => void;
}

const SIZE_TABLE: Array<{ size: SizeOption; height: string; weight: string; chest: string; length: string }> = [
  { size: 'S', height: '155–163 cm', weight: '45–54 kg', chest: '52 cm', length: '66 cm' },
  { size: 'M', height: '162–170 cm', weight: '55–64 kg', chest: '55 cm', length: '69 cm' },
  { size: 'L', height: '169–177 cm', weight: '65–74 kg', chest: '58 cm', length: '72 cm' },
  { size: 'XL', height: '176–184 cm', weight: '75–85 kg', chest: '61 cm', length: '74 cm' },
  { size: 'XXL', height: '182–192 cm', weight: '86–98 kg', chest: '64 cm', length: '76 cm' },
];

export function SizeGuideModal({
  open,
  onClose,
  fit,
  availableSizes,
  onApplySize,
}: SizeGuideModalProps) {
  const [heightCm, setHeightCm] = useState(168);
  const [weightKg, setWeightKg] = useState(62);

  const result = useMemo(
    () => recommendSize(heightCm, weightKg, fit, availableSizes),
    [heightCm, weightKg, fit, availableSizes],
  );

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
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="size-guide-title"
      onClick={onClose}
    >
      <div
        className="soi-modal-in w-full max-w-lg rounded-2xl border border-[#E4E4E0] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F7F7F5] text-[#141413]">
              <Ruler className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="size-guide-title" className="font-display text-lg font-bold text-[#141413]">
                Gợi ý chọn size thông minh
              </h2>
              <p className="text-xs text-[#5C5C58]">Phom áo: {fit}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng chọn size"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5C5C58] hover:bg-[#F7F7F5] hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sg-height" className="flex justify-between text-xs font-semibold text-[#141413]">
              <span>Chiều cao</span>
              <span className="font-mono text-[#1D4ED8] tabular-nums">{heightCm} cm</span>
            </label>
            <input
              id="sg-height"
              type="range"
              min={145}
              max={198}
              value={heightCm}
              onChange={(e) => setHeightCm(Number(e.target.value))}
              className="mt-2 w-full accent-[#1D4ED8]"
            />
          </div>
          <div>
            <label htmlFor="sg-weight" className="flex justify-between text-xs font-semibold text-[#141413]">
              <span>Cân nặng</span>
              <span className="font-mono text-[#1D4ED8] tabular-nums">{weightKg} kg</span>
            </label>
            <input
              id="sg-weight"
              type="range"
              min={38}
              max={115}
              value={weightKg}
              onChange={(e) => setWeightKg(Number(e.target.value))}
              className="mt-2 w-full accent-[#1D4ED8]"
            />
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-[#1D4ED8]/20 bg-[#1D4ED8]/5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-[#5C5C58]">Size phù hợp nhất với bạn</p>
              <p className="mt-0.5 font-display text-2xl font-bold text-[#1D4ED8]">
                Size {result.size}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onApplySize(result.size as SizeOption);
                onClose();
              }}
              className="inline-flex h-10 items-center rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
            >
              Chọn size {result.size}
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#3F3F3C]">{result.note}</p>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-[#E4E4E0] text-[#5C5C58]">
              <tr>
                <th className="py-2 font-semibold">Size</th>
                <th className="py-2 font-semibold">Chiều cao</th>
                <th className="py-2 font-semibold">Cân nặng</th>
                <th className="py-2 font-semibold">Rộng ngực</th>
                <th className="py-2 font-semibold">Dài áo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECE8]">
              {SIZE_TABLE.filter((row) => availableSizes.includes(row.size)).map((row) => {
                const active = row.size === result.size;
                return (
                  <tr key={row.size} className={active ? 'bg-[#1D4ED8]/5 font-semibold text-[#1D4ED8]' : 'text-[#3F3F3C]'}>
                    <td className="py-2 font-mono">{row.size}</td>
                    <td className="py-2">{row.height}</td>
                    <td className="py-2">{row.weight}</td>
                    <td className="py-2 font-mono">{row.chest}</td>
                    <td className="py-2 font-mono">{row.length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      </div>
    </BodyPortal>
  );
}
