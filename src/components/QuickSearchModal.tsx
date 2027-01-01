import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Camera, Search, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import type { Product } from '../types';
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

interface SuggestedSearchTag {
  readonly id: string;
  readonly labelVi: string;
  readonly labelEn: string;
}

const SUGGESTED_QUERIES: readonly SuggestedSearchTag[] = [
  { id: '280gsm', labelVi: 'Cotton 280GSM', labelEn: 'Cotton 280GSM' },
  { id: 'boxy', labelVi: 'Boxy', labelEn: 'Boxy' },
  { id: 'black', labelVi: 'Đen', labelEn: 'Black' },
  { id: 'white', labelVi: 'Trắng', labelEn: 'White' },
  { id: 'unisex', labelVi: 'Unisex', labelEn: 'Unisex' },
];

export function QuickSearchModal({
  open,
  onClose,
  onSelectProduct,
  onSearchCatalog,
  onOpenVisualSearch,
}: QuickSearchModalProps) {
  const { products } = useApp();
  const { language, tr } = useI18n();
  const { formatPrice } = useCurrency();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [query]);

  const matches = useMemo<Product[]>(() => {
    const trimmed = debouncedQuery.trim();
    if (!trimmed) return products.slice(0, 4);
    return products.filter((p) => smartMatchProduct(p, trimmed)).slice(0, 6);
  }, [products, debouncedQuery]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [debouncedQuery, open]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (matches.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % matches.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? matches.length - 1 : prev - 1));
      } else if (e.key === 'Enter' && activeIndex >= 0 && activeIndex < matches.length) {
        e.preventDefault();
        const picked = matches[activeIndex];
        onClose();
        onSelectProduct(picked.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose, matches, activeIndex, onSelectProduct]);

  if (!open) return null;

  const trimmedQuery = query.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeIndex >= 0 && activeIndex < matches.length) {
      const picked = matches[activeIndex];
      onClose();
      onSelectProduct(picked.id);
      return;
    }
    if (!trimmedQuery) return;
    onSearchCatalog(trimmedQuery);
    onClose();
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-50 flex items-start justify-center bg-[#141413]/45 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-[calc(3.5rem+env(safe-area-inset-top,0px))] backdrop-blur-xs sm:p-6 sm:pt-20"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label={tr('Tìm kiếm nhanh sản phẩm', 'Quick product search')}
      >
        <div
          className="soi-modal-in w-full max-w-2xl overflow-hidden rounded-2xl border border-[#E3DDD2] bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
          onClick={(e) => e.stopPropagation()}
        >
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-b border-[#E4E4E0] px-3.5 py-3 dark:border-zinc-800 sm:px-4"
          >
            <Search className="h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
            <label htmlFor="quick-search-input" className="sr-only">
              {tr('Tìm nhanh áo thun', 'Quick search tees')}
            </label>
            <input
              ref={inputRef}
              id="quick-search-input"
              type="search"
              role="combobox"
              aria-expanded={matches.length > 0}
              aria-controls="quick-search-results"
              aria-activedescendant={
                activeIndex >= 0 && matches[activeIndex]
                  ? `quick-search-option-${matches[activeIndex].id}`
                  : undefined
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr(
                'Tìm tên áo, chất liệu 280GSM, màu sắc...',
                'Search tees, 280GSM cotton, colors...',
              )}
              className="h-9 flex-1 bg-transparent text-sm text-[#141413] placeholder:text-[#71717A] focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenVisualSearch();
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-2.5 text-[11px] font-semibold text-[#1D4ED8] transition-colors hover:border-[#1D4ED8] hover:bg-[#EFF6FF] dark:border-zinc-700 dark:bg-zinc-800 dark:text-blue-400 dark:hover:border-blue-400"
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {tr('Tìm bằng hình ảnh', 'Search by image')}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng tìm kiếm nhanh', 'Close search')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F4F1EA] hover:text-[#141413] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>

          <div className="max-h-[65vh] overflow-y-auto p-3.5 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#71717A] dark:text-zinc-400">
                {tr('Gợi ý:', 'Suggestions:')}
              </span>
              {SUGGESTED_QUERIES.map((tag) => {
                const label = language === 'en' ? tag.labelEn : tag.labelVi;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => {
                      setQuery(label);
                      setDebouncedQuery(label);
                      inputRef.current?.focus();
                    }}
                    className="rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] px-2.5 py-1 text-[11px] font-medium text-[#141413] transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-blue-400 dark:hover:text-blue-400"
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {matches.length === 0 ? (
              <div className="rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-6 text-center text-xs text-[#52525B] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                {language === 'en' ? (
                  <>
                    No items matched <strong className="text-[#141413] dark:text-white">&ldquo;{trimmedQuery}&rdquo;</strong>.
                  </>
                ) : (
                  <>
                    Không tìm thấy mẫu nào khớp với{' '}
                    <strong className="text-[#141413] dark:text-white">&ldquo;{trimmedQuery}&rdquo;</strong>.
                  </>
                )}
              </div>
            ) : (
              <div
                id="quick-search-results"
                role="listbox"
                aria-label={tr('Kết quả tìm kiếm', 'Search results')}
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {matches.map((item, idx) => {
                  const isHighlighted = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      id={`quick-search-option-${item.id}`}
                      role="option"
                      aria-selected={isHighlighted}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        onClose();
                        onSelectProduct(item.id);
                      }}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-all ${
                        isHighlighted
                          ? 'border-[#1D4ED8] bg-[#EFF6FF]/60 ring-1 ring-[#1D4ED8] dark:border-blue-400 dark:bg-blue-950/40 dark:ring-blue-400'
                          : 'border-[#E4E4E0] bg-white hover:border-[#1D4ED8] hover:bg-[#FAF8F4] dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-blue-400 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[#F3EFE7] dark:bg-zinc-800">
                        <ProductImage
                          src={item.imageUrl}
                          secondarySrc={item.secondaryImageUrl}
                          alt={item.name}
                          className="h-full w-full"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-display text-xs font-bold text-[#141413] dark:text-zinc-100 sm:text-sm">
                          {item.name}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[#52525B] dark:text-zinc-400">
                          {item.fit}
                        </p>
                        <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                          {formatPrice(item.price)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {trimmedQuery ? (
              <button
                type="button"
                onClick={() => {
                  onSearchCatalog(trimmedQuery);
                  onClose();
                }}
                className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-white dark:text-[#141413] dark:hover:bg-zinc-200"
              >
                <span>
                  {language === 'en'
                    ? `View all results for "${trimmedQuery}"`
                    : `Xem tất cả kết quả cho "${trimmedQuery}"`}
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
