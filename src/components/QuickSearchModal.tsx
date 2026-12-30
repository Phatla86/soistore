import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Camera, Search, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { Product } from '../types';
import { formatVND } from '../utils/commerce';
import { smartMatchProduct } from '../utils/features';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface QuickSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectProduct: (productId: string) => void;
  onSearchCatalog: (query: string) => void;
  onOpenVisualSearch: () => void;
}

const SUGGESTED_QUERIES = ['Cotton 280GSM', 'Boxy', 'Đen', 'Trắng', 'Unisex'];

export function QuickSearchModal({
  open,
  onClose,
  onSelectProduct,
  onSearchCatalog,
  onOpenVisualSearch,
}: QuickSearchModalProps) {
  const { products } = useApp();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const matches = useMemo<Product[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return products.slice(0, 4);
    return products.filter((p) => smartMatchProduct(p, trimmed)).slice(0, 6);
  }, [products, query]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onSearchCatalog(trimmed);
    onClose();
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-start justify-center bg-[#141413]/45 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-[calc(3.5rem+env(safe-area-inset-top,0px))] backdrop-blur-xs sm:p-6 sm:pt-20"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh sản phẩm"
    >
      <div
        className="soi-modal-in w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3DDD2] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-b border-[#E4E4E0] px-3.5 py-3 sm:px-4"
        >
          <Search className="h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
          <label htmlFor="quick-search-input" className="sr-only">
            Tìm nhanh áo thun SỢI STORE
          </label>
          <input
            ref={inputRef}
            id="quick-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tên áo, chất liệu 280GSM, màu sắc..."
            className="h-9 flex-1 bg-transparent text-sm text-[#141413] placeholder:text-[#71717A] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenVisualSearch();
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-2.5 text-[11px] font-semibold text-[#1D4ED8] transition-colors hover:border-[#1D4ED8] hover:bg-[#EFF6FF]"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Tìm bằng ảnh AI</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng tìm kiếm nhanh"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F4F1EA] hover:text-[#141413]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>

        <div className="max-h-[65vh] overflow-y-auto p-3.5 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#71717A]">Gợi ý:</span>
            {SUGGESTED_QUERIES.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setQuery(tag)}
                className="rounded-full border border-[#E4E4E0] bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-medium text-[#141413] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
              >
                {tag}
              </button>
            ))}
          </div>

          {matches.length === 0 ? (
            <div className="rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-6 text-center text-xs text-[#52525B]">
              Không tìm thấy mẫu nào khớp với <strong className="text-[#141413]">"{query}"</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {matches.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectProduct(item.id);
                  }}
                  className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-2.5 text-left transition-all hover:border-[#1D4ED8] hover:bg-[#FAF8F4]"
                >
                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[#F3EFE7]">
                    <ProductImage
                      src={item.imageUrl}
                      secondarySrc={item.secondaryImageUrl}
                      alt={item.name}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-xs font-bold text-[#141413] sm:text-sm">
                      {item.name}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-[#52525B]">{item.fit}</p>
                    <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                      {formatVND(item.price)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}

          {query.trim() ? (
            <button
              type="button"
              onClick={() => {
                onSearchCatalog(query.trim());
                onClose();
              }}
              className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <span>Xem tất cả kết quả cho "{query.trim()}"</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
      </div>
    </BodyPortal>
  );
}
