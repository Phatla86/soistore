import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Globe, Heart, Moon, PackageSearch, Search, ShoppingBag, Star, Sun, X, Zap } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { HERO_IMAGE_URL } from '../data/seedCatalog';
import { CATEGORY_LABELS, filterAndSortProducts, formatVND } from '../utils/commerce';
import { I18N } from '../utils/i18n';
import type { Product } from '../types';
import { CartDrawer } from './CartDrawer';
import { CheckoutView } from './CheckoutView';
import { CustomerAccountView } from './CustomerAccountView';
import { MobileBottomNav } from './MobileBottomNav';
import { OrderLookupModal } from './OrderLookupModal';
import { OfflineBanner, PWAInstallButton } from './PWAControls';
import { ProductDetailView } from './ProductDetailView';
import { ProductImage } from './ProductImage';
import { StoreHeader, type CustomerTab } from './StoreHeader';
import { SupportChatWidget } from './SupportChatWidget';
import { ToastStack } from './ToastStack';

interface StorefrontAppProps {
  onOpenAdminPortal: () => void;
}

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function StorefrontApp({ onOpenAdminPortal }: StorefrontAppProps) {
  const {
    products,
    vouchers,
    wishlistIds,
    toggleWishlist,
    recentlyViewedIds,
    flashSale,
    addToCart,
    applyVoucherCode,
    notify,
    darkMode,
    toggleDarkMode,
    lang,
    setLang,
    isCartAbandoned,
    dismissAbandonedBanner,
    setCartDrawerOpen,
  } = useApp();
  const t = I18N[lang];
  const [activeTab, setActiveTab] = useState<CustomerTab>('home');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'men' | 'women' | 'unisex'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'rating'>('featured');
  const [copiedCode, setCopiedCode] = useState('');
  const [lookupOpen, setLookupOpen] = useState(false);
  const [flashDismissed, setFlashDismissed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!flashSale?.enabled || !flashSale.endsAt) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [flashSale?.enabled, flashSale?.endsAt]);

  const flashRemainingMs = useMemo(() => {
    if (!flashSale?.enabled || !flashSale.endsAt) return 0;
    const end = Date.parse(flashSale.endsAt);
    return Number.isFinite(end) ? Math.max(0, end - nowMs) : 0;
  }, [flashSale, nowMs]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId],
  );

  const visibleProducts = useMemo(
    () => filterAndSortProducts(products, { category: categoryFilter, query: searchQuery, sort: sortBy }),
    [products, categoryFilter, searchQuery, sortBy],
  );

  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p))
        .slice(0, 4),
    [recentlyViewedIds, products],
  );

  const handleNavigate = (tab: CustomerTab, category?: 'all' | 'men' | 'women' | 'unisex') => {
    setSelectedProductId(null);
    setActiveTab(tab);
    if (category) setCategoryFilter(category);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCopyVoucher = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    const res = applyVoucherCode(code);
    notify(res.ok ? `Đã sao chép & áp dụng mã ${code}.` : `Đã sao chép mã ${code}.`, res.ok ? 'success' : 'info');
    window.setTimeout(() => setCopiedCode(''), 2000);
  };

  const renderProductCard = (product: Product) => {
    const isLiked = wishlistIds.includes(product.id);
    return (
      <article
        key={product.id}
        className="group relative flex flex-col overflow-hidden rounded-xl border border-[#E4E4E0] bg-white transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setSelectedProductId(product.id);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="block aspect-[4/3] w-full overflow-hidden bg-[#ECECE8] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8]"
          >
            <ProductImage
              src={product.imageUrl}
              secondarySrc={product.secondaryImageUrl}
              alt={product.name}
              className="h-full w-full"
            />
          </button>
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={isLiked ? `Bỏ thích ${product.name}` : `Yêu thích ${product.name}`}
            className={`absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-sm transition-colors ${
              isLiked
                ? 'border-rose-200 bg-white/95 text-rose-600'
                : 'border-white/70 bg-white/80 text-[#141413] hover:bg-white'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 text-xs text-[#5C5C58]">
          <span>{CATEGORY_LABELS[product.category]} · {product.fit}</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
            {product.ratingAvg}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedProductId(product.id);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="mt-1.5 text-left font-display text-base font-semibold leading-snug text-[#141413] hover:text-[#1D4ED8]"
        >
          {product.name}
        </button>

        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[15px] font-semibold text-[#141413] tabular-nums">
              {formatVND(product.price)}
            </span>
            {product.compareAtPrice && product.compareAtPrice > product.price && (
              <span className="font-mono text-xs text-[#5C5C58] line-through tabular-nums">
                {formatVND(product.compareAtPrice)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              addToCart(
                product,
                product.sizes[1] || product.sizes[0] || 'M',
                product.colors[0]?.name || 'Mặc định',
                1,
              )
            }
            aria-label={`Thêm nhanh ${product.name} vào giỏ`}
            className="inline-flex h-10 items-center rounded-lg border border-[#141413] px-3 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#141413] hover:text-white whitespace-nowrap shrink-0"
          >
            {t.quickAdd}
          </button>
        </div>
        </div>
      </article>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F7F7F5] text-[#141413]">
      <StoreHeader activeTab={activeTab} onNavigate={handleNavigate} />

      {flashSale?.enabled && flashRemainingMs > 0 && !flashDismissed && (
        <div className="flex h-10 items-center justify-between gap-3 bg-[#1D4ED8] px-4 text-xs text-white sm:px-6 lg:px-8">
          <div className="mx-auto flex items-center gap-2.5 truncate">
            <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate font-medium">
              {flashSale.title || 'Flash Sale'}
              {flashSale.discountLabel ? ` · ${flashSale.discountLabel}` : ''}
            </span>
            <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums">
              {formatCountdown(flashRemainingMs)}
            </span>
            {flashSale.voucherCode && (
              <button
                type="button"
                onClick={() => handleCopyVoucher(flashSale.voucherCode)}
                className="hidden underline underline-offset-2 font-mono font-semibold hover:text-white/80 sm:inline"
              >
                Dùng mã {flashSale.voucherCode}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFlashDismissed(true)}
            aria-label="Đóng thông báo Flash Sale"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {isCartAbandoned && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t.abandonedReminder}</span>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(true)}
                className="font-semibold underline underline-offset-2"
              >
                {t.openCart}
              </button>
            </div>
            <button
              type="button"
              onClick={dismissAbandonedBanner}
              aria-label="Ẩn nhắc nhở giỏ hàng"
              className="rounded p-1 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <ToastStack />

      <main className="flex-1">
        {selectedProduct ? (
          <ProductDetailView
            product={selectedProduct}
            onBack={() => setSelectedProductId(null)}
            onSelectProduct={(id) => setSelectedProductId(id)}
            onCheckoutNow={() => {
              setSelectedProductId(null);
              setActiveTab('checkout');
            }}
          />
        ) : activeTab === 'checkout' ? (
          <CheckoutView
            onBack={() => setActiveTab('shop')}
            onOrderComplete={() => setActiveTab('account')}
          />
        ) : activeTab === 'account' ? (
          <CustomerAccountView
            onSelectProduct={(id) => {
              setSelectedProductId(id);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : activeTab === 'vouchers' ? (
          <section className="mx-auto max-w-5xl px-4 py-8 pb-28 sm:px-6 md:py-12 lg:px-8">
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#141413]">
              Kho Voucher & Ưu đãi
            </h1>
            <p className="mt-2 max-w-xl text-sm text-[#5C5C58]">
              Chọn mã giảm giá phù hợp và áp dụng trực tiếp khi thanh toán. Mã sẽ đồng bộ ngay với giỏ hàng của bạn.
            </p>
            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
              {vouchers.map((v) => (
                <article
                  key={v.id}
                  className="flex flex-col justify-between rounded-xl border border-[#E4E4E0] bg-white p-6"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-lg font-bold tracking-tight text-[#1D4ED8]">
                        {v.code}
                      </span>
                      <span className="text-xs text-[#5C5C58] tabular-nums">
                        Còn {Math.max(0, v.usageLimit - v.usedCount)} lượt
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-lg font-semibold text-[#141413]">
                      {v.title}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-[#5C5C58]">{v.description}</p>
                    <p className="mt-3 text-xs text-[#5C5C58] tabular-nums">
                      Đơn tối thiểu {formatVND(v.minOrderAmount)} · Hạn dùng {new Date(v.expiresAt).toLocaleDateString('vi-VN')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyVoucher(v.code)}
                    className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    {copiedCode === v.code ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Đã áp dụng {v.code}
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        Sao chép & áp dụng ngay
                      </>
                    )}
                  </button>
                </article>
              ))}
            </div>
          </section>
        ) : activeTab === 'shop' ? (
          <section className="mx-auto max-w-7xl px-4 py-8 pb-28 sm:px-6 md:py-12 lg:px-8">
            <div className="flex flex-col justify-between gap-4 border-b border-[#E4E4E0] pb-6 md:flex-row md:items-end">
              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[#141413]">
                  Bộ sưu tập áo thun
                </h1>
                <p className="mt-1.5 text-sm text-[#5C5C58]">
                  Cotton hữu cơ dày dặn 250–280GSM cho nam, nữ và phom unisex tối giản.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C5C58]" />
                  <label htmlFor="shop-search" className="sr-only">Tìm kiếm áo thun</label>
                  <input
                    id="shop-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm theo tên, chất liệu..."
                    className="h-11 w-full rounded-lg border border-[#E4E4E0] bg-white pl-9 pr-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:outline-none sm:w-56"
                  />
                </div>
                <label htmlFor="shop-sort" className="sr-only">Sắp xếp sản phẩm</label>
                <select
                  id="shop-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="h-11 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141413]"
                >
                  <option value="featured">Nổi bật</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                  <option value="rating">Đánh giá cao nhất</option>
                </select>
                <button
                  type="button"
                  onClick={() => setLookupOpen(true)}
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-white px-3.5 text-xs font-semibold text-[#141413] hover:border-[#141413] whitespace-nowrap"
                >
                  <PackageSearch className="h-4 w-4" aria-hidden="true" />
                  Tra cứu đơn
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-1.5 rounded-lg bg-[#ECECE8] p-1 w-fit" role="tablist" aria-label="Lọc danh mục">
              {(['all', 'unisex', 'men', 'women'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[36px] rounded-md px-4 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    categoryFilter === cat
                      ? 'bg-white text-[#141413] shadow-sm'
                      : 'text-[#5C5C58] hover:text-[#141413]'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {visibleProducts.length === 0 ? (
              <div className="mt-8 rounded-xl border border-[#E4E4E0] bg-white p-12 text-center">
                <p className="font-display text-base font-semibold text-[#141413]">
                  Không tìm thấy sản phẩm phù hợp
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-4 text-sm font-semibold text-[#1D4ED8] hover:underline"
                >
                  Xóa bộ lọc
                </button>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
                {visibleProducts.map(renderProductCard)}
              </div>
            )}
          </section>
        ) : (
          /* HOME: Hero -> Featured Collection -> Craftsmanship */
          <div className="pb-20 md:pb-12">
            {/* Hero Section */}
            <section className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 md:pt-10 lg:px-8">
              <div className="grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white lg:grid-cols-12">
                <div className="flex flex-col justify-center p-7 sm:p-10 lg:col-span-5 lg:p-12">
                  <p className="text-xs font-medium text-[#5C5C58]">
                    {t.heroEyebrow}
                  </p>
                  <h1 className="mt-3 font-display text-[clamp(2.15rem,4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-[#141413]">
                    {t.heroTitle}
                  </h1>
                  <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#5C5C58]">
                    {t.heroSub}
                  </p>
                  <div className="mt-7 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleNavigate('shop', 'all')}
                      className="inline-flex h-12 items-center gap-2 rounded-lg bg-[#1D4ED8] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap shrink-0"
                    >
                      {t.heroCta}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <PWAInstallButton />
                  </div>
                </div>
                <div className="relative min-h-[280px] bg-[#E5E5E0] lg:col-span-7 lg:min-h-[460px]">
                  <img
                    src={HERO_IMAGE_URL}
                    alt="Bộ sưu tập áo thun heavyweight nam nữ SỢI Studio"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-top"
                  />
                </div>
              </div>
            </section>

            {/* Featured Collection */}
            <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 md:pt-16 lg:px-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[#141413] sm:text-3xl">
                    {t.featuredTitle}
                  </h2>
                  <p className="mt-1 text-sm text-[#5C5C58]">
                    {t.featuredSub}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavigate('shop', 'all')}
                  className="text-sm font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                >
                  {t.viewAll}
                </button>
              </div>

              <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
                {products.slice(0, 6).map(renderProductCard)}
              </div>
            </section>

            {/* Recently Viewed */}
            {recentlyViewedProducts.length > 0 && (
              <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 md:pt-16 lg:px-8">
                <h2 className="font-display text-xl font-bold tracking-tight text-[#141413]">
                  {t.recentlyViewed}
                </h2>
                <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
                  {recentlyViewedProducts.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedProductId(item.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left transition-colors hover:border-[#141413]"
                    >
                      <div className="aspect-[4/3] overflow-hidden bg-[#ECECE8]">
                        <ProductImage src={item.imageUrl} alt={item.name} className="h-full w-full" />
                      </div>
                      <div className="p-3">
                        <p className="truncate font-display text-xs font-semibold text-[#141413]">{item.name}</p>
                        <p className="mt-0.5 font-mono text-xs font-semibold text-[#5C5C58] tabular-nums">
                          {formatVND(item.price)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Craftsmanship & Voucher strip */}
            <section className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 md:pt-16 lg:px-8">
              <div className="grid grid-cols-1 gap-8 border-t border-[#E4E4E0] pt-12 md:grid-cols-3">
                <div>
                  <h3 className="font-display text-base font-bold text-[#141413]">
                    01. Cotton dày dặn 250–280GSM
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#5C5C58]">
                    Cổ bo dệt khít chống giãn bai, hạn chế xù lông và giữ phom ổn định qua nhiều lần giặt máy.
                  </p>
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[#141413]">
                    02. Thanh toán trực tuyến linh hoạt
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#5C5C58]">
                    Hỗ trợ VietQR, thẻ thanh toán online hoặc COD kiểm tra hàng trước khi trả tiền.
                  </p>
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[#141413]">
                    03. Ưu đãi đơn hàng đầu tiên
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#5C5C58]">
                    Nhập mã <strong className="font-mono text-[#141413]">SOI10</strong> giảm 10% hoặc{' '}
                    <strong className="font-mono text-[#141413]">FREESHIP</strong> miễn phí giao hàng.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleNavigate('vouchers')}
                    className="mt-2 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Mở kho voucher →
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      <footer className="border-t border-[#E4E4E0] bg-white pb-20 md:pb-0">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-[#5C5C58] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-display text-sm font-bold text-[#141413]">SỢI Studio</span>
            <span>·</span>
            <span>Áo thun thời trang nam nữ unisex</span>
            <span>·</span>
            <span>Đổi size 30 ngày</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
              aria-label="Chuyển đổi ngôn ngữ VI/EN"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E0] px-2.5 font-mono text-[11px] font-semibold text-[#141413] hover:border-[#1D4ED8]"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              {lang === 'vi' ? 'VI / EN' : 'EN / VI'}
            </button>
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label={darkMode ? t.lightMode : t.darkMode}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E0] px-2.5 text-[11px] font-semibold text-[#141413] hover:border-[#1D4ED8]"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" aria-hidden="true" /> : <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
              {darkMode ? t.lightMode : t.darkMode}
            </button>
            <button
              type="button"
              onClick={() => setLookupOpen(true)}
              className="hover:text-[#141413]"
            >
              {t.lookupOrder}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('vouchers')}
              className="hover:text-[#141413]"
            >
              {t.navVouchers}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('account')}
              className="hover:text-[#141413]"
            >
              {t.trackOrder}
            </button>
            <button
              type="button"
              onClick={onOpenAdminPortal}
              className="font-medium text-[#141413] underline underline-offset-4 hover:text-[#1D4ED8]"
            >
              {t.adminPortal}
            </button>
          </div>
        </div>
      </footer>

      <CartDrawer
        onCheckout={() => {
          setSelectedProductId(null);
          setActiveTab('checkout');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      <OrderLookupModal open={lookupOpen} onClose={() => setLookupOpen(false)} />
      <SupportChatWidget />
      <MobileBottomNav activeTab={activeTab} onNavigate={handleNavigate} />
      <OfflineBanner />
    </div>
  );
}
