import { useMemo, useState } from 'react';
import { ArrowRight, Ruler, ShoppingBag, Star, Users } from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatCategoryLabel } from '../utils/commerce';
import { recommendTeeSize } from '../utils/sizeRecommender';
import {
  GENZ_THEMES,
  getFitComparisons,
  getLowStockAlertLabel,
  rankTopBestSellers,
  type GenZThemeId,
} from '../utils/genzThemes';
import type { Product, SizeOption } from '../types';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { clampStaggerIndex } from '../utils/motionMath';
import { ProductImage } from './ProductImage';

interface GenZThemeSwitcherProps {
  activeTheme: GenZThemeId;
  onSelectTheme: (id: GenZThemeId) => void;
}

export function GenZThemeSwitcher({ activeTheme, onSelectTheme }: GenZThemeSwitcherProps) {
  const { language } = useI18n();
  const isEn = language === 'en';
  return (
    <div
      className="border-b border-[var(--color-hairline)] bg-[var(--color-surface)]/90 backdrop-blur-xs"
      role="region"
      aria-label={isEn ? 'Choose visual theme' : 'Chọn phong cách giao diện'}
    >
      <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-10 xl:px-12 2xl:px-16">
        <span className="hidden shrink-0 text-xs font-semibold text-[var(--color-muted)] md:inline">
          {isEn ? 'Display Style' : 'Phong cách hiển thị'}
        </span>
        <div
          role="tablist"
          aria-label={isEn ? 'Visual themes' : '5 phong cách giao diện'}
          className="no-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto md:justify-end"
        >
          {GENZ_THEMES.map((theme) => {
            const active = activeTheme === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={`${theme.label} — ${theme.tagline}`}
                onClick={() => onSelectTheme(theme.id)}
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-acid)] dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                    : 'border-[var(--color-hairline)] bg-[var(--color-canvas)] text-[var(--color-ink)] hover:border-[var(--color-ink)] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7] dark:hover:border-[#52525B]'
                }`}
              >
                <span className="inline-flex shrink-0 items-center -space-x-1" aria-hidden="true">
                  {theme.swatches.map((hex) => (
                    <span
                      key={hex}
                      className="h-3 w-3 rounded-full border border-black/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
                <span>{theme.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface TopBestSellersSectionProps {
  products: Product[];
  onOpenProduct: (id: string) => void;
  onQuickAdd: (product: Product, size: SizeOption) => void;
  onViewAll: () => void;
}

export function TopBestSellersSection({
  products,
  onOpenProduct,
  onQuickAdd,
  onViewAll,
}: TopBestSellersSectionProps) {
  const { language } = useI18n();
  const { formatPrice } = useCurrency();
  const isEn = language === 'en';
  const reveal = useScrollReveal<HTMLElement>();
  const topProducts = useMemo(() => rankTopBestSellers(products, 5), [products]);
  if (topProducts.length < 3) return null;

  return (
    <section
      ref={reveal.ref}
      data-visible={reveal.visible ? 'true' : 'false'}
      className="soi-reveal mx-auto max-w-[1680px] border-t border-[var(--color-hairline)] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[var(--color-accent)]">
            {isEn ? 'Live Ranking · Customer Favorites' : 'Bảng xếp hạng thực tế · Được chọn nhiều nhất'}
          </p>
          <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
            {isEn ? `Top ${topProducts.length} Best Sellers` : `Top ${topProducts.length} mẫu bán chạy nhất`}
          </h2>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-[var(--color-accent)] hover:underline"
        >
          {isEn ? 'View All' : 'Xem toàn bộ'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="no-scrollbar mt-6 flex gap-5 overflow-x-auto pb-2 lg:grid lg:grid-cols-5 lg:overflow-visible lg:pb-0">
        {topProducts.map((product, index) => {
          const rank = String(index + 1).padStart(2, '0');
          const lowLabel = getLowStockAlertLabel(product.stock, 8, language);
          const defaultSize = (product.sizes[1] || product.sizes[0] || 'M') as SizeOption;
          return (
            <article
              key={product.id}
              style={{ '--soi-stagger-index': clampStaggerIndex(index, 6) } as React.CSSProperties}
              className="soi-stagger-item group flex w-[232px] shrink-0 flex-col overflow-hidden bg-transparent lg:w-auto lg:shrink"
            >
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-lg bg-[#F2F0EC]">
                <button
                  type="button"
                  onClick={() => onOpenProduct(product.id)}
                  aria-label={isEn ? `View ${product.name}` : `Xem chi tiết ${product.name}`}
                  className="absolute inset-0 block h-full w-full"
                >
                  <ProductImage
                    src={product.imageUrl}
                    secondarySrc={product.secondaryImageUrl}
                    alt={product.name}
                    className="h-full w-full object-cover"
                  />
                </button>
                <span
                  aria-label={isEn ? `Rank ${index + 1}` : `Hạng ${index + 1}`}
                  className="pointer-events-none absolute left-2.5 top-2.5 inline-flex h-6 min-w-[1.75rem] items-center justify-center rounded bg-[#FAFAF8]/90 px-1.5 font-mono text-[11px] font-medium text-[#141414] backdrop-blur-xs tabular-nums"
                >
                  {rank}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between pt-3">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
                    <span className="truncate">{formatCategoryLabel(product.category, language)}</span>
                    {Number(product.ratingCount) > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--color-ink)] tabular-nums">
                        <Star className="h-3 w-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                        {product.ratingAvg}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenProduct(product.id)}
                    className="mt-1 line-clamp-1 text-left font-display text-sm font-bold text-[var(--color-ink)] transition-colors hover:text-[var(--color-accent)]"
                  >
                    {product.name}
                  </button>
                  {lowLabel && (
                    <p className="mt-1 text-xs font-semibold text-rose-600 tabular-nums">{lowLabel}</p>
                  )}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--color-hairline)] pt-3">
                  <span className="font-mono text-sm font-bold text-[var(--color-ink)] tabular-nums">
                    {formatPrice(product.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onQuickAdd(product, defaultSize)}
                    className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-[var(--color-ink)] px-2.5 text-xs font-semibold text-[var(--color-surface)] transition-all duration-150 hover:bg-[var(--color-accent)] hover:text-white active:scale-[0.97] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEn ? '+ Bag' : '+ Giỏ'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

interface CommunityOotdSectionProps {
  products: Product[];
  onOpenProduct: (id: string) => void;
  embedded?: boolean;
}

export function CommunityOotdSection({ products, onOpenProduct, embedded = false }: CommunityOotdSectionProps) {
  const { language } = useI18n();
  const { formatPrice } = useCurrency();
  const isEn = language === 'en';
  const reveal = useScrollReveal<HTMLDivElement>();
  const gallery = useMemo(
    () => products.filter((p) => p.active !== false && Boolean(p.imageUrl)).slice(0, 4),
    [products],
  );
  if (gallery.length < 2) return null;

  const content = (
    <div
      ref={reveal.ref}
      data-visible={reveal.visible ? 'true' : 'false'}
      className="soi-reveal"
    >
      <div className="max-w-2xl">
        <p className="text-xs font-semibold text-[var(--color-muted)]">
          {isEn ? 'Real-Life Styling · Hover to see alternate angles' : 'Phối đồ thực tế · Rê chuột để xem góc áo khác'}
        </p>
        <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
          {isEn ? 'OOTD Community Looks' : 'Cộng đồng OOTD · Gợi ý lên dáng'}
        </h2>
      </div>

      <div
        className={`mt-6 grid gap-5 ${
          gallery.length === 2
            ? 'mx-auto max-w-3xl grid-cols-2'
            : gallery.length === 3
              ? 'grid-cols-2 md:grid-cols-3'
              : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4'
        }`}
      >
        {gallery.map((product, idx) => (
          <button
            key={product.id}
            type="button"
            onClick={() => onOpenProduct(product.id)}
            style={{ '--soi-stagger-index': clampStaggerIndex(idx, 6) } as React.CSSProperties}
            className="soi-stagger-item group relative flex flex-col overflow-hidden rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] text-left transition-colors hover:border-[var(--color-ink)]"
          >
            <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#F3EFE7]">
              <ProductImage
                src={product.imageUrl}
                secondarySrc={product.secondaryImageUrl}
                alt={product.name}
                className="h-full w-full"
              />
            </div>
            <div className="p-3.5 sm:p-4">
              <p className="text-xs text-[var(--color-muted)]">
                {product.fit}
                {Number(product.ratingCount) > 0 && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">
                      {product.ratingAvg} ★ ({product.ratingCount})
                    </span>
                  </>
                )}
              </p>
              <p className="mt-0.5 line-clamp-1 font-display text-sm font-bold text-[var(--color-ink)] group-hover:text-[var(--color-accent)]">
                {product.name}
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-[var(--color-ink)] tabular-nums">
                {formatPrice(product.price)}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );

  if (embedded) return content;
  return (
    <section className="mx-auto max-w-[1680px] border-t border-[var(--color-hairline)] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16">
      {content}
    </section>
  );
}

interface FitAndGroupOrderSectionProps {
  wholesale5DiscountPct: number;
  onFilterBySize: (size: string) => void;
  onFilterByFit: (fit: string) => void;
  onOpenUniformOrder: () => void;
  embedded?: boolean;
}

export function FitAndGroupOrderSection({
  wholesale5DiscountPct,
  onFilterBySize,
  onFilterByFit,
  onOpenUniformOrder,
  embedded = false,
}: FitAndGroupOrderSectionProps) {
  const { language } = useI18n();
  const isEn = language === 'en';
  const [heightCm, setHeightCm] = useState(170);
  const [weightKg, setWeightKg] = useState(63);
  const [preferredFit, setPreferredFit] = useState<'Regular' | 'Boxy' | 'Oversize'>('Regular');

  const recommendation = useMemo(
    () =>
      recommendTeeSize(heightCm, weightKg, {
        fit: preferredFit === 'Oversize' ? 'oversize' : 'regular',
        availableSizes: ['S', 'M', 'L', 'XL', 'XXL'],
        lang: language,
      }),
    [heightCm, weightKg, preferredFit, language],
  );

  const fitComparisons = useMemo(() => getFitComparisons(language), [language]);

  const Wrapper = embedded ? 'div' : 'section';
  return (
    <Wrapper
      className={
        embedded
          ? ''
          : 'mx-auto max-w-[1680px] border-t border-[var(--color-hairline)] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16'
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Interactive Fit Finder */}
        <div className="soi-bento-card flex flex-col justify-between rounded-2xl bg-[var(--color-surface)] p-5 sm:p-7 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-accent)]">
              <Ruler className="h-4 w-4" aria-hidden="true" />
              <span>{isEn ? 'Fit Finder' : 'Tư vấn chọn size'}</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[var(--color-ink)]">
              {isEn ? 'Not sure which size fits best?' : 'Chưa chắc mặc size nào?'}
            </h2>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              {isEn
                ? 'Dial in your height and weight for an instant recommendation — 7-day free size exchange included.'
                : 'Chọn chiều cao và cân nặng để gợi ý size phù hợp — đổi size miễn phí trong 7 ngày.'}
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-ink)]">
                  <label htmlFor="home-fit-height">{isEn ? 'Height' : 'Chiều cao'}</label>
                  <span className="font-mono text-sm text-[var(--color-accent)] tabular-nums">
                    {heightCm} cm
                  </span>
                </div>
                <input
                  id="home-fit-height"
                  type="range"
                  min={148}
                  max={195}
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--color-accent)]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--color-ink)]">
                  <label htmlFor="home-fit-weight">{isEn ? 'Weight' : 'Cân nặng'}</label>
                  <span className="font-mono text-sm text-[var(--color-accent)] tabular-nums">
                    {weightKg} kg
                  </span>
                </div>
                <input
                  id="home-fit-weight"
                  type="range"
                  min={42}
                  max={100}
                  value={weightKg}
                  onChange={(e) => setWeightKg(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--color-accent)]"
                />
              </div>

              <div>
                <p className="text-xs font-semibold text-[var(--color-ink)]">
                  {isEn ? 'Preferred silhouette' : 'Kiểu dáng bạn thích'}
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--color-canvas)] p-1">
                  {(['Regular', 'Boxy', 'Oversize'] as const).map((fit) => {
                    const active = preferredFit === fit;
                    return (
                      <button
                        key={fit}
                        type="button"
                        onClick={() => setPreferredFit(fit)}
                        className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[var(--color-ink)] text-[var(--color-acid)] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                            : 'text-[var(--color-muted)] hover:text-[var(--color-ink)] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
                        }`}
                      >
                        {fit}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-hairline)] pt-5">
            <div>
              <p className="text-xs text-[var(--color-muted)]">
                {isEn ? 'Recommended for you' : 'Gợi ý dành cho bạn'}
              </p>
              <p className="font-display text-xl font-bold text-[var(--color-ink)]">
                Size <span className="font-mono text-[var(--color-accent)]">{recommendation.size}</span>
              </p>
              <p className="text-xs text-[var(--color-muted)]">{recommendation.reason}</p>
            </div>
            <button
              type="button"
              onClick={() => onFilterBySize(recommendation.size)}
              className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--color-ink)] px-5 text-xs font-bold text-[var(--color-acid)] transition-colors hover:bg-[var(--color-accent)] hover:text-white dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
            >
              {isEn ? `Shop Size ${recommendation.size}` : `Xem áo size ${recommendation.size}`}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Fit Comparison + Group / Class Order CTA */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <div className="rounded-2xl border border-[var(--color-hairline)] bg-[var(--color-surface)] p-5 sm:p-7">
            <h3 className="font-display text-xl font-bold text-[var(--color-ink)]">
              {isEn ? 'Quick Fit Comparison (Size M Reference)' : 'So sánh nhanh 3 form áo (tham chiếu size M)'}
            </h3>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              {isEn
                ? 'Pick the right silhouette before adding to bag so it fits great right out of the box.'
                : 'Chọn đúng dáng trước khi thêm vào giỏ để mặc đẹp ngay từ lần đầu.'}
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {fitComparisons.map((spec) => (
                <div
                  key={spec.id}
                  className="flex flex-col justify-between rounded-xl border border-[var(--color-hairline)] bg-[var(--color-canvas)] p-4"
                >
                  <div>
                    <p className="text-xs text-[var(--color-muted)]">{spec.vibe}</p>
                    <p className="mt-0.5 font-display text-base font-bold text-[var(--color-ink)]">
                      {spec.name}
                    </p>
                    <dl className="mt-3 space-y-1.5 text-xs">
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-muted)]">{isEn ? 'Chest' : 'Ngang ngực'}</dt>
                        <dd className="font-mono font-semibold text-[var(--color-ink)] tabular-nums">
                          {spec.chestM}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-muted)]">{isEn ? 'Length' : 'Dài áo'}</dt>
                        <dd className="font-mono font-semibold text-[var(--color-ink)] tabular-nums">
                          {spec.lengthM}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--color-muted)]">
                      {spec.bestFor}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onFilterByFit(spec.filterValue)}
                    className="mt-4 inline-flex h-9 w-full items-center justify-center gap-1 rounded-lg border border-[var(--color-hairline)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)] transition-colors hover:border-[var(--color-ink)] hover:bg-[var(--color-ink)] hover:text-[var(--color-acid)] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                  >
                    {isEn ? `Filter ${spec.filterValue} Fit` : `Lọc form ${spec.filterValue}`}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="soi-bento-card soi-bento-obsidian flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 sm:p-6 dark:border-[#27272A] dark:bg-[#18181B]">
            <div className="max-w-lg">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-acid)]">
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? 'Group Orders · Teams, Clubs & Events' : 'Mua chung bạn bè · Áo lớp & CLB'}</span>
              </div>
              <h3 className="mt-1 font-display text-xl font-bold text-white">
                {isEn
                  ? `Order 5+ Tees Together${wholesale5DiscountPct > 0 ? ` — Save ${wholesale5DiscountPct}%` : ' — Wholesale Pricing'}`
                  : `Đặt nhóm từ 5 áo${wholesale5DiscountPct > 0 ? ` — giảm ngay ${wholesale5DiscountPct}%` : ' — giá sỉ ưu đãi'}`}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                {isEn
                  ? 'Mix sizes and colors freely with optional custom logo printing. Same-day quotes.'
                  : 'Hỗ trợ chọn trộn size, màu và in logo riêng theo yêu cầu. Báo giá nhanh trong ngày.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenUniformOrder}
              className="inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-[var(--color-acid)] px-5 text-xs font-bold text-[#141413] transition-colors hover:brightness-95 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
            >
              {isEn ? 'Start Group Order' : 'Rủ bạn đặt nhóm'}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </Wrapper>
  );
}
