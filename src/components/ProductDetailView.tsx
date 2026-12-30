import { useEffect, useMemo, useState } from 'react';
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
  Sparkles,
  Star,
  ThumbsUp,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  CATEGORY_LABELS,
  computeComboDiscount,
  computeRatingSummary,
  formatVND,
  getVariantStock,
  getWholesaleTiers,
} from '../utils/commerce';
import { computeReviewQuickSummary, type ProductMediaEntry, type ProductQuestion, type ReviewMetaMap } from '../utils/features';
import { computeProductOrderOptimizer } from '../utils/essentialOps';
import { trackGa4ViewItem } from '../utils/analytics';
import { estimateDeliveryWindow } from '../utils/suite100';
import { trackStorePixelEvent } from '../utils/attribution';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import { downloadStoryCardPng } from '../utils/storyCard';
import { suggestAlternativeSizes } from '../utils/upgradeFeatures';
import type { Product, SizeOption } from '../types';
import { ProductImage } from './ProductImage';
import { MobileSheet } from './MobileSheet';
import { SizeGuideModal } from './SizeGuideModal';
import { UniformOrderModal } from './UniformOrderModal';
import { VirtualTryOnModal } from './VirtualTryOnModal';
import { SizeRecommenderCard } from '../features/size-recommender/SizeRecommenderCard';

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
}: ProductDetailViewProps) {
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

  const [occasion, setOccasion] = useState('Đi học, cà phê cuối tuần');
  const [stylistLoading, setStylistLoading] = useState(false);
  const [stylistError, setStylistError] = useState('');
  const [stylistData, setStylistData] = useState<{
    summary: string;
    outfits: Array<{ title: string; items: string; tip: string }>;
    colorPairing: string;
  } | null>(null);

  useEffect(() => {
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
  const variantStock = getVariantStock(product, selectedColor, selectedSize);
  const altSuggestions = useMemo(
    () => suggestAlternativeSizes(product, selectedColor, selectedSize),
    [product, selectedColor, selectedSize],
  );
  const maxBuyQty = Math.max(1, Math.min(200, variantStock));
  const isWishlisted = wishlistIds.includes(product.id);
  const wholesaleTiers = getWholesaleTiers(shopInfo);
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
    freeShipThreshold: shopInfo.freeShipThreshold,
    shippingFee: shopInfo.shippingFee,
    combo2DiscountPct: shopInfo.combo2DiscountPct,
    combo3DiscountPct: shopInfo.combo3DiscountPct,
    wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
    wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
    wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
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

  // Inject Schema.org Product JSON-LD for SEO rich snippets
  useEffect(() => {
    const scriptId = 'soi-product-jsonld';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    const brandName = shopInfo.brandName || 'SỢI STORE';
    const jsonLd: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      sku: product.sku,
      image: [product.imageUrl, ...(product.secondaryImageUrl ? [product.secondaryImageUrl] : [])].filter(Boolean),
      description: product.description,
      brand: { '@type': 'Brand', name: brandName },
      offers: {
        '@type': 'Offer',
        url: typeof window !== 'undefined' ? window.location.href : '/',
        priceCurrency: 'VND',
        price: product.price,
        availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        seller: { '@type': 'Organization', name: brandName },
      },
      ...(summary.count > 0
        ? {
            aggregateRating: {
              '@type': 'AggregateRating',
              ratingValue: summary.avg,
              reviewCount: summary.count,
            },
          }
        : {}),
    };
    script.textContent = JSON.stringify(jsonLd);
    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [product, shopInfo.brandName, summary.avg, summary.count]);

  const handleAddToCart = async (buyNow = false) => {
    if (variantStock <= 0) return;
    await addToCart(product, selectedSize, selectedColor, Math.min(qty, maxBuyQty), activeImageUrl);
    if (buyNow) onCheckoutNow();
  };

  const handleRestockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRestockError('');
    if (!restockPhone.trim() && !restockEmail.trim()) {
      setRestockError('Vui lòng nhập Số điện thoại hoặc Email để nhận thông báo.');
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
      setRestockError(err instanceof Error ? err.message : 'Không thể đăng ký nhắc có hàng.');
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
      setReviewError(err instanceof Error ? err.message : 'Lỗi tải ảnh đánh giá.');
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
        throw new Error((data as { error?: string }).error || 'Chưa nhận được gợi ý phối đồ.');
      }
      setStylistData(data as { summary: string; outfits: Array<{ title: string; items: string; tip: string }>; colorPairing: string });
    } catch (err) {
      setStylistError(err instanceof Error ? err.message : 'Không thể kết nối AI Stylist.');
    } finally {
      setStylistLoading(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    if (!user) {
      setReviewError('Vui lòng đăng nhập bằng Google trước khi gửi đánh giá.');
      return;
    }
    if (comment.trim().length < 5) {
      setReviewError('Nội dung nhận xét cần tối thiểu 5 ký tự.');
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
      const msg = err instanceof Error ? err.message : 'Không thể gửi đánh giá.';
      setReviewError(msg);
      notify('Không thể lưu đánh giá lúc này.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const displayRating = summary.count > 0 ? summary.avg : product.ratingAvg;
  const displayRatingCount = summary.count > 0 ? summary.count : product.ratingCount;

  const renderWholesaleBlock = (closeSheet?: () => void) => (
    <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-[#141413]">Bảng giá sỉ &amp; Đặt đồng phục nhóm</span>
        <button
          type="button"
          onClick={() => {
            closeSheet?.();
            setUniformOpen(true);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
        >
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          Tải logo đặt in đồng phục
        </button>
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        {wholesaleTiers.map((wt) => {
          const unitAfter = Math.round(product.price * (1 - wt.discountPct / 100));
          return (
            <div key={wt.minQty} className="rounded-lg border border-[#E4E4E0] bg-white px-2.5 py-2 text-center">
              <p className="text-[11px] font-semibold text-[#5C5C58]">{wt.minQty}+ áo (-{wt.discountPct}%)</p>
              <p className="mt-0.5 font-mono text-xs font-bold text-[#141413] tabular-nums">
                {formatVND(unitAfter)}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderAiStylistBlock = (idSuffix = '') => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
        <h2 className="font-display text-sm font-bold text-[#141413]">AI Stylist gợi ý phối đồ</h2>
      </div>
      <p className="mt-1 text-xs text-[#5C5C58]">
        Nhập dịp mặc để nhận 3 set đồ phù hợp với mẫu áo &amp; màu {selectedColor}.
      </p>
      <form onSubmit={handleAskStylist} className="mt-3 flex gap-2">
        <label htmlFor={`stylist-occasion${idSuffix}`} className="sr-only">Dịp mặc</label>
        <input
          id={`stylist-occasion${idSuffix}`}
          value={occasion}
          onChange={(e) => setOccasion(e.target.value)}
          placeholder="VD: đi làm sáng, dạo phố..."
          className="h-10 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={stylistLoading}
          className="h-10 rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {stylistLoading ? 'Đang phối...' : 'Gợi ý'}
        </button>
      </form>
      {stylistError && (
        <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {stylistError}
        </p>
      )}
      {stylistData && (
        <div className="mt-3 space-y-2.5 border-t border-[#E4E4E0] pt-3 text-xs">
          <p className="text-[#3F3F3C]">{stylistData.summary}</p>
          {stylistData.outfits?.map((o, idx) => (
            <div key={idx} className="rounded-lg bg-[#F7F7F5] p-2.5">
              <p className="font-semibold text-[#141413]">{idx + 1}. {o.title}</p>
              <p className="mt-0.5 text-[#3F3F3C]">{o.items}</p>
              <p className="mt-0.5 text-[#5C5C58] italic">{o.tip}</p>
            </div>
          ))}
          {stylistData.colorPairing && (
            <p className="text-[11px] font-medium text-[#1D4ED8]">Tone màu hợp: {stylistData.colorPairing}</p>
          )}
        </div>
      )}
    </div>
  );

  const renderAiSizeAdvisorBlock = (defaultExpanded = false) => {
    const isExpanded = defaultExpanded || sizeAdvOpen;
    return (
      <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
        <button
          type="button"
          onClick={() => setSizeAdvOpen((v) => !v)}
          className="flex w-full items-center justify-between text-left text-xs font-bold text-[#141413]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Ruler className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
            Tư vấn chọn size cá nhân hóa bằng AI
          </span>
          {!defaultExpanded && (
            <span className="text-[#1D4ED8]">{sizeAdvOpen ? 'Thu gọn' : 'Mở'}</span>
          )}
        </button>
        {isExpanded && (
          <div className="mt-3 space-y-2.5 border-t border-[#E4E4E0] pt-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[10px] text-[#5C5C58]">Cao (cm)</span>
                <input
                  type="number"
                  min={130}
                  max={220}
                  value={sizeAdvHeight}
                  onChange={(e) => setSizeAdvHeight(Number(e.target.value))}
                  className="mt-0.5 h-9 w-full rounded-lg border border-[#E4E4E0] px-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#5C5C58]">Nặng (kg)</span>
                <input
                  type="number"
                  min={30}
                  max={150}
                  value={sizeAdvWeight}
                  onChange={(e) => setSizeAdvWeight(Number(e.target.value))}
                  className="mt-0.5 h-9 w-full rounded-lg border border-[#E4E4E0] px-2 font-mono"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#5C5C58]">Kiểu mặc</span>
                <select
                  value={sizeAdvPref}
                  onChange={(e) => setSizeAdvPref(e.target.value)}
                  className="mt-0.5 h-9 w-full rounded-lg border border-[#E4E4E0] bg-white px-2"
                >
                  <option value="ôm gọn">Ôm gọn</option>
                  <option value="vừa vặn">Vừa vặn</option>
                  <option value="rộng thoải mái">Rộng Boxy</option>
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
                  if (!resp.ok || !data.recommendedSize) throw new Error(data.error || 'AI chưa gợi ý được.');
                  setSizeAdvResult({
                    recommendedSize: data.recommendedSize,
                    reason: data.reason || '',
                    fitNote: data.fitNote || '',
                  });
                  const match = product.sizes.find((s) => s === data.recommendedSize);
                  if (match) setSelectedSize(match);
                } catch (err) {
                  notify(err instanceof Error ? err.message : 'Lỗi tư vấn size AI.', 'error');
                } finally {
                  setSizeAdvLoading(false);
                }
              }}
              className="h-9 w-full rounded-lg bg-[#141413] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              {sizeAdvLoading ? 'Đang phân tích...' : 'Gợi ý size tốt nhất'}
            </button>
            {sizeAdvResult && (
              <div className="rounded-lg bg-[#FAF8F4] p-2.5 text-[#141413]">
                <p className="font-bold text-[#1D4ED8]">Khuyên chọn: Size {sizeAdvResult.recommendedSize}</p>
                <p className="mt-0.5 text-[#3F3F3C]">{sizeAdvResult.reason}</p>
                <p className="mt-0.5 text-[11px] text-[#5C5C58]">{sizeAdvResult.fitNote}</p>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderReviewFormBlock = (idSuffix = '') => (
    <form onSubmit={handleSubmitReview} className="rounded-xl border border-[#E4E4E0] bg-white p-4 sm:p-5">
      <h3 className="text-sm font-bold text-[#141413]">Viết đánh giá của bạn</h3>
      {!user ? (
        <div className="mt-3">
          <p className="text-xs leading-relaxed text-[#5C5C58]">
            Đăng nhập bằng Google để chia sẻ cảm nhận thực tế về chất vải và phom áo.
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-3 h-10 w-full rounded-lg border border-[#141413] text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white"
          >
            Đăng nhập Google để đánh giá
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div>
            <span className="block text-xs text-[#5C5C58]">Số sao</span>
            <div className="mt-1.5 flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  aria-label={`Chọn ${n} sao`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-[#F7F7F5]"
                >
                  <Star
                    className={`h-5 w-5 ${n <= rating ? 'fill-amber-500 text-amber-500' : 'text-[#D4D4CF]'}`}
                  />
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor={`review-size${idSuffix}`} className="block text-xs text-[#5C5C58]">
              Size đã mua
            </label>
            <select
              id={`review-size${idSuffix}`}
              value={sizePurchased}
              onChange={(e) => setSizePurchased(e.target.value as SizeOption)}
              className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413]"
            >
              {product.sizes.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`review-comment${idSuffix}`} className="block text-xs text-[#5C5C58]">
              Nhận xét (+20 điểm thưởng)
            </label>
            <textarea
              id={`review-comment${idSuffix}`}
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Chia sẻ độ dày vải, độ co rút, chiều cao/cân nặng mặc vừa..."
              className="mt-1 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <span className="block text-xs text-[#5C5C58]">Ảnh thực tế (không bắt buộc)</span>
            <div className="mt-1.5 flex items-center gap-2.5">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-medium text-[#141413] hover:border-[#141413]">
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{uploadingReviewImg ? 'Đang tải...' : 'Thêm ảnh'}</span>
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
                <div className="relative h-10 w-10 overflow-hidden rounded-md border border-[#E4E4E0]">
                  <img src={reviewImageUrl} alt="Ảnh đánh giá" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setReviewImageUrl('')}
                    aria-label="Gỡ ảnh đánh giá"
                    className="absolute right-0 top-0 inline-flex h-4 w-4 items-center justify-center bg-black/70 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>
          {reviewError && <p className="text-xs text-red-600">{reviewError}</p>}
          <button
            type="submit"
            disabled={submittingReview || uploadingReviewImg}
            className="h-10 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {submittingReview ? 'Đang gửi...' : 'Gửi đánh giá (+20 điểm)'}
          </button>
        </div>
      )}
    </form>
  );

  const renderReviewsSummaryStats = () => (
    <>
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-3xl font-bold text-[#141413] tabular-nums sm:text-4xl">
          {displayRating}
        </span>
        <span className="text-sm text-[#5C5C58]">/ 5.0 · {summary.count} nhận xét</span>
      </div>
      <div className="mt-4 space-y-2">
        {[5, 4, 3, 2, 1].map((star) => {
          const count = summary.distribution[star] || 0;
          const pct = summary.count > 0 ? Math.round((count / summary.count) * 100) : 0;
          return (
            <div key={star} className="flex items-center gap-3 text-xs text-[#5C5C58] tabular-nums">
              <span className="w-10">{star} sao</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E4E4E0]">
                <div className="h-full bg-[#141413]" style={{ width: `${pct}%` }} />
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
            <div className="rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => { setReviewFilterPhoto(false); setReviewFilterSize(''); }}
                    className={`h-7 rounded-full border px-2.5 font-medium ${!reviewFilterPhoto && !reviewFilterSize ? 'border-[#141413] bg-[#141413] text-white' : 'border-[#E4E4E0] bg-white text-[#141413]'}`}
                  >
                    Tất cả ({productReviews.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewFilterPhoto((v) => !v)}
                    className={`h-7 rounded-full border px-2.5 font-medium ${reviewFilterPhoto ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E4E4E0] bg-white text-[#141413]'}`}
                  >
                    Có ảnh thật ({quickSum.hasPhotoCount})
                  </button>
                  {Object.entries(quickSum.bySize).map(([sz, cnt]) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setReviewFilterSize((prev) => (prev === sz ? '' : sz))}
                      className={`h-7 rounded-full border px-2.5 font-mono text-[11px] font-medium ${reviewFilterSize === sz ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]' : 'border-[#E4E4E0] bg-white text-[#141413]'}`}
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
                      if (!resp.ok || !data.headline) throw new Error(data.error || 'Chưa tóm tắt được.');
                      setReviewSummaryAi({
                        headline: data.headline,
                        pros: data.pros || [],
                        watchouts: data.watchouts || [],
                        sizeAdvice: data.sizeAdvice || '',
                      });
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Lỗi tóm tắt AI.', 'error');
                    } finally {
                      setReviewSummaryLoading(false);
                    }
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 text-[11px] font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  {reviewSummaryLoading ? 'Đang tóm tắt...' : 'AI tóm tắt đánh giá'}
                </button>
              </div>
              {reviewSummaryAi && (
                <div className="mt-3 space-y-1.5 border-t border-[#E3DDD2] pt-3 text-xs text-[#141413]">
                  <p className="font-semibold">{reviewSummaryAi.headline}</p>
                  {reviewSummaryAi.pros.length > 0 && (
                    <p className="text-emerald-700">✓ Ưu điểm: {reviewSummaryAi.pros.join(' · ')}</p>
                  )}
                  {reviewSummaryAi.watchouts.length > 0 && (
                    <p className="text-amber-800">• Lưu ý: {reviewSummaryAi.watchouts.join(' · ')}</p>
                  )}
                  <p className="font-medium text-[#1D4ED8]">Gợi ý size: {reviewSummaryAi.sizeAdvice}</p>
                </div>
              )}
            </div>

            <div className="divide-y divide-[#E4E4E0] rounded-xl border border-[#E4E4E0] bg-white px-4 sm:px-6">
              {filteredReviews.map((rev) => {
                const helpful = reviewMeta.helpfulByReview[rev.id] || 0;
                const reply = reviewMeta.repliesByReview[rev.id];
                return (
                  <article key={rev.id} className="py-4 sm:py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#141413]">{rev.userName}</span>
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          Đã mua hàng
                        </span>
                        <span className="text-xs text-[#5C5C58]">· Size {rev.sizePurchased}</span>
                      </div>
                      <div className="flex items-center gap-0.5" aria-label={`${rev.rating} trên 5 sao`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${n <= rev.rating ? 'fill-amber-500 text-amber-500' : 'text-[#E4E4E0]'}`}
                          />
                        ))}
                      </div>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#3F3F3C]">{rev.comment}</p>
                    {rev.imageUrl && (
                      <div className="mt-3 h-24 w-24 overflow-hidden rounded-lg border border-[#E4E4E0] bg-[#ECECE8]">
                        <img
                          src={rev.imageUrl}
                          alt={`Ảnh thực tế từ ${rev.userName}`}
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
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5C5C58] hover:text-[#1D4ED8]"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        Hữu ích {helpful > 0 ? `(${helpful})` : ''}
                      </button>
                    </div>
                    {(rev.shopReply || reply) && (
                      <div className="mt-3 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 py-2 text-xs">
                        <p className="font-semibold text-[#1D4ED8]">
                          Phản hồi từ {reply?.repliedBy || shopInfo.brandName || 'SỢI STORE'}:
                        </p>
                        <p className="mt-0.5 text-[#3F3F3C]">{rev.shopReply || reply?.text}</p>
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
        <div className="rounded-xl border border-[#E4E4E0] bg-white p-6 text-center text-sm text-[#5C5C58]">
          Chưa có đánh giá nào cho sản phẩm này. Hãy là người đầu tiên chia sẻ cảm nhận.
        </div>
      )}
    </div>
  );

  const renderQaBlock = () => (
    <div className="rounded-xl border border-[#E4E4E0] bg-white p-4 sm:p-5">
      <h3 className="inline-flex items-center gap-1.5 font-display text-sm font-bold text-[#141413]">
        <HelpCircle className="h-4 w-4 text-[#1D4ED8]" />
        Hỏi đáp về sản phẩm ({questions.length})
      </h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (qaInput.trim().length < 5) {
            notify('Vui lòng nhập câu hỏi ít nhất 5 ký tự.', 'error');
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
                authorName: profile?.displayName || user?.displayName || 'Khách hàng',
                question: qaInput.trim(),
              }),
            });
            if (!resp.ok) throw new Error('Không thể gửi câu hỏi.');
            setQaInput('');
            onRefreshExtensions?.();
            notify('Đã gửi câu hỏi. Shop sẽ phản hồi sớm nhất.', 'success');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'Lỗi gửi câu hỏi.', 'error');
          } finally {
            setQaSending(false);
          }
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={qaInput}
          onChange={(e) => setQaInput(e.target.value)}
          placeholder="Hỏi về độ dày vải, độ co rút, chọn size..."
          className="h-10 flex-1 rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={qaSending}
          className="h-10 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
        >
          Gửi
        </button>
      </form>
      {questions.length > 0 && (
        <div className="mt-4 divide-y divide-[#E4E4E0] text-xs">
          {questions.map((q) => (
            <div key={q.id} className="py-3">
              <p className="font-semibold text-[#141413]">
                Hỏi ({q.authorName}): <span className="font-normal">{q.question}</span>
              </p>
              {q.answer ? (
                <p className="mt-1 text-[#1D4ED8]">
                  <strong>{q.answeredBy}:</strong> {q.answer}
                </p>
              ) : (
                <p className="mt-1 italic text-[#5C5C58]">Đang chờ shop phản hồi...</p>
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
        {crossSell.map((item) => (
          <article
            key={item.id}
            className="flex flex-col overflow-hidden rounded-xl border border-[#E4E4E0] bg-white"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#ECECE8]">
              <button
                type="button"
                aria-label={`Xem ${item.name}`}
                onClick={() => {
                  setMobileSection('none');
                  if (onSelectProduct) {
                    onSelectProduct(item.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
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
              <p className="text-[11px] text-[#5C5C58] sm:text-xs">{CATEGORY_LABELS[item.category]} · {item.fit}</p>
              <p className="mt-1 truncate font-display text-xs font-semibold text-[#141413] sm:text-sm">{item.name}</p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-2.5 sm:pt-3">
                <span className="font-mono text-xs font-semibold text-[#141413] tabular-nums sm:text-sm">
                  {formatVND(item.price)}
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
                  className={`inline-flex items-center rounded-lg border border-[#141413] font-semibold text-[#141413] hover:bg-[#141413] hover:text-white whitespace-nowrap ${
                    compact ? 'h-8 px-2 text-[11px]' : 'h-9 px-3 text-xs'
                  }`}
                >
                  {compact ? '+ Giỏ' : 'Mua kèm'}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    ) : null;

  return (
    <div className="mx-auto max-w-[1680px] px-4 py-6 pb-28 sm:px-6 md:py-10 md:pb-16 lg:px-10 xl:px-12 2xl:px-16">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#5C5C58] hover:text-[#141413]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Quay lại bộ sưu tập
      </button>

      {/* Contiguous Purchase Module */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-7 lg:sticky lg:top-24">
          <div className="group relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[#E3DDD2] bg-[#F3EFE7]">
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
                onClick={() => setLightboxOpen(true)}
                aria-label={`Phóng to ảnh ${product.name}`}
                className="absolute inset-0 block h-full w-full cursor-zoom-in text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8]"
              >
                <ProductImage
                  src={activeImageUrl}
                  secondarySrc={selectedGalleryIdx === 0 && !activeColor?.imageUrl ? product.secondaryImageUrl : undefined}
                  alt={`${product.name} - ${selectedColor}`}
                  className="h-full w-full"
                />
              </button>
            )}
            <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
              {videoEmbed ? (
                <button
                  type="button"
                  onClick={() => setVideoModalOpen(true)}
                  className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-[#141413]/90 px-3 text-[11px] font-semibold text-white shadow-sm backdrop-blur-xs transition-colors hover:bg-[#1D4ED8]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  Xem Video mặc thật
                </button>
              ) : (
                <span />
              )}
              {!showVideo && (
                <span className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E0] bg-white/95 px-2.5 text-[11px] font-semibold text-[#141413] opacity-90 shadow-xs backdrop-blur-xs">
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Phóng to
                </span>
              )}
            </div>
          </div>

          {product.modelInfo?.trim() && (
            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 py-2 text-xs text-[#3F3F3C]">
              <Ruler className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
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
                  aria-label={`Xem ảnh ${idx + 1}`}
                  className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-[#F3EFE7] ${
                    !showVideo && selectedGalleryIdx === idx ? 'border-[#1D4ED8]' : 'border-[#E4E4E0]'
                  }`}
                >
                  <ProductImage src={url} alt={`${product.name} góc ${idx + 1}`} className="absolute inset-0 h-full w-full" />
                </button>
              ))}
              {videoEmbed && (
                <button
                  type="button"
                  onClick={() => setVideoModalOpen(true)}
                  aria-label="Xem Video mặc thật 9:16"
                  className="inline-flex h-16 w-20 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-[#141413] bg-[#141413] px-1 text-[10px] font-semibold text-white transition-colors hover:border-[#1D4ED8] hover:bg-[#1D4ED8]"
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
              <p className="text-xs text-[#5C5C58]">
                {CATEGORY_LABELS[product.category]} · {product.sku} · {product.fit}
              </p>
              <a
                href={`/care/${encodeURIComponent(product.sku)}`}
                onClick={(e) => {
                  e.preventDefault();
                  window.history.pushState({}, '', `/care/${encodeURIComponent(product.sku)}`);
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }}
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Hướng dẫn giặt &amp; Đổi size ({product.sku})
              </a>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const refParam = profile?.referralCode ? `?ref=${encodeURIComponent(profile.referralCode)}` : '';
                  const shareUrl = `${window.location.origin}${window.location.pathname}${refParam}`;
                  navigator.clipboard?.writeText(shareUrl).catch(() => {});
                  notify(profile?.referralCode ? `Đã sao chép link giới thiệu (${profile.referralCode}).` : 'Đã sao chép đường dẫn sản phẩm.', 'success');
                }}
                aria-label="Chia sẻ sản phẩm"
                title="Sao chép link chia sẻ / giới thiệu"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E4E4E0] bg-white text-[#5C5C58] hover:border-[#141413] hover:text-[#141413]"
              >
                <Share2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                aria-label={isWishlisted ? 'Bỏ khỏi yêu thích' : 'Lưu vào yêu thích'}
                className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  isWishlisted
                    ? 'border-rose-200 bg-rose-50 text-rose-600'
                    : 'border-[#E4E4E0] bg-white text-[#5C5C58] hover:border-[#141413] hover:text-[#141413]'
                }`}
              >
                <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
              </button>
            </div>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#141413] sm:text-3xl">
            {product.name}
          </h1>

          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono text-2xl font-semibold text-[#141413] tabular-nums">
              {formatVND(product.price)}
            </span>
            {Number(product.compareAtPrice) > product.price && (
              <span className="font-mono text-sm text-[#5C5C58] line-through tabular-nums">
                {formatVND(product.compareAtPrice!)}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#5C5C58] tabular-nums">
            <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
            <span className="font-semibold text-[#141413]">{summary.count > 0 ? summary.avg : product.ratingAvg}</span>
            <span>·</span>
            <span>{summary.count > 0 ? summary.count : product.ratingCount} đánh giá</span>
            <span>·</span>
            <span className={variantStock === 0 ? 'font-semibold text-red-600' : variantStock <= 10 ? 'font-semibold text-amber-700' : ''}>
              {variantStock > 0 ? `Còn ${variantStock} áo (${selectedColor} / ${selectedSize})` : 'Hết hàng biến thể này'}
            </span>
          </div>

          <p className="mt-5 text-[15px] leading-relaxed text-[#5C5C58]">
            {product.description}
          </p>

          <div className="mt-6 space-y-5 border-t border-[#E4E4E0] pt-6">
            {/* Colors */}
            <div>
              <span className="text-xs font-semibold text-[#141413]">
                Màu sắc: <span className="font-normal text-[#5C5C58]">{selectedColor}</span>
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
                          ? 'border-[#141413] bg-[#141413] text-white'
                          : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: c.hex }}
                        aria-hidden="true"
                      />
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sizes */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141413]">Chọn kích cỡ</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setTryOnOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#1D4ED8]/30 bg-[#1D4ED8]/5 px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8]/10"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    Thử áo AI lên dáng
                  </button>
                  <button
                    type="button"
                    onClick={() => setSizeGuideOpen(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                    Gợi ý size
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
                            ? 'border-[#E4E4E0] bg-[#F7F7F5] text-[#A1A19B] line-through'
                            : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413]'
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
                  onSelectSize={(nextSize) => {
                    setSelectedSize(nextSize);
                    notify(`Đã chọn nhanh Size ${nextSize}.`, 'info');
                  }}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F7F7F5] px-3 py-2 text-[11px] text-[#5C5C58]">
                <span>
                  Giao dự kiến TP.HCM: <strong className="text-[#141413]">{estimateDeliveryWindow('TP. Hồ Chí Minh').daysLabel}</strong> · Toàn quốc: <strong className="text-[#141413]">{estimateDeliveryWindow('Hà Nội').daysLabel}</strong>
                </span>
                {(() => {
                  const selStock = getVariantStock(product, selectedColor, selectedSize);
                  return selStock > 0 && selStock <= 5 ? (
                    <span className="font-semibold text-rose-600">Chỉ còn {selStock} chiếc size {selectedSize}</span>
                  ) : (
                    <span className="text-emerald-700 font-medium">Bảo hành 90 ngày · Đổi size 14 ngày</span>
                  );
                })()}
              </div>
              {variantStock <= 2 &&
                (altSuggestions.sameColorSizes.length > 0 ||
                  altSuggestions.otherColorsWithSelectedSize.length > 0) && (
                  <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                    <p className="font-bold text-amber-900">
                      {variantStock === 0
                        ? `Màu ${selectedColor} · Size ${selectedSize} tạm hết — Chọn nhanh phiên bản còn hàng:`
                        : `Chỉ còn ${variantStock} áo — Các size/màu khác còn sẵn nhiều:`}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {altSuggestions.sameColorSizes.map((item) => (
                        <button
                          key={`alt-sz-${item.size}`}
                          type="button"
                          onClick={() => setSelectedSize(item.size)}
                          className="inline-flex h-7 items-center rounded-md border border-amber-300 bg-white px-2.5 font-mono text-[11px] font-bold text-[#141413] hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                        >
                          Size {item.size} (còn {item.stock})
                        </button>
                      ))}
                      {altSuggestions.otherColorsWithSelectedSize.map((item) => (
                        <button
                          key={`alt-col-${item.color}`}
                          type="button"
                          onClick={() => setSelectedColor(item.color)}
                          className="inline-flex h-7 items-center rounded-md border border-blue-200 bg-white px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-[#EFF6FF]"
                        >
                          Màu {item.color} · {selectedSize} (còn {item.stock})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>

            {/* Quantity + Wholesale */}
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold text-[#141413]">Số lượng</span>
                <div className="inline-flex items-center rounded-lg border border-[#E4E4E0] bg-white">
                  <button
                    type="button"
                    disabled={variantStock <= 0 || qty <= 1}
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    aria-label="Giảm số lượng"
                    className="inline-flex h-10 w-10 items-center justify-center text-[#141413] hover:bg-[#F7F7F5] disabled:opacity-40"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    id="pdp-qty"
                    type="number"
                    min={1}
                    max={maxBuyQty}
                    aria-label="Số lượng mua"
                    value={qty}
                    onChange={(e) => setQty(Math.min(maxBuyQty, Math.max(1, Math.floor(Number(e.target.value) || 1))))}
                    className="h-10 w-14 bg-transparent text-center font-mono text-xs font-semibold text-[#141413] tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={variantStock <= 0 || qty >= maxBuyQty}
                    onClick={() => setQty((q) => Math.min(maxBuyQty, q + 1))}
                    aria-label="Tăng số lượng"
                    className="inline-flex h-10 w-10 items-center justify-center text-[#141413] hover:bg-[#F7F7F5] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {currentTier.discount > 0 && (
                  <span className="text-xs font-semibold text-emerald-700">
                    {currentTier.label} · Tiết kiệm {formatVND(currentTier.discount)}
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
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/10 text-[#1D4ED8]'
                            : 'border-[#E4E4E0] bg-white text-[#5C5C58] hover:border-[#141413] hover:text-[#141413]'
                        }`}
                      >
                        {n} áo{n >= 5 ? ' (Sỉ)' : ''}
                      </button>
                    ))}
                </div>
              )}
              {variantStock > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#1D4ED8]/20 bg-[#EFF6FF]/60 px-3.5 py-2.5 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-semibold text-[#141413]">
                      Tạm tính: <span className="font-mono text-[#1D4ED8]">{formatVND(orderOptimizer.subtotalAfterCombo)}</span>
                      {orderOptimizer.comboDiscount > 0 && (
                        <span className="ml-1.5 text-emerald-700">
                          (Đã giảm {formatVND(orderOptimizer.comboDiscount)})
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-[#52525B]">
                      {orderOptimizer.qualifiesFreeShip
                        ? 'Đã đạt điều kiện Freeship toàn quốc.'
                        : `Còn thiếu ${formatVND(orderOptimizer.freeshipGap)} để đạt Freeship.`}
                    </p>
                  </div>
                  {orderOptimizer.nextTargetQty !== null && (
                    <button
                      type="button"
                      onClick={() => setQty(orderOptimizer.nextTargetQty!)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      Chọn {orderOptimizer.nextTargetQty} áo ({orderOptimizer.nextTargetLabel})
                    </button>
                  )}
                </div>
              )}
            </div>

            {variantStock > 0 ? (
              <div className="space-y-2 pt-2">
                <div className="hidden gap-3 sm:flex">
                  <button
                    type="button"
                    onClick={() => handleAddToCart(false)}
                    className="h-12 flex-1 rounded-lg bg-[#141413] text-sm font-semibold text-white transition-colors hover:bg-[#2a2a28]"
                  >
                    Thêm vào giỏ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddToCart(true)}
                    className="h-12 flex-1 rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                  >
                    Mua ngay
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await downloadStoryCardPng({
                        product,
                        brandName: shopInfo.brandName,
                        selectedColor,
                        referralCode: profile?.referralCode || '',
                      });
                      notify(
                        ok ? 'Đã tải ảnh Story 9:16 sẵn sàng đăng IG / TikTok!' : 'Không tạo được ảnh Story, thử lại sau.',
                        ok ? 'success' : 'error',
                      );
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Tải ảnh Story 9:16
                  </button>
                  {onOpenGroupOrder && (
                    <button
                      type="button"
                      onClick={() => onOpenGroupOrder(product)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1D4ED8]/30 bg-blue-50 px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-100"
                    >
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      Mua chung chia size
                    </button>
                  )}
                </div>

                {crossSell[0] && (
                  <div className="mt-2 rounded-xl border border-[#1D4ED8]/20 bg-[#F8FAFC] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-bold text-[#141413]">
                        Chốt kèm để giảm Combo {shopInfo.combo2DiscountPct || 5}%
                        {shopInfo.freeShipThreshold > 0 && product.price < shopInfo.freeShipThreshold
                          ? ' & Freeship'
                          : ''}
                      </p>
                      <span className="font-mono text-[10px] font-bold text-[#1D4ED8]">+1 áo</span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E0] bg-[#ECECE8]">
                        <ProductImage src={crossSell[0].imageUrl} alt={crossSell[0].name} className="h-full w-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#141413]">{crossSell[0].name}</p>
                        <p className="font-mono text-[11px] text-[#52525B] tabular-nums">
                          {formatVND(crossSell[0].price)}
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
                        className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[#141413] px-2.5 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
                      >
                        Thêm cả cặp
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowOptionalRestock((s) => !s)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C5C58] hover:text-[#1D4ED8]"
                >
                  <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                  {showOptionalRestock
                    ? 'Ẩn đăng ký nhắc khi về lô mới'
                    : 'Cần thêm số lượng hoặc chờ lô mới? Nhắc tôi khi về hàng'}
                </button>
              </div>
            ) : null}

            {(variantStock <= 0 || showOptionalRestock) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4">
                <div className="flex items-center gap-2">
                  <BellRing className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <h3 className="text-xs font-bold text-[#141413]">
                    Nhắc tôi khi có hàng lại ({selectedColor} · Size {selectedSize})
                  </h3>
                </div>
                {isVariantRestockSaved ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-emerald-700">
                      Đã lưu đăng ký! Shop sẽ gửi thông báo ngay khi nhập thêm size {selectedSize}.
                    </p>
                    <button
                      type="button"
                      onClick={() => setRestockSavedKey('reset')}
                      className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                    >
                      Đăng ký SĐT/Email khác
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleRestockSubmit} className="mt-2.5 space-y-2">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="tel"
                        value={restockPhone}
                        onChange={(e) => setRestockPhone(e.target.value)}
                        placeholder="Số điện thoại / Zalo"
                        aria-label="Số điện thoại nhận thông báo có hàng lại"
                        className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                      />
                      <input
                        type="email"
                        value={restockEmail}
                        onChange={(e) => setRestockEmail(e.target.value)}
                        placeholder="Hoặc Email của bạn"
                        aria-label="Email nhận thông báo có hàng lại"
                        className="h-10 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:outline-none"
                      />
                    </div>
                    {restockError && <p className="text-xs text-red-600">{restockError}</p>}
                    <button
                      type="submit"
                      disabled={restockSubmitting}
                      className="h-10 w-full rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                    >
                      {restockSubmitting ? 'Đang đăng ký...' : 'Báo tôi ngay khi về hàng'}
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

          <dl className="mt-6 space-y-2 border-t border-[#E4E4E0] pt-5 text-xs text-[#5C5C58]">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <dd>Chất liệu: {product.material}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <dd>Đổi size miễn phí trong {shopInfo.returnDays} ngày toàn quốc</dd>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <dd>
                Combo 2 áo giảm {shopInfo.combo2DiscountPct}%, 3+ áo giảm {shopInfo.combo3DiscountPct}%, Giá sỉ từ 5 áo giảm đến {shopInfo.wholesale20DiscountPct}%
              </dd>
            </div>
          </dl>

          {/* Mobile 2x2 Popup Launchers (replaces vertical AI/Wholesale/Reviews/Q&A scroll on phones) */}
          <div className="mt-5 grid grid-cols-2 gap-2.5 md:hidden">
            <button
              type="button"
              onClick={() => setMobileSection('ai')}
              className="flex items-start gap-2.5 rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/60 p-3 text-left transition-colors hover:border-[#1D4ED8]"
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413]">AI Stylist &amp; Size</p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">Phối đồ &amp; gợi ý size</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileSection('wholesale')}
              className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-3 text-left transition-colors hover:border-[#141413]"
            >
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413]">Giá sỉ &amp; Đồng phục</p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">Từ {wholesaleTiers[0]?.minQty || 5}+ áo · Đặt in</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileSection('reviews')}
              className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-white p-3 text-left transition-colors hover:border-[#141413]"
            >
              <Star className="mt-0.5 h-4 w-4 shrink-0 fill-amber-500 text-amber-500" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413]">Đánh giá ({displayRatingCount})</p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">{displayRating}/5.0 · Viết nhận xét</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMobileSection('qa')}
              className="flex items-start gap-2.5 rounded-xl border border-[#E4E4E0] bg-white p-3 text-left transition-colors hover:border-[#141413]"
            >
              <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#141413]">Hỏi đáp ({questions.length}) &amp; Mua kèm</p>
                <p className="mt-0.5 truncate text-[11px] text-[#5C5C58]">Hỏi shop · Phối {crossSell.length} áo</p>
              </div>
            </button>
          </div>

          {/* AI Stylist Module (desktop inline) */}
          <div className="mt-6 hidden md:block">
            {renderAiStylistBlock('')}
          </div>

          {/* AI Personalized Size Advisor (desktop inline) */}
          <div className="mt-3 hidden md:block">
            {renderAiSizeAdvisorBlock(false)}
          </div>
        </div>
      </div>

      {/* Reviews Section (desktop inline) */}
      <section className="mt-16 hidden border-t border-[#E4E4E0] pt-12 md:block" aria-labelledby="reviews-heading">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 id="reviews-heading" className="font-display text-2xl font-bold text-[#141413]">
              Đánh giá sản phẩm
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
        <section className="mt-16 hidden border-t border-[#E4E4E0] pt-12 md:block" aria-labelledby="bundle-heading">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="bundle-heading" className="font-display text-2xl font-bold text-[#141413]">
                Phối đồ &amp; mua kèm
              </h2>
              <p className="mt-1 text-sm text-[#5C5C58]">
                Gợi ý mẫu áo hợp tone để đạt mức freeship từ {formatVND(shopInfo.freeShipThreshold || 499000)}.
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
        title="AI Stylist & Tư vấn size"
        subtitle={`${product.name} · ${selectedColor}`}
      >
        <div className="space-y-3">
          {renderAiStylistBlock('-mob')}
          {renderAiSizeAdvisorBlock(true)}
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileSection === 'wholesale'}
        onClose={() => setMobileSection('none')}
        title="Giá sỉ & Đặt đồng phục"
        subtitle="Chiết khấu tự động theo số lượng mua"
      >
        {renderWholesaleBlock(() => setMobileSection('none'))}
      </MobileSheet>

      <MobileSheet
        open={mobileSection === 'reviews'}
        onClose={() => setMobileSection('none')}
        title={`Đánh giá sản phẩm (${displayRatingCount})`}
        subtitle={`${displayRating}/5.0 sao · Đánh giá thực tế từ khách hàng`}
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E4E4E0] bg-white p-4">
            {renderReviewsSummaryStats()}
          </div>
          {renderReviewsListBlock()}
          {renderReviewFormBlock('-mob')}
        </div>
      </MobileSheet>

      <MobileSheet
        open={mobileSection === 'qa'}
        onClose={() => setMobileSection('none')}
        title="Hỏi đáp & Phối đồ mua kèm"
        subtitle={`Đặt câu hỏi cho ${shopInfo.brandName || 'SỢI STORE'} (${questions.length})`}
      >
        <div className="space-y-4">
          {renderQaBlock()}
          {crossSell.length > 0 && (
            <div>
              <h3 className="mb-2.5 font-display text-sm font-bold text-[#141413]">
                Phối đồ &amp; mua kèm (Freeship từ {formatVND(shopInfo.freeShipThreshold || 499000)})
              </h3>
              {renderCrossSellGrid(true)}
            </div>
          )}
        </div>
      </MobileSheet>

      {/* Mobile Sticky Buy Bar */}
      <div className="fixed bottom-[calc(54px+max(env(safe-area-inset-bottom,0px),12px))] left-0 right-0 z-20 flex items-center gap-2.5 border-t border-[#E3DDD2] bg-[#FAF8F4]/95 px-4 py-2.5 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur-md md:hidden">
        <div className="min-w-0 shrink">
          <p className="truncate text-[11px] font-semibold text-[#5C5C58]">
            {selectedColor} · Size {selectedSize}
          </p>
          <p className="font-mono text-sm font-bold text-[#141413] tabular-nums">
            {formatVND(product.price * qty)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleAddToCart(false)}
          disabled={variantStock <= 0}
          className="h-11 flex-1 rounded-lg border border-[#141413] bg-white px-3 text-xs font-semibold text-[#141413] disabled:opacity-40 whitespace-nowrap"
        >
          Thêm vào giỏ
        </button>
        <button
          type="button"
          onClick={() => handleAddToCart(true)}
          disabled={variantStock <= 0}
          className="h-11 flex-1 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white disabled:opacity-40 whitespace-nowrap"
        >
          Mua ngay
        </button>
      </div>

      <SizeGuideModal
        open={sizeGuideOpen}
        onClose={() => setSizeGuideOpen(false)}
        fit={product.fit}
        availableSizes={product.sizes}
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
              notify(`Size ${size} màu ${selectedColor} hiện đang hết hàng.`, 'error');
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
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(3.5rem+env(safe-area-inset-top,0px))] backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={`Xem ảnh phóng to ${product.name}`}
            onClick={() => setLightboxOpen(false)}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="Đóng xem ảnh phóng to"
              className="absolute right-[max(1rem,env(safe-area-inset-right,0px))] top-[calc(1rem+env(safe-area-inset-top,0px))] inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-[#141413] shadow-md hover:bg-white"
            >
              <X className="h-5 w-5" />
            </button>
            <div
              className="soi-modal-in flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-5.5rem)] max-w-3xl items-center justify-center overflow-hidden rounded-2xl bg-[#F3EFE7] p-1 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <ProductImage
                src={activeImageUrl}
                alt={`${product.name} - ${selectedColor}`}
                className="block h-auto max-h-[calc(100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px)-6rem)] w-auto max-w-full rounded-xl object-contain"
              />
            </div>
          </div>,
          document.body,
        )}

      {videoModalOpen && videoEmbed && typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={`Video mặc thật ${product.name}`}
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
                  aria-label="Đóng video mặc thật"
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
