import { useEffect, useState } from 'react';
import { ArrowUpRight, ShieldCheck, ShoppingBag, Star, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatCategoryLabel, formatColorLabel, getVariantStock } from '../utils/commerce';
import { resolveProductDescription } from '../utils/cmsLocalization';
import type { Product, SizeOption } from '../types';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface QuickViewModalProps {
  product: Product | null;
  onClose: () => void;
  onOpenDetail: (productId: string) => void;
}

export function QuickViewModal({ product, onClose, onOpenDetail }: QuickViewModalProps) {
  const { language, t } = useI18n();
  const { formatPrice } = useCurrency();
  const isEn = language === 'en';
  const { addToCart, shopInfo } = useApp();
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState<SizeOption>('M');

  useEffect(() => {
    if (!product) return;
    setSelectedColor(product.colors[0]?.name || 'Mặc định');
    setSelectedSize(product.sizes[1] || product.sizes[0] || 'M');
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const activeColor = product.colors.find((c) => c.name === selectedColor) || product.colors[0];
  const activeImg = activeColor?.imageUrl || product.imageUrl;
  const stock = getVariantStock(product, selectedColor, selectedSize);

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-view-title"
        onClick={onClose}
      >
        <div
          className="soi-sheet-in relative grid max-h-[88dvh] w-full max-w-2xl grid-cols-1 overflow-y-auto rounded-t-3xl border border-[#E3DDD2] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111113] sm:soi-modal-in sm:max-h-[90dvh] sm:grid-cols-12 sm:overflow-hidden sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[#D4D4CF] dark:bg-zinc-700 sm:hidden"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close quick view' : 'Đóng xem nhanh'}
            className="absolute right-3 top-3 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] bg-white/95 text-[#141413] shadow-xs hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B]/95 dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F3EFE7] dark:bg-[#18181B] sm:col-span-6 sm:aspect-auto sm:min-h-[360px]">
            <ProductImage
              src={activeImg}
              secondarySrc={activeColor?.imageUrl ? undefined : product.secondaryImageUrl}
              alt={product.name}
              className="absolute inset-0 h-full w-full"
            />
          </div>

          <div className="flex flex-col justify-between p-4 pb-safe sm:col-span-6 sm:p-6">
            <div>
              <div className="flex items-center gap-2 pr-8 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                <span>{formatCategoryLabel(product.category, language)} · {product.fit}</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                  {product.ratingAvg}
                </span>
              </div>
              <h2 id="quick-view-title" className="mt-1.5 font-display text-2xl font-bold text-[#141413] dark:text-[#FAFAFA]">
                {product.name}
              </h2>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="font-mono text-xl font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                  {formatPrice(product.price)}
                </span>
                {Number(product.compareAtPrice) > product.price && (
                  <span className="font-mono text-xs text-[#52525B] line-through tabular-nums dark:text-[#A1A1AA]">
                    {formatPrice(product.compareAtPrice!)}
                  </span>
                )}
              </div>
              <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
                {resolveProductDescription(product, language, {
                  formattedPrice: formatPrice(product.price),
                  returnDays: shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7,
                })}
              </p>

              {product.colors.length > 0 && (
                <div className="mt-4">
                  <p className="text-[11px] font-semibold text-[#141413] dark:text-[#FAFAFA]">
                    {isEn ? 'Color:' : 'Màu:'}{' '}
                    <span className="font-normal text-[#52525B] dark:text-[#A1A1AA]">{formatColorLabel(selectedColor, language)}</span>
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {product.colors.map((c) => (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setSelectedColor(c.name)}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                          selectedColor === c.name
                            ? 'border-[#141413] bg-[#FAF8F4] font-semibold text-[#141413] dark:border-[#FAFAFA] dark:bg-[#18181B] dark:text-[#FAFAFA]'
                            : 'border-[#E4E4E0] bg-white text-[#52525B] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-zinc-500'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-black/15 dark:border-white/20"
                          style={{ backgroundColor: c.hex }}
                          aria-hidden="true"
                        />
                        {formatColorLabel(c.name, language)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4">
                <p className="text-[11px] font-semibold text-[#141413] dark:text-[#FAFAFA]">{t('product.selectSize')}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {product.sizes.map((s) => {
                    const sStock = getVariantStock(product, selectedColor, s);
                    const active = selectedSize === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSelectedSize(s)}
                        className={`inline-flex h-9 min-w-[40px] items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                            : sStock === 0
                              ? 'cursor-not-allowed border-[#D1D5DB] bg-[#F3F4F6] text-[#6B7280] line-through dark:border-[#27272A] dark:bg-[#18181B]/60 dark:text-[#71717A]'
                              : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500'
                        }`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                {t('product.checkOnDelivery', { days: shopInfo.returnDays || 7 })}
              </p>
            </div>

            <div className="mt-5 flex items-center gap-2 border-t border-[#E4E4E0] pt-4 dark:border-[#27272A]">
              <button
                type="button"
                disabled={stock <= 0}
                onClick={() => {
                  void addToCart(product, selectedSize, selectedColor, 1, activeImg);
                  onClose();
                }}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-40 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                {stock > 0 ? t('product.addToCart') : t('product.outOfStock')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDetail(product.id);
                }}
                className="inline-flex h-10 items-center justify-center gap-1 rounded-xl border border-[#E4E4E0] bg-white px-3.5 text-xs font-semibold text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
              >
                {isEn ? 'Details' : 'Chi tiết'}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
