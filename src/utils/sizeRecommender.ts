import type { SizeFitPreference, SizeOption } from '../types';

export interface SizeRecommendationInput {
  heightCm: number;
  weightKg: number;
  fit: SizeFitPreference;
  availableSizes?: SizeOption[];
}

export interface SizeRecommendationResult {
  size: SizeOption;
  baseSize: SizeOption;
  fitLabel: string;
  reason: string;
  chestEstimateCm: string;
  lengthEstimateCm: string;
  isAvailable: boolean;
}

const ORDERED_SIZES: SizeOption[] = ['S', 'M', 'L', 'XL'];

const SIZE_MEASUREMENTS: Record<SizeOption, { chest: string; length: string }> = {
  S: { chest: '104 – 108 cm', length: '66 – 68 cm' },
  M: { chest: '110 – 114 cm', length: '69 – 71 cm' },
  L: { chest: '116 – 120 cm', length: '72 – 74 cm' },
  XL: { chest: '122 – 126 cm', length: '75 – 77 cm' },
  XXL: { chest: '128 – 132 cm', length: '77 – 79 cm' },
};

const FIT_LABELS: Record<SizeFitPreference, string> = {
  fitted: 'Vừa người (Gọn gàng)',
  regular: 'Thoải mái (Chuẩn phom)',
  oversize: 'Oversize (Rộng vai)',
};

function computeBaseSizeIndex(heightCm: number, weightKg: number): number {
  const h = Math.min(205, Math.max(145, heightCm));
  const w = Math.min(120, Math.max(38, weightKg));

  let weightScore = 0;
  if (w < 55) weightScore = 0;
  else if (w < 65) weightScore = 1;
  else if (w < 75) weightScore = 2;
  else weightScore = 3;

  let heightScore = 0;
  if (h < 163) heightScore = 0;
  else if (h < 172) heightScore = 1;
  else if (h < 180) heightScore = 2;
  else heightScore = 3;

  const combined = Math.round(weightScore * 0.65 + heightScore * 0.35);
  return Math.min(ORDERED_SIZES.length - 1, Math.max(0, combined));
}

export function recommendTShirtSize(input: SizeRecommendationInput): SizeRecommendationResult {
  const heightCm = Number.isFinite(input.heightCm) ? Math.min(210, Math.max(140, Math.round(input.heightCm))) : 168;
  const weightKg = Number.isFinite(input.weightKg) ? Math.min(130, Math.max(35, Math.round(input.weightKg))) : 60;
  const fit: SizeFitPreference =
    input.fit === 'fitted' || input.fit === 'oversize' ? input.fit : 'regular';

  const baseIdx = computeBaseSizeIndex(heightCm, weightKg);
  const baseSize = ORDERED_SIZES[baseIdx];

  let adjustedIdx = baseIdx;
  if (fit === 'oversize') {
    adjustedIdx = Math.min(ORDERED_SIZES.length - 1, baseIdx + 1);
  } else if (fit === 'fitted' && baseIdx > 0 && weightKg <= 68 && heightCm <= 175) {
    adjustedIdx = baseIdx - 1;
  }

  const size = ORDERED_SIZES[adjustedIdx];
  const measurements = SIZE_MEASUREMENTS[size];
  const isAvailable =
    !Array.isArray(input.availableSizes) ||
    input.availableSizes.length === 0 ||
    input.availableSizes.includes(size);

  const fitDescription =
    fit === 'oversize'
      ? `Tăng phom rộng vai so với cỡ chuẩn (${baseSize}) để tạo độ rũ boxy đẹp.`
      : fit === 'fitted'
        ? `Ôm gọn vai và thân áo, tôn dáng sạch sẽ với số đo ${heightCm}cm / ${weightKg}kg.`
        : `Cân đối vai và chiều dài thân áo cho dáng ${heightCm}cm / ${weightKg}kg.`;

  return {
    size,
    baseSize,
    fitLabel: FIT_LABELS[fit],
    reason: fitDescription,
    chestEstimateCm: measurements.chest,
    lengthEstimateCm: measurements.length,
    isAvailable,
  };
}
