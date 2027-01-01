import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Camera, Check, ChevronDown, Copy, Eye, Gift, Heart, Layers, Moon, PackageSearch, Paintbrush, Palette, Plus, RotateCcw, Scale, Search, ShieldCheck, Shirt, ShoppingBag, SlidersHorizontal, Star, Sun, Truck, Users, X, Zap } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useBranding } from '../contexts/BrandingContext';
import { hasCustomWhiteLabelLogo } from '../utils/branding';
import heroCampaignImg from '../assets/images/hero_tshirt_campaign_1797908455941.jpg';
import { useCurrency } from '../contexts/CurrencyContext';
import { useDemoMode } from '../contexts/DemoContext';
import {
  CATEGORY_LABELS,
  filterAndSortProducts,
  formatCategoryLabel,
  formatColorLabel,
  FREESHIP_THRESHOLD_VND,
} from '../utils/commerce';
import { TRENDING_SEARCH_KEYWORDS, computeDropCountdown, extractGsmFromMaterial, smartMatchProduct } from '../utils/features';
import { isSafeHttpUrl } from '../utils/shopInfo';
import {
  ensureGa4Loaded,
  recordStorefrontSessionPageview,
  trackGa4PageView,
} from '../utils/analytics';
import { useI18n } from '../contexts/LanguageContext';
import { I18N } from '../utils/i18n';
import {
  hasVietnameseDiacritics,
  localizeAddress,
  localizeAnnouncementText,
  localizeCommitmentCard,
  localizeFlashSaleBanner,
  localizeMarqueeItems,
  localizeWorkingHours,
  resolveLocalizedCmsText,
} from '../utils/cmsLocalization';
import { CurrencyToggle } from './CurrencyToggle';
import { LanguageToggle } from './LanguageToggle';
import { PackBuilderSection } from './PackBuilderSection';
import { useGlobalScrollRevealSync, useScrollReveal } from '../hooks/useScrollReveal';
import { clampStaggerIndex, computeScrollProgressRatio } from '../utils/motionMath';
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

function getProductBadges(product: Product, language: 'vi' | 'en' = 'vi'): ProductBadge[] {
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
    badges.push({ label: language === 'en' ? 'Best Seller' : 'Bán chạy', tone: 'accent' });
  }
  return badges.slice(0, 2);
}

function badgeClassName(tone: ProductBadge['tone']): string {
  if (tone === 'discount') {
    return 'soi-acid-badge border border-[#141413] font-extrabold dark:border-[#27272A]';
  }
  if (tone === 'accent') {
    return 'bg-[#1D4ED8] text-white border border-[#141413] dark:border-[#27272A]';
  }
  return 'border border-[#141413] bg-white/95 text-[#141413] dark:border-[#27272A] dark:bg-[#18181B]/95 dark:text-[#FAFAFA]';
}

