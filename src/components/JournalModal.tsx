import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Clock, Plus, X } from 'lucide-react';
import type { JournalArticle } from '../utils/features';
import { formatVND } from '../utils/commerce';
import type { Product } from '../types';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface JournalModalProps {
  open: boolean;
  articles: JournalArticle[];
  onClose: () => void;
  products?: Product[];
  onSelectProduct?: (productId: string) => void;
  onAddToCart?: (product: Product) => void;
}

export function JournalModal({
  open,
  articles,
  onClose,
  products,
  onSelectProduct,
  onAddToCart,
}: JournalModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const safeArticles = useMemo(
    () => (Array.isArray(articles) ? articles : []),
    [articles],
  );

  const featuredProducts = useMemo(() => {
    if (!Array.isArray(products) || products.length === 0) return [];
    return products
      .filter((item) => item && item.active !== false && Boolean(item.id))
      .slice(0, 4);
  }, [products]);

  if (!open) return null;

  const selected = safeArticles.find((a) => a.id === selectedId) || null;

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="Tạp chí SỢI STORE"
        onClick={onClose}
      >
        <div
          className="soi-modal-in max-h-[88dvh] w-full max-w-3xl overflow-auto rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-2xl sm:p-6 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center justify-between gap-3 border-b border-[#E4E4E0] pb-3 dark:border-zinc-800">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-[#52525B] dark:text-zinc-400">
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Tạp chí &amp; Bảo quản vải
              </p>
              <h2 className="mt-0.5 truncate font-display text-xl font-semibold text-[#141413] dark:text-zinc-50">
                {selected ? selected.title : 'Cẩm nang áo thun tối giản'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng tạp chí"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4E4E0] text-[#141413] transition-colors hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-zinc-500"
            >
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          {selected ? (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="text-xs font-medium text-[#52525B] transition-colors hover:text-[#141413] dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                ← Quay lại danh sách bài viết
              </button>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#52525B] dark:text-zinc-400">
                <span className="font-medium text-[#141413] dark:text-zinc-100">{selected.category}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  {selected.readTimeMin} phút đọc
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{selected.publishedAt}</span>
              </div>
              {selected.coverImageUrl && (
                <img
                  src={selected.coverImageUrl}
                  alt={selected.title}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="block max-h-64 w-full rounded-xl object-cover"
                />
              )}
              <p className="whitespace-pre-line text-sm leading-7 text-[#141413] dark:text-zinc-200">{selected.content}</p>

              {featuredProducts.length > 0 && (
                <div className="border-t border-[#E4E4E0] pt-5 dark:border-zinc-800">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-zinc-50">
                      Sản phẩm trong bài
                    </h3>
                    <span className="text-xs text-[#52525B] tabular-nums dark:text-zinc-400">
                      {featuredProducts.length} mẫu
                    </span>
                  </div>
                  <div
                    className={`mt-3 grid gap-3 ${
                      featuredProducts.length === 2
                        ? 'grid-cols-2 max-w-md'
                        : featuredProducts.length === 3
                          ? 'grid-cols-2 sm:grid-cols-3'
                          : 'grid-cols-2 sm:grid-cols-4'
                    }`}
                  >
                    {featuredProducts.map((item) => (
                      <article
                        key={item.id}
                        className="flex flex-col overflow-hidden rounded-lg border border-black/8 bg-[#FAFAF8] dark:border-zinc-800 dark:bg-[#18181B]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (onSelectProduct) {
                              onClose();
                              onSelectProduct(item.id);
                            }
                          }}
                          aria-label={`Xem ${item.name}`}
                          className="relative aspect-[4/5] w-full overflow-hidden bg-[#F2F0EC] text-left dark:bg-zinc-900"
                        >
                          <ProductImage
                            src={item.imageUrl}
                            secondarySrc={item.secondaryImageUrl}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        </button>
                        <div className="flex flex-1 flex-col p-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (onSelectProduct) {
                                onClose();
                                onSelectProduct(item.id);
                              }
                            }}
                            className="line-clamp-1 text-left text-xs font-medium text-[#141413] hover:underline dark:text-zinc-100"
                          >
                            {item.name}
                          </button>
                          <div className="mt-auto flex items-center justify-between gap-1.5 pt-2">
                            <span className="text-xs font-semibold text-[#141413] tabular-nums dark:text-zinc-100">
                              {formatVND(item.price)}
                            </span>
                            {onAddToCart && (
                              <button
                                type="button"
                                onClick={() => onAddToCart(item)}
                                aria-label={`Thêm nhanh ${item.name} vào giỏ`}
                                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-black/15 bg-white text-[#141413] transition-colors hover:bg-[#141413] hover:text-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                              >
                                <Plus className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : safeArticles.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#52525B] dark:text-zinc-400">
              Hiện chưa có bài viết mới.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {safeArticles.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelectedId(art.id)}
                  className="flex flex-col rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-4 text-left transition-colors hover:border-[#141413] dark:border-zinc-800 dark:bg-[#18181B] dark:hover:border-zinc-500"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#52525B] dark:text-zinc-400">
                    <span className="font-medium text-[#141413] dark:text-zinc-200">{art.category}</span>
                    <span className="tabular-nums">{art.readTimeMin} phút đọc</span>
                  </div>
                  <h3 className="mt-2 font-display text-sm font-semibold leading-snug text-[#141413] dark:text-zinc-50">
                    {art.title}
                  </h3>
                  <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[#52525B] dark:text-zinc-400">
                    {art.excerpt}
                  </p>
                  <span className="mt-auto pt-3 text-xs font-medium text-[#141413] dark:text-zinc-200">Đọc bài →</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </BodyPortal>
  );
}
