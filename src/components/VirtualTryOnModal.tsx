import { useEffect, useState } from 'react';
import { Camera, Check, Move, Ruler, SlidersHorizontal, Upload, X } from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { formatColorLabel } from '../utils/commerce';
import { prepareImageDataUrlForUpload } from '../utils/mediaUpload';
import type { Product, SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';

interface VirtualTryOnModalProps {
  open: boolean;
  onClose: () => void;
  product: Product;
  selectedColor: string;
  selectedSize: SizeOption;
  productImageUrl: string;
  onApplyAndAdd: (size: SizeOption, addNow: boolean) => void;
}

interface TryOnAnalysisResult {
  recommendedSize: string;
  fitVerdict: string;
  shoulderAnalysis: string;
  colorMatchScore: number;
  colorMatchNote: string;
  stylingTips: string[];
}

export function VirtualTryOnModal({
  open,
  onClose,
  product,
  selectedColor,
  selectedSize,
  productImageUrl,
  onApplyAndAdd,
}: VirtualTryOnModalProps) {
  const { language } = useI18n();
  const isEn = language === 'en';
  const displayColor = formatColorLabel(selectedColor, language);

  const [portraitDataUrl, setPortraitDataUrl] = useState<string>('');
  const [uploadError, setUploadError] = useState('');
  const [tryingSize, setTryingSize] = useState<SizeOption>(selectedSize);
  const [heightCm, setHeightCm] = useState(168);
  const [weightKg, setWeightKg] = useState(60);

  // Interactive visual tee-overlay adjustments over customer portrait
  const [overlayScale, setOverlayScale] = useState(62);
  const [overlayOffsetY, setOverlayOffsetY] = useState(48);
  const [overlayOffsetX, setOverlayOffsetX] = useState(50);
  const [overlayOpacity, setOverlayOpacity] = useState(84);
  const [blendMultiply, setBlendMultiply] = useState(true);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const [result, setResult] = useState<TryOnAnalysisResult | null>(null);

  useEffect(() => {
    if (open) {
      setTryingSize(selectedSize);
      setAnalysisError('');
    }
  }, [open, selectedSize]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handlePhotoChange = async (file: File | undefined) => {
    if (!file) return;
    setUploadError('');
    setAnalysisError('');
    setResult(null);

    try {
      const dataUrl = await prepareImageDataUrlForUpload(file, { maxDim: 1200, quality: 0.86 });
      setPortraitDataUrl(dataUrl);
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Unable to load image.'
            : 'Lỗi tải ảnh.',
      );
    }
  };

  const handleAnalyzeFit = async () => {
    setAnalysisError('');
    if (!portraitDataUrl) {
      setAnalysisError(
        isEn
          ? 'Please upload a portrait or upper-body photo before running fit analysis.'
          : 'Vui lòng tải ảnh chân dung / nửa thân trên trước khi phân tích dáng áo.',
      );
      return;
    }
    setAnalyzing(true);
    try {
      const resp = await fetch('/api/ai/try-on', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: portraitDataUrl,
          productName: product.name,
          fit: product.fit,
          material: product.material,
          color: selectedColor,
          size: tryingSize,
          heightCm,
          weightKg,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as Partial<TryOnAnalysisResult> & { error?: string };
      if (!resp.ok || !data.recommendedSize) {
        throw new Error(
          data.error ||
            (isEn
              ? 'Could not analyze this photo right now.'
              : 'Chưa phân tích được ảnh lúc này.'),
        );
      }
      setResult({
        recommendedSize: String(data.recommendedSize || tryingSize),
        fitVerdict: String(data.fitVerdict || ''),
        shoulderAnalysis: String(data.shoulderAnalysis || ''),
        colorMatchScore: Number.isFinite(Number(data.colorMatchScore)) ? Math.min(10, Math.max(1, Number(data.colorMatchScore))) : 8,
        colorMatchNote: String(data.colorMatchNote || ''),
        stylingTips: Array.isArray(data.stylingTips) ? data.stylingTips.map(String).slice(0, 4) : [],
      });
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not connect to the fit analysis service.'
            : 'Không thể kết nối dịch vụ phân tích dáng áo.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const recommendedNormalized = product.sizes.find(
    (s) => s.toUpperCase() === result?.recommendedSize?.trim().toUpperCase(),
  ) || tryingSize;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tryon-modal-title"
        onClick={onClose}
      >
        <div
          className="soi-modal-in max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E4E4E0] bg-white p-5 shadow-2xl sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E0] pb-4 dark:border-zinc-800">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8] dark:bg-blue-950/50 dark:text-blue-400">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="tryon-modal-title" className="font-display text-lg font-bold text-[#141413] sm:text-xl dark:text-zinc-50">
                  {isEn ? 'Virtual Try-On & Fit Check' : 'Phòng thử áo & Căn phom dáng'}
                </h2>
                <p className="text-xs text-[#5C5C58] dark:text-zinc-400">
                  {product.name} · {isEn ? 'Color' : 'Màu'} {displayColor} · {isEn ? 'Fit' : 'Phom'} {product.fit}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close virtual try-on' : 'Đóng phòng thử áo'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#5C5C58] hover:bg-[#F7F7F5] hover:text-[#141413] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Interactive Portrait & Tee Overlay Studio */}
            <div className="space-y-4 lg:col-span-6">
              <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] dark:border-zinc-800 dark:bg-[#18181B]">
                {portraitDataUrl ? (
                  <>
                    <img
                      src={portraitDataUrl}
                      alt={isEn ? 'Your portrait' : 'Ảnh chân dung của bạn'}
                      className="h-full w-full object-cover"
                    />
                    <img
                      src={productImageUrl}
                      alt={`${product.name} ${isEn ? 'preview' : 'ướm thử'}`}
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-lg shadow-md transition-opacity ${
                        blendMultiply ? 'mix-blend-multiply' : ''
                      }`}
                      style={{
                        left: `${overlayOffsetX}%`,
                        top: `${overlayOffsetY}%`,
                        width: `${overlayScale}%`,
                        opacity: overlayOpacity / 100,
                      }}
                    />
                    <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2.5 py-1 font-mono text-[11px] font-semibold text-white">
                      Size {tryingSize} · {displayColor}
                    </span>
                  </>
                ) : (
                  <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center p-6 text-center hover:bg-[#EFEFEA] dark:hover:bg-zinc-900">
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#1D4ED8] shadow-sm dark:bg-zinc-900 dark:text-blue-400">
                      <Upload className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <p className="mt-4 text-sm font-semibold text-[#141413] dark:text-zinc-100">
                      {isEn ? 'Upload your photo to preview this tee' : 'Tải ảnh của bạn để ướm thử áo trực tiếp'}
                    </p>
                    <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#5C5C58] dark:text-zinc-400">
                      {isEn
                        ? 'Choose a front-facing upper-body or full-body photo (JPG/PNG/WebP, max 4MB). Photos are processed securely and never stored publicly.'
                        : 'Chọn ảnh chụp thẳng nửa thân trên hoặc toàn thân (JPG/PNG/WebP tối đa 4MB). Ảnh được xử lý an toàn và không lưu công khai.'}
                    </p>
                    <span className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white dark:bg-[#FAFAFA] dark:text-[#09090B]">
                      {isEn ? 'Choose Photo' : 'Chọn ảnh từ máy'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        void handlePhotoChange(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>

              {uploadError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                  {uploadError}
                </p>
              )}

              {portraitDataUrl && (
                <div className="space-y-3 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 dark:border-zinc-800 dark:bg-[#18181B]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-zinc-100">
                      <Move className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                      {isEn ? 'Adjust tee overlay' : 'Căn chỉnh áo ướm lên ảnh'}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#5C5C58] dark:text-zinc-400">
                        <input
                          type="checkbox"
                          checked={blendMultiply}
                          onChange={(e) => setBlendMultiply(e.target.checked)}
                          className="accent-[#1D4ED8]"
                        />
                        {isEn ? 'Blend background' : 'Hòa nền áo'}
                      </label>
                      <label className="cursor-pointer rounded border border-[#E4E4E0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500">
                        {isEn ? 'Change photo' : 'Đổi ảnh'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => {
                            void handlePhotoChange(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-[11px] text-[#5C5C58] dark:text-zinc-400">
                    <label>
                      {isEn ? `Tee width (${overlayScale}%)` : `Độ rộng áo (${overlayScale}%)`}
                      <input
                        type="range"
                        min={35}
                        max={95}
                        value={overlayScale}
                        onChange={(e) => setOverlayScale(Number(e.target.value))}
                        className="mt-1 w-full accent-[#1D4ED8]"
                      />
                    </label>
                    <label>
                      {isEn ? `Opacity (${overlayOpacity}%)` : `Độ rõ lớp áo (${overlayOpacity}%)`}
                      <input
                        type="range"
                        min={30}
                        max={100}
                        value={overlayOpacity}
                        onChange={(e) => setOverlayOpacity(Number(e.target.value))}
                        className="mt-1 w-full accent-[#1D4ED8]"
                      />
                    </label>
                    <label>
                      {isEn ? `Horizontal (${overlayOffsetX}%)` : `Vị trí ngang (${overlayOffsetX}%)`}
                      <input
                        type="range"
                        min={20}
                        max={80}
                        value={overlayOffsetX}
                        onChange={(e) => setOverlayOffsetX(Number(e.target.value))}
                        className="mt-1 w-full accent-[#1D4ED8]"
                      />
                    </label>
                    <label>
                      {isEn ? `Vertical (${overlayOffsetY}%)` : `Vị trí dọc (${overlayOffsetY}%)`}
                      <input
                        type="range"
                        min={20}
                        max={80}
                        value={overlayOffsetY}
                        onChange={(e) => setOverlayOffsetY(Number(e.target.value))}
                        className="mt-1 w-full accent-[#1D4ED8]"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Right: Measurements & Fit Analysis */}
            <div className="flex flex-col justify-between space-y-4 lg:col-span-6">
              <div className="space-y-4">
                <div>
                  <span className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    {isEn ? 'Size to try' : 'Size bạn đang muốn thử'}
                  </span>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {product.sizes.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setTryingSize(s)}
                        className={`h-9 min-w-[44px] rounded-lg border font-mono text-xs font-semibold transition-colors ${
                          tryingSize === s
                            ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                            : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="tryon-height" className="flex justify-between text-xs font-semibold text-[#141413] dark:text-zinc-200">
                      <span>{isEn ? 'Height' : 'Chiều cao'}</span>
                      <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{heightCm} cm</span>
                    </label>
                    <input
                      id="tryon-height"
                      type="range"
                      min={145}
                      max={198}
                      value={heightCm}
                      onChange={(e) => setHeightCm(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label htmlFor="tryon-weight" className="flex justify-between text-xs font-semibold text-[#141413] dark:text-zinc-200">
                      <span>{isEn ? 'Weight' : 'Cân nặng'}</span>
                      <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{weightKg} kg</span>
                    </label>
                    <input
                      id="tryon-weight"
                      type="range"
                      min={38}
                      max={115}
                      value={weightKg}
                      onChange={(e) => setWeightKg(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#1D4ED8]"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAnalyzeFit}
                  disabled={analyzing || !portraitDataUrl}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                  {analyzing
                    ? isEn
                      ? 'Checking shoulder fit & color tone...'
                      : 'Đang kiểm tra dáng vai & tông màu...'
                    : isEn
                      ? 'Analyze Fit & Styling'
                      : 'Phân tích dáng & Thử áo'}
                </button>

                {analysisError && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                    {analysisError}
                  </p>
                )}

                {result ? (
                  <div className="space-y-3 rounded-xl border border-[#1D4ED8]/25 bg-[#1D4ED8]/5 p-4 text-xs dark:border-blue-500/40 dark:bg-blue-950/30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Ruler className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                        <span className="font-semibold text-[#141413] dark:text-zinc-100">
                          {isEn ? 'Recommended Size:' : 'Size khuyên chọn:'}
                        </span>
                      </div>
                      <span className="rounded-md bg-[#1D4ED8] px-2.5 py-1 font-mono text-sm font-bold text-white">
                        Size {recommendedNormalized}
                      </span>
                    </div>

                    <p className="leading-relaxed text-[#3F3F3C] dark:text-zinc-300">{result.fitVerdict}</p>

                    <div className="space-y-2 rounded-lg border border-[#E4E4E0] bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                      <p>
                        <strong className="text-[#141413] dark:text-zinc-100">
                          {isEn ? 'Shoulder & torso fit:' : 'Độ vừa vai & thân áo:'}
                        </strong>{' '}
                        <span className="text-[#5C5C58] dark:text-zinc-400">{result.shoulderAnalysis}</span>
                      </p>
                      <div>
                        <div className="flex items-center justify-between">
                          <strong className="text-[#141413] dark:text-zinc-100">
                            {isEn
                              ? `${displayColor} tone match:`
                              : `Độ hợp màu ${displayColor} với tông da:`}
                          </strong>
                          <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">{result.colorMatchScore}/10</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E4E0] dark:bg-zinc-800">
                          <div
                            className="h-full bg-[#1D4ED8]"
                            style={{ width: `${Math.min(100, result.colorMatchScore * 10)}%` }}
                          />
                        </div>
                        <p className="mt-1 text-[#5C5C58] dark:text-zinc-400">{result.colorMatchNote}</p>
                      </div>
                    </div>

                    {result.stylingTips.length > 0 && (
                      <div>
                        <p className="font-semibold text-[#141413] dark:text-zinc-100">
                          {isEn ? 'Styling suggestions for your build:' : 'Gợi ý phối đồ cho vóc dáng này:'}
                        </p>
                        <ul className="mt-1.5 space-y-1 text-[#3F3F3C] dark:text-zinc-300">
                          {result.stylingTips.map((tip, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                              <span>{tip}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 text-xs leading-relaxed text-[#5C5C58] dark:border-zinc-800 dark:bg-[#18181B] dark:text-zinc-400">
                    <p className="font-semibold text-[#141413] dark:text-zinc-100">{isEn ? 'How it works:' : 'Cách hoạt động:'}</p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4">
                      <li>
                        {isEn
                          ? 'Upload a portrait on the left to preview the tee directly over your shoulders and torso.'
                          : 'Tải ảnh chân dung lên khung bên trái để ướm thử mẫu áo trực tiếp theo tỉ lệ vai và thân người.'}
                      </li>
                      <li>
                        {isEn
                          ? 'Use the sliders to adjust width, position, and opacity for a natural preview.'
                          : 'Kéo thanh trượt để canh độ rộng áo và độ trong suốt cho tự nhiên nhất.'}
                      </li>
                      <li>
                        {isEn ? (
                          <>Click <strong>Analyze Fit &amp; Styling</strong> for shoulder-fit notes, color-tone matching, and 3 styling ideas.</>
                        ) : (
                          <>Bấm <strong>Phân tích dáng &amp; Thử áo</strong> để nhận đánh giá độ vừa vai, độ hợp tone da và 3 set phối đồ gợi ý.</>
                        )}
                      </li>
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5 border-t border-[#E4E4E0] pt-4 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    onApplyAndAdd(recommendedNormalized, false);
                    onClose();
                  }}
                  className="h-11 flex-1 rounded-lg border border-[#141413] px-3 text-xs font-semibold text-[#141413] hover:bg-[#F7F7F5] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  {isEn ? `Select Size ${recommendedNormalized}` : `Chọn size ${recommendedNormalized}`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyAndAdd(recommendedNormalized, true);
                    onClose();
                  }}
                  className="h-11 flex-1 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  {isEn
                    ? `Apply Size ${recommendedNormalized} & Add to Bag`
                    : `Áp dụng size ${recommendedNormalized} & Thêm vào giỏ`}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
