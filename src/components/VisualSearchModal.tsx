import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Search, X } from 'lucide-react';
import type { Product } from '../types';
import { formatVND } from '../utils/commerce';
import { prepareImageDataUrlForUpload } from '../utils/mediaUpload';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface VisualSearchModalProps {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onSelectProduct: (productId: string) => void;
  onApplyKeyword: (keyword: string) => void;
}

export function VisualSearchModal({
  open,
  products,
  onClose,
  onSelectProduct,
  onApplyKeyword,
}: VisualSearchModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    detectedStyle: string;
    keywords: string[];
    matchedProductIds: string[];
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const compressed = await prepareImageDataUrlForUpload(file, { maxDim: 900, quality: 0.82 });
      setPreview(compressed);

      const catalog = products
        .filter((p) => p.active)
        .slice(0, 40)
        .map((p) => `${p.id}: ${p.name} (${p.fit}, ${p.material}, màu: ${p.colors.map((c) => c.name).join('/')})`)
        .join('\n');

      const resp = await fetch('/api/ai/visual-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl: compressed, catalog }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        detectedStyle?: string;
        keywords?: string[];
        matchedProductIds?: string[];
        error?: string;
      };
      if (!resp.ok || !data.detectedStyle) {
        throw new Error(data.error || 'Chưa phân tích được hình ảnh này. Vui lòng thử ảnh khác.');
      }
      setResult({
        detectedStyle: data.detectedStyle,
        keywords: Array.isArray(data.keywords) ? data.keywords : [],
        matchedProductIds: Array.isArray(data.matchedProductIds) ? data.matchedProductIds : [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tìm kiếm bằng hình ảnh.');
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const matchedProducts = result
    ? products.filter((p) => result.matchedProductIds.includes(p.id))
    : [];

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm bằng hình ảnh"
      onClick={onClose}
    >
      <div
        className="soi-modal-in max-h-[88dvh] w-full max-w-lg overflow-auto rounded-2xl border border-[#E3DDD2] bg-white p-5 text-[#141413] shadow-2xl sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1D4ED8] dark:text-blue-400">
              <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
              Tìm bằng hình ảnh
            </p>
            <h2 className="font-display text-lg font-bold text-[#141413] dark:text-zinc-50">
              Tìm mẫu áo tương tự bằng ảnh
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm bằng ảnh"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={(e) => handleFile(e.target.files?.[0])}
          className="sr-only"
          id="visual-search-input"
        />

        <button
          type="button"
          disabled={loading}
          onClick={() => fileRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#E3DDD2] bg-[#FAF8F4] p-6 text-center transition-colors hover:border-[#1D4ED8] disabled:opacity-60 dark:border-zinc-700 dark:bg-[#18181B] dark:hover:border-blue-500"
        >
          {loading ? (
            <Loader2 className="h-7 w-7 animate-spin text-[#1D4ED8] dark:text-blue-400" strokeWidth={1.5} />
          ) : (
            <Camera className="h-7 w-7 text-[#1D4ED8] dark:text-blue-400" strokeWidth={1.5} />
          )}
          <span className="text-xs font-semibold text-[#141413] dark:text-zinc-100">
            {loading ? 'Đang phân tích phong cách & màu áo...' : 'Chụp hoặc chọn ảnh áo mẫu từ điện thoại'}
          </span>
          <span className="text-[11px] text-[#52525B] dark:text-zinc-400">Nhận diện phom dáng, màu sắc và gợi ý mẫu tương tự</span>
        </button>

        {preview && (
          <div className="mt-4 overflow-hidden rounded-xl border border-[#E4E4E0] bg-[#F3EFE7] dark:border-zinc-800 dark:bg-zinc-900">
            <img src={preview} alt="Ảnh tìm kiếm" className="mx-auto block max-h-44 w-auto object-contain" />
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}

        {result && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-4 dark:border-zinc-800 dark:bg-[#18181B]">
            <p className="text-xs leading-relaxed text-[#141413] dark:text-zinc-200">
              <strong>Kết quả nhận diện:</strong> {result.detectedStyle}
            </p>
            {result.keywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {result.keywords.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => {
                      onApplyKeyword(kw);
                      onClose();
                    }}
                    className="rounded-full border border-[#E4E4E0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1D4ED8] hover:border-[#1D4ED8] dark:border-zinc-700 dark:bg-zinc-900 dark:text-blue-400 dark:hover:border-blue-400"
                  >
                    Lọc: {kw}
                  </button>
                ))}
              </div>
            )}
            {matchedProducts.length > 0 && (
              <div className="grid grid-cols-1 gap-2 pt-1">
                {matchedProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectProduct(p.id);
                      onClose();
                    }}
                    className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-2 text-left hover:border-[#1D4ED8] dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-blue-500"
                  >
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[#F3EFE7] dark:bg-zinc-800">
                      <ProductImage src={p.imageUrl} alt={p.name} className="absolute inset-0 h-full w-full" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-xs font-bold text-[#141413] dark:text-zinc-100">{p.name}</p>
                      <p className="font-mono text-[11px] font-semibold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                        {formatVND(p.price)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
    </BodyPortal>
  );
}
