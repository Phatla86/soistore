import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Camera, Check, ChevronDown, Copy, Eye, Gift, Globe, Heart, Layers, Moon, PackageSearch, Paintbrush, Palette, Phone, Scale, Search, ShieldCheck, ShoppingBag, SlidersHorizontal, Star, Sun, Users, X, Zap } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import heroCampaignImg from '../assets/images/hero_tshirt_campaign_1797908455941.jpg';
import { CATEGORY_LABELS, filterAndSortProducts, formatVND } from '../utils/commerce';
import { TRENDING_SEARCH_KEYWORDS, computeDropCountdown, extractGsmFromMaterial, smartMatchProduct } from '../utils/features';
import { isSafeHttpUrl } from '../utils/shopInfo';
import {
  ensureGa4Loaded,
  recordStorefrontSessionPageview,
  trackGa4PageView,
} from '../utils/analytics';
import { I18N } from '../utils/i18n';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { useStoreExtensions } from '../hooks/useStoreExtensions';
import { useHomepageContent } from '../hooks/useHomepageContent';
import {
  buildDriveProxyFallbackUrl,
  buildDriveThumbnailFallbackUrl,
  extractGoogleDriveFileId,
} from '../lib/googleDrive';
import {
  matchesFeaturedFilterChip,
  sanitizeHomepageUrl,
} from '../utils/homepageContent';
import type { Product, SizeOption } from '../types';
import {
  countActiveShopFilters,
  resolveActiveStudioShelfTab,
  resolveStudioShelfTabs,
  shouldShowBackToTop,
  type StudioShelfTab,
} from '../utils/mobileLayout';
import { extractWishlistCodeFromSearch } from '../utils/essentialOps';
import { extractGroupCodeFromSearch } from '../utils/operationsPro';
import { SharedWishlistModal } from './SharedWishlistModal';
import { GroupOrderModal } from './GroupOrderModal';
import { BodyPortal } from './BodyPortal';
import { BundleBuilderModal } from './BundleBuilderModal';
import { CartDrawer } from './CartDrawer';
import { CheckoutView } from './CheckoutView';
import { CompareModal } from './CompareModal';
import { CustomerAccountView } from './CustomerAccountView';
import { CustomerSuiteHubModal, type HubTab } from './CustomerSuiteHubModal';
import { CustomPrintStudioModal } from './CustomPrintStudioModal';
import { JournalModal } from './JournalModal';
import { LookbookSection } from './LookbookSection';
import { LuckyWheelModal } from './LuckyWheelModal';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileSheet } from './MobileSheet';
import { OrderLookupModal } from './OrderLookupModal';
import { OfflineBanner, PWAInstallButton } from './PWAControls';
import { PreOrderDropSection } from './PreOrderDropSection';
import { ProductDetailView } from './ProductDetailView';
import { ProductImage } from './ProductImage';
import { QuickSearchModal } from './QuickSearchModal';
import { QuickViewModal } from './QuickViewModal';
import { StoreHeader, type CustomerTab } from './StoreHeader';
import { SupportChatWidget } from './SupportChatWidget';
import { ToastStack } from './ToastStack';
import { UniformOrderModal } from './UniformOrderModal';
import { VisualSearchModal } from './VisualSearchModal';
import {
  CommunityOotdSection,
  FitAndGroupOrderSection,
  TopBestSellersSection,
} from './GenZConversionSections';
import { BrandLogo } from './BrandLogo';
import { PolicyModal, type PolicyTabId } from './PolicyModal';
import {
  GENZ_THEMES,
  applyThemeFavicon,
  clearStoreThemePreference,
  getLowStockAlertLabel,
  getProductSizeStock,
  getSavedGenZThemeId,
  hasSavedStoreThemePreference,
  rankTopBestSellers,
  saveStoreThemePreference,
  type GenZThemeId,
} from '../utils/genzThemes';

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface ProductBadge {
  label: string;
  tone: 'discount' | 'accent' | 'neutral';
}

function getProductBadges(product: Product): ProductBadge[] {
  const badges: ProductBadge[] = [];
  if (Number(product.compareAtPrice) > product.price) {
    const pct = Math.round(
      ((Number(product.compareAtPrice) - product.price) / Number(product.compareAtPrice)) * 100,
    );
    if (pct >= 5) {
      badges.push({ label: `-${pct}%`, tone: 'discount' });
    }
  }
  const gsmMatch = product.material?.match(/\b(\d{3})\s*GSM\b/i);
  if (gsmMatch) {
    badges.push({ label: `${gsmMatch[1]}GSM`, tone: 'neutral' });
  }
  if (badges.length < 2 && (product.featured || Number(product.ratingAvg) >= 4.8)) {
    badges.push({ label: 'Bán chạy', tone: 'accent' });
  }
  return badges.slice(0, 2);
}

function badgeClassName(tone: ProductBadge['tone']): string {
  if (tone === 'discount') {
    return 'soi-acid-badge border border-[#141413] font-extrabold';
  }
  if (tone === 'accent') {
    return 'bg-[#1D4ED8] text-white border border-[#141413]';
  }
  return 'border border-[#141413] bg-white/95 text-[#141413]';
}

