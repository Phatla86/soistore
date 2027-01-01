import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BellRing,
  Camera,
  Check,
  Download,
  HelpCircle,
  Heart,
  ImagePlus,
  Layers,
  Minus,
  Play,
  Plus,
  Ruler,
  Share2,
  Compass,
  Star,
  ThumbsUp,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import {
  FREESHIP_THRESHOLD_VND,
  computeComboDiscount,
  computeRatingSummary,
  formatCategoryLabel,
  formatColorLabel,
  getVariantStock,
  getWholesaleTiers,
  localizeComboLabel,
} from '../utils/commerce';
import { computeReviewQuickSummary, type ProductMediaEntry, type ProductQuestion, type ReviewMetaMap } from '../utils/features';
import { computeProductOrderOptimizer } from '../utils/essentialOps';
import { trackGa4ViewItem } from '../utils/analytics';
import { estimateDeliveryWindow } from '../utils/suite100';
import { trackStorePixelEvent } from '../utils/attribution';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import { downloadStoryCardPng } from '../utils/storyCard';
import { suggestAlternativeSizes } from '../utils/upgradeFeatures';
import { resolveProductDescription } from '../utils/cmsLocalization';
import {
  buildProductJsonLd,
  JSONLD_PRODUCT_ID,
  removeJsonLdScript,
  resolveCanonicalUrl,
  syncBaseSeoAndSchema,
  updateSeoHead,
  upsertJsonLdScript,
} from '../utils/seo';
import type { Product, SizeFitPreference, SizeOption } from '../types';
import { ProductImage } from './ProductImage';
import { MobileSheet } from './MobileSheet';
import { SizeGuideModal } from './SizeGuideModal';
import { UniformOrderModal } from './UniformOrderModal';
import { VirtualTryOnModal } from './VirtualTryOnModal';
import { SizeRecommenderCard } from '../features/size-recommender/SizeRecommenderCard';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { clampStaggerIndex } from '../utils/motionMath';

interface ProductDetailViewProps {
  product: Product;
  productMedia?: ProductMediaEntry;
  questions?: ProductQuestion[];
  reviewMeta?: ReviewMetaMap;
  onRefreshExtensions?: () => void;
  onBack: () => void;
  onCheckoutNow: () => void;
  onSelectProduct?: (productId: string) => void;
  onOpenGroupOrder?: (product: Product) => void;
  onOverlayChange?: (hasOverlay: boolean) => void;
  onStickyBarChange?: (visible: boolean) => void;
  footerInView?: boolean;
}

interface ProductVideoEmbed {
  kind: 'video' | 'iframe';
  src: string;
  externalUrl: string;
}

function resolveProductVideoEmbed(rawUrl?: string): ProductVideoEmbed | null {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  if (!/^https?:\/\//i.test(url) && !url.startsWith('/')) return null;

  // YouTube Shorts / watch / youtu.be
  const ytMatch =
    url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{6,20})/i) ||
    url.match(/youtube\.com\/watch\?[^#]*v=([a-zA-Z0-9_-]{6,20})/i) ||
    url.match(/youtu\.be\/([a-zA-Z0-9_-]{6,20})/i) ||
    url.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{6,20})/i);
  if (ytMatch?.[1]) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1&rel=0&playsinline=1`,
      externalUrl: url,
    };
  }

  // TikTok video / embed
  const ttMatch =
    url.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/i) ||
    url.match(/tiktok\.com\/embed\/v2\/(\d+)/i);
  if (ttMatch?.[1]) {
    return {
      kind: 'iframe',
      src: `https://www.tiktok.com/embed/v2/${ttMatch[1]}`,
      externalUrl: url,
    };
  }

  return { kind: 'video', src: url, externalUrl: url };
}