export function StorefrontApp() {
  const { branding } = useBranding();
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
    isCartAbandoned,
    dismissAbandonedBanner,
    cartDrawerOpen,
    setCartDrawerOpen,
    authReady,
    catalogLoading,
  } = useApp();
  const { t: tr, language } = useI18n();
  const { formatPrice } = useCurrency();
  const { isDemoMode, enterDemoMode } = useDemoMode();
  const t = I18N[lang];
  const resolveChipLabel = (chip: { id: string; label: string; labelEn?: string }) => {
    const raw = chip.label.trim();
    const explicitEn = chip.labelEn?.trim();
    if (language === 'en' && explicitEn && !hasVietnameseDiacritics(explicitEn)) {
      return explicitEn;
    }
    if (chip.id === 'all' || raw === 'Tất cả') return tr('filter.all');
    if (chip.id === 'street' || raw === 'Boxy / Street' || raw === 'Boxy / Đường phố') return tr('filter.boxyStreet');
    if (chip.id === 'campus' || raw === 'Daily' || raw === 'Mặc hằng ngày') return tr('filter.daily');
    if (chip.id === 'cafe' || raw === 'Cafe' || raw === 'Đi cà phê') return tr('filter.cafe');
    if (chip.id === 'babytee' || raw === 'Nữ / Baby Tee' || raw === 'Women / Baby Tee') return tr('filter.womenBabyTee');
    if (language === 'en' && hasVietnameseDiacritics(raw)) return tr('filter.all');
    return raw;
  };
  const resolveDefaultText = (
    raw: string | undefined,
    viDefaults: string | readonly string[],
    enDefault: string,
    explicitEn?: string,
  ) => resolveLocalizedCmsText(language, raw, explicitEn, viDefaults, enDefault);
  const resolveCommitment = (card: {
    code: string;
    label: string;
    labelEn?: string;
    title: string;
    titleEn?: string;
    description: string;
    descriptionEn?: string;
  }) => {
    const localized = localizeCommitmentCard(card, language);
    const dynamicThreshold = formatPrice(
      shopInfo.freeShipThreshold > 0 ? shopInfo.freeShipThreshold : FREESHIP_THRESHOLD_VND,
    );
    const thresholdRegex = /49[09][.,]000\s*(?:VND|₫)/gi;
    return {
      ...localized,
      title: localized.title.replace(thresholdRegex, dynamicThreshold),
      description: localized.description.replace(thresholdRegex, dynamicThreshold),
    };
  };
  const localizedFlashSale = useMemo(
    () => localizeFlashSaleBanner(flashSale, language),
    [flashSale, language],
  );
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
  const [pdpOverlayOpen, setPdpOverlayOpen] = useState(false);
  const [pdpStickyBarVisible, setPdpStickyBarVisible] = useState(false);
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
  const [footerAccordion, setFooterAccordion] = useState<'none' | 'brand' | 'support' | 'connect'>('none');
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
  useGlobalScrollRevealSync(
    `${activeTab}:${selectedProductId ?? ''}:${language}:${darkMode ? 'd' : 'l'}:${genzTheme}:${products.length}:${recentlyViewedIds.length}`,
  );
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLElement | null>(null);
  const [footerInView, setFooterInView] = useState(false);
  const ext = useStoreExtensions();
  const { content: homeCms } = useHomepageContent();
  const heroCmsOptionalEn = homeCms.hero as typeof homeCms.hero & {
    eyebrowBadgeEn?: string;
    titleEn?: string;
    highlightTextEn?: string;
    subtitleEn?: string;
    primaryCtaLabelEn?: string;
    secondaryCtaLabelEn?: string;
  };
  const perkCardOptionalEn = homeCms.perkCard as typeof homeCms.perkCard & {
    primaryCtaLabelEn?: string;
  };
  const featuredFilterOptionalEn = homeCms.featuredFilter as typeof homeCms.featuredFilter & {
    eyebrowEn?: string;
    titleEn?: string;
  };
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
      { rootMargin: '0px 0px 96px 0px', threshold: 0 },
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
        notify(`Đã áp dụng mã ưu đãi ${matchedVoucher.code} từ ${linkLabel}.`, 'success');
      }
    } catch {
      // ignore storage errors
    }
  }, [vouchers, applyVoucherCode, notify]);

  useEffect(() => {
    const onScroll = () => {
      setShowBackToTop(shouldShowBackToTop(window.scrollY));
      if (progressBarRef.current && typeof document !== 'undefined') {
        const ratio = computeScrollProgressRatio(
          window.scrollY,
          document.documentElement.scrollHeight,
          window.innerHeight,
        );
        progressBarRef.current.style.transform = `scaleX(${ratio})`;
      }
    };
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
    notify(
      language === 'en'
        ? res.ok
          ? `Copied & applied code ${code}.`
          : `Copied code ${code}.`
        : res.ok
          ? `Đã sao chép & áp dụng mã ${code}.`
          : `Đã sao chép mã ${code}.`,
      res.ok ? 'success' : 'info',
    );
    window.setTimeout(() => setCopiedCode(''), 2000);
  };

  const openProduct = (productId: string) => {
    setSelectedProductId(productId);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const renderSpotlightFeature = (product: Product) => {
    const isLiked = wishlistIds.includes(product.id);
    const badges = getProductBadges(product, language);
    const chosenSize = spotlightSizes[product.id] || product.sizes[1] || product.sizes[0] || 'M';
    return (
      <article className="soi-bento-card group grid grid-cols-1 overflow-hidden rounded-2xl bg-[#FAF8F4] dark:border-[#27272A] dark:bg-[#111113] lg:grid-cols-12">
        <div className="relative bg-[#F3EFE7] dark:bg-[#18181B] lg:col-span-6">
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
            aria-label={language === 'en' ? `Quick view ${product.name}` : `Xem nhanh ${product.name}`}
            className="absolute bottom-4 left-4 inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-white/95 px-3 text-xs font-semibold text-[#141413] opacity-95 shadow-sm backdrop-blur-xs transition-all duration-200 hover:bg-[#141413] hover:text-white focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100 dark:border-[#27272A] dark:bg-[#18181B]/95 dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            {language === 'en' ? 'Quick View' : 'Xem nhanh'}
          </button>
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={
              language === 'en'
                ? isLiked
                  ? `Remove ${product.name} from wishlist`
                  : `Add ${product.name} to wishlist`
                : isLiked
                  ? `Bỏ thích ${product.name}`
                  : `Yêu thích ${product.name}`
            }
            className={`absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E4E4E0] bg-white/95 shadow-xs transition-colors dark:border-[#27272A] dark:bg-[#18181B]/95 ${
              isLiked ? 'text-rose-600 dark:text-rose-400' : 'text-[#141413] hover:text-[#1D4ED8] dark:text-[#FAFAFA] dark:hover:text-blue-400'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} />
          </button>
        </div>

        <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6 lg:p-10">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
              <span>{formatCategoryLabel(product.category, language)} · {product.fit}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
                {product.ratingAvg}
              </span>
            </div>

            <button
              type="button"
              onClick={() => openProduct(product.id)}
              className="mt-2 text-left font-display text-3xl font-bold tracking-tight text-[#141413] transition-colors hover:text-[#1D4ED8] dark:text-[#FAFAFA] dark:hover:text-blue-400"
            >
              {product.name}
            </button>

            <p className="mt-3 text-sm leading-relaxed text-[#52525B] line-clamp-3 dark:text-[#A1A1AA]">
              {language === 'en'
                ? hasVietnameseDiacritics(product.description)
                  ? 'Balanced everyday silhouette crafted from breathable heavyweight cotton.'
                  : product.description || 'Balanced everyday silhouette crafted from breathable heavyweight cotton.'
                : product.description || 'Phom áo basic cân đối, dễ phối hàng ngày với chất liệu cotton thoáng mát.'}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52525B] dark:text-[#A1A1AA]">
              <span>
                {language === 'en' ? 'Fabric:' : 'Chất liệu:'}{' '}
                <strong className="font-semibold text-[#141413] dark:text-[#FAFAFA]">{product.material}</strong>
              </span>
              <span aria-hidden="true" className="hidden sm:inline">·</span>
              <span>
                {language === 'en' ? 'Fit:' : 'Phom:'}{' '}
                <strong className="font-semibold text-[#141413] dark:text-[#FAFAFA]">{product.fit}</strong>
              </span>
            </div>

            {product.colors.length > 0 && (
              <div className="mt-4 flex items-center gap-2">
                <span className="text-xs text-[#52525B] dark:text-[#A1A1AA]">{language === 'en' ? 'Color:' : 'Màu sắc:'}</span>
                <div className="flex items-center gap-1.5">
                  {product.colors.slice(0, 5).map((c) => (
                    <span
                      key={c.name}
                      title={formatColorLabel(c.name, language)}
                      className="inline-block h-4 w-4 rounded-full border border-black/15 dark:border-white/30"
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                {language === 'en' ? 'Quick Size Select' : 'Chọn nhanh size'}
              </p>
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
                          : 'border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="mt-4 flex items-center gap-1.5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              {tr('product.checkOnDelivery', { days: shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7 })}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#E3DDD2] pt-5 dark:border-[#27272A]">
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-2xl font-bold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                {formatPrice(product.price)}
              </span>
              {Number(product.compareAtPrice) > product.price && (
                <span className="font-mono text-sm text-[#52525B] line-through tabular-nums dark:text-[#A1A1AA]">
                  {formatPrice(product.compareAtPrice!)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => openProduct(product.id)}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-[#E3DDD2] bg-white px-4 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
              >
                {tr('common.viewAll')}
              </button>
              <button
                type="button"
                onClick={() =>
                  addToCart(
                    product,
                    chosenSize,
                    product.colors[0]?.name || tr('common.defaultColor'),
                    1,
                  )
                }
                aria-label={`${tr('product.quickAdd')} ${product.name}`}
                className="inline-flex h-11 items-center justify-center rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-all duration-150 hover:bg-[#1D4ED8] active:scale-[0.97] whitespace-nowrap dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B] dark:hover:bg-zinc-200"
              >
                {tr('product.addToCart')} ({chosenSize})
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

  const renderProductCard = (product: Product, idx = 0, staggered = false) => {
    const isLiked = wishlistIds.includes(product.id);
    const badges = getProductBadges(product, language);
    const lowStockText = getLowStockAlertLabel(product.stock, 8, language);
    const firstAvailableSize =
      product.sizes.find((sz) => getProductSizeStock(product, sz) > 0) ||
      product.sizes[1] ||
      product.sizes[0] ||
      'M';
    return (
      <article
        key={product.id}
        style={
          staggered
            ? ({ '--soi-stagger-index': clampStaggerIndex(idx, 8) } as React.CSSProperties)
            : undefined
        }
        className={`${staggered ? 'soi-stagger-item ' : ''}group relative flex flex-col bg-transparent`}
      >
        <div className="relative overflow-hidden rounded-lg bg-[#F2F0EC] dark:bg-[#18181B]">
          <div className="relative aspect-[4/5] w-full overflow-hidden">
            <button
              type="button"
              onClick={() => openProduct(product.id)}
              aria-label={language === 'en' ? `View details for ${product.name}` : `Xem chi tiết ${product.name}`}
              className="absolute inset-0 block h-full w-full text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#141414] dark:focus-visible:ring-[#FAFAFA]"
            >
              <ProductImage
                src={product.imageUrl}
                secondarySrc={product.secondaryImageUrl}
                alt={product.name}
                className="h-full w-full object-cover"
              />
            </button>
          </div>
          {badges.length > 0 && (
            <div className="pointer-events-none absolute left-2.5 top-2.5">
              {badges.slice(0, 1).map((badge) => (
                <span
                  key={badge.label}
                  className="inline-block rounded bg-[#FAFAF8]/92 px-2 py-0.5 text-[10px] font-medium tracking-[0.06em] text-[#141414] backdrop-blur-xs uppercase dark:border dark:border-[#27272A] dark:bg-[#111113]/92 dark:text-[#FAFAFA]"
                >
                  {badge.label}
                </span>
              ))}
            </div>
          )}
          {/* Desktop Hover Quick-Add Size Bar */}
          {product.sizes.length > 0 && (
            <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 hidden opacity-0 translate-y-1 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] md:block md:group-hover:pointer-events-auto md:group-hover:opacity-100 md:group-hover:translate-y-0 md:focus-within:pointer-events-auto md:focus-within:opacity-100 md:focus-within:translate-y-0">
              <div className="flex items-center justify-between gap-1 rounded-md border border-black/8 bg-[#FAFAF8]/95 p-1.5 backdrop-blur-md dark:border-[#27272A] dark:bg-[#111113]/95">
                <div className="flex flex-1 items-center gap-1">
                  {product.sizes.slice(0, 5).map((sz) => {
                    const szStock = getProductSizeStock(product, sz);
                    const outOfStock = szStock <= 0;
                    return (
                      <button
                        key={sz}
                        type="button"
                        disabled={outOfStock}
                        title={
                          language === 'en'
                            ? outOfStock
                              ? `Size ${sz} out of stock`
                              : `Quick add size ${sz}`
                            : outOfStock
                              ? `Size ${sz} tạm hết`
                              : `Thêm nhanh size ${sz} vào giỏ`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          addToCart(product, sz, product.colors[0]?.name || 'Mặc định', 1);
                        }}
                        className={`inline-flex h-8 min-w-[2rem] flex-1 items-center justify-center rounded px-1 font-mono text-[11px] font-medium transition-all duration-150 ${
                          outOfStock
                            ? 'cursor-not-allowed bg-black/[0.03] text-[#9A9690] line-through dark:bg-zinc-900 dark:text-zinc-600'
                            : 'bg-zinc-100 text-zinc-900 hover:bg-[#141414] hover:text-[#FAFAF8] dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-950'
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
                  aria-label={language === 'en' ? `Quick view ${product.name}` : `Xem nhanh ${product.name}`}
                  title={language === 'en' ? 'Quick View' : 'Xem nhanh'}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-[#4B4843] transition-colors hover:bg-black/5 hover:text-[#141414] dark:text-[#A1A1AA] dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
                >
                  <Eye className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(product.id)}
                  aria-label={language === 'en' ? `Compare ${product.name}` : `So sánh ${product.name}`}
                  aria-pressed={compareIds.includes(product.id)}
                  title={language === 'en' ? 'Compare' : 'So sánh'}
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded transition-colors ${
                    compareIds.includes(product.id)
                      ? 'bg-[#141414] text-white dark:bg-[#FAFAFA] dark:text-[#09090B]'
                      : 'text-[#4B4843] hover:bg-black/5 hover:text-[#141414] dark:text-[#A1A1AA] dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  <Scale className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={
              language === 'en'
                ? isLiked
                  ? `Remove ${product.name} from wishlist`
                  : `Add ${product.name} to wishlist`
                : isLiked
                  ? `Bỏ thích ${product.name}`
                  : `Yêu thích ${product.name}`
            }
            className={`absolute right-2.5 top-2.5 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#FAFAF8]/85 backdrop-blur-xs transition-colors dark:border dark:border-[#27272A] dark:bg-[#111113]/85 ${
              isLiked ? 'text-rose-600 dark:text-rose-400' : 'text-[#141414]/70 hover:text-[#141414] dark:text-[#FAFAFA]/80 dark:hover:text-[#FAFAFA]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isLiked ? 'fill-rose-500 text-rose-500' : ''}`} strokeWidth={1.5} />
          </button>
          {/* Mobile subtle quick-select trigger */}
          <button
            type="button"
            onClick={() =>
              addToCart(
                product,
                firstAvailableSize,
                product.colors[0]?.name || 'Mặc định',
                1,
              )
            }
            aria-label={language === 'en' ? `Quick add ${product.name}` : `Thêm nhanh ${product.name} vào giỏ`}
            className="absolute bottom-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/10 bg-[#FAFAF8]/95 text-[#141414] backdrop-blur-xs transition-colors active:scale-95 dark:border-[#27272A] dark:bg-[#18181B]/95 dark:text-[#FAFAFA] md:hidden"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-1 flex-col pt-3">
          <div className="flex items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => openProduct(product.id)}
              className="line-clamp-1 text-left text-[14px] font-medium leading-snug text-[#141414] transition-colors hover:text-[#66625C] dark:text-[#FAFAFA] dark:hover:text-[#A1A1AA] sm:text-[15px]"
            >
              {product.name}
            </button>
          </div>

          <div className="mt-1 flex items-baseline justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="font-mono text-[13px] font-medium text-[#141414] tabular-nums dark:text-[#FAFAFA] sm:text-[14px]">
                {formatPrice(product.price)}
              </span>
              {Number(product.compareAtPrice) > product.price && (
                <span className="truncate font-mono text-[11px] text-[#8C877F] line-through tabular-nums dark:text-[#A1A1AA]">
                  {formatPrice(product.compareAtPrice!)}
                </span>
              )}
            </div>
            {lowStockText && (
              <span className="shrink-0 text-[11px] font-medium text-rose-700 tabular-nums dark:text-rose-400">
                {lowStockText}
              </span>
            )}
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2">
            {product.colors.length > 0 ? (
              <div className="flex items-center gap-1.5">
                {product.colors.slice(0, 5).map((c) => (
                  <span
                    key={c.name}
                    title={formatColorLabel(c.name, language)}
                    className="inline-block h-2.5 w-2.5 rounded-full border border-black/15 dark:border-white/30"
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            ) : (
              <span className="text-[11px] uppercase tracking-[0.08em] text-[#8C877F] dark:text-[#A1A1AA]">
                {formatCategoryLabel(product.category, language)}
              </span>
            )}
            <span className="hidden text-[11px] text-[#8C877F] dark:text-[#A1A1AA] sm:inline">
              {product.fit}
            </span>
          </div>
        </div>
      </article>
    );
  };

  const renderAdaptiveProductCollection = (items: Product[], sliceMax?: number, staggered = false) => {
    const safeItems = Array.isArray(items) ? items : [];
    const list = sliceMax ? safeItems.slice(0, sliceMax) : safeItems;
    if (list.length === 0) return null;
    if (list.length === 1) {
      return renderSpotlightFeature(list[0]);
    }
    const gridClass =
      list.length === 2
        ? 'mx-auto grid max-w-3xl grid-cols-2 gap-5'
        : list.length === 3
          ? 'grid grid-cols-2 gap-5 md:grid-cols-3'
          : 'grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4';
    return <div className={gridClass}>{list.map((p, idx) => renderProductCard(p, idx, staggered))}</div>;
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
  const effectiveFreeShipThreshold =
    Number.isFinite(shopInfo.freeShipThreshold) && shopInfo.freeShipThreshold > 0
      ? shopInfo.freeShipThreshold
      : FREESHIP_THRESHOLD_VND;
  const studioShelfTabs = useMemo(
    () =>
      resolveStudioShelfTabs(
        {
          dropCount: ext.drops.length,
          ootdCount: ootdProductCount,
          productCount: products.length,
        },
        language,
      ),
    [ext.drops.length, ootdProductCount, products.length, language],
  );
  const activeStudioShelfTab = useMemo(
    () => resolveActiveStudioShelfTab(studioShelfTab, studioShelfTabs),
    [studioShelfTab, studioShelfTabs],
  );

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#FAFAF8] text-[#141414] dark:bg-[#09090B] dark:text-[#FAFAFA]">
      <div
        ref={progressBarRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] origin-left scale-x-0 bg-[#141414] dark:bg-zinc-100"
      />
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

      {activeTab === 'home' && !selectedProduct && (() => {
        const marqueeOptionalEn = homeCms.marquee as (typeof homeCms.marquee & { itemsEn?: string[] }) | undefined;
        const extCmsOptionalEn = ext.cms as typeof ext.cms & { announcementTextEn?: string };
        const cmsMarqueeItems = Array.isArray(homeCms.marquee?.items)
          ? localizeMarqueeItems(language, homeCms.marquee.items, marqueeOptionalEn?.itemsEn)
          : [];
        const hasSavedCmsMarquee = Boolean(homeCms.updatedAt);
        if (hasSavedCmsMarquee && homeCms.marquee?.enabled === false) {
          return null;
        }
        const defaultAnnouncement = tr('announcement.default', {
          threshold: formatPrice(effectiveFreeShipThreshold),
          days: shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7,
        });
        const rawAnnouncement =
          hasSavedCmsMarquee && homeCms.marquee?.enabled && cmsMarqueeItems.length > 0
            ? cmsMarqueeItems.join(' · ')
            : ext.cms.announcementEnabled && ext.cms.announcementText
              ? localizeAnnouncementText(
                  language,
                  ext.cms.announcementText,
                  extCmsOptionalEn.announcementTextEn,
                  defaultAnnouncement,
                )
              : defaultAnnouncement;
        const cleanAnnouncement = rawAnnouncement
          .replace(/49[09][.,]000\s*(?:VND|₫)/gi, formatPrice(effectiveFreeShipThreshold))
          .replace(/[·•.,\s]+$/u, '')
          .trim();
        if (!cleanAnnouncement) return null;
        const promoCode = topActiveVoucher?.code || 'SOI10';
        const promoLabel = topActiveVoucher
          ? language === 'vi'
            ? `Mã ${topActiveVoucher.code}`
            : `Code ${topActiveVoucher.code}`
          : language === 'vi'
            ? 'Mã SOI10 (-10%)'
            : 'Code SOI10 (-10%)';
        const shouldMarqueeMobile =
          cleanAnnouncement.length + promoLabel.length > 52 ||
          (cleanAnnouncement.match(/[·•|]/g)?.length ?? 0) >= 2;
        const shouldMarqueeDesktop = cleanAnnouncement.length + promoLabel.length > 96;

        return (
          <div
            className={`flex h-8 w-full items-center overflow-hidden border-b border-white/10 bg-[#18181B] text-[11px] font-medium tracking-[0.04em] text-zinc-200 dark:border-[#27272A] dark:bg-[#111113] ${
              shouldMarqueeDesktop
                ? 'px-0'
                : shouldMarqueeMobile
                  ? 'px-0 sm:px-6 lg:px-8'
                  : 'px-3 sm:px-6 lg:px-8'
            }`}
          >
            {!shouldMarqueeDesktop && (
              <div
                className={`${
                  shouldMarqueeMobile ? 'hidden sm:flex' : 'flex'
                } w-full items-center justify-center gap-2`}
              >
                <span className="truncate whitespace-nowrap leading-[1.25]">{cleanAnnouncement}</span>
                <span aria-hidden="true" className="shrink-0 leading-[1.25] text-zinc-500">·</span>
                <button
                  type="button"
                  onClick={() => handleCopyVoucher(promoCode)}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap leading-[1.25] text-zinc-100 underline underline-offset-4 transition-opacity hover:opacity-80"
                >
                  <span>
                    {copiedCode === promoCode
                      ? language === 'en'
                        ? `Copied ${promoCode}`
                        : `Đã chép ${promoCode}`
                      : promoLabel}
                  </span>
                  {copiedCode === promoCode && (
                    <Check className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            )}

            {(shouldMarqueeMobile || shouldMarqueeDesktop) && (
              <div className={`soi-marquee-wrap soi-marquee-mask ${shouldMarqueeDesktop ? '' : 'sm:hidden'}`}>
                <div className="soi-marquee-track items-center whitespace-nowrap">
                  {[0, 1].map((dup) => (
                    <span
                      key={dup}
                      className="inline-flex items-center gap-2 whitespace-nowrap pr-10"
                    >
                      <span className="leading-[1.25]">{cleanAnnouncement}</span>
                      <span aria-hidden="true" className="leading-[1.25] text-zinc-500">·</span>
                      <button
                        type="button"
                        onClick={() => handleCopyVoucher(promoCode)}
                        className="inline-flex items-center gap-1 whitespace-nowrap leading-[1.25] text-zinc-100 underline underline-offset-4"
                      >
                        <span>
                          {copiedCode === promoCode
                            ? language === 'en'
                              ? `Copied ${promoCode}`
                              : `Đã chép ${promoCode}`
                            : promoLabel}
                        </span>
                        {copiedCode === promoCode && (
                          <Check className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {flashSale?.enabled && flashRemainingMs > 0 && !flashDismissed && (
        <div className="flex h-8 w-full items-center justify-between gap-1.5 overflow-hidden bg-[#1D4ED8] px-2.5 text-[11px] font-medium whitespace-nowrap text-white sm:gap-2 sm:px-6 lg:px-8">
          <div className="mx-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Zap className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate leading-[1.25]">
              {localizedFlashSale.title}
              {localizedFlashSale.discountLabel ? ` · ${localizedFlashSale.discountLabel}` : ''}
            </span>
            <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums">
              {formatCountdown(flashRemainingMs)}
            </span>
            {flashSale.voucherCode && (
              <button
                type="button"
                onClick={() => handleCopyVoucher(flashSale.voucherCode)}
                className="shrink-0 whitespace-nowrap rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none transition-colors hover:bg-white/25 sm:bg-transparent sm:p-0 sm:font-sans sm:text-[11px] sm:font-medium sm:underline sm:underline-offset-4 sm:hover:bg-transparent sm:hover:text-white/85"
              >
                <span className="sm:hidden">
                  {copiedCode === flashSale.voucherCode
                    ? language === 'en'
                      ? 'Copied'
                      : 'Đã chép'
                    : flashSale.voucherCode}
                </span>
                <span className="hidden sm:inline">
                  {copiedCode === flashSale.voucherCode
                    ? language === 'en'
                      ? `Copied ${flashSale.voucherCode}`
                      : `Đã chép ${flashSale.voucherCode}`
                    : language === 'en'
                      ? `Code ${flashSale.voucherCode}`
                      : `Mã ${flashSale.voucherCode}`}
                </span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFlashDismissed(true)}
            aria-label={language === 'en' ? 'Dismiss flash sale banner' : 'Đóng thông báo Flash Sale'}
            className="-mr-1 inline-flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded transition-colors hover:bg-white/15 sm:mr-0"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      )}

      {isCartAbandoned && (
        <div className="border-b border-[#E4E4E0] bg-[#EFF6FF] px-4 py-2 text-xs text-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <span>{t.abandonedReminder}</span>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(true)}
                className="font-semibold text-[#1D4ED8] underline underline-offset-2 dark:text-blue-400"
              >
                {t.openCart}
              </button>
            </div>
            <button
              type="button"
              onClick={dismissAbandonedBanner}
              aria-label={language === 'en' ? 'Dismiss cart reminder' : 'Ẩn nhắc nhở giỏ hàng'}
              className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"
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
            key={selectedProduct.id}
            product={selectedProduct}
            productMedia={ext.productMedia[selectedProduct.id]}
            questions={ext.questions.filter((q) => q.productId === selectedProduct.id)}
            reviewMeta={ext.reviewMeta}
            onRefreshExtensions={ext.refresh}
            onBack={() => setSelectedProductId(null)}
            onSelectProduct={(id) => openProduct(id)}
            onOverlayChange={setPdpOverlayOpen}
            onStickyBarChange={setPdpStickyBarVisible}
            footerInView={footerInView}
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
            <p className="text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
              {language === 'en' ? 'Member Offers & Promo Codes' : 'Ưu đãi thành viên & Đơn hàng'}
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-extrabold tracking-tight text-[#141413] dark:text-[#FAFAFA] sm:text-4xl">
              {language === 'en' ? 'Voucher Wallet & Offers' : 'Kho Voucher & Ưu đãi'}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
              {language === 'en'
                ? 'Choose a promo code below and apply it directly to your shopping bag.'
                : 'Chọn mã giảm giá phù hợp và áp dụng trực tiếp khi thanh toán. Mã sẽ đồng bộ ngay với giỏ hàng của bạn.'}
            </p>
            <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
              {vouchers.map((v) => (
                <article
                  key={v.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#E4E4E0] bg-white p-6 shadow-xs dark:border-[#27272A] dark:bg-[#111113]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-lg font-bold tracking-tight text-[#1D4ED8] dark:text-blue-400">
                        {v.code}
                      </span>
                      <span className="text-xs font-medium text-[#52525B] tabular-nums dark:text-[#A1A1AA]">
                        {language === 'en'
                          ? `${Math.max(0, v.usageLimit - v.usedCount)} left`
                          : `Còn ${Math.max(0, v.usageLimit - v.usedCount)} lượt`}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-xl font-bold text-[#141413] dark:text-[#FAFAFA]">
                      {v.title}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">{v.description}</p>
                    <p className="mt-4 border-t border-[#E4E4E0] pt-3 text-xs text-[#52525B] tabular-nums dark:border-[#27272A] dark:text-[#A1A1AA]">
                      {language === 'en'
                        ? `Min. order ${formatPrice(v.minOrderAmount)} · Valid until ${new Date(v.expiresAt).toLocaleDateString('en-US')}`
                        : `Đơn tối thiểu ${formatPrice(v.minOrderAmount)} · Hạn dùng ${new Date(v.expiresAt).toLocaleDateString('vi-VN')}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyVoucher(v.code)}
                    className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    {copiedCode === v.code ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        {language === 'en' ? `Applied ${v.code}` : `Đã áp dụng ${v.code}`}
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        {language === 'en' ? 'Copy & Apply Now' : 'Sao chép & áp dụng ngay'}
                      </>
                    )}
                  </button>
                </article>
              ))}
            </div>
          </section>
        ) : activeTab === 'shop' ? (
          <section className="mx-auto max-w-[1680px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16">
            <div className="flex flex-col justify-between gap-3 border-b border-[#E4E4E0] pb-4 dark:border-[#27272A] md:flex-row md:items-end md:gap-4 md:pb-6">
              <div>
                <p className="text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
                  {language === 'en' ? 'Catalog' : 'Danh mục áo thun'}
                </p>
                <h1 className="mt-0.5 font-display text-2xl font-extrabold tracking-tight text-[#141413] dark:text-[#FAFAFA] sm:mt-1 sm:text-4xl">
                  {language === 'en' ? 'Heavyweight Tee Collection' : 'Bộ sưu tập áo thun'}
                </h1>
                <p className="mt-1.5 hidden text-sm text-[#52525B] dark:text-[#A1A1AA] md:block">
                  {language === 'en'
                    ? '250–280GSM organic cotton silhouettes crafted for men, women, and unisex wear.'
                    : 'Cotton hữu cơ dày dặn 250–280GSM cho nam, nữ và phom unisex tối giản.'}
                </p>
              </div>

              {/* Mobile compact Search + Filter Popup + Studio Services Popup */}
              <div className="flex flex-col gap-2 md:hidden">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525B] dark:text-[#A1A1AA]" />
                    <label htmlFor="shop-search-mobile" className="sr-only">{tr('header.searchAria')}</label>
                    <input
                      id="shop-search-mobile"
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={tr('header.searchPlaceholder')}
                      className="h-10 w-full rounded-xl border border-[#E4E4E0] bg-white pl-9 pr-9 text-sm text-[#141413] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                    />
                    <button
                      type="button"
                      onClick={() => setVisualSearchOpen(true)}
                      title={language === 'en' ? 'Visual Search' : 'Tìm sản phẩm bằng hình ảnh'}
                      aria-label={language === 'en' ? 'Visual Search' : 'Tìm bằng hình ảnh'}
                      className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#1D4ED8] hover:bg-[#EFF6FF] dark:text-blue-400 dark:hover:bg-blue-950/50"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileShopPopup('filters')}
                    className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                      activeShopFilterCount > 0
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-400'
                        : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    {language === 'en' ? 'Filter' : 'Lọc'}{activeShopFilterCount > 0 ? ` (${activeShopFilterCount})` : ''}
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

              {/* Desktop full action bar */}
              <div className="hidden flex-wrap items-center gap-2.5 md:flex">
                <div className="relative flex-1 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52525B] dark:text-[#A1A1AA]" />
                  <label htmlFor="shop-search" className="sr-only">{tr('header.searchAria')}</label>
                  <input
                    id="shop-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={language === 'en' ? 'Search tees, colors, 280gsm...' : 'Tìm không dấu: ao den, 280gsm...'}
                    className="h-10 w-full rounded-xl border border-[#E4E4E0] bg-white pl-9 pr-9 text-sm text-[#141413] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] sm:w-60"
                  />
                  <button
                    type="button"
                    onClick={() => setVisualSearchOpen(true)}
                    title={language === 'en' ? 'Visual Search' : 'Tìm sản phẩm bằng hình ảnh'}
                    aria-label={language === 'en' ? 'Visual Search' : 'Tìm bằng hình ảnh'}
                    className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#1D4ED8] hover:bg-[#EFF6FF] dark:text-blue-400 dark:hover:bg-blue-950/50"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    showFilters || filterFit || filterSize || filterMaxPrice > 0 || filterOnSale || filterGsmMin > 0
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-400'
                      : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {language === 'en' ? 'Filters' : 'Lọc nâng cao'}
                </button>
                <label htmlFor="shop-sort" className="sr-only">{tr('filter.sort')}</label>
                <select
                  id="shop-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="h-10 rounded-xl border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  <option value="featured">{language === 'en' ? 'Featured' : 'Nổi bật'}</option>
                  <option value="price_asc">{tr('filter.priceAsc')}</option>
                  <option value="price_desc">{tr('filter.priceDesc')}</option>
                  <option value="rating">{language === 'en' ? 'Top Rated' : 'Đánh giá cao nhất'}</option>
                </select>
                <button
                  type="button"
                  onClick={() => setBundleOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#141413] bg-white px-3.5 text-xs font-semibold text-[#141413] transition-colors hover:bg-[#141413] hover:text-white whitespace-nowrap dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                >
                  <Layers className="h-4 w-4" aria-hidden="true" />
                  {language === 'en' ? 'Build 2–3 Tee Combo' : 'Phối Combo 2–3 áo'}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintStudioOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] whitespace-nowrap"
                >
                  <Paintbrush className="h-4 w-4" aria-hidden="true" />
                  {language === 'en' ? 'Custom Print' : 'Thiết kế in riêng'}
                </button>
                <button
                  type="button"
                  onClick={() => setUniformOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#1D4ED8]/35 bg-[#1D4ED8]/5 px-3.5 text-xs font-semibold text-[#1D4ED8] transition-colors hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap dark:border-blue-500/40 dark:bg-blue-950/30 dark:text-blue-400"
                >
                  <Layers className="h-4 w-4" aria-hidden="true" />
                  {language === 'en' ? 'Teamwear / Bulk' : 'Đặt đồng phục / Giá sỉ'}
                </button>
                <button
                  type="button"
                  onClick={() => setLookupOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E4E4E0] bg-white px-3.5 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
                >
                  <PackageSearch className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                  {tr('tracking.title')}
                </button>
              </div>
            </div>

            <div className="mt-4 flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-transparent bg-[#EFEFEA] p-1 dark:border-[#27272A] dark:bg-[#17191E] md:mt-6 md:inline-flex" role="tablist" aria-label={language === 'en' ? 'Filter by category' : 'Lọc danh mục'}>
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
                  {language === 'en'
                    ? tr(
                        cat === 'all'
                          ? 'filter.all'
                          : cat === 'men'
                            ? 'filter.men'
                            : cat === 'women'
                              ? 'filter.women'
                              : 'filter.unisex',
                      )
                    : CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>

            {/* Trending keyword chips + Advanced filter drawer */}
            <div className="mt-3 hidden flex-wrap items-center gap-1.5 text-[11px] md:flex">
              <span className="font-semibold text-[#52525B] dark:text-[#A1A1AA]">{language === 'en' ? 'Trending:' : 'Gợi ý:'}</span>
              {TRENDING_SEARCH_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => setSearchQuery(kw)}
                  className="rounded-full border border-[#E4E4E0] bg-white px-2.5 py-0.5 font-medium text-[#141413] hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-blue-400 dark:hover:text-blue-400"
                >
                  {kw}
                </button>
              ))}
            </div>

            {showFilters && (
              <div className="soi-drop-in mt-3 hidden grid-cols-2 gap-3 rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-4 dark:border-[#27272A] dark:bg-[#111113] sm:grid-cols-5 md:grid">
                <select
                  value={filterFit}
                  onChange={(e) => setFilterFit(e.target.value)}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  <option value="">{language === 'en' ? 'All Fits' : 'Tất cả phom'}</option>
                  <option value="Boxy">Boxy</option>
                  <option value="Regular">Regular</option>
                  <option value="Oversize">Oversize</option>
                </select>
                <select
                  value={filterSize}
                  onChange={(e) => setFilterSize(e.target.value)}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  <option value="">{language === 'en' ? 'All Sizes' : 'Tất cả size'}</option>
                  {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => (
                    <option key={sz} value={sz}>Size {sz}</option>
                  ))}
                </select>
                <select
                  value={filterMaxPrice}
                  onChange={(e) => setFilterMaxPrice(Number(e.target.value))}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  <option value={0}>{language === 'en' ? 'Any Price' : 'Mọi mức giá'}</option>
                  <option value={250000}>{language === 'en' ? `Under ${formatPrice(250000)}` : `Dưới ${formatPrice(250000)}`}</option>
                  <option value={350000}>{language === 'en' ? `Under ${formatPrice(350000)}` : `Dưới ${formatPrice(350000)}`}</option>
                  <option value={500000}>{language === 'en' ? `Under ${formatPrice(500000)}` : `Dưới ${formatPrice(500000)}`}</option>
                </select>
                <select
                  value={filterGsmMin}
                  onChange={(e) => setFilterGsmMin(Number(e.target.value))}
                  className="h-9 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  <option value={0}>{language === 'en' ? 'Any Fabric Weight' : 'Mọi định lượng vải'}</option>
                  <option value={250}>{language === 'en' ? '250GSM+' : 'Từ 250GSM trở lên'}</option>
                  <option value={280}>{language === 'en' ? 'Heavyweight 280GSM+' : 'Dày dặn 280GSM+'}</option>
                </select>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#141413] dark:text-[#FAFAFA]">
                    <input
                      type="checkbox"
                      checked={filterOnSale}
                      onChange={(e) => setFilterOnSale(e.target.checked)}
                    />
                    {language === 'en' ? 'On Sale' : 'Đang giảm giá'}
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
                    className="text-[11px] font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                  >
                    {language === 'en' ? 'Clear' : 'Xóa lọc'}
                  </button>
                </div>
              </div>
            )}

            {(catalogLoading || !authReady) && products.length === 0 ? (
              <div className="mt-7 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3 xl:grid-cols-4" aria-label={language === 'en' ? 'Loading products' : 'Đang tải sản phẩm'}>
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white dark:border-[#27272A] dark:bg-[#111113]">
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
              <div className="mt-8 rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-10 text-center dark:border-[#27272A] dark:bg-[#111113]">
                <p className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {language === 'en' ? 'Unable to load product catalog' : 'Không thể tải danh sách sản phẩm'}
                </p>
                <p className="mt-1 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                  {language === 'en'
                    ? 'Your connection may be interrupted. Please try reloading.'
                    : 'Kết nối mạng đang gián đoạn hoặc dữ liệu chưa kịp đồng bộ. Vui lòng thử lại.'}
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  {language === 'en' ? 'Retry' : 'Thử lại'}
                </button>
              </div>
            ) : visibleProducts.length === 0 ? (
              <div className="mt-8 space-y-8">
                <div className="rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-10 text-center dark:border-[#27272A] dark:bg-[#111113]">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E3DDD2] bg-white text-[#1D4ED8] shadow-xs dark:border-[#27272A] dark:bg-[#18181B] dark:text-blue-400">
                    <Search className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-3 font-display text-xl font-bold text-[#141413] dark:text-[#FAFAFA]">
                    {language === 'en' ? 'No matching products found' : 'Không tìm thấy sản phẩm phù hợp'}
                  </p>
                  <p className="mt-1 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                    {language === 'en'
                      ? 'Try a shorter keyword or explore our bestsellers below.'
                      : 'Thử tìm từ khóa ngắn hơn hoặc khám phá các mẫu bán chạy nhất bên dưới.'}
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
                    className="mt-4 inline-flex h-10 items-center justify-center rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    {language === 'en' ? 'View All Products' : 'Xem tất cả sản phẩm'}
                  </button>
                </div>
                {products.length > 0 && (
                  <div>
                    <h3 className="mb-4 font-display text-lg font-extrabold text-[#141413] dark:text-[#FAFAFA]">
                      {language === 'en'
                        ? `Best Sellers at ${shopInfo.brandName || 'SỢI STORE'}`
                        : `Gợi ý mẫu bán chạy tại ${shopInfo.brandName || 'SỢI STORE'}`}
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
          /* HOME: Full-Width Editorial Luxury Local Brand Hero (COS / Essentials / Coolmate aesthetic) */
          <div className="pb-0">
            <section className="mx-auto max-w-[1680px] px-4 pb-6 pt-4 sm:px-6 md:pb-10 md:pt-5 lg:px-10 xl:px-12 2xl:px-16">
              {/* Full-Width Editorial Hero Banner */}
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl bg-[#141414] text-[#FAFAF8] dark:border dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] sm:aspect-[16/9] lg:max-h-[680px]">
                <img
                  src={activeHeroImgSrc}
                  alt={
                    language === 'en'
                      ? `${shopInfo.brandName || 'SOI STORE'} heavyweight cotton t-shirt collection`
                      : `Bộ sưu tập áo thun heavyweight nam nữ ${shopInfo.brandName || 'SỢI STORE'}`
                  }
                  width={1600}
                  height={900}
                  fetchPriority="high"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    setHeroImgIdx((prev) =>
                      prev + 1 < heroImgCandidates.length ? prev + 1 : prev,
                    );
                  }}
                  className="soi-hero-img-settle absolute inset-0 h-full w-full object-cover object-center transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                />
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/32 to-black/10"
                  aria-hidden="true"
                />

                <div className="relative z-10 flex h-full flex-col justify-between p-5 pb-8 sm:p-10 sm:pb-10 lg:p-14">
                  <div className="flex items-center justify-between gap-4">
                    {homeCms.hero.eyebrowBadge ? (
                      <p
                        style={{ '--soi-delay': '0ms' } as React.CSSProperties}
                        className="soi-fade-up text-[11px] font-medium uppercase tracking-[0.12em] text-white/90"
                      >
                        {resolveDefaultText(
                          homeCms.hero.eyebrowBadge,
                          'Bộ sưu tập thu đông · Cotton 280GSM',
                          tr('hero.defaultEyebrow'),
                          heroCmsOptionalEn.eyebrowBadgeEn,
                        )}
                      </p>
                    ) : (
                      <span />
                    )}
                    <div className="hidden md:inline-flex">
                      <PWAInstallButton />
                    </div>
                  </div>

                  <div className="max-w-2xl">
                    <h1
                      style={{ '--soi-delay': '80ms' } as React.CSSProperties}
                      className="soi-fade-up whitespace-pre-line font-display text-[28px] font-semibold leading-[1.2] tracking-[-0.02em] text-white sm:text-[48px] lg:text-[60px]"
                    >
                      {resolveDefaultText(
                        homeCms.hero.title,
                        'Phom áo đứng dáng cho nhịp sống',
                        homeCms.hero.highlightText
                          ? 'Structured tees built for everyday'
                          : tr('hero.defaultTitle'),
                        heroCmsOptionalEn.titleEn,
                      )}
                      {homeCms.hero.highlightText ? (
                        <>
                          {' '}
                          <span className="font-normal text-white/90">
                            {resolveDefaultText(
                              homeCms.hero.highlightText,
                              'tối giản.',
                              'minimalism.',
                              heroCmsOptionalEn.highlightTextEn,
                            )}
                          </span>
                        </>
                      ) : null}
                    </h1>
                    {homeCms.hero.subtitle && (
                      <p
                        style={{ '--soi-delay': '160ms' } as React.CSSProperties}
                        className="soi-fade-up mt-2.5 max-w-lg text-[14px] leading-relaxed text-white/85 sm:mt-4 sm:text-[16px]"
                      >
                        {resolveDefaultText(
                          homeCms.hero.subtitle,
                          [
                            'Áo thun nam nữ từ cotton chải kỹ 250–280GSM dày dặn, giữ phom bền đẹp qua nhiều lần giặt.',
                            'Thiết kế unisex, nam và nữ từ sợi cotton chải kỹ dày dặn.',
                          ],
                          tr('hero.defaultSub'),
                          heroCmsOptionalEn.subtitleEn,
                        )}
                      </p>
                    )}

                    <div
                      style={{ '--soi-delay': '240ms' } as React.CSSProperties}
                      className="soi-fade-up mt-6 flex flex-wrap items-center gap-x-3.5 gap-y-2.5 sm:mt-8 sm:gap-x-5"
                    >
                      <button
                        type="button"
                        onClick={() => handleNavigate('shop', 'all')}
                        className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-4 text-[13px] font-semibold tracking-[0.01em] text-zinc-950 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.97] dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-100 sm:h-12 sm:gap-2 sm:px-7 sm:text-[14px]"
                      >
                        {resolveDefaultText(
                          homeCms.hero.primaryCtaLabel,
                          'Khám phá ngay',
                          tr('hero.ctaPrimary'),
                          heroCmsOptionalEn.primaryCtaLabelEn,
                        )}
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const el = document.getElementById('lookbook-section');
                          el?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="whitespace-nowrap border-b border-white/60 pb-1 text-[13px] font-medium text-white transition-colors hover:border-white hover:text-white/90 sm:text-[14px]"
                      >
                        {resolveDefaultText(
                          homeCms.hero.secondaryCtaLabel,
                          'Xem Lookbook',
                          tr('hero.ctaSecondary'),
                          heroCmsOptionalEn.secondaryCtaLabelEn,
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Clean Utility Action Row below Hero */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-black/8 pb-5 text-[13px] dark:border-[#27272A]">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[#4B4843] dark:text-[#A1A1AA]">
                  <button
                    type="button"
                    onClick={() => setVisualSearchOpen(true)}
                    className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-[#141414] dark:hover:text-[#FAFAFA] whitespace-nowrap"
                  >
                    <Camera className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    <span>{language === 'en' ? 'Visual Search' : 'Tìm bằng hình ảnh'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLookupOpen(true)}
                    className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-[#141414] dark:hover:text-[#FAFAFA] whitespace-nowrap"
                  >
                    <PackageSearch className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    <span>{language === 'en' ? tr('tracking.title') : t.lookupOrder}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('build-your-pack');
                      el?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-[#141414] dark:hover:text-[#FAFAFA] whitespace-nowrap"
                  >
                    <Layers className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    <span>{language === 'en' ? 'Build Your Pack (-10%)' : 'Tạo Pack tiết kiệm (-10%)'}</span>
                  </button>
                  {homeCms.perkCard.enabled && (
                    <button
                      type="button"
                      onClick={() => {
                        setSuiteHubTab('mystery');
                        setSuiteHubOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 font-medium transition-colors hover:text-[#141414] dark:hover:text-[#FAFAFA] whitespace-nowrap"
                    >
                      <Gift className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      <span>
                        {resolveDefaultText(
                          homeCms.perkCard.primaryCtaLabel,
                          'Mở đặc quyền',
                          language === 'en' ? 'Member Perks' : 'Đặc quyền thành viên',
                          perkCardOptionalEn.primaryCtaLabelEn,
                        )}
                      </span>
                    </button>
                  )}
                </div>

                {flashSale?.enabled && flashRemainingMs > 0 ? (
                  <div className="inline-flex min-w-0 items-center gap-2 font-mono text-xs text-[#141414] tabular-nums dark:text-[#FAFAFA]">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-600" aria-hidden="true" />
                    <span className="truncate font-sans font-medium">{localizedFlashSale.title}</span>
                    <span className="shrink-0 font-semibold">{formatCountdown(flashRemainingMs)}</span>
                  </div>
                ) : spotlightProduct ? (
                  <button
                    type="button"
                    onClick={() => openProduct(spotlightProduct.id)}
                    className="inline-flex items-center gap-2 text-xs text-[#66625C] transition-colors hover:text-[#141414] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA] whitespace-nowrap"
                  >
                    <span>
                      {language === 'en' ? 'Spotlight: ' : 'Tiêu điểm: '}
                      <strong className="font-medium text-[#141414] dark:text-[#FAFAFA]">{spotlightProduct.name}</strong>
                    </span>
                    <span className="font-mono tabular-nums">{formatPrice(spotlightProduct.price)}</span>
                  </button>
                ) : null}
              </div>

              {/* Quiet Architectural 4-Column Commitments Strip */}
              <div className="grid grid-cols-2 gap-x-6 gap-y-5 border-b border-black/8 py-6 dark:border-[#27272A] lg:grid-cols-4">
                {homeCms.commitments.slice(0, 4).map((rawCard, idx) => {
                  const card = resolveCommitment(rawCard);
                  const Icon =
                    idx === 0 ? Shirt : idx === 1 ? Truck : idx === 2 ? RotateCcw : Paintbrush;
                  if (idx === 3) {
                    return (
                      <button
                        key={card.code}
                        type="button"
                        onClick={() => setPrintStudioOpen(true)}
                        className="group flex items-start gap-3 text-left"
                      >
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#66625C] transition-colors group-hover:text-[#141414] dark:text-[#A1A1AA] dark:group-hover:text-[#FAFAFA]" strokeWidth={1.5} aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#8C877F] dark:text-[#A1A1AA]">
                            {card.label}
                          </p>
                          <p className="mt-0.5 text-[14px] font-semibold text-[#141414] group-hover:underline underline-offset-4 dark:text-[#FAFAFA]">
                            {card.title}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[#66625C] dark:text-[#A1A1AA]">{card.description}</p>
                        </div>
                      </button>
                    );
                  }
                  return (
                    <div key={card.code} className="flex items-start gap-3">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#66625C] dark:text-[#A1A1AA]" strokeWidth={1.5} aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-[#8C877F] dark:text-[#A1A1AA]">
                          {card.label}
                        </p>
                        <p className="mt-0.5 text-[14px] font-semibold text-[#141414] tabular-nums dark:text-[#FAFAFA]">
                          {card.title}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[#66625C] dark:text-[#A1A1AA]">{card.description}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Featured Collection */}
            {(catalogLoading || !authReady) && products.length === 0 ? (
              <section className="mx-auto max-w-[1680px] px-4 py-8 sm:px-6 lg:px-10 xl:px-12 2xl:px-16" aria-label={language === 'en' ? 'Loading featured products' : 'Đang tải sản phẩm nổi bật'}>
                <div className="soi-skeleton h-6 w-48 rounded" />
                <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-7 md:grid-cols-3 lg:grid-cols-4 lg:gap-5">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="space-y-3">
                      <div className="soi-skeleton aspect-[4/5] w-full rounded-lg" />
                      <div className="soi-skeleton h-4 w-3/4 rounded" />
                      <div className="soi-skeleton h-3.5 w-1/3 rounded" />
                    </div>
                  ))}
                </div>
              </section>
            ) : products.length === 0 ? (
              <section className="mx-auto max-w-[1680px] border-t-2 border-[#141413]/15 px-4 py-6 text-center dark:border-[#27272A] sm:px-6 sm:py-8 lg:px-10">
                <p className="font-display text-base font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {language === 'en'
                    ? 'Unable to load products right now'
                    : 'Không thể kết nối dữ liệu sản phẩm lúc này'}
                </p>
                <p className="mt-1 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                  {language === 'en'
                    ? 'Please check your connection and try reloading the page.'
                    : 'Vui lòng kiểm tra kết nối mạng và thử tải lại trang.'}
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 inline-flex h-10 items-center justify-center rounded-lg bg-[#141413] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  {language === 'en' ? 'Retry' : 'Thử lại'}
                </button>
              </section>
            ) : (
              <section
                ref={featuredReveal.ref}
                data-visible={featuredReveal.visible ? 'true' : 'false'}
                className="soi-reveal mx-auto max-w-[1680px] px-4 py-8 sm:px-6 sm:py-10 lg:px-10 xl:px-12 2xl:px-16"
              >
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    {homeCms.featuredFilter.eyebrow && (
                      <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8C877F] dark:text-[#A1A1AA]">
                        {resolveDefaultText(
                          homeCms.featuredFilter.eyebrow,
                          ['Bộ sưu tập nổi bật', 'BỘ SƯU TẬP NỔI BẬT'],
                          'Featured Collection',
                          featuredFilterOptionalEn.eyebrowEn,
                        )}
                      </p>
                    )}
                    <h2 className="mt-1 font-display text-2xl font-semibold tracking-[-0.02em] text-[#141414] dark:text-[#FAFAFA] sm:text-3xl">
                      {resolveDefaultText(
                        homeCms.featuredFilter.title,
                        ['Sản phẩm nổi bật', 'SẢN PHẨM NỔI BẬT'],
                        tr('hero.featuredTitle'),
                        featuredFilterOptionalEn.titleEn,
                      )}
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setMobileHomeHubOpen(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-medium text-[#141414] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] md:hidden"
                    >
                      <Layers className="h-3.5 w-3.5 text-[#66625C] dark:text-[#A1A1AA]" strokeWidth={1.5} aria-hidden="true" />
                      {language === 'en' ? tr('header.perks') : 'Tiện ích'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigate('shop', 'all')}
                      className="inline-flex items-center gap-1 border-b border-[#141414]/30 pb-0.5 text-[13px] font-medium text-[#141414] transition-colors hover:border-[#141414] dark:border-zinc-500 dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA] whitespace-nowrap shrink-0"
                    >
                      {tr('common.viewAll')}
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Calm single-line editorial filter tabs */}
                <div
                  role="tablist"
                  aria-label={language === 'en' ? 'Filter by style' : 'Lọc theo phong cách phối đồ'}
                  className="no-scrollbar mt-5 flex items-center gap-1.5 overflow-x-auto pb-1"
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
                        className={`inline-flex shrink-0 items-center rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#141414] text-[#FAFAF8] dark:bg-[#FAFAFA] dark:font-semibold dark:text-[#09090B]'
                            : 'border border-black/8 bg-transparent text-[#4B4843] hover:border-black/25 hover:text-[#141414] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:border-zinc-600 dark:hover:text-[#FAFAFA]'
                        }`}
                      >
                        {resolveChipLabel(chip)}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 md:mt-8">
                  {featuredList.length === 0 ? (
                    <div className="rounded-xl border border-black/8 bg-white p-10 text-center dark:border-[#27272A] dark:bg-[#111113]">
                      <Shirt className="mx-auto h-6 w-6 text-[#8C877F] dark:text-[#A1A1AA]" strokeWidth={1.5} aria-hidden="true" />
                      <p className="mt-2.5 text-sm font-medium text-[#141414] dark:text-[#FAFAFA]">
                        {language === 'en'
                          ? 'No items match this filter yet.'
                          : 'Chưa có mẫu nào khớp bộ lọc này.'}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedFilterChipId(featuredFilterChips[0]?.id || 'all')
                        }
                        className="mt-4 inline-flex h-9 items-center justify-center rounded-full bg-[#141414] px-5 text-xs font-medium text-[#FAFAF8] transition-colors hover:bg-[#2A2927] dark:bg-[#FAFAFA] dark:font-semibold dark:text-[#09090B] dark:hover:bg-zinc-200"
                      >
                        {language === 'en' ? tr('common.viewAll') : 'Xem tất cả sản phẩm'}
                      </button>
                    </div>
                  ) : (
                    renderAdaptiveProductCollection(featuredList, undefined, true)
                  )}
                </div>
              </section>
            )}

            <PackBuilderSection />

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
              <section className="mx-auto max-w-[1680px] border-t border-[#E4E4E0] px-4 py-6 dark:border-[#27272A] sm:px-6 sm:py-8 lg:px-10 xl:px-12 2xl:px-16">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400">
                      {(shopInfo.brandName || 'SỢI STORE').toUpperCase()} HUB
                    </p>
                    <h2 className="mt-0.5 font-display text-xl font-black uppercase tracking-tight text-[#141413] break-words dark:text-[#FAFAFA] sm:text-2xl">
                      {ext.drops.length > 0
                        ? language === 'en'
                          ? 'Drops, OOTD & Group Fit'
                          : 'Drop Pre-Order, OOTD & Đặt Nhóm'
                        : language === 'en'
                          ? 'OOTD & Group Fit Finder'
                          : 'OOTD & Chọn Fit Đặt Nhóm'}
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
                            ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                            : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:hover:border-zinc-500'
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
                      className="h-9 rounded-lg border-2 border-[#1D4ED8] bg-[#EFF6FF] px-3 text-xs font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap dark:border-blue-500/40 dark:bg-blue-950/30 dark:text-blue-400 dark:hover:bg-blue-600 dark:hover:text-white"
                    >
                      {language === 'en' ? 'Member Perks (12+) →' : 'Đặc quyền thành viên (12+) →'}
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

            {/* Recently Viewed */}
            {recentlyViewedProducts.length > 0 && (
              <section
                ref={recentReveal.ref}
                data-visible={recentReveal.visible ? 'true' : 'false'}
                className="soi-reveal mx-auto max-w-[1680px] border-t border-[#E4E4E0] px-4 py-5 dark:border-[#27272A] sm:px-6 md:py-8 lg:px-10 xl:px-12 2xl:px-16"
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
                    <h2 className="font-display text-base font-extrabold text-[#141413] dark:text-[#FAFAFA] sm:text-lg">
                      {t.recentlyViewed}
                    </h2>
                    <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                      {language === 'en'
                        ? `${recentlyViewedProducts.length} recently viewed ${recentlyViewedProducts.length === 1 ? 'item' : 'items'}`
                        : `${recentlyViewedProducts.length} sản phẩm bạn vừa xem`}
                    </p>
                  </div>
                  <span className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] md:w-9 md:px-0">
                    <span className="md:hidden">{language === 'en' ? 'Quick View' : 'Xem nhanh'}</span>
                    <ChevronDown
                      className={`hidden h-4 w-4 transition-transform duration-300 md:block ${recentOpen ? 'rotate-180 text-[#1D4ED8] dark:text-blue-400' : ''}`}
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
                          className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left transition-all hover:-translate-y-0.5 hover:border-[#141413] hover:shadow-xs dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-500"
                        >
                          <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#F3EFE7] dark:bg-[#18181B]">
                            <ProductImage src={item.imageUrl} secondarySrc={item.secondaryImageUrl} alt={item.name} className="absolute inset-0 h-full w-full" />
                          </div>
                          <div className="p-3.5">
                            <p className="truncate font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">{item.name}</p>
                            <p className="mt-0.5 font-mono text-xs font-semibold text-[#52525B] tabular-nums dark:text-[#A1A1AA]">
                              {formatPrice(item.price)}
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

      <footer
        ref={footerRef}
        className="border-t border-black/10 bg-white pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] dark:border-[#27272A] dark:bg-[#09090B] md:pb-0"
      >
        {(() => {
          const footerBrand = branding.brandName || shopInfo?.brandName?.trim() || 'SỢI STORE';
          const footerHotline = branding.hotline || shopInfo?.hotline?.trim() || '0938 906 681';
          const rawFooterAddress = branding.address || shopInfo?.address?.trim() || 'TP. Hồ Chí Minh, Việt Nam';
          const footerAddress = localizeAddress(rawFooterAddress, language);
          const footerEmail = shopInfo?.email?.trim() || '';
          const rawFooterHours = shopInfo?.workingHours?.trim() || '';
          const footerHours = rawFooterHours ? localizeWorkingHours(rawFooterHours, language) : '';
          const footerExchangeDays = branding.exchangeDays || 7;
          const footerCustomLogo = hasCustomWhiteLabelLogo(branding.logoUrl) ? branding.logoUrl : undefined;
          const toggleAccordion = (section: 'brand' | 'support' | 'connect') => {
            setThemePopoverOpen(false);
            setFooterAccordion((prev) => (prev === section ? 'none' : section));
          };

          const supportLinks = (
            <ul className="space-y-2.5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setPolicyTab('returns');
                    setPolicyOpen(true);
                  }}
                  className="text-left transition-colors hover:text-[#141413] hover:underline dark:hover:text-[#FAFAFA]"
                >
                  {tr('footer.freeExchange', { days: footerExchangeDays })}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setPolicyTab('shipping');
                    setPolicyOpen(true);
                  }}
                  className="text-left transition-colors hover:text-[#141413] hover:underline dark:hover:text-[#FAFAFA]"
                >
                  {tr('footer.shipping')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    window.history.pushState({}, '', '/tra-cuu');
                    window.dispatchEvent(new PopStateEvent('popstate'));
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="text-left transition-colors hover:text-[#141413] hover:underline dark:hover:text-[#FAFAFA]"
                >
                  {language === 'en' ? 'Track Order' : 'Tra cứu đơn'}
                </button>
              </li>
              {branding.demoModeEnabled !== false && !isDemoMode && (
                <li>
                  <button
                    type="button"
                    onClick={enterDemoMode}
                    className="text-left font-medium text-[#1D4ED8] transition-colors hover:underline dark:text-blue-400"
                  >
                    {language === 'en' ? 'Interactive Demo (6 Portals)' : 'Xem Demo tương tác (6 cổng)'}
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setPolicyTab('privacy');
                    setPolicyOpen(true);
                  }}
                  className="text-left transition-colors hover:text-[#141413] hover:underline dark:hover:text-[#FAFAFA]"
                >
                  {tr('footer.privacy')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setPolicyTab('terms');
                    setPolicyOpen(true);
                  }}
                  className="text-left transition-colors hover:text-[#141413] hover:underline dark:hover:text-[#FAFAFA]"
                >
                  {language === 'vi' ? 'Điều khoản sử dụng' : 'Terms of Service'}
                </button>
              </li>
            </ul>
          );

          const brandDetails = (
            <div className="space-y-2 text-xs text-[#52525B] dark:text-[#A1A1AA]">
              <p>
                Hotline:{' '}
                <a
                  href={`tel:${footerHotline.replace(/[^0-9+]/g, '')}`}
                  className="font-semibold text-[#141413] tabular-nums hover:underline dark:text-[#FAFAFA]"
                >
                  {footerHotline}
                </a>
              </p>
              <p>{footerAddress}</p>
              {footerEmail && (
                <p>
                  <a href={`mailto:${footerEmail}`} className="transition-colors hover:text-[#141413] hover:underline dark:hover:text-[#FAFAFA]">
                    {footerEmail}
                  </a>
                </p>
              )}
              {footerHours && <p>{footerHours}</p>}
            </div>
          );

          const connectContent = (
            <div className="space-y-3 text-xs text-[#52525B] dark:text-[#A1A1AA]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {shopInfo?.zaloPhone && (
                  <a
                    href={`https://zalo.me/${shopInfo.zaloPhone.replace(/[^0-9]/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#141413] hover:underline dark:text-[#FAFAFA]"
                  >
                    Zalo
                  </a>
                )}
                {shopInfo?.facebookUrl && isSafeHttpUrl(shopInfo.facebookUrl) && (
                  <a
                    href={shopInfo.facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#141413] hover:underline dark:text-[#FAFAFA]"
                  >
                    Facebook
                  </a>
                )}
                {shopInfo?.instagramUrl && isSafeHttpUrl(shopInfo.instagramUrl) && (
                  <a
                    href={shopInfo.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#141413] hover:underline dark:text-[#FAFAFA]"
                  >
                    Instagram
                  </a>
                )}
                {shopInfo?.tiktokUrl && isSafeHttpUrl(shopInfo.tiktokUrl) && (
                  <a
                    href={shopInfo.tiktokUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-[#141413] hover:underline dark:text-[#FAFAFA]"
                  >
                    TikTok
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setJournalOpen(true)}
                  className="font-medium text-[#141413] hover:underline dark:text-[#FAFAFA]"
                >
                  {language === 'en' ? 'Journal' : 'Tạp chí'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {canCustomerSwitchTheme && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setThemePopoverOpen((open) => !open)}
                      aria-expanded={themePopoverOpen}
                      aria-label={language === 'en' ? 'Switch store theme' : 'Đổi phong cách giao diện'}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/10 bg-white px-2.5 text-xs font-medium text-[#141413] transition-colors hover:border-black/30 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
                    >
                      <Palette className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>{language === 'en' ? 'Theme' : 'Giao diện'}</span>
                    </button>
                    {themePopoverOpen && (
                      <div
                        role="menu"
                        aria-label={language === 'en' ? 'Select store theme' : 'Chọn phong cách giao diện cửa hàng'}
                        className="absolute bottom-11 left-0 z-50 w-60 rounded-xl border border-black/10 bg-white p-2 shadow-xl dark:border-[#27272A] dark:bg-[#111113] md:left-auto md:right-0"
                      >
                        <p className="px-2 pb-1.5 pt-0.5 text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                          {language === 'en' ? 'Store Theme' : 'Phong cách giao diện'}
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
                                    ? 'bg-[#141413] text-white dark:bg-[#FAFAFA] dark:text-[#09090B]'
                                    : 'text-[#141413] hover:bg-neutral-100 dark:text-[#FAFAFA] dark:hover:bg-[#18181B]'
                                }`}
                              >
                                <span className="truncate font-medium">{theme.shortLabel}</span>
                                <span className="flex shrink-0 items-center -space-x-1">
                                  {theme.swatches.map((hex) => (
                                    <span
                                      key={hex}
                                      className="h-2.5 w-2.5 rounded-full border border-black/20 dark:border-white/30"
                                      style={{ backgroundColor: hex }}
                                      aria-hidden="true"
                                    />
                                  ))}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <LanguageToggle compact />
                <CurrencyToggle compact />

                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label={darkMode ? tr('footer.lightMode') : tr('footer.darkMode')}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-black/10 text-[#141413] transition-colors hover:border-black/30 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
                >
                  {darkMode ? (
                    <Sun className="h-4 w-4 text-amber-500 dark:text-amber-400" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Moon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          );

          return (
            <div className="mx-auto w-full max-w-[1680px] px-4 py-6 sm:px-6 md:py-10 lg:px-10 xl:px-12 2xl:px-16">
              <div className="hidden md:grid md:grid-cols-3 md:gap-8">
                <div className="space-y-3">
                  <BrandLogo brandName={footerBrand} logoUrl={footerCustomLogo} size="default" />
                  {brandDetails}
                </div>
                <div>
                  <h2 className="text-xs font-semibold tracking-wide text-[#141413] dark:text-[#FAFAFA]">
                    {tr('footer.customerCare')}
                  </h2>
                  <div className="mt-3">{supportLinks}</div>
                </div>
                <div>
                  <h2 className="text-xs font-semibold tracking-wide text-[#141413] dark:text-[#FAFAFA]">
                    {tr('footer.connect')}
                  </h2>
                  <div className="mt-3">{connectContent}</div>
                </div>
              </div>

              <div className="md:hidden">
                <div className="mb-3">
                  <BrandLogo brandName={footerBrand} logoUrl={footerCustomLogo} size="sm" />
                </div>

                <div className="border-b border-black/10 dark:border-[#27272A]">
                  <button
                    type="button"
                    aria-expanded={footerAccordion === 'brand'}
                    onClick={() => toggleAccordion('brand')}
                    className="flex min-h-[48px] w-full items-center justify-between py-3 text-left text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]"
                  >
                    <span>{language === 'en' ? 'Contact & Store' : 'Liên hệ & cửa hàng'}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#52525B] transition-transform duration-200 dark:text-[#A1A1AA] ${
                        footerAccordion === 'brand' ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                  {footerAccordion === 'brand' && <div className="pb-4">{brandDetails}</div>}
                </div>

                <div className="border-b border-black/10 dark:border-[#27272A]">
                  <button
                    type="button"
                    aria-expanded={footerAccordion === 'support'}
                    onClick={() => toggleAccordion('support')}
                    className="flex min-h-[48px] w-full items-center justify-between py-3 text-left text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]"
                  >
                    <span>{tr('footer.customerCare')}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#52525B] transition-transform duration-200 dark:text-[#A1A1AA] ${
                        footerAccordion === 'support' ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                  {footerAccordion === 'support' && <div className="pb-4">{supportLinks}</div>}
                </div>

                <div className="border-b border-black/10 dark:border-[#27272A]">
                  <button
                    type="button"
                    aria-expanded={footerAccordion === 'connect'}
                    onClick={() => toggleAccordion('connect')}
                    className="flex min-h-[48px] w-full items-center justify-between py-3 text-left text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]"
                  >
                    <span>{tr('footer.connect')}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-[#52525B] transition-transform duration-200 dark:text-[#A1A1AA] ${
                        footerAccordion === 'connect' ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </button>
                  {footerAccordion === 'connect' && <div className="pb-4">{connectContent}</div>}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-black/10 pt-4 text-[11px] text-[#52525B] dark:border-[#27272A] dark:text-[#A1A1AA] md:pr-28">
                <span>© {new Date().getFullYear()} {footerBrand}. {language === 'vi' ? 'Bảo lưu mọi quyền.' : 'All rights reserved.'}</span>
                <span>{tr('footer.freeExchange', { days: footerExchangeDays })} · {footerAddress}</span>
              </div>
            </div>
          );
        })()}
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
        <div className="soi-toast-in fixed bottom-[68px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#141413]/20 bg-[#141413] px-4 py-2 text-xs font-semibold text-white shadow-xl dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] md:bottom-6">
          <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {language === 'en'
              ? `${compareProducts.length}/3 selected`
              : `Đã chọn ${compareProducts.length}/3 mẫu`}
          </span>
          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            className="rounded-full bg-[#1D4ED8] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#2563EB]"
          >
            {language === 'en' ? 'Compare Now' : 'So sánh ngay'}
          </button>
          <button
            type="button"
            onClick={() => setCompareIds([])}
            aria-label={language === 'en' ? 'Clear comparison list' : 'Xóa danh sách so sánh'}
            className="rounded-full p-1 hover:bg-white/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {dropCountdown.active && activeTab === 'home' && !selectedProduct && (
        <div className="fixed left-4 top-[104px] z-20 hidden max-w-[260px] rounded-xl border border-[#1D4ED8]/30 bg-white/95 p-3 shadow-md backdrop-blur-md dark:border-blue-500/40 dark:bg-[#111113]/95 xl:block">
          <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400">
            {language === 'en' ? 'Drop / Pre-Order' : 'Drop / Đặt trước'}
          </p>
          <p className="mt-0.5 text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
            {resolveDefaultText(
              ext.cms.dropTitle,
              [],
              'Limited Release Drop',
              (ext.cms as typeof ext.cms & { dropTitleEn?: string }).dropTitleEn,
            )}
          </p>
          <p className="mt-1 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums dark:text-blue-400">
            {dropCountdown.days}
            {language === 'en' ? 'd ' : 'n '}
            {String(dropCountdown.hours).padStart(2, '0')}:{String(dropCountdown.minutes).padStart(2, '0')}:{String(dropCountdown.seconds).padStart(2, '0')}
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
        products={products}
        onSelectProduct={(id) => openProduct(id)}
        onAddToCart={(prod) => {
          void addToCart(
            prod,
            prod.sizes?.[1] || prod.sizes?.[0] || 'M',
            prod.colors?.[0]?.name || 'Mặc định',
            1,
          );
        }}
      />
      <LuckyWheelModal
        open={wheelOpen}
        onClose={() => setWheelOpen(false)}
        onClaimCode={(code) => handleCopyVoucher(code)}
      />
      <MobileSheet
        open={mobileHomeHubOpen}
        onClose={() => setMobileHomeHubOpen(false)}
        title={language === 'en' ? `${shopInfo.brandName || 'SỢI STORE'} Offers & Perks` : `Ưu đãi & Tiện ích ${shopInfo.brandName || 'SỢI STORE'}`}
        subtitle={language === 'en' ? 'Quick access to vouchers, promises & tools' : 'Truy cập nhanh mã giảm giá, cam kết và công cụ'}
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF] p-3.5 dark:border-blue-500/40 dark:bg-blue-950/30">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {language === 'en' ? 'Welcome Offer · Code SOI10' : 'Ưu đãi mở bán · Mã SOI10'}
                </p>
                <p className="mt-0.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                  {language === 'en' ? '10% off your first order' : 'Giảm 10% cho đơn đầu tiên tại cửa hàng'}
                </p>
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
            <div className="rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-3 dark:border-[#27272A] dark:bg-[#18181B]">
              <p className="font-bold text-[#141413] dark:text-[#FAFAFA]">Cotton 250–280GSM</p>
              <p className="mt-0.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                {language === 'en' ? 'Dense ribbed collar holds shape' : 'Cổ bo dệt khít chống giãn bai'}
              </p>
            </div>
            <div className="rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-3 dark:border-[#27272A] dark:bg-[#18181B]">
              <p className="font-bold text-[#141413] dark:text-[#FAFAFA]">
                {effectiveFreeShipThreshold > 0
                  ? language === 'en'
                    ? `Free Shipping over ${formatPrice(effectiveFreeShipThreshold)}`
                    : `Freeship ${formatPrice(effectiveFreeShipThreshold)}`
                  : 'VietQR & COD'}
              </p>
              <p className="mt-0.5 text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                {language === 'en'
                  ? `Free ${shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7}-day size exchange`
                  : `Đổi size miễn phí ${shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7} ngày`}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); setWheelOpen(true); }}
              className="flex h-11 items-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 text-[#1D4ED8] dark:border-blue-500/40 dark:bg-blue-950/30 dark:text-blue-400"
            >
              <Zap className="h-4 w-4 shrink-0" />
              {language === 'en' ? 'Welcome Gift' : 'Quà khách mới'}
            </button>
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); handleNavigate('vouchers'); }}
              className="flex h-11 items-center gap-2 rounded-xl border border-[#E4E4E0] bg-white px-3 text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
            >
              <Gift className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
              {language === 'en' ? 'Voucher Wallet' : 'Kho Voucher'}
            </button>
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); setJournalOpen(true); }}
              className="flex h-11 items-center gap-2 rounded-xl border border-[#E4E4E0] bg-white px-3 text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
            >
              <BookOpen className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
              {language === 'en' ? 'Fabric Journal' : 'Tạp chí vải'}
            </button>
            <button
              type="button"
              onClick={() => { setMobileHomeHubOpen(false); setSuiteHubTab('mystery'); setSuiteHubOpen(true); }}
              className="col-span-2 flex h-11 items-center justify-center gap-2 rounded-xl border border-[#1D4ED8]/30 bg-blue-50 px-3 text-[#1D4ED8] font-semibold dark:border-blue-500/40 dark:bg-blue-950/30 dark:text-blue-400"
            >
              <Layers className="h-4 w-4 shrink-0" />
              {language === 'en'
                ? 'Explore & Member Perks (Mystery Box, Quiz, Poll, COA)'
                : 'Khám phá & Đặc quyền (Túi mù, Quiz, Poll, COA)'}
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
        title={language === 'en' ? 'Filters & Sort' : 'Bộ lọc & Sắp xếp'}
        subtitle={
          language === 'en'
            ? `Showing ${visibleProducts.length} styles`
            : `Đang hiển thị ${visibleProducts.length} mẫu áo`
        }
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
              className="h-11 rounded-xl border border-[#E4E4E0] bg-white px-4 text-xs font-semibold text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
            >
              {language === 'en' ? 'Reset' : 'Xóa lọc'}
            </button>
            <button
              type="button"
              onClick={() => setMobileShopPopup('none')}
              className="h-11 flex-1 rounded-xl bg-[#141413] text-xs font-semibold text-white dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B]"
            >
              {language === 'en' ? `Show ${visibleProducts.length} Items` : `Xem ${visibleProducts.length} sản phẩm`}
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label htmlFor="mob-shop-sort" className="block font-semibold text-[#141413] dark:text-[#FAFAFA]">
              {language === 'en' ? 'Sort By' : 'Sắp xếp theo'}
            </label>
            <select
              id="mob-shop-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-semibold text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
            >
              <option value="featured">{language === 'en' ? 'Featured' : 'Nổi bật'}</option>
              <option value="price_asc">{language === 'en' ? 'Price: Low to High' : 'Giá tăng dần'}</option>
              <option value="price_desc">{language === 'en' ? 'Price: High to Low' : 'Giá giảm dần'}</option>
              <option value="rating">{language === 'en' ? 'Top Rated' : 'Đánh giá cao nhất'}</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-semibold text-[#141413] dark:text-[#FAFAFA]">{language === 'en' ? 'Fit' : 'Phom áo'}</label>
              <select
                value={filterFit}
                onChange={(e) => setFilterFit(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
              >
                <option value="">{language === 'en' ? 'All Fits' : 'Tất cả phom'}</option>
                <option value="Boxy">Boxy</option>
                <option value="Regular">Regular</option>
                <option value="Oversize">Oversize</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#141413] dark:text-[#FAFAFA]">{language === 'en' ? 'Size' : 'Kích cỡ'}</label>
              <select
                value={filterSize}
                onChange={(e) => setFilterSize(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
              >
                <option value="">{language === 'en' ? 'All Sizes' : 'Tất cả size'}</option>
                {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => (
                  <option key={sz} value={sz}>Size {sz}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#141413] dark:text-[#FAFAFA]">{language === 'en' ? 'Price Range' : 'Khoảng giá'}</label>
              <select
                value={filterMaxPrice}
                onChange={(e) => setFilterMaxPrice(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
              >
                <option value={0}>{language === 'en' ? 'Any Price' : 'Mọi mức giá'}</option>
                <option value={250000}>{language === 'en' ? `Under ${formatPrice(250000)}` : `Dưới ${formatPrice(250000)}`}</option>
                <option value={350000}>{language === 'en' ? `Under ${formatPrice(350000)}` : `Dưới ${formatPrice(350000)}`}</option>
                <option value={500000}>{language === 'en' ? `Under ${formatPrice(500000)}` : `Dưới ${formatPrice(500000)}`}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#141413] dark:text-[#FAFAFA]">{language === 'en' ? 'Fabric Weight' : 'Định lượng vải'}</label>
              <select
                value={filterGsmMin}
                onChange={(e) => setFilterGsmMin(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] px-2.5 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
              >
                <option value={0}>{language === 'en' ? 'Any GSM' : 'Mọi định lượng'}</option>
                <option value={250}>250GSM+</option>
                <option value={280}>{language === 'en' ? 'Heavyweight 280GSM+' : 'Dày dặn 280GSM+'}</option>
              </select>
            </div>
          </div>
          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] px-3.5 py-2.5 font-semibold text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
            <span>{language === 'en' ? 'Show items on sale only' : 'Chỉ hiện sản phẩm đang giảm giá'}</span>
            <input
              type="checkbox"
              checked={filterOnSale}
              onChange={(e) => setFilterOnSale(e.target.checked)}
              className="h-4 w-4 accent-[#1D4ED8]"
            />
          </label>
          <div>
            <p className="font-semibold text-[#141413] dark:text-[#FAFAFA]">{language === 'en' ? 'Trending Keywords' : 'Từ khóa gợi ý'}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TRENDING_SEARCH_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => {
                    setSearchQuery(kw);
                    setMobileShopPopup('none');
                  }}
                  className="rounded-full border border-[#E4E4E0] bg-white px-3 py-1.5 font-medium text-[#141413] hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-blue-400 dark:hover:text-blue-400"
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
        title={language === 'en' ? 'Studio Services & Tools' : 'Dịch vụ & Tiện ích Studio'}
        subtitle={language === 'en' ? 'Build combos, custom prints, bulk orders & tracking' : 'Phối combo, thiết kế in riêng, đồng phục & tra cứu đơn'}
      >
        <div className="grid grid-cols-1 gap-2.5 text-xs">
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setBundleOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left font-semibold text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
          >
            <Layers className="h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
            <div>
              <p>{language === 'en' ? 'Build 2–3 Tee Combo' : 'Phối Combo 2–3 áo'}</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B] dark:text-[#A1A1AA]">
                {language === 'en' ? 'Automatic 5%–10% off when buying 2+ tees' : 'Tự động giảm giá khi mua từ 2 áo'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setPrintStudioOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] p-3.5 text-left font-semibold text-[#1D4ED8] dark:border-blue-500/40 dark:bg-blue-950/30 dark:text-blue-400"
          >
            <Paintbrush className="h-5 w-5 shrink-0" />
            <div>
              <p>{language === 'en' ? 'Custom Print Studio' : 'Thiết kế in riêng'}</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B] dark:text-[#A1A1AA]">
                {language === 'en' ? 'Upload your artwork and preview directly on tees' : 'Tải hình in và xem trước trực tiếp lên áo'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setUniformOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left font-semibold text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
          >
            <Layers className="h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
            <div>
              <p>{language === 'en' ? 'Teamwear / Bulk Orders' : 'Đặt đồng phục / Giá sỉ'}</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B] dark:text-[#A1A1AA]">
                {language === 'en' ? 'Wholesale discounts from 5 to 20+ tees' : 'Chiết khấu sỉ từ 5 đến 20+ áo'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => { setMobileShopPopup('none'); setLookupOpen(true); }}
            className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-left font-semibold text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
          >
            <PackageSearch className="h-5 w-5 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
            <div>
              <p>{language === 'en' ? 'Track Order' : 'Tra cứu đơn hàng'}</p>
              <p className="mt-0.5 text-[11px] font-normal text-[#52525B] dark:text-[#A1A1AA]">
                {language === 'en' ? 'Look up shipments by phone number or order ID' : 'Kiểm tra vận đơn bằng SĐT hoặc mã đơn'}
              </p>
            </div>
          </button>
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileRecentOpen}
        onClose={() => setMobileRecentOpen(false)}
        title={t.recentlyViewed}
        subtitle={
          language === 'en'
            ? `${recentlyViewedProducts.length} recently viewed ${recentlyViewedProducts.length === 1 ? 'item' : 'items'}`
            : `${recentlyViewedProducts.length} sản phẩm bạn vừa xem`
        }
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
              className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white text-left dark:border-[#27272A] dark:bg-[#18181B]"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F3EFE7] dark:bg-zinc-900">
                <ProductImage src={item.imageUrl} secondarySrc={item.secondaryImageUrl} alt={item.name} className="absolute inset-0 h-full w-full" />
              </div>
              <div className="p-3">
                <p className="truncate font-display text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">{item.name}</p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                  {formatPrice(item.price)}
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
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] left-4 right-4 z-40 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-xs font-semibold text-amber-900 shadow-lg dark:border-amber-500/40 dark:bg-amber-950/80 dark:text-amber-200 md:bottom-4 md:left-auto md:max-w-md">
          {suiteMeta.maintenanceMessage || 'Hệ thống đang kiểm kê kho nhanh, bạn vẫn có thể xem mẫu bình thường.'}
        </div>
      )}

      {suiteMeta.popupEnabled &&
        !popupDismissed &&
        Boolean(suiteMeta.popupSubtitle?.trim() || suiteMeta.popupCode?.trim()) && (
        <BodyPortal>
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs" role="dialog" aria-modal="true">
            <div className="relative w-full max-w-sm rounded-xl border border-transparent bg-white p-6 text-center shadow-2xl space-y-3 dark:border-[#27272A] dark:bg-[#111113]">
              <button
                type="button"
                onClick={() => setPopupDismissed(true)}
                aria-label={language === 'en' ? 'Close offer popup' : 'Đóng popup ưu đãi'}
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 dark:text-[#A1A1AA] dark:hover:bg-[#18181B]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <h3 className="font-display text-lg font-bold text-[#141413] dark:text-[#FAFAFA]">
                {suiteMeta.popupTitle || (language === 'en' ? 'Current Offer' : 'Ưu đãi hiện có')}
              </h3>
              {suiteMeta.popupSubtitle?.trim() && (
                <p className="text-xs text-stone-600 dark:text-[#A1A1AA]">{suiteMeta.popupSubtitle}</p>
              )}
              {suiteMeta.popupCode?.trim() && (
                <p className="mx-auto inline-block rounded-md border border-dashed border-[#1D4ED8] bg-blue-50 px-4 py-1.5 font-mono text-sm font-bold text-[#1D4ED8] dark:border-blue-400/50 dark:bg-blue-950/40 dark:text-blue-400">
                  {suiteMeta.popupCode}
                </p>
              )}
              <button
                type="button"
                onClick={() => setPopupDismissed(true)}
                className="h-10 w-full rounded-md bg-[#141413] text-xs font-semibold text-white dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B]"
              >
                {language === 'en' ? 'Shop Now' : 'Mua sắm ngay'}
              </button>
            </div>
          </div>
        </BodyPortal>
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
        hasDesktopStickyBar={Boolean(selectedProduct) && pdpStickyBarVisible}
        showBackToTop={showBackToTop}
        hidden={
          cartDrawerOpen ||
          activeTab === 'checkout' ||
          quickSearchOpen ||
          visualSearchOpen ||
          Boolean(quickViewProduct) ||
          lookupOpen ||
          uniformOpen ||
          bundleOpen ||
          printStudioOpen ||
          compareOpen ||
          journalOpen ||
          wheelOpen ||
          suiteHubOpen ||
          policyOpen ||
          groupOrderOpen ||
          Boolean(sharedWishlistCode) ||
          mobileHomeHubOpen ||
          mobileShopPopup !== 'none' ||
          mobileRecentOpen ||
          pdpOverlayOpen ||
          (Boolean(suiteMeta.popupEnabled) &&
            !popupDismissed &&
            Boolean(suiteMeta.popupSubtitle?.trim() || suiteMeta.popupCode?.trim()))
        }
      />
      <MobileBottomNav activeTab={activeTab} onNavigate={handleNavigate} />
      <OfflineBanner />
    </div>
  );
}