export function StorefrontApp() {
  const {
    products,
    vouchers,
    wishlistIds,
    toggleWishlist,
    recentlyViewedIds,
    flashSale,
    shopInfo,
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
    authReady,
    catalogLoading,
  } = useApp();
  const t = I18N[lang];
  const [activeTab, setActiveTab] = useState<CustomerTab>('home');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [spotlightSizes, setSpotlightSizes] = useState<Record<string, SizeOption>>({});
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'men' | 'women' | 'unisex'>('all');
  const [selectedFilterChipId, setSelectedFilterChipId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'rating'>('featured');
  const [copiedCode, setCopiedCode] = useState('');
  const [lookupOpen, setLookupOpen] = useState(false);
  const [uniformOpen, setUniformOpen] = useState(false);
  const [bundleOpen, setBundleOpen] = useState(false);
  const [printStudioOpen, setPrintStudioOpen] = useState(false);
  const [visualSearchOpen, setVisualSearchOpen] = useState(false);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [journalOpen, setJournalOpen] = useState(false);
  const [suiteHubOpen, setSuiteHubOpen] = useState(false);
  const [suiteHubTab, setSuiteHubTab] = useState<HubTab>('mystery');
  const [suiteMeta, setSuiteMeta] = useState<{
    maintenanceMode?: boolean;
    maintenanceMessage?: string;
    popupEnabled?: boolean;
    popupTitle?: string;
    popupSubtitle?: string;
    popupCode?: string;
    socialProofEnabled?: boolean;
    socialProofNames?: string;
  }>({});
  const [popupDismissed, setPopupDismissed] = useState(false);
  const [sharedWishlistCode, setSharedWishlistCode] = useState(() =>
    typeof window !== 'undefined' ? extractWishlistCodeFromSearch(window.location.search) : '',
  );
  const [wheelOpen, setWheelOpen] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [filterFit, setFilterFit] = useState('');
  const [filterSize, setFilterSize] = useState('');
  const [filterMaxPrice, setFilterMaxPrice] = useState(0);
  const [filterOnSale, setFilterOnSale] = useState(false);
  const [filterGsmMin, setFilterGsmMin] = useState(0);
  const [recentOpen, setRecentOpen] = useState(false);
  const [mobileShopPopup, setMobileShopPopup] = useState<'none' | 'filters' | 'services'>('none');
  const [mobileHomeHubOpen, setMobileHomeHubOpen] = useState(false);
  const [mobileRecentOpen, setMobileRecentOpen] = useState(false);
  const [studioShelfTab, setStudioShelfTab] = useState<StudioShelfTab>('preorder');
  const [footerPanel, setFooterPanel] = useState<'none' | 'links' | 'contact'>('none');
  const [flashDismissed, setFlashDismissed] = useState(false);
  const [heroImgIdx, setHeroImgIdx] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [genzTheme, setGenzTheme] = useState<GenZThemeId>(() => getSavedGenZThemeId(shopInfo.defaultTheme));
  const [hasUserThemeOverride, setHasUserThemeOverride] = useState<boolean>(() => hasSavedStoreThemePreference());
  const [themePopoverOpen, setThemePopoverOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyTab, setPolicyTab] = useState<PolicyTabId>('privacy');
  const [groupOrderOpen, setGroupOrderOpen] = useState(() =>
    typeof window !== 'undefined' ? Boolean(extractGroupCodeFromSearch(window.location.search)) : false,
  );
  const [groupOrderCode, setGroupOrderCode] = useState(() =>
    typeof window !== 'undefined' ? extractGroupCodeFromSearch(window.location.search) : '',
  );
  const [groupOrderProduct, setGroupOrderProduct] = useState<Product | null>(null);
  const featuredReveal = useScrollReveal<HTMLElement>();
  const recentReveal = useScrollReveal<HTMLElement>();
  const footerRef = useRef<HTMLElement | null>(null);
  const [footerInView, setFooterInView] = useState(false);
  const ext = useStoreExtensions();
  const { content: homeCms } = useHomepageContent();
  const safeCmsHeroBg = sanitizeHomepageUrl(homeCms.hero.backgroundImageUrl);
  const heroBgCandidate = safeCmsHeroBg || ext.cms.heroBannerUrl || '';
  const heroImgCandidates = useMemo(() => {
    const list: string[] = [];
    if (heroBgCandidate) {
      list.push(heroBgCandidate);
      const driveId = extractGoogleDriveFileId(heroBgCandidate);
      if (driveId) {
        const thumb = buildDriveThumbnailFallbackUrl(driveId);
        const proxy = buildDriveProxyFallbackUrl(driveId);
        if (!list.includes(thumb)) list.push(thumb);
        if (!list.includes(proxy)) list.push(proxy);
      }
    }
    list.push(heroCampaignImg);
    return list;
  }, [heroBgCandidate]);
  const activeHeroImgSrc = heroImgCandidates[heroImgIdx] || heroCampaignImg;

  useEffect(() => {
    setHeroImgIdx(0);
  }, [heroBgCandidate]);

  useEffect(() => {
    const el = footerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        setFooterInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.05 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const canCustomerSwitchTheme = shopInfo.allowCustomerThemeSwitch !== false;
  const resolvedDefaultTheme: GenZThemeId = shopInfo.defaultTheme || 'y2k';

  useEffect(() => {
    if (!canCustomerSwitchTheme) {
      setThemePopoverOpen(false);
      setHasUserThemeOverride(false);
      clearStoreThemePreference();
      setGenzTheme(resolvedDefaultTheme);
      document.documentElement.dataset.genzTheme = resolvedDefaultTheme;
      applyThemeFavicon(resolvedDefaultTheme);
      return;
    }
    if (!hasUserThemeOverride) {
      setGenzTheme(resolvedDefaultTheme);
    }
  }, [canCustomerSwitchTheme, resolvedDefaultTheme, hasUserThemeOverride]);

  useEffect(() => {
    const activeTheme = canCustomerSwitchTheme ? genzTheme : resolvedDefaultTheme;
    document.documentElement.dataset.genzTheme = activeTheme;
    applyThemeFavicon(activeTheme);
  }, [genzTheme, canCustomerSwitchTheme, resolvedDefaultTheme]);

  const handleSelectGenzTheme = (nextTheme: GenZThemeId) => {
    if (!canCustomerSwitchTheme) return;
    setGenzTheme(nextTheme);
    setHasUserThemeOverride(true);
    saveStoreThemePreference(nextTheme);
    setThemePopoverOpen(false);
  };

  useEffect(() => {
    void fetch('/api/suite/public')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { settings?: typeof suiteMeta } | null) => {
        if (j?.settings) setSuiteMeta(j.settings);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawCode = (params.get('aff') || params.get('ref') || '').trim().toUpperCase();
      if (rawCode && /^[A-Z0-9_-]{3,32}$/.test(rawCode)) {
        localStorage.setItem('soi_ref_code', rawCode);
        const sessionKey = `soi_aff_clicked_${rawCode}`;
        if (!sessionStorage.getItem(sessionKey)) {
          sessionStorage.setItem(sessionKey, '1');
          void fetch('/api/features/affiliate/click', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: rawCode }),
          });
        }
      }
    } catch {
      // ignore URL parsing errors
    }
  }, []);

  // Storefront-only traffic beacon (sessionStorage deduplicated) & async GA4 initialization
  useEffect(() => {
    recordStorefrontSessionPageview();
  }, []);

  useEffect(() => {
    ensureGa4Loaded(shopInfo);
    const viewPath = selectedProductId
      ? `/product/${encodeURIComponent(selectedProductId)}`
      : activeTab === 'home'
        ? '/'
        : `/${activeTab}`;
    const viewTitle = selectedProductId
      ? `${shopInfo.brandName} · Chi tiết sản phẩm`
      : activeTab === 'checkout'
        ? `${shopInfo.brandName} · Thanh toán`
        : activeTab === 'account'
          ? `${shopInfo.brandName} · Tài khoản`
          : `${shopInfo.brandName} · Trang chủ`;
    trackGa4PageView(shopInfo, { pagePath: viewPath, pageTitle: viewTitle });
  }, [shopInfo, shopInfo.gaMeasurementId, shopInfo.brandName, activeTab, selectedProductId]);

  useEffect(() => {
    try {
      if (vouchers.length === 0) return;
      const params = new URLSearchParams(window.location.search);
      const rawCode = (
        params.get('aff') ||
        params.get('ref') ||
        localStorage.getItem('soi_ref_code') ||
        ''
      )
        .trim()
        .toUpperCase();
      if (!rawCode || !/^[A-Z0-9_-]{3,32}$/.test(rawCode)) return;
      const voucherSessionKey = `soi_aff_voucher_applied_${rawCode}`;
      if (sessionStorage.getItem(voucherSessionKey)) return;

      const matchedVoucher =
        vouchers.find(
          (v) =>
            v.active &&
            (v.code.toUpperCase() === rawCode ||
              v.code.toUpperCase() === `KOL-${rawCode}` ||
              v.code.toUpperCase() === 'KOL10'),
        ) || vouchers.find((v) => v.active);

      sessionStorage.setItem(voucherSessionKey, '1');
      if (matchedVoucher) {
        applyVoucherCode(matchedVoucher.code);
        const linkLabel = rawCode.startsWith('KOL') ? rawCode : `link KOL ${rawCode}`;
        notify(`🎉 Đã tự động gắn mã ưu đãi ${matchedVoucher.code} từ ${linkLabel}!`, 'success');
      }
    } catch {
      // ignore storage errors
    }
  }, [vouchers, applyVoucherCode, notify]);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(shouldShowBackToTop(window.scrollY));
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if ((!flashSale?.enabled || !flashSale.endsAt) && (!ext.cms.dropEnabled || !ext.cms.dropEndsAt)) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [flashSale?.enabled, flashSale?.endsAt, ext.cms.dropEnabled, ext.cms.dropEndsAt]);

  const flashRemainingMs = useMemo(() => {
    if (!flashSale?.enabled || !flashSale.endsAt) return 0;
    const end = Date.parse(flashSale.endsAt);
    return Number.isFinite(end) ? Math.max(0, end - nowMs) : 0;
  }, [flashSale, nowMs]);

  const dropCountdown = useMemo(
    () => (ext.cms.dropEnabled ? computeDropCountdown(ext.cms.dropEndsAt, nowMs) : { active: false, days: 0, hours: 0, minutes: 0, seconds: 0 }),
    [ext.cms.dropEnabled, ext.cms.dropEndsAt, nowMs],
  );

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId],
  );

  const compareProducts = useMemo(
    () => compareIds.map((id) => products.find((p) => p.id === id)).filter((p): p is Product => Boolean(p)),
    [compareIds, products],
  );

  const toggleCompare = (productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 3) {
        notify('Chỉ so sánh tối đa 3 mẫu áo cùng lúc.', 'info');
        return prev;
      }
      return [...prev, productId];
    });
  };

  const visibleProducts = useMemo(() => {
    const base = filterAndSortProducts(products, { category: categoryFilter, query: '', sort: sortBy });
    return base.filter((p) => {
      if (searchQuery.trim() && !smartMatchProduct(p, searchQuery)) return false;
      if (filterFit && !p.fit.toLowerCase().includes(filterFit.toLowerCase())) return false;
      if (filterSize && !p.sizes.includes(filterSize as SizeOption)) return false;
      if (filterMaxPrice > 0 && p.price > filterMaxPrice) return false;
      if (filterOnSale && !(Number(p.compareAtPrice) > p.price)) return false;
      if (filterGsmMin > 0) {
        const gsm = extractGsmFromMaterial(p.material);
        if (!gsm || gsm < filterGsmMin) return false;
      }
      return true;
    });
  }, [products, categoryFilter, searchQuery, sortBy, filterFit, filterSize, filterMaxPrice, filterOnSale, filterGsmMin]);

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

  const openProduct = (productId: string) => {
    setSelectedProductId(productId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSpotlightFeature = (product: Product) => {
    const isLiked = wishlistIds.includes(product.id);
    const badges = getProductBadges(product);
    const chosenSize = spotlightSizes[product.id] || product.sizes[1] || product.sizes[0] || 'M';
    return (
      <article className="soi-bento-card group grid grid-cols-1 overflow-hidden rounded-2xl bg-[#FAF8F4] lg:grid-cols-12">
        <div className="relative bg-[#F3EFE7] lg:col-span-6">
          <div className="relative aspect-[3/4] w-full overflow-hidden lg:h-full lg:min-h-[420px]">
            <button
              type="button"
              onClick={() => openProduct(product.id)}
              aria-label={`Xem chi tiết ${product.name}`}
              className="absolute inset-0 block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8]"
            >
              <ProductImage
                src={product.imageUrl}
                secondarySrc={product.secondaryImageUrl}
                alt={product.name}
                className="h-full w-full"
              />
            </button>
          </div>
          {badges.length > 0 && (
            <div className="pointer-events-none absolute left-4 top-4 flex flex-wrap items-center gap-1.5">
              {badges.map((badge) => (
                <span
                  key={badge.label}
                  className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide shadow-xs backdrop-blur-xs ${badgeClassName(badge.tone)}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => setQuickViewProduct(product)}
            aria-label={`Xem nhanh ${product.name}`}
            className="absolute bottom-4 left-4 inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-white/95 px-3 text-xs font-semibold text-[#141413] opacity-95 shadow-sm backdrop-blur-xs transition-all duration-200 hover:bg-[#141413] hover:text-white focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            Xem nhanh
          </button>
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={isLiked ? `Bỏ thích ${product.name}` : `Yêu thích ${product.name}`}
            className={`absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] bg-white/95 shadow-xs transition-colors ${
              isLiked ? 'text-rose-600' : 'text-[#141413] hover:text-[#1D4ED8]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        </div>

        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6 lg:p-10">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#52525B]">
              <span>{CATEGORY_LABELS[product.category]} · {product.fit}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#141413] tabular-nums">
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                {product.ratingAvg}
              </span>
            </div>

            <button
              type="button"
              onClick={() => openProduct(product.id)}
              className="mt-2 text-left font-display text-3xl font-bold tracking-tight text-[#141413] transition-colors hover:text-[#1D4ED8]"
            >
              {product.name}
            </button>

            <p className="mt-3 text-sm leading-relaxed text-[#52525B] line-clamp-3">
              {product.description || 'Phom áo basic cân đối, dễ phối hàng ngày với chất liệu cotton thoáng mát.'}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52525B]">
              <span>Chất liệu: <strong className="font-semibold text-[#141413]">{product.material}</strong></span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>Phom: <strong className="font-semibold text-[#141413]">{product.fit}</strong></span>
            </div>

            {product.colors.length > 0 && (
              <div className="mt-4 flex items-center gap-2">
                <span className="text-xs text-[#52525B]">Màu sắc:</span>
                <div className="flex items-center gap-1.5">
                  {product.colors.slice(0, 5).map((c) => (
                    <span
                      key={c.name}
                      title={c.name}
                      className="inline-block h-4 w-4 rounded-full border border-black/15 dark:border-white/30"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs font-semibold text-[#141413]">Chọn nhanh size</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {product.sizes.map((size) => {
                  const active = chosenSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSpotlightSizes((prev) => ({ ...prev, [product.id]: size }))}
                      aria-pressed={active}
                      className={`inline-flex h-9 min-w-[44px] items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                          : 'border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413]'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="mt-4 flex items-center gap-1.5 text-xs text-[#52525B]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
              Đổi size {shopInfo.returnDays || 7} ngày · Kiểm tra hàng khi nhận
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E3DDD2] pt-5">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-2xl font-bold text-[#141413] tabular-nums">
                {formatVND(product.price)}
              </span>
              {Number(product.compareAtPrice) > product.price && (
                <span className="font-mono text-sm text-[#52525B] line-through tabular-nums">
                  {formatVND(product.compareAtPrice!)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => openProduct(product.id)}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-[#E3DDD2] bg-white px-4 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap"
              >
                Xem chi tiết
              </button>
              <button
                type="button"
                onClick={() =>
                  addToCart(
                    product,
                    chosenSize,
                    product.colors[0]?.name || 'Mặc định',
                    1,
                  )
                }
                aria-label={`Thêm nhanh ${product.name} vào giỏ`}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap"
              >
                {t.quickAdd} ({chosenSize})
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  const activeShopFilterCount = useMemo(
    () =>
      countActiveShopFilters({
        fit: filterFit,
        size: filterSize,
        maxPrice: filterMaxPrice,
        gsmMin: filterGsmMin,
        onSale: filterOnSale,
        sortBy,
      }),
    [filterFit, filterSize, filterMaxPrice, filterGsmMin, filterOnSale, sortBy],
  );

  const renderProductCard = (product: Product) => {
    const isLiked = wishlistIds.includes(product.id);
    const badges = getProductBadges(product);
    const lowStockText = getLowStockAlertLabel(product.stock);
    return (
      <article
        key={product.id}
        className="group relative flex flex-col overflow-hidden rounded-xl border-2 border-[var(--color-hairline)] bg-[var(--color-surface)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--color-ink)] hover:shadow-[4px_4px_0_0_var(--color-ink)] dark:border-zinc-700 dark:hover:border-[#3b82f6] dark:hover:shadow-[4px_4px_0_0_#2563eb] sm:rounded-2xl"
      >
        <div className="relative bg-[#F3EFE7]">
          <div className="relative aspect-[3/4] w-full overflow-hidden">
            <button
              type="button"
              onClick={() => openProduct(product.id)}
              aria-label={`Xem chi tiết ${product.name}`}
              className="absolute inset-0 block h-full w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-accent)]"
            >
              <ProductImage
                src={product.imageUrl}
                secondarySrc={product.secondaryImageUrl}
                alt={product.name}
                className="h-full w-full"
              />
            </button>
          </div>
          {badges.length > 0 && (
            <div className="pointer-events-none absolute left-2 top-2 flex flex-wrap items-center gap-1 sm:left-3 sm:top-3 sm:gap-1.5">
              {badges.map((badge, idx) => (
                <span
                  key={badge.label}
                  className={`${idx > 0 ? 'hidden sm:inline-block' : ''} rounded-md px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wide shadow-xs backdrop-blur-xs sm:px-2 sm:text-[10px] ${badgeClassName(badge.tone)}`}
                >
                  {badge.label}
                </span>
              ))}
            </div>
          )}
          {/* Editorial 1-Tap Quick-Size Bar on hover (desktop) */}
          {product.sizes.length > 0 && (
            <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 hidden flex-col gap-1.5 opacity-0 transition-opacity duration-200 md:flex md:group-hover:pointer-events-auto md:group-hover:opacity-100 md:focus-within:pointer-events-auto md:focus-within:opacity-100">
              <div className="flex items-center justify-between gap-1 rounded-lg border border-black/15 bg-white/95 p-1.5 shadow-md backdrop-blur-xs">
                <div className="flex flex-1 flex-wrap items-center gap-1">
                  {product.sizes.slice(0, 5).map((sz) => {
                    const szStock = getProductSizeStock(product, sz);
                    const outOfStock = szStock <= 0;
                    return (
                      <button
                        key={sz}
                        type="button"
                        disabled={outOfStock}
                        title={outOfStock ? `Size ${sz} tạm hết` : `Thêm nhanh size ${sz} vào giỏ`}
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(product, sz, product.colors[0]?.name || 'Mặc định', 1);
                        }}
                        className={`inline-flex h-9 min-w-[2.25rem] flex-1 items-center justify-center rounded-md px-1 font-mono text-[11px] font-bold transition-colors ${
                          outOfStock
                            ? 'cursor-not-allowed bg-zinc-100 text-zinc-400 line-through'
                            : 'bg-[var(--color-canvas)] text-[var(--color-ink)] hover:bg-[var(--color-ink)] hover:text-[var(--color-acid)]'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => setQuickViewProduct(product)}
                  aria-label={`Xem nhanh ${product.name}`}
                  title="Xem nhanh"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#E4E4E0] bg-white text-[#141413] hover:bg-[#141413] hover:text-white"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(product.id)}
                  aria-label={`So sánh ${product.name}`}
                  aria-pressed={compareIds.includes(product.id)}
                  title="So sánh"
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${
                    compareIds.includes(product.id)
                      ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                      : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#1D4ED8]'
                  }`}
                >
                  <Scale className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={isLiked ? `Bỏ thích ${product.name}` : `Yêu thích ${product.name}`}
            className={`absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] bg-white/95 shadow-xs transition-colors sm:right-3 sm:top-3 ${
              isLiked ? 'text-rose-600' : 'text-[#141413] hover:text-[var(--color-accent)]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        </div>

        <div className="flex flex-1 flex-col justify-between p-3 sm:p-5">
          <div>
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-[var(--color-muted)] sm:gap-2 sm:text-xs">
              <span className="truncate">
                {CATEGORY_LABELS[product.category]}
                <span className="hidden sm:inline"> · {product.fit}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[var(--color-ink)] tabular-nums sm:gap-1">
                <Star className="h-3 w-3 fill-amber-500 text-amber-500 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
                {product.ratingAvg}
              </span>
            </div>

            <button
              type="button"
              onClick={() => openProduct(product.id)}
              className="mt-1 line-clamp-1 text-left font-display text-sm font-bold leading-snug text-[var(--color-ink)] transition-colors hover:text-[var(--color-accent)] sm:mt-1.5 sm:line-clamp-none sm:text-lg"
            >
              {product.name}
            </button>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5 sm:mt-2.5">
              {product.colors.length > 0 && (
                <div className="flex items-center gap-1 sm:gap-1.5">
                  {product.colors.slice(0, 5).map((c) => (
                    <span
                      key={c.name}
                      title={c.name}
                      className="inline-block h-3 w-3 rounded-full border border-black/15 dark:border-white/30 sm:h-3.5 sm:w-3.5"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              )}
              {lowStockText && (
                <span className="text-[11px] font-semibold text-rose-600 tabular-nums">
                  {lowStockText}
                </span>
              )}
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-[#E4E4E0] pt-2.5 sm:mt-4 sm:gap-3 sm:pt-3.5">
            <div className="flex min-w-0 flex-col">
              <span className="truncate font-mono text-xs font-bold text-[#141413] tabular-nums sm:text-base">
                {formatVND(product.price)}
              </span>
              {Number(product.compareAtPrice) > product.price && (
                <span className="truncate font-mono text-[10px] text-[#52525B] line-through tabular-nums sm:text-[11px]">
                  {formatVND(product.compareAtPrice!)}
                </span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setQuickViewProduct(product)}
                aria-label={`Xem nhanh ${product.name}`}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] md:hidden"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
              </button>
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
                className="inline-flex h-9 items-center justify-center rounded-lg bg-[#141413] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 sm:px-3.5 sm:text-xs"
              >
                <span className="sm:hidden">+ Giỏ</span>
                <span className="hidden sm:inline">{t.quickAdd}</span>
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  const renderAdaptiveProductCollection = (items: Product[], sliceMax?: number) => {
    const list = sliceMax ? items.slice(0, sliceMax) : items;
    if (list.length === 1) {
      return renderSpotlightFeature(list[0]);
    }
    return (
      <div
        className={`grid grid-cols-2 gap-3 sm:gap-6 ${
          list.length === 2
            ? 'sm:grid-cols-2'
            : list.length >= 4
              ? 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
              : 'sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {list.map(renderProductCard)}
      </div>
    );
  };

  const spotlightProduct = useMemo(() => {
    if (homeCms.hero.spotlightProductId) {
      const matched = products.find((p) => p.id === homeCms.hero.spotlightProductId);
      if (matched) return matched;
    }
    return products[0] || null;
  }, [products, homeCms.hero.spotlightProductId]);
  const featuredFilterChips = homeCms.featuredFilter.chips;
  const activeFilterChip =
    featuredFilterChips.find((chip) => chip.id === selectedFilterChipId) ||
    featuredFilterChips[0] ||
    null;
  const featuredList = useMemo(
    () =>
      activeFilterChip
        ? products.filter((p) => matchesFeaturedFilterChip(p, activeFilterChip)).slice(0, 8)
        : products.slice(0, 8),
    [products, activeFilterChip],
  );
  const topActiveVoucher = useMemo(
    () => vouchers.find((v) => v.active) || vouchers[0] || null,
    [vouchers],
  );
  const ootdProductCount = useMemo(
    () => products.filter((p) => p.active !== false && Boolean(p.imageUrl)).length,
    [products],
  );
  const studioShelfTabs = useMemo(
    () =>
      resolveStudioShelfTabs({
        dropCount: ext.drops.length,
        ootdCount: ootdProductCount,
        productCount: products.length,
      }),
    [ext.drops.length, ootdProductCount, products.length],
  );
  const activeStudioShelfTab = useMemo(
    () => resolveActiveStudioShelfTab(studioShelfTab, studioShelfTabs),
    [studioShelfTab, studioShelfTabs],
  );

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F7F7F5] text-[#141413]">
      <StoreHeader
        activeTab={activeTab}
        activeCategory={categoryFilter}
        onNavigate={handleNavigate}
        onOpenQuickSearch={() => setQuickSearchOpen(true)}
        onOpenSuiteHub={() => {
          setSuiteHubTab('mystery');
          setSuiteHubOpen(true);
        }}
      />

      {activeTab === 'home' &&
        !selectedProduct &&
        homeCms.marquee.enabled &&
        homeCms.marquee.items.length > 0 && (
          <div className="soi-marquee-wrap border-b border-[var(--color-hairline)] bg-[var(--color-ink)] py-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-acid)]">
            <div className="soi-marquee-track font-mono">
              {[0, 1].map((dup) => (
                <div
                  key={dup}
                  className="flex min-w-max shrink-0 items-center gap-6 whitespace-nowrap px-4"
                >
                  {homeCms.marquee.items.map((item, idx) => (
                    <Fragment key={`${dup}-${idx}`}>
                      <span>{item}</span>
                      <span aria-hidden="true">◆</span>
                    </Fragment>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

      {ext.cms.announcementEnabled && ext.cms.announcementText && (
        <div className="bg-[#1D4ED8] px-4 py-1.5 text-center text-[11px] font-semibold text-white">
          {ext.cms.announcementText}
        </div>
      )}

      {flashSale?.enabled && flashRemainingMs > 0 && !flashDismissed && (
        <div className="flex min-h-7 items-center justify-between gap-2 bg-[#1D4ED8] px-3 py-0.5 text-[11px] text-white sm:px-6 lg:px-8">
          <div className="mx-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Zap className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate font-semibold leading-tight">
              {flashSale.title || 'Flash Sale'}
              {flashSale.discountLabel ? ` · ${flashSale.discountLabel}` : ''}
            </span>
            <span className="shrink-0 rounded bg-white/15 px-1.5 py-px font-mono text-[10px] font-bold tabular-nums">
              {formatCountdown(flashRemainingMs)}
            </span>
            {flashSale.voucherCode && (
              <button
                type="button"
                onClick={() => handleCopyVoucher(flashSale.voucherCode)}
                className="shrink-0 rounded bg-white/15 px-1.5 py-px font-mono text-[10px] font-bold hover:bg-white/25 sm:bg-transparent sm:p-0 sm:font-sans sm:text-[11px] sm:font-semibold sm:underline sm:underline-offset-2 sm:hover:bg-transparent sm:hover:text-white/85 whitespace-nowrap"
              >
                <span className="sm:hidden">{flashSale.voucherCode}</span>
                <span className="hidden sm:inline">Mã {flashSale.voucherCode}</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFlashDismissed(true)}
            aria-label="Đóng thông báo Flash Sale"
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-white/15"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {isCartAbandoned && (
        <div className="border-b border-[#E4E4E0] bg-[#EFF6FF] px-4 py-2 text-xs text-[#141413] sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <span>{t.abandonedReminder}</span>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(true)}
                className="font-semibold text-[#1D4ED8] underline underline-offset-2"
              >
                {t.openCart}
              </button>
            </div>
            <button
              type="button"
              onClick={dismissAbandonedBanner}
              aria-label="Ẩn nhắc nhở giỏ hàng"
              className="rounded p-1 hover:bg-black/5"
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
            productMedia={ext.productMedia[selectedProduct.id]}
            questions={ext.questions.filter((q) => q.productId === selectedProduct.id)}
            reviewMeta={ext.reviewMeta}
            onRefreshExtensions={ext.refresh}
            onBack={() => setSelectedProductId(null)}
            onSelectProduct={(id) => openProduct(id)}
            onOpenGroupOrder={(prod) => {
              setGroupOrderProduct(prod);
              setGroupOrderCode('');
              setGroupOrderOpen(true);
            }}
            onCheckoutNow={() => {
              setSelectedProductId(null);
              setCartDrawerOpen(false);
              setActiveTab('checkout');
            }}
          />
        ) : activeTab === 'checkout' ? (
          <CheckoutView
            onBack={() => setActiveTab('shop')}
            onOrderComplete={() => setActiveTab('account')}
            onOpenLookup={() => setLookupOpen(true)}
          />
        ) : activeTab === 'account' ? (
          <CustomerAccountView onSelectProduct={openProduct} />
        ) : activeTab === 'vouchers' ? (
          <section className="mx-auto max-w-[1680px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16">
            <p className="text-xs font-semibold text-[#1D4ED8]">Ưu đãi thành viên & Đơn hàng</p>
            <h1 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-[#141413] sm:text-4xl">
              Kho Voucher & Ưu đãi
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#52525B]">
              Chọn mã giảm giá phù hợp và áp dụng trực tiếp khi thanh toán. Mã sẽ đồng bộ ngay với giỏ hàng của bạn.
            </p>
            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
              {vouchers.map((v) => (
                <article
                  key={v.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E4E4E0] bg-white p-6 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-lg font-bold tracking-tight text-[#1D4ED8]">
                        {v.code}
                      </span>
                      <span className="text-xs font-medium text-[#52525B] tabular-nums">
                        Còn {Math.max(0, v.usageLimit - v.usedCount)} lượt
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-bold text-[#141413]">
                      {v.title}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-[#52525B]">{v.description}</p>
                    <p className="mt-4 border-t border-[#E4E4E0] pt-3 text-xs text-[#52525B] tabular-nums">
                      Đơn tối thiểu {formatVND(v.minOrderAmount)} · Hạn dùng {new Date(v.expiresAt).toLocaleDateString('vi-VN')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyVoucher(v.code)}
                    className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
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
          <section className="mx-auto max-w-[1680px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16">
            <div className="flex flex-col justify-between gap-3 border-b border-[#E4E4E0] pb-4 md:flex-row md:items-end md:gap-4 md:pb-6">
              <div>
                <p className="text-xs font-semibold text-[#1D4ED8]">Danh mục áo thun</p>
                <h1 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-[#141413] sm:mt-1 sm:text-4xl">
                  Bộ sưu tập áo thun
                </h1>
                <p className="mt-1.5 hidden text-sm text-[#52525B] md:block">
                  Cotton hữu cơ dày dặn 250–280GSM cho nam, nữ và phom unisex tối giản.
                </p>
              </div>

              {/* Mobile compact Search + Filter Popup + Studio Services Popup */}
              <div className="flex flex-col gap-2 md:hidden">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525B]" />
                    <label htmlFor="shop-search-mobile" className="sr-only">Tìm kiếm áo thun</label>
                    <input
                      id="shop-search-mobile"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm áo, màu, 280gsm..."
                      className="h-10 w-full rounded-xl border border-[#E4E4E0] bg-white pl-9 pr-9 text-sm text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setVisualSearchOpen(true)}
                      title="Tìm áo tương tự bằng ảnh AI"
                      aria-label="Tìm bằng ảnh AI"
                      className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#1D4ED8] hover:bg-[#EFF6FF]"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileShopPopup('filters')}
                    className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeShopFilterCount > 0
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E4E4E0] bg-white text-[#141413]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    Lọc{activeShopFilterCount > 0 ? ` (${activeShopFilterCount})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileShopPopup('services')}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3 text-xs font-semibold text-white whitespace-nowrap"
                  >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    Studio
                  </button>
                </div>
              </div>

              {/* Desktop full action bar (preserved untouched) */}
              <div className="hidden flex-wrap items-center gap-2.5 md:flex">
                <div className="relative flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525B]" />
                  <label htmlFor="shop-search" className="sr-only">Tìm kiếm áo thun</label>
                  <input
                    id="shop-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm không dấu: ao den, 280gsm..."
                    className="h-10 w-full rounded-xl border border-[#E4E4E0] bg-white pl-9 pr-9 text-sm text-[#141413] focus:border-[#1D4ED8] focus:outline-none sm:w-60"
                  />
                  <button
                    type="button"
                    onClick={() => setVisualSearchOpen(true)}
                    title="Tìm áo tương tự bằng ảnh AI"
                    aria-label="Tìm bằng ảnh AI"
                    className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#1D4ED8] hover:bg-[#EFF6FF]"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    showFilters || filterFit || filterSize || filterMaxPrice > 0 || filterOnSale || filterGsmMin > 0
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#E4E4E0] bg-white text-[#141413]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  Lọc nâng cao
                </button>
                <label htmlFor="shop-sort" className="sr-only">Sắp xếp sản phẩm</label>
                <select
                  id="shop-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="h-10 rounded-xl border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141413]"
                >
                  <option value="featured">Nổi bật</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                  <option value="rating">Đánh giá cao nhất</option>
                </select>
                <button
                  type="button"
                  onClick={() => setBundleOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#141413] bg-white px-3.5 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#141413] hover:text-white whitespace-nowrap"
                >
                  <Layers className="h-4 w-4" aria-hidden="true" />
                  Phối Combo 2–3 áo
                </button>
                <button
                  type="button"
                  onClick={() => setPrintStudioOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap"
                >
                  <Paintbrush className="h-4 w-4" aria-hidden="true" />
                  Thiết kế in riêng
                </button>
                <button
                  type="button"
                  onClick={() => setUniformOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#1D4ED8]/35 bg-[#1D4ED8]/5 px-3.5 text-xs font-semibold text-[#1D4ED8] transition-colors hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                >
                  <Layers className="h-4 w-4" aria-hidden="true" />
                  Đặt đồng phục / Giá sỉ
                </button>
                <button
                  type="button"
                  onClick={() => setLookupOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E4E4E0] bg-white px-3.5 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap"
                >
                  <PackageSearch className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  Tra cứu đơn
                </button>
              </div>
            </div>

            <div className="mt-4 flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-transparent bg-[#EFEFEA] p-1 dark:border-[#27272A] dark:bg-[#17191E] md:mt-6 md:inline-flex" role="tablist" aria-label="Lọc danh mục">
              {(['all', 'unisex', 'men', 'women'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={categoryFilter === cat}
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[36px] flex-1 rounded-lg px-3.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 md:flex-initial md:px-4 ${
                    categoryFilter === cat
                      ? 'bg-white text-[#141413] shadow-xs dark:bg-[#272C37] dark:text-white'
                      : 'text-[#52525B] hover:text-[#141413] dark:text-zinc-400 dark:hover:text-white'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {/* Trending keyword chips + Advanced filter drawer (Desktop inline; on Mobile accessible via Filter Popup) */}
            <div className="mt-3 hidden flex-wrap items-center gap-1.5 text-[11px] md:flex">
              <span className="font-semibold text-[#52525B]">Gợi ý:</span>
              {TRENDING_SEARCH_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => setSearchQuery(kw)}
                  className="rounded-full border border-[#E4E4E0] bg-white px-2.5 py-0.5 font-medium text-[#141413] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                >
                  {kw}
                </button>
              ))}
            </div>

            {showFilters && (
              <div className="soi-drop-in mt-3 hidden grid-cols-2 gap-3 rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-4 sm:grid-cols-5 md:grid">
                <select
                  value={filterFit}
                  onChange={(e) => setFilterFit(e.target.value)}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs"
                >
                  <option value="">Tất cả phom</option>
                  <option value="Boxy">Boxy</option>
                  <option value="Regular">Regular</option>
                  <option value="Oversize">Oversize</option>
                </select>
                <select
                  value={filterSize}
                  onChange={(e) => setFilterSize(e.target.value)}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs"
                >
                  <option value="">Tất cả size</option>
                  {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => (
                    <option key={sz} value={sz}>Size {sz}</option>
                  ))}
                </select>
                <select
                  value={filterMaxPrice}
                  onChange={(e) => setFilterMaxPrice(Number(e.target.value))}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs"
                >
                  <option value={0}>Mọi mức giá</option>
                  <option value={250000}>Dưới 250.000₫</option>
                  <option value={350000}>Dưới 350.000₫</option>
                  <option value={500000}>Dưới 500.000₫</option>
                </select>
                <select
                  value={filterGsmMin}
                  onChange={(e) => setFilterGsmMin(Number(e.target.value))}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs"
                >
                  <option value={0}>Mọi định lượng vải</option>
                  <option value={250}>Từ 250GSM trở lên</option>
                  <option value={280}>Dày dặn 280GSM+</option>
                </select>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#141413]">
                    <input
                      type="checkbox"
                      checked={filterOnSale}
                      onChange={(e) => setFilterOnSale(e.target.checked)}
                    />
                    Đang giảm giá
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterFit('');
                      setFilterSize('');
                      setFilterMaxPrice(0);
                      setFilterGsmMin(0);
                      setFilterOnSale(false);
                    }}
                    className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Xóa lọc
                  </button>
                </div>
              </div>
            )}

            {(catalogLoading || !authReady) && products.length === 0 ? (
              <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4" aria-label="Đang tải sản phẩm">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white">
                    <div className="soi-skeleton aspect-[3/4] w-full" />
                    <div className="space-y-2.5 p-4 sm:p-5">
                      <div className="soi-skeleton h-3 w-24 rounded" />
                      <div className="soi-skeleton h-5 w-40 rounded" />
                      <div className="soi-skeleton h-4 w-28 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="mt-8 rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-10 text-center">
                <p className="font-display text-lg font-bold text-[#141413]">
                  Không thể tải danh sách sản phẩm
                </p>
                <p className="mt-1 text-xs text-[#52525B]">
                  Kết nối mạng đang gián đoạn hoặc dữ liệu chưa kịp đồng bộ. Vui lòng thử lại.
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  Thử lại
                </button>
              </div>
            ) : visibleProducts.length === 0 ? (
              <div className="mt-8 space-y-8">
                <div className="rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-10 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E3DDD2] bg-white text-[#1D4ED8] shadow-xs">
                    <Search className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-3 font-display text-xl font-bold text-[#141413]">
                    Không tìm thấy sản phẩm phù hợp
                  </p>
                  <p className="mt-1 text-xs text-[#52525B]">
                    Thử tìm từ khóa ngắn hơn hoặc khám phá các mẫu bán chạy nhất bên dưới.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCategoryFilter('all');
                      setSearchQuery('');
                      setFilterFit('');
                      setFilterSize('');
                      setFilterMaxPrice(0);
                      setFilterGsmMin(0);
                      setFilterOnSale(false);
                    }}
                    className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    Xem tất cả sản phẩm
                  </button>
                </div>
                {products.length > 0 && (
                  <div>
                    <h3 className="mb-4 font-display text-lg font-extrabold text-[#141413]">
                      Gợi ý mẫu bán chạy tại {shopInfo.brandName || 'SỢI STORE'}
                    </h3>
                    {renderAdaptiveProductCollection(rankTopBestSellers(products, 4))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-7">
                {renderAdaptiveProductCollection(visibleProducts)}
              </div>
            )}
          </section>
        ) : (
          /* HOME: Streetwear Drop + Editorial 3:4 Lookbook + Interactive Bento Grid */
          <div className="pb-0">
            {/* Hero 5-Tile Bento Grid */}
            <section className="mx-auto max-w-[1680px] px-4 pb-6 pt-4 sm:px-6 md:pb-10 md:pt-6 lg:px-10 lg:py-8 xl:px-12 2xl:px-16">
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
                {/* Tile 1: Main Streetwear Campaign Hero Card */}
                <div className="soi-bento-card relative flex min-h-[370px] flex-col justify-between overflow-hidden rounded-2xl bg-[#141413] text-white sm:min-h-[460px] lg:col-span-7 lg:min-h-[540px]">
                  <img
                    src={activeHeroImgSrc}
                    alt={`Bộ sưu tập áo thun heavyweight nam nữ ${shopInfo.brandName || 'SỢI STORE'}`}
                    width={1200}
                    height={750}
                    fetchPriority="high"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => {
                      setHeroImgIdx((prev) =>
                        prev + 1 < heroImgCandidates.length ? prev + 1 : prev,
                      );
                    }}
                    className="absolute inset-0 h-full w-full object-cover object-top"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/20"
                    aria-hidden="true"
                  />

                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 p-4 sm:p-6">
                    {homeCms.hero.eyebrowBadge ? (
                      <span className="soi-acid-badge inline-flex items-center gap-1.5 rounded border border-[#141413] px-2.5 py-1 font-mono text-[11px] font-extrabold uppercase tracking-wider">
                        <Zap className="h-3 w-3" aria-hidden="true" />
                        {homeCms.hero.eyebrowBadge}
                      </span>
                    ) : (
                      <span />
                    )}
                    <div className="hidden md:inline-flex">
                      <PWAInstallButton />
                    </div>
                  </div>

                  <div className="relative z-10 p-4 sm:p-6 lg:p-8">
                    <h1 className="max-w-xl whitespace-pre-line font-display text-3xl font-black uppercase leading-[1.04] tracking-tight text-white sm:text-5xl lg:text-[54px]">
                      {homeCms.hero.title}
                      {homeCms.hero.highlightText ? (
                        <>
                          {' '}
                          <span className="text-[#D9FF00]">{homeCms.hero.highlightText}</span>
                        </>
                      ) : null}
                    </h1>
                    {homeCms.hero.subtitle && (
                      <p className="mt-2.5 line-clamp-2 max-w-lg text-xs leading-relaxed text-white/85 sm:mt-3 sm:line-clamp-none sm:text-sm">
                        {homeCms.hero.subtitle}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-end justify-between gap-3 sm:mt-6">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleNavigate('shop', 'all')}
                          className="soi-acid-badge inline-flex h-11 items-center gap-2 rounded-lg border-2 border-[#141413] px-5 text-xs font-extrabold uppercase tracking-wide transition-transform hover:-translate-y-0.5 whitespace-nowrap sm:h-12 sm:px-6 sm:text-sm"
                        >
                          {homeCms.hero.primaryCtaLabel}
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.getElementById('lookbook-section');
                            el?.scrollIntoView({ behavior: 'smooth' });
                          }}
                          className="inline-flex h-11 items-center gap-1.5 rounded-lg border-2 border-white/60 bg-black/45 px-4 text-xs font-bold text-white backdrop-blur-xs transition-colors hover:border-[#D9FF00] hover:text-[#D9FF00] whitespace-nowrap sm:h-12 sm:text-sm"
                        >
                          {homeCms.hero.secondaryCtaLabel}
                        </button>
                      </div>

                      {spotlightProduct && (
                        <button
                          type="button"
                          onClick={() => openProduct(spotlightProduct.id)}
                          className="inline-flex h-9 max-w-full items-center gap-2 rounded-lg border border-white/30 bg-black/70 px-3 text-xs font-semibold text-white backdrop-blur-sm transition-colors hover:border-[#D9FF00] hover:text-[#D9FF00] whitespace-nowrap"
                        >
                          <span className="truncate">{spotlightProduct.name}</span>
                          <span className="font-mono font-bold text-[#D9FF00] tabular-nums">
                            {formatVND(spotlightProduct.price)}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Column: Interactive Bento Grid Tiles 2, 3, 4 */}
                <div className="grid grid-cols-1 min-[430px]:grid-cols-2 gap-3.5 sm:gap-4 lg:col-span-5">
                  {/* Tile 2: Drop Countdown + AI Search + Order Lookup */}
                  <div className="soi-bento-card col-span-full flex flex-col justify-between rounded-2xl bg-white p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                          {flashSale?.enabled && flashRemainingMs > 0 ? 'LIVE FLASH DROP' : 'STUDIO DROP · 280GSM'}
                        </span>
                        <h2 className="mt-1 font-display text-lg font-black tracking-tight text-[#141413] sm:text-xl">
                          {flashSale?.enabled && flashRemainingMs > 0
                            ? flashSale.title || 'Flash Sale Cuối Tuần'
                            : 'Tìm đúng phom Boxy trong 5 giây'}
                        </h2>
                        <p className="mt-1 text-xs text-[#52525B]">
                          {flashSale?.enabled && flashRemainingMs > 0
                            ? `${flashSale.discountLabel || 'Ưu đãi giới hạn'} · Kết thúc sau `
                            : 'Tải ảnh mẫu bạn thích để AI tìm áo cùng phom, hoặc tra cứu hành trình đơn hàng.'}
                          {flashSale?.enabled && flashRemainingMs > 0 && (
                            <span className="font-mono font-extrabold text-[#1D4ED8] tabular-nums">
                              {formatCountdown(flashRemainingMs)}
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleNavigate('shop', 'unisex')}
                        aria-label="Khám phá phom Unisex"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-[#141413] bg-[#F7F7F5] text-[#141413] transition-colors hover:bg-[#D9FF00]"
                      >
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    {flashSale?.enabled && flashRemainingMs > 0 ? (
                      <div className="mt-3 flex items-center gap-1.5">
                        {formatCountdown(flashRemainingMs)
                          .split(':')
                          .map((unit, idx) => (
                            <Fragment key={idx}>
                              <span className="inline-flex min-w-[2.5rem] items-center justify-center rounded-md border-2 border-[#141413] bg-[#F7F7F5] px-2 py-1 font-mono text-sm font-black text-[#141413] tabular-nums">
                                {unit}
                              </span>
                              {idx < 2 && (
                                <span className="font-mono text-xs font-black text-[#1D4ED8]">:</span>
                              )}
                            </Fragment>
                          ))}
                        <span className="ml-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#52525B]">
                          giờ : phút : giây
                        </span>
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-[#141413]/20 bg-[#F7F7F5] px-2 py-1 font-mono text-[10px] font-bold text-[#141413]">
                          280GSM HEAVY
                        </span>
                        <span className="rounded-md border border-[#141413]/20 bg-[#F7F7F5] px-2 py-1 font-mono text-[10px] font-bold text-[#141413]">
                          BOXY FIT
                        </span>
                        <span className="rounded-md border border-[#141413]/20 bg-[#F7F7F5] px-2 py-1 font-mono text-[10px] font-bold text-[#1D4ED8]">
                          ĐỔI SIZE 7 NGÀY
                        </span>
                      </div>
                    )}

                    <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setVisualSearchOpen(true)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border-2 border-[#141413] bg-[#EFF6FF] px-3 text-xs font-bold text-[#1D4ED8] transition-colors hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                      >
                        <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Tìm bằng ảnh AI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLookupOpen(true)}
                        className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border-2 border-[#141413] bg-white px-3 text-xs font-bold text-[#141413] transition-colors hover:bg-[#141413] hover:text-white whitespace-nowrap"
                      >
                        <PackageSearch className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                        <span>{t.lookupOrder}</span>
                      </button>
                    </div>
                  </div>

                  {/* Tile 3: One-Tap Voucher & Combo Builder */}
                  <div
                    className={`soi-bento-card flex flex-col justify-between rounded-2xl bg-[#EFF6FF] p-4 sm:p-5 dark:bg-[#172136] ${
                      homeCms.perkCard.enabled ? '' : 'col-span-full'
                    }`}
                  >
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                        MÃ ƯU ĐÃI 1 CHẠM
                      </span>
                      <p className="mt-1 font-display text-lg font-black text-[#141413] sm:text-xl">
                        {topActiveVoucher ? topActiveVoucher.code : 'SOI10'}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-[#52525B]">
                        {topActiveVoucher
                          ? topActiveVoucher.title
                          : `Giảm 10% đơn mới · Combo ${shopInfo.combo2DiscountPct}%–${shopInfo.combo3DiscountPct}%`}
                      </p>
                    </div>
                    <div className="mt-3.5 flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopyVoucher(topActiveVoucher?.code || 'SOI10')}
                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border-2 border-[#141413] bg-white px-2.5 font-mono text-[11px] font-extrabold text-[#141413] transition-colors hover:bg-[#D9FF00] whitespace-nowrap"
                      >
                        {copiedCode === (topActiveVoucher?.code || 'SOI10') ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            Đã áp mã
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Áp mã ngay
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setBundleOpen(true)}
                        className="text-left text-[11px] font-bold text-[#1D4ED8] hover:underline"
                      >
                        Phối Combo 2–3 áo →
                      </button>
                    </div>
                  </div>

                  {/* Tile 4: Member Perks / Mystery Box / Lucky Wheel */}
                  {homeCms.perkCard.enabled && (
                    <div className="soi-bento-card soi-bento-obsidian flex flex-col justify-between rounded-2xl p-4 text-white sm:p-5">
                      <div>
                        <span className="soi-acid-badge inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold uppercase tracking-wider">
                          {homeCms.perkCard.badge}
                        </span>
                        <p className="mt-2 font-display text-lg font-black leading-tight text-white sm:text-xl">
                          {homeCms.perkCard.title}
                        </p>
                        {homeCms.perkCard.description && (
                          <p className="mt-1 text-[11px] text-white/75">
                            {homeCms.perkCard.description}
                          </p>
                        )}
                      </div>
                      <div className="mt-3.5 flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSuiteHubTab('mystery');
                            setSuiteHubOpen(true);
                          }}
                          className="soi-acid-badge inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-[#141413] px-2.5 text-[11px] font-extrabold whitespace-nowrap"
                        >
                          <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                          {homeCms.perkCard.primaryCtaLabel}
                        </button>
                        {homeCms.perkCard.secondaryLinkTarget === 'url' &&
                        sanitizeHomepageUrl(homeCms.perkCard.secondaryLinkUrl) ? (
                          <a
                            href={sanitizeHomepageUrl(homeCms.perkCard.secondaryLinkUrl)}
                            target={
                              sanitizeHomepageUrl(homeCms.perkCard.secondaryLinkUrl).startsWith('https://')
                                ? '_blank'
                                : undefined
                            }
                            rel={
                              sanitizeHomepageUrl(homeCms.perkCard.secondaryLinkUrl).startsWith('https://')
                                ? 'noopener noreferrer'
                                : undefined
                            }
                            className="text-left text-[11px] font-semibold text-[#D9FF00] hover:underline"
                          >
                            {homeCms.perkCard.secondaryLinkLabel}
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              const target = homeCms.perkCard.secondaryLinkTarget;
                              if (target === 'wheel') setWheelOpen(true);
                              else if (target === 'mystery') {
                                setSuiteHubTab('mystery');
                                setSuiteHubOpen(true);
                              } else if (target === 'bundle') setBundleOpen(true);
                              else if (target === 'print') setPrintStudioOpen(true);
                              else if (target === 'shop') handleNavigate('shop', 'all');
                              else setWheelOpen(true);
                            }}
                            className="text-left text-[11px] font-semibold text-[#D9FF00] hover:underline"
                          >
                            {homeCms.perkCard.secondaryLinkLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Tile 5: 4-Column Compact Bento Value Strip */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                {homeCms.commitments.slice(0, 4).map((card, idx) => {
                  if (idx === 3) {
                    return (
                      <button
                        key={card.code}
                        type="button"
                        onClick={() => setPrintStudioOpen(true)}
                        className="soi-bento-flat group flex flex-col justify-between rounded-xl bg-[#FAF8F4] p-3.5 text-left transition-colors hover:bg-[#D9FF00] dark:hover:text-[#141413]"
                      >
                        <p className="font-mono text-[11px] font-bold uppercase text-[#1D4ED8]">
                          {card.code} / {card.label}
                        </p>
                        <p className="mt-0.5 flex items-center justify-between font-display text-sm font-extrabold text-[#141413]">
                          <span>{card.title}</span>
                          <Paintbrush className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </p>
                        <p className="mt-0.5 text-[11px] text-[#52525B]">{card.description}</p>
                      </button>
                    );
                  }
                  return (
                    <div key={card.code} className="soi-bento-flat rounded-xl bg-white p-3.5">
                      <p className="font-mono text-[11px] font-bold uppercase text-[#1D4ED8]">
                        {card.code} / {card.label}
                      </p>
                      <p className="mt-0.5 font-display text-sm font-extrabold text-[#141413] tabular-nums">
                        {card.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#52525B]">{card.description}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Featured Collection with Concept 3 Vibe / OOTD Filter Strip */}
            {(catalogLoading || !authReady) && products.length === 0 ? (
              <section className="mx-auto max-w-[1680px] border-t-2 border-[#141413]/15 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16" aria-label="Đang tải sản phẩm nổi bật">
                <div className="soi-skeleton h-7 w-48 rounded" />
                <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white">
                      <div className="soi-skeleton aspect-[3/4]" />
                      <div className="space-y-3 p-4">
                        <div className="soi-skeleton h-3 w-20 rounded" />
                        <div className="soi-skeleton h-5 w-36 rounded" />
                        <div className="soi-skeleton h-4 w-24 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : products.length === 0 ? (
              <section className="mx-auto max-w-[1680px] border-t-2 border-[#141413]/15 px-4 py-6 text-center sm:px-6 sm:py-8 lg:px-10">
                <p className="font-display text-base font-bold text-[#141413]">
                  Không thể kết nối dữ liệu sản phẩm lúc này
                </p>
                <p className="mt-1 text-xs text-[#52525B]">
                  Vui lòng kiểm tra kết nối mạng và thử tải lại trang.
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 inline-flex h-10 items-center justify-center rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                >
                  Thử lại
                </button>
              </section>
            ) : (
              <section
                ref={featuredReveal.ref}
                data-visible={featuredReveal.visible ? 'true' : 'false'}
                className="soi-reveal mx-auto max-w-[1680px] border-t-2 border-[#141413]/15 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16"
              >
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    {homeCms.featuredFilter.eyebrow && (
                      <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                        {homeCms.featuredFilter.eyebrow}
                      </p>
                    )}
                    <h2 className="mt-1 font-display text-2xl font-black uppercase tracking-tight text-[#141413] sm:text-3xl">
                      {homeCms.featuredFilter.title}
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setMobileHomeHubOpen(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border-2 border-[#141413] bg-white px-3 text-xs font-bold text-[#141413] md:hidden"
                    >
                      <Zap className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      Tiện ích
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('shop', 'all')}
                      className="inline-flex items-center gap-1 text-sm font-bold text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                    >
                      {t.viewAll}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Concept 3: Vibe / Styling Mood Filter Bar */}
                <div
                  role="tablist"
                  aria-label="Lọc theo Vibe phối đồ"
                  className="no-scrollbar mt-4 flex items-center gap-2 overflow-x-auto pb-1"
                >
                  {featuredFilterChips.map((chip) => {
                    const active = activeFilterChip?.id === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSelectedFilterChipId(chip.id)}
                        className={`inline-flex shrink-0 items-center gap-2 rounded-lg border-2 px-3.5 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-[#3b82f6] dark:bg-[#2563eb] dark:text-white'
                            : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                        }`}
                      >
                        <span>{chip.label}</span>
                        {chip.caption && (
                          <span
                            className={`hidden font-mono text-[10px] sm:inline ${
                              active ? 'opacity-90' : 'text-[#52525B]'
                            }`}
                          >
                            · {chip.caption}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 md:mt-7">
                  {featuredList.length === 0 ? (
                    <div className="rounded-2xl border-2 border-[#141413]/15 bg-white p-8 text-center">
                      <p className="font-display text-base font-bold text-[#141413]">
                        Chưa có mẫu nào khớp bộ lọc này trong đợt Drop hiện tại.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedFilterChipId(featuredFilterChips[0]?.id || 'all')
                        }
                        className="mt-3 inline-flex h-9 items-center justify-center rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                      >
                        Xem tất cả Drop
                      </button>
                    </div>
                  ) : (
                    renderAdaptiveProductCollection(featuredList)
                  )}
                </div>
              </section>
            )}

            <TopBestSellersSection
              products={products}
              onOpenProduct={openProduct}
              onQuickAdd={(prod, size) =>
                addToCart(prod, size, prod.colors[0]?.name || 'Mặc định', 1)
              }
              onViewAll={() => handleNavigate('shop', 'all')}
            />

            <LookbookSection
              onOpenProduct={openProduct}
              onOpenBundleBuilder={() => setBundleOpen(true)}
              onOpenPrintStudio={() => setPrintStudioOpen(true)}
            />

            {/* Consolidated Studio Utilities Shelf (hidden when all tabs are empty; no nested section padding) */}
            {studioShelfTabs.length > 0 && activeStudioShelfTab && (
              <section className="mx-auto max-w-[1680px] border-t border-[#E4E4E0] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                      {(shopInfo.brandName || 'SỢI STORE').toUpperCase()} HUB
                    </p>
                    <h2 className="mt-0.5 font-display text-xl font-black uppercase tracking-tight text-[#141413] break-words sm:text-2xl">
                      {ext.drops.length > 0 ? 'Drop Pre-Order, OOTD & Đặt Nhóm' : 'OOTD & Chọn Fit Đặt Nhóm'}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 self-start sm:shrink-0">
                    {studioShelfTabs.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setStudioShelfTab(tab.key)}
                        className={`h-9 rounded-lg border-2 px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                          activeStudioShelfTab === tab.key
                            ? 'border-[#141413] bg-[#141413] text-[#D9FF00]'
                            : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSuiteHubTab('mystery');
                        setSuiteHubOpen(true);
                      }}
                      className="h-9 rounded-lg border-2 border-[#1D4ED8] bg-[#EFF6FF] px-3 text-xs font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                    >
                      Đặc quyền thành viên (12+) →
                    </button>
                  </div>
                </div>

                <div className="mt-5">
                  {activeStudioShelfTab === 'preorder' && ext.drops.length > 0 && (
                    <PreOrderDropSection
                      embedded
                      drops={ext.drops}
                      onReserved={ext.refresh}
                      onOpenLookup={() => setLookupOpen(true)}
                    />
                  )}
                  {activeStudioShelfTab === 'ootd' && ootdProductCount >= 2 && (
                    <CommunityOotdSection embedded products={products} onOpenProduct={openProduct} />
                  )}
                  {activeStudioShelfTab === 'fit' && products.length > 0 && (
                    <FitAndGroupOrderSection
                      embedded
                      wholesale5DiscountPct={shopInfo.wholesale5DiscountPct || 0}
                      onFilterBySize={(sz) => {
                        setFilterSize(sz);
                        setFilterFit('');
                        handleNavigate('shop', 'all');
                      }}
                      onFilterByFit={(fit) => {
                        setFilterFit(fit);
                        setFilterSize('');
                        handleNavigate('shop', 'all');
                      }}
                      onOpenUniformOrder={() => {
                        setGroupOrderProduct(null);
                        setGroupOrderCode('');
                        setGroupOrderOpen(true);
                      }}
                    />
                  )}
                </div>
              </section>
            )}

            {/* Recently Viewed (Popup on Mobile, Collapsible Accordion on Desktop) */}
            {recentlyViewedProducts.length > 0 && (
              <section
                ref={recentReveal.ref}
                data-visible={recentReveal.visible ? 'true' : 'false'}
                className="soi-reveal mx-auto max-w-[1680px] border-t border-[#E4E4E0] px-4 py-5 sm:px-6 md:py-8 lg:px-10 xl:px-12 2xl:px-16"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (window.innerWidth < 768) {
                      setMobileRecentOpen(true);
                    } else {
                      setRecentOpen((v) => !v);
                    }
                  }}
                  aria-expanded={recentOpen}
                  aria-controls="recently-viewed-panel"
                  className="flex w-full items-center justify-between gap-3 text-left"
                >
                  <div>
                    <h2 className="font-display text-base font-extrabold text-[#141413] sm:text-lg">
                      {t.recentlyViewed}
                    </h2>
                    <p className="text-xs text-[#52525B]">{recentlyViewedProducts.length} sản phẩm bạn vừa xem</p>
                  </div>
                  <span className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141413] md:w-9 md:px-0">
                    <span className="md:hidden">Xem nhanh</span>
                    <ChevronDown
                      className={`hidden h-4 w-4 transition-transform duration-300 md:block ${recentOpen ? 'rotate-180 text-[#1D4ED8]' : ''}`}
                      aria-hidden="true"
                    />
                  </span>
                </button>
                <div
                  id="recently-viewed-panel"
                  className="soi-collapse hidden md:grid"
                  data-open={recentOpen ? 'true' : 'false'}
                  aria-hidden={!recentOpen}
                >
                  <div className="soi-collapse-inner">
                    <div className="grid grid-cols-2 gap-4 pt-5 md:grid-cols-4">
                      {recentlyViewedProducts.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => openProduct(item.id)}
                          className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left transition-all hover:-translate-y-0.5 hover:border-[#141413] hover:shadow-xs"
                        >
                          <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#F3EFE7]">
                            <ProductImage src={item.imageUrl} secondarySrc={item.secondaryImageUrl} alt={item.name} className="absolute inset-0 h-full w-full" />
                          </div>
                          <div className="p-3.5">
                            <p className="truncate font-display text-sm font-bold text-[#141413]">{item.name}</p>
                            <p className="mt-0.5 font-mono text-xs font-semibold text-[#52525B] tabular-nums">
                              {formatVND(item.price)}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <footer ref={footerRef} className="border-t border-[#E4E4E0] bg-white pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-0">
        <div className="mx-auto w-full max-w-[1680px] py-4 pl-4 pr-14 text-xs text-[#52525B] sm:pl-6 sm:pr-16 md:pr-28 lg:pl-10 lg:pr-28 xl:pl-12 xl:pr-28 2xl:pl-16 2xl:pr-28">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 whitespace-nowrap">
              <BrandLogo brandName={shopInfo.brandName || 'SỢI STORE'} size="default" />
              {shopInfo.returnDays > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Đổi size {shopInfo.returnDays} ngày</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setThemePopoverOpen(false);
                    setFooterPanel((p) => (p === 'links' ? 'none' : 'links'));
                  }}
                  aria-expanded={footerPanel === 'links'}
                  aria-controls="footer-links-panel"
                  className={`inline-flex h-10 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    footerPanel === 'links'
                      ? 'border-[#141413] bg-[#141413] text-white'
                      : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                  }`}
                >
                  <span>Dịch vụ</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-300 ${footerPanel === 'links' ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {footerPanel === 'links' && (
                  <div
                    id="footer-links-panel"
                    role="menu"
                    aria-label="Menu dịch vụ cửa hàng"
                    className="absolute bottom-full left-0 z-50 mb-2 w-60 rounded-xl border border-[#E4E4E0] bg-white p-2 shadow-2xl sm:left-auto sm:right-0 dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <p className="px-2.5 pb-1.5 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#71717A]">
                      Dịch vụ &amp; Tiện ích
                    </p>
                    <div className="grid grid-cols-1 gap-0.5">
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); setBundleOpen(true); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Phối Combo
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); setPrintStudioOpen(true); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Thiết kế áo in riêng
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); setUniformOpen(true); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Đặt đồng phục / Sỉ
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); setLookupOpen(true); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        {t.lookupOrder}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); handleNavigate('vouchers'); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        {t.navVouchers}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); handleNavigate('account'); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        {t.trackOrder}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); setJournalOpen(true); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Tạp chí vải
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); window.dispatchEvent(new CustomEvent('soi:open-support-chat')); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        Chat hỗ trợ 24/7
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFooterPanel('none');
                          setGroupOrderProduct(null);
                          setGroupOrderCode('');
                          setGroupOrderOpen(true);
                        }}
                        className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#141413] hover:bg-[#F4F4F1] hover:text-[#1D4ED8] dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        Mua chung chia size
                      </button>
                      <button
                        type="button"
                        onClick={() => { setFooterPanel('none'); setSuiteHubTab('mystery'); setSuiteHubOpen(true); }}
                        className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50 dark:hover:bg-blue-950/40"
                      >
                        Khám phá &amp; Đặc quyền
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {(shopInfo.hotline || shopInfo.email || shopInfo.address || shopInfo.workingHours || shopInfo.zaloPhone || shopInfo.facebookUrl || shopInfo.instagramUrl || shopInfo.tiktokUrl) && (
                <button
                  type="button"
                  onClick={() => setFooterPanel((p) => (p === 'contact' ? 'none' : 'contact'))}
                  aria-expanded={footerPanel === 'contact'}
                  aria-controls="footer-contact-panel"
                  className={`inline-flex h-10 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    footerPanel === 'contact'
                      ? 'border-[#141413] bg-[#141413] text-white'
                      : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                  }`}
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Liên hệ</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-300 ${footerPanel === 'contact' ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}

              {canCustomerSwitchTheme && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setThemePopoverOpen((o) => !o)}
                    aria-expanded={themePopoverOpen}
                    aria-label="Đổi phong cách giao diện"
                    title="Đổi phong cách giao diện"
                    className={`inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium transition-colors ${
                      themePopoverOpen
                        ? 'border-[#141413] bg-[#141413] text-white'
                        : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                    }`}
                  >
                    <Palette className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Giao diện</span>
                  </button>
                  {themePopoverOpen && (
                    <div
                      role="menu"
                      aria-label="Chọn phong cách giao diện cửa hàng"
                      className="absolute bottom-12 right-0 z-50 w-64 rounded-xl border border-[#E4E4E0] bg-white p-2 shadow-xl"
                    >
                      <p className="px-2 pb-1.5 pt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#71717A]">
                        Phong cách giao diện
                      </p>
                      <div className="space-y-1">
                        {GENZ_THEMES.map((theme) => {
                          const active = theme.id === genzTheme;
                          return (
                            <button
                              key={theme.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={active}
                              onClick={() => handleSelectGenzTheme(theme.id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                                active
                                  ? 'bg-[#141413] text-white'
                                  : 'text-[#141413] hover:bg-[#F7F7F5]'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold">{theme.shortLabel}</p>
                                <p className={`truncate text-[10px] ${active ? 'text-white/75' : 'text-[#71717A]'}`}>
                                  {theme.label}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center -space-x-1">
                                {theme.swatches.map((hex) => (
                                  <span
                                    key={hex}
                                    className="h-3 w-3 rounded-full border border-black/20"
                                    style={{ backgroundColor: hex }}
                                    aria-hidden="true"
                                  />
                                ))}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
                aria-label="Chuyển đổi ngôn ngữ VI/EN"
                className="inline-flex h-10 items-center gap-1 whitespace-nowrap rounded-lg border border-[#E4E4E0] px-2.5 text-xs font-medium text-[#141413] hover:border-[#141413]"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                {lang === 'vi' ? 'VI' : 'EN'}
              </button>

              <button
                type="button"
                onClick={toggleDarkMode}
                aria-label={darkMode ? t.lightMode : t.darkMode}
                title={darkMode ? t.lightMode : t.darkMode}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#141413] hover:border-[#141413]"
              >
                {darkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
          </div>

          {/* 4 Legal & Policy Quick Links */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#E4E4E0]/70 pt-2.5 text-[11px] text-[#52525B]">
            <button
              type="button"
              onClick={() => { setPolicyTab('privacy'); setPolicyOpen(true); }}
              className="font-medium hover:text-[#1D4ED8] hover:underline"
            >
              Chính sách bảo mật
            </button>
            <button
              type="button"
              onClick={() => { setPolicyTab('terms'); setPolicyOpen(true); }}
              className="font-medium hover:text-[#1D4ED8] hover:underline"
            >
              Điều khoản sử dụng
            </button>
            <button
              type="button"
              onClick={() => { setPolicyTab('returns'); setPolicyOpen(true); }}
              className="font-medium hover:text-[#1D4ED8] hover:underline"
            >
              Kiểm hàng &amp; Đổi trả
            </button>
            <button
              type="button"
              onClick={() => { setPolicyTab('shipping'); setPolicyOpen(true); }}
              className="font-medium hover:text-[#1D4ED8] hover:underline"
            >
              Vận chuyển &amp; Thanh toán
            </button>
          </div>

          {/* Services dropdown now opens upward above the footer button */}

          {/* Animated Contact & Social Dropdown */}
          <div
            id="footer-contact-panel"
            className="soi-collapse"
            data-open={footerPanel === 'contact' ? 'true' : 'false'}
            aria-hidden={footerPanel !== 'contact'}
          >
            <div className="soi-collapse-inner">
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-[#E4E4E0] pt-3 text-[11px] text-[#52525B]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {shopInfo.hotline && (
                    <a href={`tel:${shopInfo.hotline.replace(/[^0-9+]/g, '')}`} className="font-medium text-[#141413] hover:text-[#1D4ED8]">
                      Hotline: {shopInfo.hotline}
                    </a>
                  )}
                  {shopInfo.email && (
                    <a href={`mailto:${shopInfo.email}`} className="hover:text-[#1D4ED8]">
                      {shopInfo.email}
                    </a>
                  )}
                  {shopInfo.address && <span>{shopInfo.address}</span>}
                  {shopInfo.workingHours && <span>{shopInfo.workingHours}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-3 font-semibold">
                  {shopInfo.zaloPhone && (
                    <a
                      href={`https://zalo.me/${shopInfo.zaloPhone.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#141413] hover:text-[#1D4ED8]"
                    >
                      Zalo
                    </a>
                  )}
                  {shopInfo.facebookUrl && isSafeHttpUrl(shopInfo.facebookUrl) && (
                    <a
                      href={shopInfo.facebookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#141413] hover:text-[#1D4ED8]"
                    >
                      Facebook
                    </a>
                  )}
                  {shopInfo.instagramUrl && isSafeHttpUrl(shopInfo.instagramUrl) && (
                    <a
                      href={shopInfo.instagramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#141413] hover:text-[#1D4ED8]"
                    >
                      Instagram
                    </a>
                  )}
                  {shopInfo.tiktokUrl && isSafeHttpUrl(shopInfo.tiktokUrl) && (
                    <a
                      href={shopInfo.tiktokUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#141413] hover:text-[#1D4ED8]"
                    >
                      TikTok
                    </a>
                  )}
                </div>
              </div>
            </div>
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
      <UniformOrderModal open={uniformOpen} onClose={() => setUniformOpen(false)} />
      <BundleBuilderModal
        open={bundleOpen}
        onClose={() => setBundleOpen(false)}
        onOpenPrintStudio={() => setPrintStudioOpen(true)}
      />
      <CustomPrintStudioModal
        open={printStudioOpen}
        onClose={() => setPrintStudioOpen(false)}
        initialProduct={selectedProduct}
      />
      <QuickSearchModal
        open={quickSearchOpen}
        onClose={() => setQuickSearchOpen(false)}
        onSelectProduct={(id) => openProduct(id)}
        onSearchCatalog={(q) => {
          setSearchQuery(q);
          handleNavigate('shop', 'all');
        }}
        onOpenVisualSearch={() => setVisualSearchOpen(true)}
      />
      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
        onOpenDetail={(id) => openProduct(id)}
      />
      {compareProducts.length > 0 && !compareOpen && (
        <div className="soi-toast-in fixed bottom-[68px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#141413]/20 bg-[#141413] px-4 py-2 text-xs font-semibold text-white shadow-xl md:bottom-6">
          <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Đã chọn {compareProducts.length}/3 mẫu</span>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            className="rounded-full bg-[#1D4ED8] px-3 py-1 text-[11px] font-bold hover:bg-[#2563EB]"
          >
            So sánh ngay
          </button>
          <button
            type="button"
            onClick={() => setCompareIds([])}
            aria-label="Xóa danh sách so sánh"
            className="rounded-full p-1 hover:bg-white/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {dropCountdown.active && activeTab === 'home' && !selectedProduct && (
        <div className="fixed left-4 top-[104px] z-20 hidden max-w-[260px] rounded-xl border border-[#1D4ED8]/30 bg-white/95 p-3 shadow-md backdrop-blur-md xl:block">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
            Drop / Đặt trước
          </p>
          <p className="mt-0.5 text-xs font-bold text-[#141413]">{ext.cms.dropTitle}</p>
          <p className="mt-1 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
            {dropCountdown.days}n {String(dropCountdown.hours).padStart(2, '0')}:{String(dropCountdown.minutes).padStart(2, '0')}:{String(dropCountdown.seconds).padStart(2, '0')}
          </p>
        </div>
      )}

      <CompareModal
        open={compareOpen}
        products={compareProducts}
        onClose={() => setCompareOpen(false)}
        onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
        onOpenDetail={(id) => openProduct(id)}
        onAddToCart={(p) => {
          void addToCart(p, p.sizes[1] || p.sizes[0] || 'M', p.colors[0]?.name || 'Mặc định', 1);
          setCompareOpen(false);
        }}
      />
      <VisualSearchModal
        open={visualSearchOpen}
        products={products}
        onClose={() => setVisualSearchOpen(false)}
        onSelectProduct={(id) => openProduct(id)}
        onApplyKeyword={(kw) => {
          setActiveTab('shop');
          setSearchQuery(kw);
        }}
      />
      <JournalModal
        open={journalOpen}
        articles={ext.articles}
        onClose={() => setJournalOpen(false)}
      />
      <LuckyWheelModal
        open={wheelOpen}
        onClose={() => setWheelOpen(false)}
        onClaimCode={(code) => handleCopyVoucher(code)}
      />
      <MobileSheet
        open={mobileHomeHubOpen}
        onClose={() => setMobileHomeHubOpen(false)}
        title="Ưu đãi & Tiện ích SỢI STORE"
        subtitle="Truy cập nhanh mã giảm giá, cam kết và công cụ"
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#141413]">Ưu đãi mở bán · Mã SOI10</p>
                <p className="mt-0.5 text-[11px] text-[#52525B]">Giảm 10% cho đơn đầu tiên tại cửa hàng</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopyVoucher('SOI10')}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 font-mono text-xs font-bold text-white"
              >
                {copiedCode === 'SOI10' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                SOI10
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-3">
              <p className="font-bold text-[#141413]">Cotton 250–280GSM</p>
              <p className="mt-0.5 text-[11px] text-[#52525B]">Cổ bo dệt khít chống giãn bai</p>
            </div>
            <div className="rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-3">
              <p className="font-bold text-[#141413]">
                {shopInfo.freeShipThreshold > 0 ? `Freeship ${formatVND(shopInfo.freeShipThreshold)}` : 'VietQR & COD'}
              </p>
              <p className="mt-0.5 text-[11px] text-[#52525B]">Đổi size miễn phí {shopInfo.returnDays || 7} ngày</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); setWheelOpen(true); }}
              className="flex h-11 items-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 text-[#1D4ED8]"
            >
              <Zap className="h-4 w-4 shrink-0" />
              Quà khách mới
            </button>
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); handleNavigate('vouchers'); }}
              className="flex h-11 items-center gap-2 rounded-xl border border-[#E4E4E0] bg-white px-3 text-[#141413]"
            >
              <Gift className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
              Kho Voucher
            </button>
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); setJournalOpen(true); }}
              className="flex h-11 items-center gap-2 rounded-xl border border-[#E4E4E0] bg-white px-3 text-[#141413]"
            >
              <BookOpen className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
              Tạp chí vải
            </button>
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); setSuiteHubTab('mystery'); setSuiteHubOpen(true); }}
              className="col-span-2 flex h-11 items-center justify-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-blue-50 px-3 text-[#1D4ED8] font-semibold"
            >
              <Layers className="h-4 w-4 shrink-0" />
              Khám phá & Đặc quyền (Túi mù, Quiz, Poll, COA)
            </button>
          </div>
          <div className="pt-1">
            <PWAInstallButton />
          </div>
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileShopPopup === 'filters'}
        onClose={() => setMobileShopPopup('none')}
        title="Bộ lọc & Sắp xếp"
        subtitle={`Đang hiển thị ${visibleProducts.length} mẫu áo`}
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFilterFit('');
                setFilterSize('');
                setFilterMaxPrice(0);
                setFilterGsmMin(0);
                setFilterOnSale(false);
                setSortBy('featured');
              }}
              className="h-11 rounded-xl border border-[#E4E4E0] bg-white px-4 text-xs font-semibold text-[#141413]"
            >
              Xóa lọc
            </button>
            <button
              type="button"
              onClick={() => setMobileShopPopup('none')}
              className="h-11 flex-1 rounded-xl bg-[#141413] text-xs font-semibold text-white"
            >
              Xem {visibleProducts.length} sản phẩm
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label htmlFor="mob-shop-sort" className="block font-semibold text-[#141413]">Sắp xếp theo</label>
            <select
              id="mob-shop-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-semibold text-[#141413]"
            >
              <option value="featured">Nổi bật</option>
              <option value="price_asc">Giá tăng dần</option>
              <option value="price_desc">Giá giảm dần</option>
              <option value="rating">Đánh giá cao nhất</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#141413]">Phom áo</label>
              <select
                value={filterFit}
                onChange={(e) => setFilterFit(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5"
              >
                <option value="">Tất cả phom</option>
                <option value="Boxy">Boxy</option>
                <option value="Regular">Regular</option>
                <option value="Oversize">Oversize</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#141413]">Kích cỡ</label>
              <select
                value={filterSize}
                onChange={(e) => setFilterSize(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5"
              >
                <option value="">Tất cả size</option>
                {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => (
                  <option key={sz} value={sz}>Size {sz}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#141413]">Khoảng giá</label>
              <select
                value={filterMaxPrice}
                onChange={(e) => setFilterMaxPrice(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5"
              >
                <option value={0}>Mọi mức giá</option>
                <option value={250000}>Dưới 250.000₫</option>
                <option value={350000}>Dưới 350.000₫</option>
                <option value={500000}>Dưới 500.000₫</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#141413]">Định lượng vải</label>
              <select
                value={filterGsmMin}
                onChange={(e) => setFilterGsmMin(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5"
              >
                <option value={0}>Mọi định lượng</option>
                <option value={250}>Từ 250GSM+</option>
                <option value={280}>Dày dặn 280GSM+</option>
              </select>
            </div>
          </div>
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] px-3.5 py-2.5 font-semibold text-[#141413]">
            <span>Chỉ hiện sản phẩm đang giảm giá</span>
            <input
              type="checkbox"
              checked={filterOnSale}
              onChange={(e) => setFilterOnSale(e.target.checked)}
              className="h-4 w-4 accent-[#1D4ED8]"
            />
          </label>
          <div>
            <p className="font-semibold text-[#141413]">Từ khóa gợi ý</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TRENDING_SEARCH_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => {
                    setSearchQuery(kw);
                    setMobileShopPopup('none');
                  }}
                  className="rounded-full border border-[#E4E4E0] bg-white px-3 py-1.5 font-medium text-[#141413] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                >
                  {kw}
                </button>
              ))}
            </div>
          </div>
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileShopPopup === 'services'}
        onClose={() => setMobileShopPopup('none')}
        title="Dịch vụ & Tiện ích Studio"
        subtitle="Phối combo, thiết kế in riêng, đồng phục & tra cứu đơn"
      >
        <div className="grid grid-cols-1 gap-2.5 text-xs">
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setBundleOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left font-semibold text-[#141413] hover:border-[#141413]"
          >
            <Layers className="h-5 w-5 shrink-0 text-[#1D4ED8]" />
            <div>
              <p>Phối Combo 2–3 áo</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B]">Tự động giảm giá khi mua từ 2 áo</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setPrintStudioOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] p-3.5 text-left font-semibold text-[#1D4ED8]"
          >
            <Paintbrush className="h-5 w-5 shrink-0" />
            <div>
              <p>Thiết kế in riêng</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B]">Tải hình in và xem trước trực tiếp lên áo</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setUniformOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left font-semibold text-[#141413] hover:border-[#141413]"
          >
            <Layers className="h-5 w-5 shrink-0 text-[#1D4ED8]" />
            <div>
              <p>Đặt đồng phục / Giá sỉ</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B]">Chiết khấu sỉ từ 5 đến 20+ áo</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setLookupOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left font-semibold text-[#141413] hover:border-[#141413]"
          >
            <PackageSearch className="h-5 w-5 shrink-0 text-[#1D4ED8]" />
            <div>
              <p>Tra cứu đơn hàng</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B]">Kiểm tra vận đơn bằng SĐT hoặc mã đơn</p>
            </div>
          </button>
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileRecentOpen}
        onClose={() => setMobileRecentOpen(false)}
        title={t.recentlyViewed}
        subtitle={`${recentlyViewedProducts.length} sản phẩm bạn vừa xem`}
      >
        <div className="grid grid-cols-2 gap-3">
          {recentlyViewedProducts.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMobileRecentOpen(false);
                openProduct(item.id);
              }}
              className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F3EFE7]">
                <ProductImage src={item.imageUrl} secondarySrc={item.secondaryImageUrl} alt={item.name} className="absolute inset-0 h-full w-full" />
              </div>
              <div className="p-3">
                <p className="truncate font-display text-xs font-bold text-[#141413]">{item.name}</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                  {formatVND(item.price)}
                </p>
              </div>
            </button>
          ))}
        </div>
      </MobileSheet>

      <CustomerSuiteHubModal
        open={suiteHubOpen}
        initialTab={suiteHubTab}
        onClose={() => setSuiteHubOpen(false)}
        onSelectProduct={openProduct}
      />

      <SharedWishlistModal
        code={sharedWishlistCode}
        onClose={() => {
          setSharedWishlistCode('');
          try {
            const url = new URL(window.location.href);
            if (url.searchParams.has('wishlist')) {
              url.searchParams.delete('wishlist');
              window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            }
          } catch {
            // ignore URL errors
          }
        }}
        onOpenProduct={openProduct}
      />

      <GroupOrderModal
        open={groupOrderOpen}
        initialProduct={groupOrderProduct}
        initialCode={groupOrderCode}
        onClose={() => {
          setGroupOrderOpen(false);
          setGroupOrderCode('');
          try {
            const url = new URL(window.location.href);
            if (url.searchParams.has('group')) {
              url.searchParams.delete('group');
              window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
            }
          } catch {
            // ignore URL errors
          }
        }}
      />

      {suiteMeta.maintenanceMode && (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-40 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-xs font-semibold text-amber-900 shadow-lg md:bottom-4 md:left-auto md:max-w-md">
          {suiteMeta.maintenanceMessage || 'Hệ thống đang kiểm kê kho nhanh, bạn vẫn có thể xem mẫu bình thường.'}
        </div>
      )}

      {suiteMeta.popupEnabled && !popupDismissed && (
        <BodyPortal>
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true">
            <div className="relative w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl space-y-3">
              <button
                type="button"
                onClick={() => setPopupDismissed(true)}
                aria-label="Đóng popup ưu đãi"
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-stone-500 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
              <h3 className="font-display text-lg font-bold text-[#141413]">{suiteMeta.popupTitle || 'Ưu đãi chào bạn mới'}</h3>
              <p className="text-xs text-stone-600">{suiteMeta.popupSubtitle}</p>
              {suiteMeta.popupCode && (
                <p className="mx-auto inline-block rounded-lg border border-dashed border-[#1D4ED8] bg-blue-50 px-4 py-1.5 font-mono text-sm font-bold text-[#1D4ED8]">
                  {suiteMeta.popupCode}
                </p>
              )}
              <button
                type="button"
                onClick={() => setPopupDismissed(true)}
                className="h-10 w-full rounded-xl bg-[#141413] text-xs font-semibold text-white"
              >
                Mua sắm ngay
              </button>
            </div>
          </div>
        </BodyPortal>
      )}

      {suiteMeta.socialProofEnabled && !suiteHubOpen && !footerInView && (
        <div className="fixed bottom-24 left-4 z-30 hidden max-w-xs rounded-xl border border-stone-200 bg-white/95 px-3.5 py-2.5 text-xs shadow-md backdrop-blur md:block">
          <p className="font-semibold text-[#141413]">
            {(suiteMeta.socialProofNames || 'Minh Anh').split(',')[0]?.trim()} vừa đặt đơn tại {shopInfo.brandName || 'SỢI STORE'}
          </p>
          <p className="text-[11px] text-stone-500">Vài phút trước · Đã xác thực</p>
        </div>
      )}

      <PolicyModal
        open={policyOpen}
        activeTab={policyTab}
        onChangeTab={setPolicyTab}
        onClose={() => setPolicyOpen(false)}
        shopInfo={shopInfo}
      />
      <SupportChatWidget
        hasMobileBuyBar={Boolean(selectedProduct)}
        showBackToTop={showBackToTop}
      />
      <MobileBottomNav activeTab={activeTab} onNavigate={handleNavigate} />
      <OfflineBanner />
    </div>
  );
}