export function ProductDetailView({
  product,
  productMedia,
  questions = [],
  reviewMeta = { helpfulByReview: {}, repliesByReview: {} },
  onRefreshExtensions,
  onBack,
  onCheckoutNow,
  onSelectProduct,
  onOpenGroupOrder,
  onOverlayChange,
  onStickyBarChange,
  footerInView = false,
}: ProductDetailViewProps) {
  const { t, language } = useI18n();
  const { formatPrice, currency, exchangeRate } = useCurrency();
  const isEn = language === 'en';
  const {
    products,
    reviews,
    user,
    profile,
    wishlistIds,
    toggleWishlist,
    markProductViewed,
    signInWithGoogle,
    addToCart,
    submitReview,
    subscribeRestockAlert,
    restockSubscribedKeys,
    shopInfo,
    notify,
    cartDrawerOpen,
  } = useApp();
  const [selectedColor, setSelectedColor] = useState(product.colors[0]?.name || 'Mặc định');
  const [selectedSize, setSelectedSize] = useState<SizeOption>(product.sizes[1] || product.sizes[0] || 'M');
  const [qty, setQty] = useState(1);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [tryOnOpen, setTryOnOpen] = useState(false);
  const [uniformOpen, setUniformOpen] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedGalleryIdx, setSelectedGalleryIdx] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [prevImageUrl, setPrevImageUrl] = useState<string>('');
  const [isZooming, setIsZooming] = useState(false);
  const [isMobileZoomed, setIsMobileZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const zoomFrameRef = useRef<HTMLDivElement | null>(null);
  const lastImageRef = useRef<string>('');
  const lastTapRef = useRef<number>(0);
  const effectiveVideoUrl = (product.videoUrl || productMedia?.videoUrl || '').trim();
  const videoEmbed = useMemo(() => resolveProductVideoEmbed(effectiveVideoUrl), [effectiveVideoUrl]);
  const [reviewFilterPhoto, setReviewFilterPhoto] = useState(false);
  const [reviewFilterSize, setReviewFilterSize] = useState('');
  const [reviewSummaryAi, setReviewSummaryAi] = useState<{ headline: string; pros: string[]; watchouts: string[]; sizeAdvice: string } | null>(null);
  const [reviewSummaryLoading, setReviewSummaryLoading] = useState(false);
  const [qaInput, setQaInput] = useState('');
  const [qaSending, setQaSending] = useState(false);
  const [sizeAdvOpen, setSizeAdvOpen] = useState(false);
  const [sizeAdvHeight, setSizeAdvHeight] = useState(170);
  const [sizeAdvWeight, setSizeAdvWeight] = useState(64);
  const [sizeAdvPref, setSizeAdvPref] = useState('vừa vặn');
  const [sizeAdvLoading, setSizeAdvLoading] = useState(false);
  const [sizeAdvResult, setSizeAdvResult] = useState<{ recommendedSize: string; reason: string; fitNote: string } | null>(null);
  const [mobileSection, setMobileSection] = useState<'none' | 'ai' | 'wholesale' | 'reviews' | 'qa'>('none');
  const [sizeFinderHeight, setSizeFinderHeight] = useState<number>(170);
  const [sizeFinderWeight, setSizeFinderWeight] = useState<number>(63);
  const [sizeFinderFit, setSizeFinderFit] = useState<SizeFitPreference>('regular');
  const primaryCtaRef = useRef<HTMLDivElement | null>(null);
  const crossSellReveal = useScrollReveal<HTMLElement>();
  const [showStickyBar, setShowStickyBar] = useState(false);

  const hasPdpOverlay =
    sizeGuideOpen ||
    lightboxOpen ||
    videoModalOpen ||
    tryOnOpen ||
    uniformOpen ||
    mobileSection !== 'none';

  const stickyVisible = showStickyBar && !footerInView && !hasPdpOverlay && !cartDrawerOpen;

  useEffect(() => {
    onOverlayChange?.(hasPdpOverlay);
    return () => onOverlayChange?.(false);
  }, [hasPdpOverlay, onOverlayChange]);

  useEffect(() => {
    onStickyBarChange?.(stickyVisible);
    return () => onStickyBarChange?.(false);
  }, [stickyVisible, onStickyBarChange]);

  const localizedDescription = useMemo(
    () =>
      resolveProductDescription(product, language, {
        formattedPrice: formatPrice(product.price),
        returnDays: shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7,
      }),
    [product, language, formatPrice, shopInfo.returnDays],
  );

  useEffect(() => {
    const target = primaryCtaRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      setShowStickyBar(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
        const scrolledPastPrimaryCta = !entry.isIntersecting && entry.boundingClientRect.top < viewportH * 0.5;
        setShowStickyBar(scrolledPastPrimaryCta);
      },
      { threshold: 0.05 },
    );
    observer.observe(target);
    return () => {
      observer.disconnect();
      setShowStickyBar(false);
    };
  }, [product.id]);

  useEffect(() => {
    if (!lightboxOpen && !videoModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
        setVideoModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen, videoModalOpen]);

  // Restock alert signup state for out-of-stock / next-batch variant
  const [restockPhone, setRestockPhone] = useState(profile?.phone || '');
  const [restockEmail, setRestockEmail] = useState(profile?.email || user?.email || '');
  const [restockSubmitting, setRestockSubmitting] = useState(false);
  const [restockSavedKey, setRestockSavedKey] = useState('');
  const [restockError, setRestockError] = useState('');
  const [showOptionalRestock, setShowOptionalRestock] = useState(false);

  const [rating, setRating] = useState(5);
  const [sizePurchased, setSizePurchased] = useState<SizeOption>(selectedSize);
  const [comment, setComment] = useState('');
  const [reviewImageUrl, setReviewImageUrl] = useState('');
  const [uploadingReviewImg, setUploadingReviewImg] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [occasion, setOccasion] = useState(
    language === 'en' ? 'Campus, weekend coffee' : 'Đi học, cà phê cuối tuần',
  );
  const [stylistLoading, setStylistLoading] = useState(false);
  const [stylistError, setStylistError] = useState('');
  const [stylistData, setStylistData] = useState<{
    summary: string;
    outfits: Array<{ title: string; items: string; tip: string }>;
    colorPairing: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    markProductViewed(product.id);
    trackStorePixelEvent(shopInfo, 'ViewContent', {
      value: product.price,
      contentName: product.name,
    });
    trackGa4ViewItem(shopInfo, product);
    setSelectedColor(product.colors[0]?.name || 'Mặc định');
    const defaultSize = product.sizes[1] || product.sizes[0] || 'M';
    setSelectedSize(defaultSize);
    setSizePurchased(defaultSize);
    setQty(1);
    setShowOptionalRestock(false);
    setShowVideo(false);
    setVideoModalOpen(false);
    setStylistData(null);
    setStylistError('');
    setMobileSection('none');
    // Only reset selections when switching to a different product ID
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  useEffect(() => {
    if (!restockPhone && profile?.phone) setRestockPhone(profile.phone);
    if (!restockEmail && (profile?.email || user?.email)) {
      setRestockEmail(profile?.email || user?.email || '');
    }
  }, [profile?.phone, profile?.email, user?.email, restockPhone, restockEmail]);

  const activeColor = product.colors.find((c) => c.name === selectedColor) || product.colors[0];
  const colorSpecificGallery = productMedia?.colorGalleries?.[selectedColor] || [];
  const galleryList = useMemo(() => {
    const items = [
      ...(colorSpecificGallery.length > 0 ? colorSpecificGallery : [activeColor?.imageUrl || product.imageUrl]),
      ...(product.secondaryImageUrl ? [product.secondaryImageUrl] : []),
      ...(productMedia?.gallery || []),
    ].filter(Boolean);
    return Array.from(new Set(items)).slice(0, 6);
  }, [activeColor?.imageUrl, colorSpecificGallery, product.imageUrl, product.secondaryImageUrl, productMedia?.gallery]);
  const activeImageUrl = galleryList[selectedGalleryIdx] || activeColor?.imageUrl || product.imageUrl;

  // Keep previous image mounted underneath during 200ms swatch/gallery crossfade (zero white flash)
  useEffect(() => {
    const prev = lastImageRef.current;
    if (prev && prev !== activeImageUrl) {
      setPrevImageUrl(prev);
      const timer = window.setTimeout(() => {
        setPrevImageUrl('');
      }, 240);
      lastImageRef.current = activeImageUrl;
      return () => window.clearTimeout(timer);
    }
    lastImageRef.current = activeImageUrl;
    return undefined;
  }, [activeImageUrl]);

  useEffect(() => {
    setIsMobileZoomed(false);
    setIsZooming(false);
  }, [product.id, activeImageUrl]);

  useEffect(() => {
    setSelectedGalleryIdx(0);
  }, [selectedColor, product.id]);

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const updateZoomOrigin = (clientX: number, clientY: number) => {
    const frame = zoomFrameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  const handleGalleryMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || showVideo) return;
    if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }
    updateZoomOrigin(e.clientX, e.clientY);
    if (!isZooming) setIsZooming(true);
  };

  const handleGalleryTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isMobileZoomed || prefersReducedMotion || showVideo) return;
    const touch = e.touches[0];
    if (touch) updateZoomOrigin(touch.clientX, touch.clientY);
  };

  const handleGalleryClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (showVideo) return;
    const isFinePointer =
      typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (isFinePointer) {
      setLightboxOpen(true);
      return;
    }
    const now = Date.now();
    if (isMobileZoomed && now - lastTapRef.current < 320) {
      setIsMobileZoomed(false);
      setLightboxOpen(true);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    if (!prefersReducedMotion) {
      updateZoomOrigin(e.clientX, e.clientY);
      setIsMobileZoomed((prev) => !prev);
    } else {
      setLightboxOpen(true);
    }
  };

  const variantStock = getVariantStock(product, selectedColor, selectedSize);
  const altSuggestions = useMemo(
    () => suggestAlternativeSizes(product, selectedColor, selectedSize),
    [product, selectedColor, selectedSize],
  );
  const displaySelectedColor = formatColorLabel(selectedColor, language);
  const effectiveFreeShipThreshold =
    shopInfo.freeShipThreshold > 0 ? shopInfo.freeShipThreshold : FREESHIP_THRESHOLD_VND;
  const maxBuyQty = Math.max(1, Math.min(200, variantStock));
  const isWishlisted = wishlistIds.includes(product.id);
  const wholesaleTiers = getWholesaleTiers(shopInfo, language);
  const currentTier = computeComboDiscount(
    [{ price: product.price, quantity: qty }],
    {
      combo2DiscountPct: shopInfo.combo2DiscountPct,
      combo3DiscountPct: shopInfo.combo3DiscountPct,
      wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
      wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
      wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
    },
  );
  const orderOptimizer = computeProductOrderOptimizer({
    unitPrice: product.price,
    qty,
    maxQty: maxBuyQty,
    freeShipThreshold: effectiveFreeShipThreshold,
    shippingFee: shopInfo.shippingFee,
    combo2DiscountPct: shopInfo.combo2DiscountPct,
    combo3DiscountPct: shopInfo.combo3DiscountPct,
    wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
    wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
    wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
    lang: language,
  });
  const currentVariantKey = `${product.id}__${selectedColor}__${selectedSize}`;
  const isVariantRestockSaved =
    restockSavedKey === currentVariantKey || restockSubscribedKeys.includes(currentVariantKey);

  const crossSell = useMemo(
    () => products.filter((p) => p.id !== product.id).slice(0, 3),
    [products, product.id],
  );

  const productReviews = reviews.filter((r) => r.productId === product.id && r.visible);
  const summary = computeRatingSummary(productReviews);

  // Sync dynamic SEO meta tags, OpenGraph, canonical, and deduplicated Product + Offer JSON-LD
  useEffect(() => {
    const brandName = shopInfo.brandName || 'SỢI STORE';
    const pageUrl = resolveCanonicalUrl(
      typeof window !== 'undefined' ? `${window.location.pathname}` : '/',
    );
    const productUrl =
      typeof window !== 'undefined' && window.location?.href ? window.location.href : pageUrl;

    updateSeoHead({
      title: `${product.name} — ${brandName}`,
      description: localizedDescription.slice(0, 158),
      image: activeImageUrl || product.imageUrl,
      url: productUrl,
      canonicalUrl: pageUrl,
      type: 'product',
      siteName: brandName,
    });

    upsertJsonLdScript(
      JSONLD_PRODUCT_ID,
      buildProductJsonLd({
        product,
        description: localizedDescription,
        brandName,
        currency,
        exchangeRate,
        pageUrl: productUrl,
        ratingAvg: summary.avg,
        ratingCount: summary.count,
      }),
    );

    return () => {
      removeJsonLdScript(JSONLD_PRODUCT_ID);
      syncBaseSeoAndSchema({
        route: 'store',
        pathname: typeof window !== 'undefined' ? window.location.pathname : '/',
        language,
        brandName,
      });
    };
  }, [
    product,
    activeImageUrl,
    localizedDescription,
    shopInfo.brandName,
    currency,
    exchangeRate,
    summary.avg,
    summary.count,
    language,
  ]);

  const handleAddToCart = async (buyNow = false) => {
    if (variantStock <= 0) return;
    await addToCart(product, selectedSize, selectedColor, Math.min(qty, maxBuyQty), activeImageUrl);
    if (buyNow) onCheckoutNow();
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRestockError('');
    if (!restockPhone.trim() && !restockEmail.trim()) {
      setRestockError(
        isEn
          ? 'Please enter a phone number or email to receive restock alerts.'
          : 'Vui lòng nhập Số điện thoại hoặc Email để nhận thông báo.',
      );
      return;
    }
    setRestockSubmitting(true);
    try {
      await subscribeRestockAlert({
        productId: product.id,
        productName: product.name,
        color: selectedColor,
        size: selectedSize,
        customerPhone: restockPhone.trim(),
        customerEmail: restockEmail.trim(),
      });
      setRestockSavedKey(currentVariantKey);
    } catch (err) {
      setRestockError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not save back-in-stock alert.'
            : 'Không thể đăng ký nhắc có hàng.',
      );
    } finally {
      setRestockSubmitting(false);
    }
  };

  const handleUploadReviewImage = async (file: File | undefined) => {
    if (!file) return;
    setReviewError('');
    setUploadingReviewImg(true);
    try {
      const dataUrl = await prepareImageDataUrlForUpload(file, { maxDim: 1200, quality: 0.85 });
      const uploaded = await uploadImageDataUrl(dataUrl);
      setReviewImageUrl(uploaded.url);
    } catch (err) {
      setReviewError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to upload review photo.'
            : 'Lỗi tải ảnh đánh giá.',
      );
    } finally {
      setUploadingReviewImg(false);
    }
  };

  const handleAskStylist = async (e: React.FormEvent) => {
    e.preventDefault();
    setStylistError('');
    setStylistLoading(true);
    try {
      const resp = await fetch('/api/ai/stylist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: product.name,
          category: product.category,
          material: product.material,
          fit: product.fit,
          color: selectedColor,
          occasion,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(
          (data as { error?: string }).error ||
            (isEn ? 'Could not load styling suggestions yet.' : 'Chưa nhận được gợi ý phối đồ.'),
        );
      }
      setStylistData(data as { summary: string; outfits: Array<{ title: string; items: string; tip: string }>; colorPairing: string });
    } catch (err) {
      setStylistError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Unable to load styling suggestions right now.'
            : 'Không thể kết nối dịch vụ tư vấn phối đồ.',
      );
    } finally {
      setStylistLoading(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    if (!user) {
      setReviewError(
        isEn
          ? 'Please sign in with Google before posting a review.'
          : 'Vui lòng đăng nhập bằng Google trước khi gửi đánh giá.',
      );
      return;
    }
    if (comment.trim().length < 5) {
      setReviewError(
        isEn
          ? 'Review comment must be at least 5 characters.'
          : 'Nội dung nhận xét cần tối thiểu 5 ký tự.',
      );
      return;
    }
    setSubmittingReview(true);
    try {
      await submitReview({
        productId: product.id,
        rating,
        comment,
        sizePurchased,
        ...(reviewImageUrl ? { imageUrl: reviewImageUrl } : {}),
      });
      setComment('');
      setReviewImageUrl('');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not submit review.'
            : 'Không thể gửi đánh giá.';
      setReviewError(msg);
      notify(isEn ? 'Unable to save review right now.' : 'Không thể lưu đánh giá lúc này.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const displayRating = summary.count > 0 ? summary.avg : product.ratingAvg;
  const displayRatingCount = summary.count > 0 ? summary.count : product.ratingCount;

  const renderWholesaleBlock = (closeSheet?: () => void) => (
    <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3.5 dark:border-[#27272A] dark:bg-[#111113]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
          {isEn ? 'Wholesale Pricing & Custom Group Orders' : 'Bảng giá sỉ & Đặt đồng phục nhóm'}
        </span>
        <button
          type="button"
          onClick={() => {
            closeSheet?.();
            setUniformOpen(true);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          {isEn ? 'Upload logo for group print' : 'Tải logo đặt in đồng phục'}
        </button>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {wholesaleTiers.map((wt) => {
          const unitAfter = Math.round(product.price * (1 - wt.discountPct / 100));
          return (
            <div key={wt.minQty} className="rounded-lg border border-[#E4E4E0] bg-white px-2.5 py-2 text-center dark:border-[#27272A] dark:bg-[#18181B]">
              <p className="text-[11px] font-semibold text-[#5C5C58] dark:text-[#A1A1AA]">
                {isEn
                  ? `${wt.minQty}+ tees (-${wt.discountPct}%)`
                  : `${wt.minQty}+ áo (-${wt.discountPct}%)`}
              </p>
              <p className="mt-0.5 font-mono text-xs font-bold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                {formatPrice(unitAfter)}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderStylingGuideBlock = (idSuffix = '') => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
      <div className="flex items-center gap-2">
        <Compass className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
        <h2 className="font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
          {isEn ? 'Styling Suggestions' : 'Tư vấn phối đồ'}
        </h2>
      </div>
      <p className="mt-1 text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
        {isEn
          ? `Enter an occasion to get 3 outfit ideas paired with this tee in ${displaySelectedColor}.`
          : `Nhập dịp mặc để nhận 3 set đồ phù hợp với mẫu áo & màu ${displaySelectedColor}.`}
      </p>
      <form onSubmit={handleAskStylist} className="mt-3 flex gap-2">
        <label htmlFor={`stylist-occasion${idSuffix}`} className="sr-only">
          {isEn ? 'Occasion' : 'Dịp mặc'}
        </label>
        <input
          id={`stylist-occasion${idSuffix}`}
          value={occasion}
          onChange={(e) => setOccasion(e.target.value)}
          placeholder={isEn ? 'e.g. office morning, city walk...' : 'VD: đi làm sáng, dạo phố...'}
          className="h-10 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-400 dark:focus:bg-[#09090B]"
        />
        <button
          type="submit"
          disabled={stylistLoading}
          className="h-10 shrink-0 whitespace-nowrap rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
        >
          {stylistLoading
            ? isEn
              ? 'Styling...'
              : 'Đang phối...'
            : isEn
              ? 'Suggest'
              : 'Gợi ý'}
        </button>
      </form>
      {stylistError && (
        <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/30 dark:text-amber-300">
          {stylistError}
        </p>
      )}
      {stylistData && (
        <div className="mt-3 space-y-2.5 border-t border-[#E4E4E0] pt-3 text-xs dark:border-[#27272A]">
          <p className="text-[#3F3F3C] dark:text-[#D4D4D8]">{stylistData.summary}</p>
          {stylistData.outfits?.map((o, idx) => (
            <div key={idx} className="rounded-lg bg-[#F7F7F5] p-2.5 dark:bg-[#18181B]">
              <p className="font-semibold text-[#141413] dark:text-[#FAFAFA]">{idx + 1}. {o.title}</p>
              <p className="mt-0.5 text-[#3F3F3C] dark:text-[#D4D4D8]">{o.items}</p>
              <p className="mt-0.5 italic text-[#5C5C58] dark:text-[#A1A1AA]">{o.tip}</p>
            </div>
          ))}
          {stylistData.colorPairing && (
            <p className="text-[11px] font-medium text-[#1D4ED8] dark:text-blue-400">
              {isEn ? 'Color pairings:' : 'Tone màu hợp:'} {stylistData.colorPairing}
            </p>
          )}
        </div>
      )}
    </div>
  );

  const renderSizeAdvisorBlock = (defaultExpanded = false) => {
    const isExpanded = defaultExpanded || sizeAdvOpen;
    return (
      <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
        <button
          type="button"
          onClick={() => setSizeAdvOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left text-xs font-bold text-[#141413] dark:text-[#FAFAFA]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Ruler className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            {isEn ? 'Personalized Fit Consultation' : 'Tư vấn chọn size cá nhân hóa'}
          </span>
          {!defaultExpanded && (
            <span className="text-[#1D4ED8] dark:text-blue-400">
              {sizeAdvOpen ? (isEn ? 'Collapse' : 'Thu gọn') : isEn ? 'Open' : 'Mở'}
            </span>
          )}
        </button>
        {isExpanded && (
          <div className="mt-3 space-y-2.5 border-t border-[#E4E4E0] pt-3 text-xs dark:border-[#27272A]">
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[10px] text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Height (cm)' : 'Cao (cm)'}</span>
                <input
                  type="number"
                  min={130}
                  max={220}
                  value={sizeAdvHeight}
                  onChange={(e) => setSizeAdvHeight(Number(e.target.value))}
                  className="mt-0.5 h-9 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 font-mono text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Weight (kg)' : 'Nặng (kg)'}</span>
                <input
                  type="number"
                  min={30}
                  max={150}
                  value={sizeAdvWeight}
                  onChange={(e) => setSizeAdvWeight(Number(e.target.value))}
                  className="mt-0.5 h-9 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 font-mono text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Fit style' : 'Kiểu mặc'}</span>
                <select
                  value={sizeAdvPref}
                  onChange={(e) => setSizeAdvPref(e.target.value)}
                  className="mt-0.5 h-9 w-full rounded-lg border border-[#E4E4E0] bg-white px-2 text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  <option value="ôm gọn">{isEn ? 'Fitted' : 'Ôm gọn'}</option>
                  <option value="vừa vặn">{isEn ? 'Regular' : 'Vừa vặn'}</option>
                  <option value="rộng thoải mái">{isEn ? 'Boxy / Relaxed' : 'Rộng Boxy'}</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              disabled={sizeAdvLoading}
              onClick={async () => {
                setSizeAdvLoading(true);
                try {
                  const resp = await fetch('/api/ai/size-advisor', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      heightCm: sizeAdvHeight,
                      weightKg: sizeAdvWeight,
                      preference: sizeAdvPref,
                      fit: product.fit,
                      availableSizes: product.sizes,
                    }),
                  });
                  const data = (await resp.json().catch(() => ({}))) as {
                    recommendedSize?: string;
                    reason?: string;
                    fitNote?: string;
                    error?: string;
                  };
                  if (!resp.ok || !data.recommendedSize) {
                    throw new Error(
                      data.error ||
                        (isEn ? 'Could not calculate fit recommendation.' : 'Chưa gợi ý được size lúc này.'),
                    );
                  }
                  setSizeAdvResult({
                    recommendedSize: data.recommendedSize,
                    reason: data.reason || '',
                    fitNote: data.fitNote || '',
                  });
                  const match = product.sizes.find((s) => s === data.recommendedSize);
                  if (match) setSelectedSize(match);
                } catch (err) {
                  notify(
                    err instanceof Error
                      ? err.message
                      : isEn
                        ? 'Unable to load fit recommendation.'
                        : 'Lỗi tư vấn chọn size.',
                    'error',
                  );
                } finally {
                  setSizeAdvLoading(false);
                }
              }}
              className="h-9 w-full rounded-lg bg-[#141413] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
            >
              {sizeAdvLoading
                ? isEn
                  ? 'Analyzing...'
                  : 'Đang phân tích...'
                : isEn
                  ? 'Get Best Fit'
                  : 'Gợi ý size tốt nhất'}
            </button>
            {sizeAdvResult && (
              <div className="rounded-lg bg-[#FAF8F4] p-2.5 text-[#141413] dark:border dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
                <p className="font-bold text-[#1D4ED8] dark:text-blue-400">
                  {isEn ? `Recommended: Size ${sizeAdvResult.recommendedSize}` : `Khuyên chọn: Size ${sizeAdvResult.recommendedSize}`}
                </p>
                <p className="mt-0.5 text-[#3F3F3C] dark:text-[#D4D4D8]">{sizeAdvResult.reason}</p>
                <p className="mt-0.5 text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">{sizeAdvResult.fitNote}</p>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderReviewFormBlock = (idSuffix = '') => (
    <form onSubmit={handleSubmitReview} className="rounded-xl border border-[#E4E4E0] bg-white p-4 sm:p-5 dark:border-[#27272A] dark:bg-[#111113]">
      <h3 className="text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
        {isEn ? 'Write a Review' : 'Viết đánh giá của bạn'}
      </h3>
      {!user ? (
        <div className="mt-3">
          <p className="text-xs leading-relaxed text-[#5C5C58] dark:text-[#A1A1AA]">
            {isEn
              ? 'Sign in with Google to share your feedback on fabric weight and fit.'
              : 'Đăng nhập bằng Google để chia sẻ cảm nhận thực tế về chất vải và phom áo.'}
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-3 h-10 w-full rounded-lg border border-[#141413] text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white dark:border-[#FAFAFA] dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
          >
            {isEn ? 'Sign in with Google to Review' : 'Đăng nhập Google để đánh giá'}
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div>
            <span className="block text-xs text-[#5C5C58] dark:text-[#A1A1AA]">{isEn ? 'Rating' : 'Số sao'}</span>
            <div className="mt-1.5 flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  aria-label={isEn ? `Select ${n} stars` : `Chọn ${n} sao`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-[#F7F7F5] dark:hover:bg-[#18181B]"
                >
                  <Star
                    className={`h-5 w-5 ${n <= rating ? 'fill-amber-500 text-amber-500' : 'text-[#D4D4CF] dark:text-zinc-700'}`}
                  />
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor={`review-size${idSuffix}`} className="block text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
              {isEn ? 'Size purchased' : 'Size đã mua'}
            </label>
            <select
              id={`review-size${idSuffix}`}
              value={sizePurchased}
              onChange={(e) => setSizePurchased(e.target.value as SizeOption)}
              className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
            >
              {product.sizes.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`review-comment${idSuffix}`} className="block text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
              {isEn ? 'Your review (+20 bonus points)' : 'Nhận xét (+20 điểm thưởng)'}
            </label>
            <textarea
              id={`review-comment${idSuffix}`}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={
                isEn
                  ? 'Share thoughts on fabric weight, shrinkage, and your height/weight fit...'
                  : 'Chia sẻ độ dày vải, độ co rút, chiều cao/cân nặng mặc vừa...'
              }
              className="mt-1 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-400 dark:focus:bg-[#09090B]"
            />
          </div>
          <div>
            <span className="block text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
              {isEn ? 'Customer photo (optional)' : 'Ảnh thực tế (không bắt buộc)'}
            </span>
            <div className="mt-1.5 flex items-center gap-2.5">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-medium text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500">
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {uploadingReviewImg
                    ? isEn
                      ? 'Uploading...'
                      : 'Đang tải...'
                    : isEn
                      ? 'Add Photo'
                      : 'Thêm ảnh'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={uploadingReviewImg}
                  onChange={(e) => {
                    void handleUploadReviewImage(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {reviewImageUrl && (
                <div className="relative h-10 w-10 overflow-hidden rounded-md border border-[#E4E4E0] dark:border-[#27272A]">
                  <img
                    src={reviewImageUrl}
                    alt={isEn ? 'Review photo' : 'Ảnh đánh giá'}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setReviewImageUrl('')}
                    aria-label={isEn ? 'Remove review photo' : 'Gỡ ảnh đánh giá'}
                    className="absolute right-0 top-0 inline-flex h-4 w-4 items-center justify-center bg-black/70 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
          {reviewError && <p className="text-xs text-red-600 dark:text-rose-400">{reviewError}</p>}
          <button
            type="submit"
            disabled={submittingReview || uploadingReviewImg}
            className="h-10 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
          >
            {submittingReview
              ? isEn
                ? 'Submitting...'
                : 'Đang gửi...'
              : isEn
                ? 'Submit Review (+20 pts)'
                : 'Gửi đánh giá (+20 điểm)'}
          </button>
        </div>
      )}
    </form>
  );

  const renderReviewsSummaryStats = () => (
    <>
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-3xl font-bold text-[#141413] tabular-nums dark:text-[#FAFAFA] sm:text-4xl">
          {displayRating}
        </span>
        <span className="text-sm text-[#5C5C58] dark:text-[#A1A1AA]">
          {isEn
            ? `/ 5.0 · ${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`
            : `/ 5.0 · ${summary.count} nhận xét`}
        </span>
      </div>
      <div className="mt-4 space-y-2">
        {[5, 4, 3, 2, 1].map((star) => {
          const count = summary.distribution[star] || 0;
          const pct = summary.count > 0 ? Math.round((count / summary.count) * 100) : 0;
          return (
            <div key={star} className="flex items-center gap-3 text-xs text-[#5C5C58] tabular-nums dark:text-[#A1A1AA]">
              <span className="w-12">{isEn ? `${star} ★` : `${star} sao`}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E4E4E0] dark:bg-zinc-800">
                <div className="h-full bg-[#141413] dark:bg-[#FAFAFA]" style={{ width: `${pct}%` }} />
              </div>
              <span className="w-7 text-right">{count}</span>
            </div>
          );
        })}
      </div>
    </>
  );

  const renderReviewsListBlock = () => (
    <div className="space-y-4">
      {productReviews.length > 0 && (() => {
        const quickSum = computeReviewQuickSummary(productReviews);
        const filteredReviews = productReviews.filter((r) => {
          if (reviewFilterPhoto && !r.imageUrl) return false;
          if (reviewFilterSize && r.sizePurchased !== reviewFilterSize) return false;
          return true;
        });
        return (
          <>
            <div className="rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-4 dark:border-[#27272A] dark:bg-[#111113]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => { setReviewFilterPhoto(false); setReviewFilterSize(''); }}
                    className={`h-7 rounded-full border px-2.5 font-medium ${!reviewFilterPhoto && !reviewFilterSize ? 'border-[#141413] bg-[#141413] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]' : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]'}`}
                  >
                    {isEn ? `All (${productReviews.length})` : `Tất cả (${productReviews.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewFilterPhoto((v) => !v)}
                    className={`h-7 rounded-full border px-2.5 font-medium ${reviewFilterPhoto ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-400' : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]'}`}
                  >
                    {isEn ? `With Photos (${quickSum.hasPhotoCount})` : `Có ảnh thật (${quickSum.hasPhotoCount})`}
                  </button>
                  {Object.entries(quickSum.bySize).map(([sz, cnt]) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setReviewFilterSize((prev) => (prev === sz ? '' : sz))}
                      className={`h-7 rounded-full border px-2.5 font-mono text-[11px] font-medium ${reviewFilterSize === sz ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-400' : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]'}`}
                    >
                      Size {sz} ({cnt})
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={reviewSummaryLoading}
                  onClick={async () => {
                    setReviewSummaryLoading(true);
                    try {
                      const resp = await fetch('/api/ai/review-summary', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ productName: product.name, reviews: productReviews }),
                      });
                      const data = (await resp.json().catch(() => ({}))) as {
                        headline?: string;
                        pros?: string[];
                        watchouts?: string[];
                        sizeAdvice?: string;
                        error?: string;
                      };
                      if (!resp.ok || !data.headline) {
                        throw new Error(
                          data.error ||
                            (isEn ? 'Unable to summarize reviews.' : 'Chưa tóm tắt được đánh giá.'),
                        );
                      }
                      setReviewSummaryAi({
                        headline: data.headline,
                        pros: data.pros || [],
                        watchouts: data.watchouts || [],
                        sizeAdvice: data.sizeAdvice || '',
                      });
                    } catch (err) {
                      notify(
                        err instanceof Error
                          ? err.message
                          : isEn
                            ? 'Could not load review summary.'
                            : 'Lỗi tóm tắt đánh giá.',
                        'error',
                      );
                    } finally {
                      setReviewSummaryLoading(false);
                    }
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  <Compass className="h-3 w-3" />
                  {reviewSummaryLoading
                    ? isEn
                      ? 'Summarizing...'
                      : 'Đang tóm tắt...'
                    : isEn
                      ? 'Review Highlights'
                      : 'Tóm tắt đánh giá'}
                </button>
              </div>
              {reviewSummaryAi && (
                <div className="mt-3 space-y-1.5 border-t border-[#E3DDD2] pt-3 text-xs text-[#141413] dark:border-[#27272A] dark:text-[#FAFAFA]">
                  <p className="font-semibold">{reviewSummaryAi.headline}</p>
                  {reviewSummaryAi.pros.length > 0 && (
                    <p className="text-emerald-700 dark:text-emerald-400">
                      {isEn ? 'Highlights:' : 'Ưu điểm:'} {reviewSummaryAi.pros.join(' · ')}
                    </p>
                  )}
                  {reviewSummaryAi.watchouts.length > 0 && (
                    <p className="text-amber-800 dark:text-amber-300">
                      • {isEn ? 'Notes:' : 'Lưu ý:'} {reviewSummaryAi.watchouts.join(' · ')}
                    </p>
                  )}
                  <p className="font-medium text-[#1D4ED8] dark:text-blue-400">
                    {isEn ? 'Fit note:' : 'Gợi ý size:'} {reviewSummaryAi.sizeAdvice}
                  </p>
                </div>
              )}
            </div>

            <div className="divide-y divide-[#E4E4E0] rounded-xl border border-[#E4E4E0] bg-white px-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113] sm:px-6">
              {filteredReviews.map((rev) => {
                const helpful = reviewMeta.helpfulByReview[rev.id] || 0;
                const reply = reviewMeta.repliesByReview[rev.id];
                return (
                  <article key={rev.id} className="py-4 sm:py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#141413] dark:text-[#FAFAFA]">{rev.userName}</span>
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                          {isEn ? 'Verified Buyer' : 'Đã mua hàng'}
                        </span>
                        <span className="text-xs text-[#5C5C58] dark:text-[#A1A1AA]">· Size {rev.sizePurchased}</span>
                      </div>
                      <div
                        className="flex items-center gap-0.5"
                        aria-label={isEn ? `${rev.rating} out of 5 stars` : `${rev.rating} trên 5 sao`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${n <= rev.rating ? 'fill-amber-500 text-amber-500' : 'text-[#E4E4E0] dark:text-zinc-700'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#3F3F3C] dark:text-[#D4D4D8]">{rev.comment}</p>
                    {rev.imageUrl && (
                      <div className="mt-3 h-24 w-24 overflow-hidden rounded-lg border border-[#E4E4E0] bg-[#ECECE8] dark:border-[#27272A] dark:bg-[#18181B]">
                        <img
                          src={rev.imageUrl}
                          alt={isEn ? `Photo from ${rev.userName}` : `Ảnh thực tế từ ${rev.userName}`}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            const wrapper = e.currentTarget.parentElement;
                            if (wrapper) wrapper.style.display = 'none';
                          }}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="mt-2.5 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const resp = await fetch(`/api/features/reviews/${encodeURIComponent(rev.id)}/helpful`, { method: 'POST' });
                            if (resp.ok) onRefreshExtensions?.();
                          } catch {
                            // ignore network error
                          }
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C5C58] hover:text-[#1D4ED8] dark:text-[#A1A1AA] dark:hover:text-blue-400"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        {isEn ? 'Helpful' : 'Hữu ích'} {helpful > 0 ? `(${helpful})` : ''}
                      </button>
                    </div>
                    {(rev.shopReply || reply) && (
                      <div className="mt-3 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 py-2 text-xs dark:border-[#27272A] dark:bg-[#18181B]">
                        <p className="font-semibold text-[#1D4ED8] dark:text-blue-400">
                          {isEn
                            ? `Reply from ${reply?.repliedBy || shopInfo.brandName || 'SỢI STORE'}:`
                            : `Phản hồi từ ${reply?.repliedBy || shopInfo.brandName || 'SỢI STORE'}:`}
                        </p>
                        <p className="mt-0.5 text-[#3F3F3C] dark:text-[#D4D4D8]">{rev.shopReply || reply?.text}</p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        );
      })()}
      {productReviews.length === 0 && (
        <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 text-center text-sm text-[#5C5C58] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA]">
          {isEn
            ? 'No reviews yet for this item. Be the first to share your thoughts.'
            : 'Chưa có đánh giá nào cho sản phẩm này. Hãy là người đầu tiên chia sẻ cảm nhận.'}
        </div>
      )}
    </div>
  );

  const renderQaBlock = () => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 dark:border-[#27272A] dark:bg-[#111113] sm:p-5">
      <h3 className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#141413] dark:text-[#FAFAFA]">
        <HelpCircle className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
        {isEn ? `Product Q&A (${questions.length})` : `Hỏi đáp về sản phẩm (${questions.length})`}
      </h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (qaInput.trim().length < 5) {
            notify(
              isEn
                ? 'Please enter a question with at least 5 characters.'
                : 'Vui lòng nhập câu hỏi ít nhất 5 ký tự.',
              'error',
            );
            return;
          }
          setQaSending(true);
          try {
            const resp = await fetch('/api/features/questions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                productId: product.id,
                productName: product.name,
                authorName: profile?.displayName || user?.displayName || (isEn ? 'Customer' : 'Khách hàng'),
                question: qaInput.trim(),
              }),
            });
            if (!resp.ok) throw new Error(isEn ? 'Could not submit question.' : 'Không thể gửi câu hỏi.');
            setQaInput('');
            onRefreshExtensions?.();
            notify(
              isEn
                ? 'Question submitted. Our team will reply soon.'
                : 'Đã gửi câu hỏi. Shop sẽ phản hồi sớm nhất.',
              'success',
            );
          } catch (err) {
            notify(
              err instanceof Error
                ? err.message
                : isEn
                  ? 'Failed to send question.'
                  : 'Lỗi gửi câu hỏi.',
              'error',
            );
          } finally {
            setQaSending(false);
          }
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={qaInput}
          onChange={(e) => setQaInput(e.target.value)}
          placeholder={
            isEn
              ? 'Ask about fabric weight, shrinkage, or sizing...'
              : 'Hỏi về độ dày vải, độ co rút, chọn size...'
          }
          className="h-10 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-400 dark:focus:bg-[#09090B]"
        />
        <button
          type="submit"
          disabled={qaSending}
          className="h-10 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
        >
          {isEn ? 'Ask' : 'Gửi'}
        </button>
      </form>
      {questions.length > 0 && (
        <div className="mt-4 divide-y divide-[#E4E4E0] text-xs dark:divide-[#27272A]">
          {questions.map((q) => (
            <div key={q.id} className="py-3">
              <p className="font-semibold text-[#141413] dark:text-[#FAFAFA]">
                {isEn ? 'Q' : 'Hỏi'} ({q.authorName}): <span className="font-normal dark:text-[#D4D4D8]">{q.question}</span>
              </p>
              {q.answer ? (
                <p className="mt-1 text-[#1D4ED8] dark:text-blue-400">
                  <strong>{q.answeredBy}:</strong> {q.answer}
                </p>
              ) : (
                <p className="mt-1 italic text-[#5C5C58] dark:text-[#A1A1AA]">
                  {isEn ? 'Awaiting store reply...' : 'Đang chờ shop phản hồi...'}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const renderCrossSellGrid = (compact = false) =>
    crossSell.length > 0 ? (
      <div className={compact ? 'grid grid-cols-2 gap-3' : 'mt-6 grid grid-cols-1 gap-5 sm:grid-cols-3'}>
        {crossSell.map((item, idx) => (
          <article
            key={item.id}
            style={
              compact
                ? undefined
                : ({ '--soi-stagger-index': clampStaggerIndex(idx, 6) } as React.CSSProperties)
            }
            className={`${compact ? '' : 'soi-stagger-item '}group flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100`}
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECE8] dark:bg-zinc-800">
              <button
                type="button"
                aria-label={isEn ? `View ${item.name}` : `Xem ${item.name}`}
                onClick={() => {
                  setMobileSection('none');
                  if (onSelectProduct) {
                    onSelectProduct(item.id);
                    window.scrollTo({ top: 0, behavior: 'instant' });
                  }
                }}
                className="absolute inset-0 block h-full w-full"
              >
                <ProductImage
                  src={item.imageUrl}
                  secondarySrc={item.secondaryImageUrl}
                  alt={item.name}
                  className="h-full w-full"
                />
              </button>
            </div>
            <div className={`flex flex-1 flex-col ${compact ? 'p-3' : 'p-4'}`}>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 sm:text-xs">
                {formatCategoryLabel(item.category, language)} · {item.fit}
              </p>
              <p className="mt-1 truncate font-display text-xs font-semibold text-zinc-900 dark:text-zinc-100 sm:text-sm">{item.name}</p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-2.5 sm:pt-3">
                <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums sm:text-sm">
                  {formatPrice(item.price)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    addToCart(
                      item,
                      item.sizes[1] || item.sizes[0] || 'M',
                      item.colors[0]?.name || 'Mặc định',
                      1,
                    )
                  }
                  className={`inline-flex items-center whitespace-nowrap rounded-lg border border-zinc-900 font-semibold text-zinc-900 transition-colors hover:bg-zinc-900 hover:text-white dark:border-zinc-200 dark:text-zinc-100 dark:hover:bg-zinc-100 dark:hover:text-zinc-950 ${
                    compact ? 'h-8 px-2 text-[11px]' : 'h-9 px-3 text-xs'
                  }`}
                >
                  {compact ? (isEn ? '+ Bag' : '+ Giỏ') : isEn ? 'Add Pair' : 'Mua kèm'}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    ) : null;

  return (
    <div className="soi-pdp-enter mx-auto max-w-[1680px] px-4 py-6 pb-28 sm:px-6 md:py-10 md:pb-16 lg:px-10 xl:px-12 2xl:px-16">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#5C5C58] hover:text-[#141413] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {isEn ? 'Back to Collection' : 'Quay lại bộ sưu tập'}
      </button>

      {/* Contiguous Purchase Module */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:sticky lg:top-24 lg:col-span-7">
          <div
            ref={zoomFrameRef}
            onMouseMove={handleGalleryMouseMove}
            onMouseLeave={() => setIsZooming(false)}
            onTouchMove={handleGalleryTouchMove}
            className="soi-pdp-hero-glide group relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#E3DDD2] bg-[#F3EFE7] dark:border-[#27272A] dark:bg-[#18181B]"
          >
            {showVideo && productMedia?.videoUrl ? (
              <video
                src={productMedia.videoUrl}
                controls
                autoPlay
                muted
                loop
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <button
                type="button"
                onClick={handleGalleryClick}
                aria-label={isEn ? `Zoom image of ${product.name}` : `Phóng to ảnh ${product.name}`}
                className={`absolute inset-0 block h-full w-full overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8] ${
                  isZooming || isMobileZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
                }`}
              >
                <div
                  className="relative h-full w-full will-change-transform"
                  style={{
                    transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                    transform:
                      !prefersReducedMotion && (isZooming || isMobileZoomed)
                        ? `scale3d(${isMobileZoomed ? 1.85 : 1.95}, ${isMobileZoomed ? 1.85 : 1.95}, 1)`
                        : 'scale3d(1, 1, 1)',
                    transition: isZooming
                      ? 'transform 120ms cubic-bezier(0.22, 1, 0.36, 1)'
                      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  {prevImageUrl && prevImageUrl !== activeImageUrl && (
                    <div className="pointer-events-none absolute inset-0">
                      <ProductImage
                        src={prevImageUrl}
                        alt=""
                        priority
                        className="h-full w-full"
                      />
                    </div>
                  )}
                  <div
                    key={activeImageUrl}
                    className={prevImageUrl ? 'soi-swatch-fade-in absolute inset-0 h-full w-full' : 'h-full w-full'}
                  >
                    <ProductImage
                      src={activeImageUrl}
                      secondarySrc={
                        !isZooming &&
                        !isMobileZoomed &&
                        selectedGalleryIdx === 0 &&
                        !activeColor?.imageUrl
                          ? product.secondaryImageUrl
                          : undefined
                      }
                      alt={`${product.name} - ${displaySelectedColor}`}
                      priority
                      className="h-full w-full"
                    />
                  </div>
                </div>
              </button>
            )}
            <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
              {videoEmbed ? (
                <button
                  type="button"
                  onClick={() => setVideoModalOpen(true)}
                  className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-[#141413]/90 px-3 text-[11px] font-semibold text-white shadow-sm backdrop-blur-xs transition-colors hover:bg-[#1D4ED8]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  {isEn ? 'Watch Fit Video' : 'Xem Video mặc thật'}
                </button>
              ) : (
                <span />
              )}
              {!showVideo && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileZoomed(false);
                    setLightboxOpen(true);
                  }}
                  aria-label={isEn ? 'Open fullscreen image' : 'Mở ảnh toàn màn hình'}
                  className="pointer-events-auto inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E0] bg-white/95 px-2.5 text-[11px] font-semibold text-[#141413] opacity-90 shadow-xs backdrop-blur-xs transition-opacity hover:opacity-100 dark:border-[#27272A] dark:bg-[#111113]/95 dark:text-[#FAFAFA]"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  {isMobileZoomed
                    ? isEn
                      ? 'Tap to reset'
                      : 'Chạm thu gọn'
                    : isEn
                      ? 'Zoom'
                      : 'Phóng to'}
                </button>
              )}
            </div>
          </div>

          {product.modelInfo?.trim() && (
            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 py-2 text-xs text-[#3F3F3C] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#D4D4D8]">
              <Ruler className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <span className="font-medium leading-snug">{product.modelInfo.trim()}</span>
            </div>
          )}

          {(galleryList.length > 1 || videoEmbed) && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {galleryList.map((url, idx) => (
                <button
                  key={`${url}-${idx}`}
                  type="button"
                  onClick={() => {
                    setShowVideo(false);
                    setSelectedGalleryIdx(idx);
                  }}
                  aria-label={isEn ? `View photo ${idx + 1}` : `Xem ảnh ${idx + 1}`}
                  className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-[#F3EFE7] dark:bg-[#18181B] ${
                    !showVideo && selectedGalleryIdx === idx ? 'border-[#1D4ED8] dark:border-blue-400' : 'border-[#E4E4E0] dark:border-[#27272A]'
                  }`}
                >
                  <ProductImage
                    src={url}
                    alt={isEn ? `${product.name} view ${idx + 1}` : `${product.name} góc ${idx + 1}`}
                    className="absolute inset-0 h-full w-full"
                  />
                </button>
              ))}
              {videoEmbed && (
                <button
                  type="button"
                  onClick={() => setVideoModalOpen(true)}
                  aria-label={isEn ? 'Watch 9:16 fit video' : 'Xem Video mặc thật 9:16'}
                  className="inline-flex h-16 w-20 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-[#141413] bg-[#141413] px-1 text-[10px] font-semibold text-white transition-colors hover:border-[#1D4ED8] hover:bg-[#1D4ED8] dark:border-[#27272A] dark:bg-[#18181B]"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Video 9:16</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
                {formatCategoryLabel(product.category, language)} · {product.sku} · {product.fit}
              </p>
              <a
                href={`/care/${encodeURIComponent(product.sku)}`}
                onClick={(e) => {
                  e.preventDefault();
                  window.history.pushState({}, '', `/care/${encodeURIComponent(product.sku)}`);
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }}
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
              >
                <Compass className="h-3 w-3" aria-hidden="true" />
                {t('product.careAndExchange')} ({product.sku})
              </a>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const refParam = profile?.referralCode ? `?ref=${encodeURIComponent(profile.referralCode)}` : '';
                  const shareUrl = `${window.location.origin}${window.location.pathname}${refParam}`;
                  navigator.clipboard?.writeText(shareUrl).catch(() => {});
                  notify(
                    profile?.referralCode
                      ? isEn
                        ? `Copied referral link (${profile.referralCode}).`
                        : `Đã sao chép link giới thiệu (${profile.referralCode}).`
                      : isEn
                        ? 'Copied product link.'
                        : 'Đã sao chép đường dẫn sản phẩm.',
                    'success',
                  );
                }}
                aria-label={isEn ? 'Share product' : 'Chia sẻ sản phẩm'}
                title={isEn ? 'Copy share / referral link' : 'Sao chép link chia sẻ / giới thiệu'}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4E4E0] bg-white text-[#5C5C58] hover:border-[#141413] hover:text-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:border-zinc-500 dark:hover:text-[#FAFAFA]"
              >
                <Share2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                aria-label={
                  isWishlisted
                    ? isEn
                      ? 'Remove from wishlist'
                      : 'Bỏ khỏi yêu thích'
                    : isEn
                      ? 'Save to wishlist'
                      : 'Lưu vào yêu thích'
                }
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  isWishlisted
                    ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-400'
                    : 'border-[#E4E4E0] bg-white text-[#5C5C58] hover:border-[#141413] hover:text-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:border-zinc-500 dark:hover:text-[#FAFAFA]'
                }`}
              >
                <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
              </button>
            </div>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#141413] dark:text-[#FAFAFA] sm:text-3xl">
            {product.name}
          </h1>

          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono text-2xl font-semibold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
              {formatPrice(product.price)}
            </span>
            {Number(product.compareAtPrice) > product.price && (
              <span className="font-mono text-sm text-[#5C5C58] line-through tabular-nums dark:text-[#71717A]">
                {formatPrice(product.compareAtPrice!)}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#5C5C58] tabular-nums dark:text-[#A1A1AA]">
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
            <span className="font-semibold text-[#141413] dark:text-[#FAFAFA]">{displayRating}</span>
            <span>·</span>
            <span>
              {isEn
                ? `${displayRatingCount} ${displayRatingCount === 1 ? 'review' : 'reviews'}`
                : `${displayRatingCount} đánh giá`}
            </span>
            <span>·</span>
            <span className={variantStock === 0 ? 'font-semibold text-red-600 dark:text-rose-400' : variantStock <= 10 ? 'font-semibold text-amber-700 dark:text-amber-400' : ''}>
              {variantStock > 0
                ? isEn
                  ? `${variantStock} in stock (${displaySelectedColor} / ${selectedSize})`
                  : `Còn ${variantStock} áo (${displaySelectedColor} / ${selectedSize})`
                : t('product.outOfStock')}
            </span>
          </div>

          <p className="mt-5 text-[15px] leading-relaxed text-[#5C5C58] dark:text-[#A1A1AA]" data-testid="pdp-description">
            {localizedDescription}
          </p>

          <div className="mt-6 space-y-5 border-t border-[#E4E4E0] pt-6 dark:border-[#27272A]">
            {/* Colors */}
            <div>
              <span className="text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                {isEn ? 'Color:' : 'Màu sắc:'}{' '}
                <span className="font-normal text-[#5C5C58] dark:text-[#A1A1AA]">{displaySelectedColor}</span>
              </span>
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                {product.colors.map((c) => {
                  const active = c.name === selectedColor;
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => setSelectedColor(c.name)}
                      className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#141413] bg-[#141413] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                          : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-400'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-black/15 dark:border-white/25"
                        style={{ backgroundColor: c.hex }}
                        aria-hidden="true"
                      />
                      <span>{formatColorLabel(c.name, language)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sizes */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">{t('product.selectSize')}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTryOnOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#1D4ED8]/30 bg-[#1D4ED8]/5 px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8]/10 dark:border-blue-400/40 dark:bg-blue-950/30 dark:text-blue-400 dark:hover:bg-blue-950/50"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEn ? 'Virtual Try-On' : 'Thử áo lên dáng'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSizeGuideOpen(true)}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                  >
                    <Ruler className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    {t('product.sizeGuide')}
                  </button>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {product.sizes.map((s) => {
                  const active = s === selectedSize;
                  const sStock = getVariantStock(product, selectedColor, s);
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSelectedSize(s)}
                      className={`inline-flex h-11 min-w-[52px] items-center justify-center rounded-lg border font-mono text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                          : sStock === 0
                            ? 'cursor-not-allowed border-[#D1D5DB] bg-[#F3F4F6] text-[#6B7280] line-through dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-500'
                            : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-400'
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3">
                <SizeRecommenderCard
                  availableSizes={product.sizes}
                  selectedSize={selectedSize}
                  heightCm={sizeFinderHeight}
                  weightKg={sizeFinderWeight}
                  fitStyle={sizeFinderFit}
                  onHeightChange={setSizeFinderHeight}
                  onWeightChange={setSizeFinderWeight}
                  onFitStyleChange={setSizeFinderFit}
                  onSelectSize={(nextSize) => {
                    setSelectedSize(nextSize);
                    notify(
                      isEn ? `Selected Size ${nextSize}.` : `Đã chọn nhanh Size ${nextSize}.`,
                      'info',
                    );
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F7F5] px-3 py-2 text-[11px] text-[#5C5C58] dark:border dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA]">
                <span>
                  {isEn ? (
                    <>
                      Est. Delivery HCMC:{' '}
                      <strong className="text-[#141413] dark:text-[#FAFAFA]">
                        {estimateDeliveryWindow('TP. Hồ Chí Minh', 'en').daysLabel}
                      </strong>{' '}
                      · Nationwide:{' '}
                      <strong className="text-[#141413] dark:text-[#FAFAFA]">
                        {estimateDeliveryWindow('Hà Nội', 'en').daysLabel}
                      </strong>
                    </>
                  ) : (
                    <>
                      Giao dự kiến TP.HCM:{' '}
                      <strong className="text-[#141413] dark:text-[#FAFAFA]">
                        {estimateDeliveryWindow('TP. Hồ Chí Minh', 'vi').daysLabel}
                      </strong>{' '}
                      · Toàn quốc:{' '}
                      <strong className="text-[#141413] dark:text-[#FAFAFA]">
                        {estimateDeliveryWindow('Hà Nội', 'vi').daysLabel}
                      </strong>
                    </>
                  )}
                </span>
                {(() => {
                  const selStock = getVariantStock(product, selectedColor, selectedSize);
                  return selStock > 0 && selStock <= 5 ? (
                    <span className="font-semibold text-rose-600 dark:text-rose-400">
                      {isEn
                        ? `Only ${selStock} left in size ${selectedSize}`
                        : `Chỉ còn ${selStock} chiếc size ${selectedSize}`}
                    </span>
                  ) : (
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      {t('product.warrantyBadge', { days: shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7 })}
                    </span>
                  );
                })()}
              </div>
              {variantStock <= 2 &&
                (altSuggestions.sameColorSizes.length > 0 ||
                  altSuggestions.otherColorsWithSelectedSize.length > 0) && (
                  <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-500/35 dark:bg-amber-950/30">
                    <p className="font-bold text-amber-900 dark:text-amber-300">
                      {variantStock === 0
                        ? isEn
                          ? `${displaySelectedColor} · Size ${selectedSize} is out of stock — Ready-to-ship alternatives:`
                          : `Màu ${displaySelectedColor} · Size ${selectedSize} tạm hết — Chọn nhanh phiên bản còn hàng:`
                        : isEn
                          ? `Only ${variantStock} left — Other sizes/colors in stock:`
                          : `Chỉ còn ${variantStock} áo — Các size/màu khác còn sẵn nhiều:`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {altSuggestions.sameColorSizes.map((item) => (
                        <button
                          key={`alt-sz-${item.size}`}
                          type="button"
                          onClick={() => setSelectedSize(item.size)}
                          className="inline-flex h-7 items-center rounded-md border border-amber-300 bg-white px-2.5 font-mono text-[11px] font-bold text-[#141413] hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:border-amber-500/40 dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-blue-400 dark:hover:text-blue-400"
                        >
                          {isEn
                            ? `Size ${item.size} (${item.stock} left)`
                            : `Size ${item.size} (còn ${item.stock})`}
                        </button>
                      ))}
                      {altSuggestions.otherColorsWithSelectedSize.map((item) => (
                        <button
                          key={`alt-col-${item.color}`}
                          type="button"
                          onClick={() => setSelectedColor(item.color)}
                          className="inline-flex h-7 items-center rounded-md border border-blue-200 bg-white px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-[#EFF6FF] dark:border-blue-500/40 dark:bg-[#18181B] dark:text-blue-400 dark:hover:bg-blue-950/40"
                        >
                          {isEn
                            ? `${formatColorLabel(item.color, language)} · ${selectedSize} (${item.stock} left)`
                            : `Màu ${formatColorLabel(item.color, language)} · ${selectedSize} (còn ${item.stock})`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* Quantity + Wholesale */}
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">
                  {isEn ? 'Quantity' : 'Số lượng'}
                </span>
                <div className="inline-flex items-center rounded-lg border border-[#E4E4E0] bg-white dark:border-[#27272A] dark:bg-[#18181B]">
                  <button
                    type="button"
                    disabled={variantStock <= 0 || qty <= 1}
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    aria-label={isEn ? 'Decrease quantity' : 'Giảm số lượng'}
                    className="inline-flex h-10 w-10 items-center justify-center text-[#141413] hover:bg-[#F7F7F5] disabled:opacity-40 dark:text-[#FAFAFA] dark:hover:bg-zinc-800"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    id="pdp-qty"
                    type="number"
                    min={1}
                    max={maxBuyQty}
                    aria-label={isEn ? 'Purchase quantity' : 'Số lượng mua'}
                    value={qty}
                    onChange={(e) => setQty(Math.min(maxBuyQty, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
                    className="h-10 w-14 bg-transparent text-center font-mono text-xs font-semibold text-[#141413] tabular-nums focus:outline-none dark:text-[#FAFAFA]"
                  />
                  <button
                    type="button"
                    disabled={variantStock <= 0 || qty >= maxBuyQty}
                    onClick={() => setQty((q) => Math.min(maxBuyQty, q + 1))}
                    aria-label={isEn ? 'Increase quantity' : 'Tăng số lượng'}
                    className="inline-flex h-10 w-10 items-center justify-center text-[#141413] hover:bg-[#F7F7F5] disabled:opacity-40 dark:text-[#FAFAFA] dark:hover:bg-zinc-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {currentTier.discount > 0 && (
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {localizeComboLabel(currentTier.label, language)} ·{' '}
                    {isEn ? 'Save' : 'Tiết kiệm'} {formatPrice(currentTier.discount)}
                  </span>
                )}
              </div>

              {variantStock > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[1, 2, 3, 5, 10, 20]
                    .filter((n) => n <= maxBuyQty)
                    .map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setQty(n)}
                        className={`rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                          qty === n
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8] dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-400'
                            : 'border-[#E4E4E0] bg-white text-[#5C5C58] hover:border-[#141413] hover:text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-zinc-500 dark:hover:text-[#FAFAFA]'
                        }`}
                      >
                        {isEn
                          ? `${n} ${n === 1 ? 'tee' : 'tees'}${n >= 5 ? ' (Wholesale)' : ''}`
                          : `${n} áo${n >= 5 ? ' (Sỉ)' : ''}`}
                      </button>
                    ))}
                </div>
              )}
              {variantStock > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#1D4ED8]/20 bg-[#EFF6FF]/60 px-3.5 py-2.5 text-xs dark:border-blue-500/30 dark:bg-blue-950/25">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#141413] dark:text-[#FAFAFA]">
                      {isEn ? 'Subtotal:' : 'Tạm tính:'}{' '}
                      <span className="font-mono text-[#1D4ED8] dark:text-blue-400">
                        {formatPrice(orderOptimizer.subtotalAfterCombo)}
                      </span>
                      {orderOptimizer.comboDiscount > 0 && (
                        <span className="ml-1.5 text-emerald-700 dark:text-emerald-400">
                          {isEn
                            ? `(Saved ${formatPrice(orderOptimizer.comboDiscount)})`
                            : `(Đã giảm ${formatPrice(orderOptimizer.comboDiscount)})`}
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#52525B] dark:text-[#A1A1AA]">
                      {orderOptimizer.qualifiesFreeShip
                        ? isEn
                          ? 'Qualifies for nationwide Free Shipping.'
                          : 'Đã đạt điều kiện Freeship toàn quốc.'
                        : isEn
                          ? `Add ${formatPrice(orderOptimizer.freeshipGap)} more for Free Shipping.`
                          : `Còn thiếu ${formatPrice(orderOptimizer.freeshipGap)} để đạt Freeship.`}
                    </p>
                  </div>
                  {orderOptimizer.nextTargetQty !== null && (
                    <button
                      type="button"
                      onClick={() => setQty(orderOptimizer.nextTargetQty!)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      {isEn
                        ? `Select ${orderOptimizer.nextTargetQty} tees (${orderOptimizer.nextTargetLabel})`
                        : `Chọn ${orderOptimizer.nextTargetQty} áo (${orderOptimizer.nextTargetLabel})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {variantStock > 0 ? (
              <div className="space-y-2 pt-2">
                <div ref={primaryCtaRef} className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => handleAddToCart(false)}
                    disabled={variantStock <= 0}
                    className="h-12 flex-1 rounded-lg bg-[#141413] text-sm font-semibold text-white transition-all duration-150 hover:bg-[#2a2a28] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#FAFAFA] dark:font-bold dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    {t('product.addToCart')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddToCart(true)}
                    disabled={variantStock <= 0}
                    className="h-12 flex-1 rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-all duration-150 hover:bg-[#1E40AF] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {t('product.buyNow')}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await downloadStoryCardPng({
                        product,
                        brandName: shopInfo.brandName,
                        selectedColor: displaySelectedColor,
                        referralCode: profile?.referralCode || '',
                      });
                      notify(
                        ok
                          ? isEn
                            ? 'Downloaded 9:16 Story Card ready for IG / TikTok.'
                            : 'Đã tải ảnh Story 9:16 sẵn sàng đăng IG / TikTok!'
                          : isEn
                            ? 'Could not generate Story image. Please try again.'
                            : 'Không tạo được ảnh Story, thử lại sau.',
                        ok ? 'success' : 'error',
                      );
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-zinc-500"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEn ? 'Download 9:16 Story Card' : 'Tải ảnh Story 9:16'}
                  </button>
                  {onOpenGroupOrder && (
                    <button
                      type="button"
                      onClick={() => onOpenGroupOrder(product)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1D4ED8]/30 bg-blue-50 px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-100 dark:border-blue-500/40 dark:bg-blue-950/35 dark:text-blue-400 dark:hover:bg-blue-950/55"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {isEn ? 'Group Order · Split Sizes' : 'Mua chung chia size'}
                    </button>
                  )}
                </div>

                {crossSell[0] && (
                  <div className="mt-2 rounded-xl border border-[#1D4ED8]/20 bg-[#F8FAFC] p-3 dark:border-blue-500/30 dark:bg-[#18181B]">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-bold text-[#141413] dark:text-[#FAFAFA]">
                        {isEn
                          ? `Add a second tee for ${shopInfo.combo2DiscountPct || 5}% off${
                              effectiveFreeShipThreshold > 0 && product.price < effectiveFreeShipThreshold
                                ? ' & Free Shipping'
                                : ''
                            }`
                          : `Chốt kèm để giảm Combo ${shopInfo.combo2DiscountPct || 5}%${
                              effectiveFreeShipThreshold > 0 && product.price < effectiveFreeShipThreshold
                                ? ' & Freeship'
                                : ''
                            }`}
                      </p>
                      <span className="font-mono text-[10px] font-bold text-[#1D4ED8] dark:text-blue-400">
                        {isEn ? '+1 tee' : '+1 áo'}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E0] bg-[#ECECE8] dark:border-[#27272A] dark:bg-zinc-800">
                        <ProductImage src={crossSell[0].imageUrl} alt={crossSell[0].name} className="h-full w-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#141413] dark:text-[#FAFAFA]">{crossSell[0].name}</p>
                        <p className="font-mono text-[11px] text-[#52525B] tabular-nums dark:text-[#A1A1AA]">
                          {formatPrice(crossSell[0].price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const companion = crossSell[0];
                          void (async () => {
                            await addToCart(product, selectedSize, selectedColor, 1);
                            await addToCart(
                              companion,
                              companion.sizes[1] || companion.sizes[0] || 'M',
                              companion.colors[0]?.name || 'Mặc định',
                              1,
                            );
                          })();
                        }}
                        className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[#141413] px-2.5 text-[11px] font-bold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                      >
                        {isEn ? 'Add Pair' : 'Thêm cả cặp'}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowOptionalRestock((s) => !s)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C5C58] hover:text-[#1D4ED8] dark:text-[#A1A1AA] dark:hover:text-blue-400"
                >
                  <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                  {showOptionalRestock
                    ? isEn
                      ? 'Hide back-in-stock alert'
                      : 'Ẩn đăng ký nhắc khi về lô mới'
                    : isEn
                      ? 'Need more units or waiting for next batch? Notify me when restocked'
                      : 'Cần thêm số lượng hoặc chờ lô mới? Nhắc tôi khi về hàng'}
                </button>
              </div>
            ) : null}

            {(variantStock <= 0 || showOptionalRestock) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-500/35 dark:bg-amber-950/30">
                <div className="flex items-center gap-2">
                  <BellRing className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <h3 className="text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                    {t('product.notifyRestockTitle')} ({displaySelectedColor} · {t('product.selectedSize', { size: selectedSize })})
                  </h3>
                </div>
                {isVariantRestockSaved ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {isEn
                        ? `Alert saved! We will notify you when size ${selectedSize} is back in stock.`
                        : `Đã lưu đăng ký! Shop sẽ gửi thông báo ngay khi nhập thêm size ${selectedSize}.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => setRestockSavedKey('reset')}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline dark:text-blue-400"
                    >
                      {isEn ? 'Use another phone/email' : 'Đăng ký SĐT/Email khác'}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleRestockSubmit} className="mt-2.5 space-y-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="tel"
                        value={restockPhone}
                        onChange={(e) => setRestockPhone(e.target.value)}
                        placeholder={t('checkout.phone')}
                        aria-label={t('checkout.phone')}
                        className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-400"
                      />
                      <input
                        type="email"
                        value={restockEmail}
                        onChange={(e) => setRestockEmail(e.target.value)}
                        placeholder={t('checkout.email')}
                        aria-label={t('checkout.email')}
                        className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:placeholder:text-[#71717A] dark:focus:border-blue-400"
                      />
                    </div>
                    {restockError && <p className="text-xs text-red-600 dark:text-rose-400">{restockError}</p>}
                    <button
                      type="submit"
                      disabled={restockSubmitting}
                      className="h-10 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                    >
                      {restockSubmitting ? t('checkout.processing') : t('product.notifyRestockSubmit')}
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Wholesale Tiers & Group Uniform CTA (desktop inline; mobile uses popup sheet) */}
            <div className="hidden md:block">
              {renderWholesaleBlock()}
            </div>
          </div>

          <dl className="mt-6 space-y-2 border-t border-[#E4E4E0] pt-5 text-xs text-[#5C5C58] dark:border-[#27272A] dark:text-[#A1A1AA]">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <dd>{isEn ? 'Fabric:' : 'Chất liệu:'} {product.material}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <dd>{t('product.freeExchangeBadge', { days: shopInfo.returnDays === 30 ? 7 : shopInfo.returnDays || 7 })}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <dd>
                {isEn
                  ? `2-Tee Combo ${shopInfo.combo2DiscountPct}% off, 3+ Tees ${shopInfo.combo3DiscountPct}% off, Wholesale 5+ up to ${shopInfo.wholesale20DiscountPct}% off`
                  : `Combo 2 áo giảm ${shopInfo.combo2DiscountPct}%, 3+ áo giảm ${shopInfo.combo3DiscountPct}%, Giá sỉ từ 5 áo giảm đến ${shopInfo.wholesale20DiscountPct}%`}
              </dd>
            </div>
          </dl>

          {/* Mobile 2x2 Popup Launchers */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 md:hidden">
            <button
              type="button"
              onClick={() => setMobileSection('ai')}
              className="flex items-start gap-2.5 rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-3 text-left transition-colors hover:border-[#1D4ED8] dark:border-blue-500/35 dark:bg-blue-950/30"
            >
              <Compass className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {isEn ? 'Style & Size Guide' : 'Gợi ý phối đồ & chọn size'}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
                  {isEn ? 'Outfit ideas & fit check' : 'Phối đồ & gợi ý size'}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileSection('wholesale')}
              className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-3 text-left transition-colors hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-500"
            >
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {isEn ? 'Wholesale & Group' : 'Giá sỉ & Đồng phục'}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
                  {isEn
                    ? `From ${wholesaleTiers[0]?.minQty || 5}+ tees · Custom print`
                    : `Từ ${wholesaleTiers[0]?.minQty || 5}+ áo · Đặt in`}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileSection('reviews')}
              className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-white p-3 text-left transition-colors hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-500"
            >
              <Star className="mt-0.5 h-4 w-4 shrink-0 fill-amber-500 text-amber-500" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {isEn ? `Reviews (${displayRatingCount})` : `Đánh giá (${displayRatingCount})`}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
                  {isEn ? `${displayRating}/5.0 · Write review` : `${displayRating}/5.0 · Viết nhận xét`}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileSection('qa')}
              className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-white p-3 text-left transition-colors hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-500"
            >
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413] dark:text-[#FAFAFA]">
                  {isEn ? `Q&A (${questions.length}) & Pairings` : `Hỏi đáp (${questions.length}) & Mua kèm`}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58] dark:text-[#A1A1AA]">
                  {isEn ? `Ask us · ${crossSell.length} pairings` : `Hỏi shop · Phối ${crossSell.length} áo`}
                </p>
              </div>
            </button>
          </div>

          {/* Styling Suggestions Module (desktop inline) */}
          <div className="mt-6 hidden md:block">
            {renderStylingGuideBlock('')}
          </div>

          {/* Personalized Fit Advisor (desktop inline) */}
          <div className="mt-3 hidden md:block">
            {renderSizeAdvisorBlock(false)}
          </div>
        </div>
      </div>

      {/* Reviews Section (desktop inline) */}
      <section className="mt-16 hidden border-t border-[#E4E4E0] pt-12 dark:border-[#27272A] md:block" aria-labelledby="reviews-heading">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 id="reviews-heading" className="font-display text-2xl font-bold text-[#141413] dark:text-[#FAFAFA]">
              {isEn ? 'Customer Reviews' : 'Đánh giá sản phẩm'}
            </h2>
            <div className="mt-4">
              {renderReviewsSummaryStats()}
            </div>
            <div className="mt-8">
              {renderReviewFormBlock('')}
            </div>
          </div>

          <div className="space-y-5 lg:col-span-8">
            {renderReviewsListBlock()}
            {renderQaBlock()}
          </div>
        </div>
      </section>

      {/* Cross-sell / Outfit Bundle Suggestions (desktop inline) */}
      {crossSell.length > 0 && (
        <section
          ref={crossSellReveal.ref}
          data-visible={crossSellReveal.visible ? 'true' : 'false'}
          className="soi-reveal mt-16 hidden rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 md:block sm:p-8"
          aria-labelledby="bundle-heading"
        >
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="bundle-heading" className="font-display text-2xl font-bold text-zinc-900 dark:text-zinc-100">
                {isEn ? 'Style With & Add-Ons' : 'Phối đồ & mua kèm'}
              </h2>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                {isEn
                  ? `Recommended pairings to unlock Free Shipping from ${formatPrice(effectiveFreeShipThreshold)}.`
                  : `Gợi ý mẫu áo hợp tone để đạt mức freeship từ ${formatPrice(effectiveFreeShipThreshold)}.`}
              </p>
            </div>
          </div>
          {renderCrossSellGrid(false)}
        </section>
      )}

      {/* Mobile Bottom-Sheet Popups */}
      <MobileSheet
        open={mobileSection === 'ai'}
        onClose={() => setMobileSection('none')}
        title={isEn ? 'Style & Size Guide' : 'Gợi ý phối đồ & chọn size'}
        subtitle={`${product.name} · ${displaySelectedColor}`}
      >
        <div className="space-y-3">
          {renderStylingGuideBlock('-mob')}
          {renderSizeAdvisorBlock(true)}
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileSection === 'wholesale'}
        onClose={() => setMobileSection('none')}
        title={isEn ? 'Wholesale & Group Orders' : 'Giá sỉ & Đặt đồng phục'}
        subtitle={isEn ? 'Automatic volume discounts by quantity' : 'Chiết khấu tự động theo số lượng mua'}
      >
        {renderWholesaleBlock(() => setMobileSection('none'))}
      </MobileSheet>

      <MobileSheet
        open={mobileSection === 'reviews'}
        onClose={() => setMobileSection('none')}
        title={isEn ? `Customer Reviews (${displayRatingCount})` : `Đánh giá sản phẩm (${displayRatingCount})`}
        subtitle={
          isEn
            ? `${displayRating}/5.0 stars · Verified buyer feedback`
            : `${displayRating}/5.0 sao · Đánh giá thực tế từ khách hàng`
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
            {renderReviewsSummaryStats()}
          </div>
          {renderReviewsListBlock()}
          {renderReviewFormBlock('-mob')}
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileSection === 'qa'}
        onClose={() => setMobileSection('none')}
        title={isEn ? 'Product Q&A & Pairings' : 'Hỏi đáp & Phối đồ mua kèm'}
        subtitle={
          isEn
            ? `Ask ${shopInfo.brandName || 'SỢI STORE'} (${questions.length})`
            : `Đặt câu hỏi cho ${shopInfo.brandName || 'SỢI STORE'} (${questions.length})`
        }
      >
        <div className="space-y-4">
          {renderQaBlock()}
          {crossSell.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-3 text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
              <h3 className="mb-2.5 font-display text-sm font-bold text-zinc-900 dark:text-zinc-100">
                {isEn
                  ? `Style With & Add-Ons (Free Shipping over ${formatPrice(effectiveFreeShipThreshold)})`
                  : `Phối đồ & mua kèm (Freeship từ ${formatPrice(effectiveFreeShipThreshold)})`}
              </h3>
              {renderCrossSellGrid(true)}
            </div>
          )}
        </div>
      </MobileSheet>

      {typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="pdp-sticky-bar"
            data-visible={stickyVisible ? 'true' : 'false'}
            aria-hidden={!stickyVisible}
            className={`soi-pdp-sticky-bar fixed bottom-[calc(55px+max(env(safe-area-inset-bottom,0px),12px))] left-0 right-0 z-40 transition-transform duration-200 md:bottom-0 md:pb-[env(safe-area-inset-bottom,0px)] ${
              stickyVisible
                ? 'pointer-events-auto visible translate-y-0 opacity-100'
                : 'pointer-events-none invisible translate-y-full opacity-100'
            }`}
          >
            <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-10 xl:px-12 2xl:px-16">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                  {formatPrice(product.price * qty)}
                </p>
                <p className="truncate text-xs text-[#5C5C58] dark:text-[#A1A1AA]">
                  {displaySelectedColor} · {t('product.selectedSize', { size: selectedSize })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleAddToCart(false)}
                disabled={variantStock <= 0}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-[#141413] px-5 text-xs font-semibold text-white opacity-100 transition-all duration-150 hover:bg-[#1D4ED8] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:font-bold dark:text-zinc-950 dark:hover:bg-white"
              >
                {variantStock > 0 ? t('product.addToCart') : t('product.outOfStock')}
              </button>
            </div>
          </div>,
          document.body,
        )}

      <SizeGuideModal
        open={sizeGuideOpen}
        onClose={() => setSizeGuideOpen(false)}
        fit={product.fit}
        availableSizes={product.sizes}
        heightCm={sizeFinderHeight}
        weightKg={sizeFinderWeight}
        fitStyle={sizeFinderFit}
        onHeightChange={setSizeFinderHeight}
        onWeightChange={setSizeFinderWeight}
        onFitStyleChange={setSizeFinderFit}
        onApplySize={(size) => {
          setSelectedSize(size);
          setSizePurchased(size);
        }}
      />

      <VirtualTryOnModal
        open={tryOnOpen}
        onClose={() => setTryOnOpen(false)}
        product={product}
        selectedColor={selectedColor}
        selectedSize={selectedSize}
        productImageUrl={activeImageUrl}
        onApplyAndAdd={(size, addNow) => {
          setSelectedSize(size);
          setSizePurchased(size);
          if (addNow) {
            const stockForSize = getVariantStock(product, selectedColor, size);
            if (stockForSize > 0) {
              void addToCart(product, size, selectedColor, 1, activeImageUrl);
            } else {
              notify(
                isEn
                  ? `Size ${size} in ${displaySelectedColor} is currently out of stock.`
                  : `Size ${size} màu ${displaySelectedColor} hiện đang hết hàng.`,
                'error',
              );
            }
          }
        }}
      />

      <UniformOrderModal
        open={uniformOpen}
        onClose={() => setUniformOpen(false)}
        initialProduct={product}
        initialColor={selectedColor}
      />

      {lightboxOpen && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(3.5rem+env(safe-area-inset-top,0px))] backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? `Zoomed image of ${product.name}` : `Xem ảnh phóng to ${product.name}`}
            onClick={() => setLightboxOpen(false)}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label={isEn ? 'Close image zoom' : 'Đóng xem ảnh phóng to'}
              className="absolute right-[max(1rem,env(safe-area-inset-right,0px))] top-[calc(1rem+env(safe-area-inset-top,0px))] inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#141413] shadow-md hover:bg-white dark:border dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:bg-[#27272A]"
            >
              <X className="h-5 w-5" />
            </button>
            <div
              className="soi-modal-in flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-5.5rem)] max-w-3xl items-center justify-center overflow-hidden rounded-2xl bg-[#F3EFE7] p-1 shadow-2xl dark:border dark:border-[#27272A] dark:bg-[#111113]"
              onClick={(e) => e.stopPropagation()}
            >
              <ProductImage
                src={activeImageUrl}
                alt={`${product.name} - ${displaySelectedColor}`}
                className="block h-auto max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-6rem)] w-auto max-w-full rounded-xl object-contain"
              />
            </div>
          </div>,
          document.body,
        )}

      {videoModalOpen && videoEmbed && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? `Fit video for ${product.name}` : `Video mặc thật ${product.name}`}
            onClick={() => setVideoModalOpen(false)}
          >
            <div
              className="relative flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-2rem)] w-full max-w-[380px] flex-col overflow-hidden rounded-2xl bg-[#0F172A] shadow-2xl ring-1 ring-white/15"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2.5 text-white">
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">{product.name}</p>
                  {product.modelInfo?.trim() && (
                    <p className="truncate text-[11px] text-slate-300">{product.modelInfo.trim()}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setVideoModalOpen(false)}
                  aria-label={isEn ? 'Close fit video' : 'Đóng video mặc thật'}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="relative aspect-[9/16] min-h-0 max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-6rem)] w-full bg-black">
                {videoEmbed.kind === 'video' ? (
                  <video
                    src={videoEmbed.src}
                    controls
                    autoPlay
                    playsInline
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <iframe
                    src={videoEmbed.src}
                    title={`Video review ${product.name}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="h-full w-full border-0"
                  />
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
