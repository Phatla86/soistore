import { useEffect, useState } from 'react';
import { Camera, Check, Move, Ruler, Sparkles, Upload, X } from 'lucide-react';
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
      setUploadError(err instanceof Error ? err.message : 'Lỗi tải ảnh.');
    }
  };

  const handleAnalyzeFit = async () => {
    setAnalysisError('');
    if (!portraitDataUrl) {
      setAnalysisError('Vui lòng tải ảnh chân dung / nửa thân trên trước khi phân tích AI.');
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
        throw new Error(data.error || 'AI chưa phân tích được ảnh lúc này.');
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
      setAnalysisError(err instanceof Error ? err.message : 'Không thể kết nối dịch vụ phân tích thử áo AI.');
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
        className="soi-modal-in max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E4E4E0] bg-white p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E0] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1D4ED8]/10 text-[#1D4ED8]">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="tryon-modal-title" className="font-display text-lg font-bold text-[#141413] sm:text-xl">
                Phòng thử áo AI & Căn phom dáng
              </h2>
              <p className="text-xs text-[#5C5C58]">
                {product.name} · Màu {selectedColor} · Phom {product.fit}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng phòng thử áo AI"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#5C5C58] hover:bg-[#F7F7F5] hover:text-[#141413]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Interactive Portrait & Tee Overlay Studio */}
          <div className="space-y-4 lg:col-span-6">
            <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl border border-[#E4E4E0] bg-[#F7F7F5]">
              {portraitDataUrl ? (
                <>
                  <img
                    src={portraitDataUrl}
                    alt="Ảnh chân dung của bạn"
                    className="h-full w-full object-cover"
                  />
                  {/* Adjustable Tee Visual Overlay */}
                  <img
                    src={productImageUrl}
                    alt={`${product.name} ướm thử`}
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
                    Size {tryingSize} · {selectedColor}
                  </span>
                </>
              ) : (
                <label className="flex h-full w-full cursor-pointer flex-col items-center justify-center p-6 text-center hover:bg-[#EFEFEA]">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-sm text-[#1D4ED8]">
                    <Upload className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="mt-4 text-sm font-semibold text-[#141413]">
                    Tải ảnh của bạn để ướm thử áo trực tiếp
                  </p>
                  <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-[#5C5C58]">
                    Chọn ảnh chụp thẳng nửa thân trên hoặc toàn thân (JPG/PNG/WebP tối đa 4MB). Ảnh được xử lý an toàn và không lưu công khai.
                  </p>
                  <span className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white">
                    Chọn ảnh từ máy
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
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {uploadError}
              </p>
            )}

            {portraitDataUrl && (
              <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141413]">
                    <Move className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    Căn chỉnh áo ướm lên ảnh
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#5C5C58]">
                      <input
                        type="checkbox"
                        checked={blendMultiply}
                        onChange={(e) => setBlendMultiply(e.target.checked)}
                        className="accent-[#1D4ED8]"
                      />
                      Hòa nền áo
                    </label>
                    <label className="cursor-pointer rounded border border-[#E4E4E0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#141413] hover:border-[#141413]">
                      Đổi ảnh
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
                <div className="grid grid-cols-2 gap-3 text-[11px] text-[#5C5C58]">
                  <label>
                    Độ rộng áo ({overlayScale}%)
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
                    Độ rõ lớp áo ({overlayOpacity}%)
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
                    Vị trí ngang ({overlayOffsetX}%)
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
                    Vị trí dọc ({overlayOffsetY}%)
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

          {/* Right: Measurements & AI Vision Fit Analysis */}
          <div className="flex flex-col justify-between space-y-4 lg:col-span-6">
            <div className="space-y-4">
              <div>
                <span className="block text-xs font-semibold text-[#141413]">Size bạn đang muốn thử</span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {product.sizes.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setTryingSize(s)}
                      className={`h-9 min-w-[44px] rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        tryingSize === s
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                          : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tryon-height" className="flex justify-between text-xs font-semibold text-[#141413]">
                    <span>Chiều cao</span>
                    <span className="font-mono text-[#1D4ED8]">{heightCm} cm</span>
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
                  <label htmlFor="tryon-weight" className="flex justify-between text-xs font-semibold text-[#141413]">
                    <span>Cân nặng</span>
                    <span className="font-mono text-[#1D4ED8]">{weightKg} kg</span>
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
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {analyzing ? 'AI đang quan sát dáng vai & nước da...' : 'Phân tích dáng & Thử áo AI'}
              </button>

              {analysisError && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {analysisError}
                </p>
              )}

              {result ? (
                <div className="space-y-3 rounded-xl border border-[#1D4ED8]/25 bg-[#1D4ED8]/5 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Ruler className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                      <span className="font-semibold text-[#141413]">Size AI khuyên chọn:</span>
                    </div>
                    <span className="rounded-md bg-[#1D4ED8] px-2.5 py-1 font-mono text-sm font-bold text-white">
                      Size {recommendedNormalized}
                    </span>
                  </div>

                  <p className="leading-relaxed text-[#3F3F3C]">{result.fitVerdict}</p>

                  <div className="rounded-lg bg-white p-3 space-y-2 border border-[#E4E4E0]">
                    <p>
                      <strong className="text-[#141413]">Độ vừa vai & thân áo:</strong>{' '}
                      <span className="text-[#5C5C58]">{result.shoulderAnalysis}</span>
                    </p>
                    <div>
                      <div className="flex items-center justify-between">
                        <strong className="text-[#141413]">Độ hợp màu {selectedColor} với tông da:</strong>
                        <span className="font-mono font-bold text-[#1D4ED8]">{result.colorMatchScore}/10</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E4E4E0]">
                        <div
                          className="h-full bg-[#1D4ED8]"
                          style={{ width: `${Math.min(100, result.colorMatchScore * 10)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[#5C5C58]">{result.colorMatchNote}</p>
                    </div>
                  </div>

                  {result.stylingTips.length > 0 && (
                    <div>
                      <p className="font-semibold text-[#141413]">Gợi ý phối đồ cho vóc dáng này:</p>
                      <ul className="mt-1.5 space-y-1 text-[#3F3F3C]">
                        {result.stylingTips.map((tip, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                            <span>{tip}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 text-xs leading-relaxed text-[#5C5C58]">
                  <p className="font-semibold text-[#141413]">Cách hoạt động:</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4">
                    <li>Tải ảnh chân dung lên khung bên trái để ướm thử mẫu áo trực tiếp theo tỉ lệ vai và thân người.</li>
                    <li>Kéo thanh trượt để canh độ rộng áo và độ trong suốt cho tự nhiên nhất.</li>
                    <li>Bấm <strong>Phân tích dáng & Thử áo AI</strong> để nhận đánh giá độ vừa vai, độ hợp tone da và 3 set phối đồ gợi ý.</li>
                  </ul>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 border-t border-[#E4E4E0] pt-4">
              <button
                type="button"
                onClick={() => {
                  onApplyAndAdd(recommendedNormalized, false);
                  onClose();
                }}
                className="h-11 flex-1 rounded-lg border border-[#141413] px-3 text-xs font-semibold text-[#141413] hover:bg-[#F7F7F5]"
              >
                Chọn size {recommendedNormalized}
              </button>
              <button
                type="button"
                onClick={() => {
                  onApplyAndAdd(recommendedNormalized, true);
                  onClose();
                }}
                className="h-11 flex-1 rounded-lg bg-[#141413] px-3 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                Áp dụng size {recommendedNormalized} & Thêm vào giỏ
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    </BodyPortal>
  );
}
