import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Heart, ImagePlus, Ruler, Sparkles, Star, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  CATEGORY_LABELS,
  computeRatingSummary,
  formatVND,
  getVariantStock,
} from '../utils/commerce';
import type { Product, SizeOption } from '../types';
import { ProductImage } from './ProductImage';
import { SizeGuideModal } from './SizeGuideModal';

interface ProductDetailViewProps {
  product: Product;
  onBack: () => void;
  onCheckoutNow: () => void;
  onSelectProduct?: (productId: string) => void;
}

export function ProductDetailView({
  product,
  onBack,
  onCheckoutNow,
  onSelectProduct,
}: ProductDetailViewProps) {
  const {
    products,
    reviews,
    user,
    wishlistIds,
    toggleWishlist,
    markProductViewed,
    signInWithGoogle,
    addToCart,
    submitReview,
    catalogFromSeed,
    notify,
  } = useApp();
  const [selectedColor, setSelectedColor] = useState(product.colors[0]?.name || 'Mặc định');
  const [selectedSize, setSelectedSize] = useState<SizeOption>(product.sizes[1] || product.sizes[0] || 'M');
  const [qty, setQty] = useState(1);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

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
    setSelectedColor(product.colors[0]?.name || 'Mặc định');
    const defaultSize = product.sizes[1] || product.sizes[0] || 'M';
    setSelectedSize(defaultSize);
    setSizePurchased(defaultSize);
    setQty(1);
    setStylistData(null);
    setStylistError('');
  }, [product.id, product.colors, product.sizes, markProductViewed]);

  const activeColor = product.colors.find((c) => c.name === selectedColor) || product.colors[0];
  const activeImageUrl = activeColor?.imageUrl || product.imageUrl;
  const variantStock = getVariantStock(product, selectedColor, selectedSize);
  const isWishlisted = wishlistIds.includes(product.id);

  const crossSell = useMemo(
    () => products.filter((p) => p.id !== product.id).slice(0, 3),
    [products, product.id],
  );

  const productReviews = reviews.filter((r) => r.productId === product.id && r.visible);
  const summary = computeRatingSummary(productReviews);

  const handleAddToCart = async (buyNow = false) => {
    if (variantStock <= 0) return;
    await addToCart(product, selectedSize, selectedColor, Math.min(qty, variantStock), activeImageUrl);
    if (buyNow) onCheckoutNow();
  };

  const handleUploadReviewImage = async (file: File | undefined) => {
    if (!file) return;
    setReviewError('');
    setUploadingReviewImg(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
        reader.readAsDataURL(file);
      });
      const resp = await fetch('/api/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) throw new Error(data.error || 'Tải ảnh thất bại.');
      setReviewImageUrl(data.url);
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
    if (catalogFromSeed) {
      setReviewError('Vui lòng đồng bộ dữ liệu mẫu sản phẩm trong Cổng quản lý trước khi lưu đánh giá lên cơ sở dữ liệu.');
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

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 md:py-10 md:pb-16 lg:px-8">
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
          <div className="aspect-[4/3] overflow-hidden rounded-xl border border-[#E4E4E0] bg-[#ECECE8]">
            <ProductImage
              src={activeImageUrl}
              secondarySrc={activeColor?.imageUrl ? undefined : product.secondaryImageUrl}
              alt={`${product.name} - ${selectedColor}`}
              className="h-full w-full"
            />
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-[#5C5C58]">
              {CATEGORY_LABELS[product.category]} · {product.sku} · {product.fit}
            </p>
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
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#141413] sm:text-3xl">
            {product.name}
          </h1>

          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono text-2xl font-semibold text-[#141413] tabular-nums">
              {formatVND(product.price)}
            </span>
            {product.compareAtPrice && product.compareAtPrice > product.price && (
              <span className="font-mono text-sm text-[#5C5C58] line-through tabular-nums">
                {formatVND(product.compareAtPrice)}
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#141413]">Chọn kích cỡ</span>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
                  Gợi ý size
                </button>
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
            </div>

            {/* Quantity */}
            <div className="flex items-center gap-4">
              <label htmlFor="pdp-qty" className="text-xs font-semibold text-[#141413]">
                Số lượng
              </label>
              <select
                id="pdp-qty"
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className="h-11 rounded-lg border border-[#E4E4E0] bg-white px-3 font-mono text-xs font-semibold text-[#141413]"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden gap-3 pt-2 sm:flex">
              <button
                type="button"
                disabled={variantStock <= 0}
                onClick={() => handleAddToCart(false)}
                className="h-12 flex-1 rounded-lg bg-[#141413] text-sm font-semibold text-white transition-colors hover:bg-[#2a2a28] disabled:opacity-40"
              >
                Thêm vào giỏ
              </button>
              <button
                type="button"
                disabled={variantStock <= 0}
                onClick={() => handleAddToCart(true)}
                className="h-12 flex-1 rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-40"
              >
                Mua ngay
              </button>
            </div>
          </div>

          <dl className="mt-6 space-y-2 border-t border-[#E4E4E0] pt-5 text-xs text-[#5C5C58]">
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <dd>Chất liệu: {product.material}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <dd>Đổi size miễn phí trong 30 ngày toàn quốc</dd>
            </div>
            <div className="flex items-center gap-2">
              <Check className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <dd>Combo tự chọn: 2 áo giảm 10%, 3+ áo giảm 15%</dd>
            </div>
          </dl>

          {/* AI Stylist Module */}
          <div className="mt-6 rounded-xl border border-[#E4E4E0] bg-white p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-[#141413]">AI Stylist gợi ý phối đồ</h2>
            </div>
            <p className="mt-1 text-xs text-[#5C5C58]">
              Nhập dịp mặc để nhận 3 set đồ phù hợp với mẫu áo & màu {selectedColor}.
            </p>
            <form onSubmit={handleAskStylist} className="mt-3 flex gap-2">
              <label htmlFor="stylist-occasion" className="sr-only">Dịp mặc</label>
              <input
                id="stylist-occasion"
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
        </div>
      </div>

      {/* Reviews Section */}
      <section className="mt-16 border-t border-[#E4E4E0] pt-12" aria-labelledby="reviews-heading">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 id="reviews-heading" className="font-display text-2xl font-bold text-[#141413]">
              Đánh giá sản phẩm
            </h2>
            <div className="mt-4 flex items-baseline gap-3">
              <span className="font-mono text-4xl font-bold text-[#141413] tabular-nums">
                {summary.count > 0 ? summary.avg : product.ratingAvg}
              </span>
              <span className="text-sm text-[#5C5C58]">/ 5.0 · {summary.count} nhận xét</span>
            </div>

            <div className="mt-5 space-y-2">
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

            {/* Review Form */}
            <form onSubmit={handleSubmitReview} className="mt-8 rounded-xl border border-[#E4E4E0] bg-white p-5">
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
                    <label htmlFor="review-size" className="block text-xs text-[#5C5C58]">
                      Size đã mua
                    </label>
                    <select
                      id="review-size"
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
                    <label htmlFor="review-comment" className="block text-xs text-[#5C5C58]">
                      Nhận xét (+20 điểm thưởng)
                    </label>
                    <textarea
                      id="review-comment"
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
          </div>

          <div className="lg:col-span-8">
            {productReviews.length === 0 ? (
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-8 text-center text-sm text-[#5C5C58]">
                Chưa có đánh giá nào cho sản phẩm này. Hãy là người đầu tiên chia sẻ cảm nhận.
              </div>
            ) : (
              <div className="divide-y divide-[#E4E4E0] rounded-xl border border-[#E4E4E0] bg-white px-6">
                {productReviews.map((rev) => (
                  <article key={rev.id} className="py-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold text-[#141413]">{rev.userName}</span>
                        <span className="mx-2 text-[#C4C4BF]">·</span>
                        <span className="text-xs text-[#5C5C58]">Đã mua Size {rev.sizePurchased}</span>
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
                        <img src={rev.imageUrl} alt={`Ảnh thực tế từ ${rev.userName}`} className="h-full w-full object-cover" />
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Cross-sell / Outfit Bundle Suggestions */}
      {crossSell.length > 0 && (
        <section className="mt-16 border-t border-[#E4E4E0] pt-12" aria-labelledby="bundle-heading">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="bundle-heading" className="font-display text-2xl font-bold text-[#141413]">
                Phối đồ & mua kèm
              </h2>
              <p className="mt-1 text-sm text-[#5C5C58]">
                Gợi ý mẫu áo hợp tone để đạt mức freeship từ 499.000₫.
              </p>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-3">
            {crossSell.map((item) => (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#E4E4E0] bg-white"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (onSelectProduct) {
                      onSelectProduct(item.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className="block aspect-[4/3] w-full overflow-hidden bg-[#ECECE8]"
                >
                  <ProductImage
                    src={item.imageUrl}
                    secondarySrc={item.secondaryImageUrl}
                    alt={item.name}
                    className="h-full w-full"
                  />
                </button>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-xs text-[#5C5C58]">{CATEGORY_LABELS[item.category]} · {item.fit}</p>
                  <p className="mt-1 font-display text-sm font-semibold text-[#141413]">{item.name}</p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                    <span className="font-mono text-sm font-semibold text-[#141413] tabular-nums">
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
                      className="inline-flex h-9 items-center rounded-lg border border-[#141413] px-3 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white whitespace-nowrap"
                    >
                      Mua kèm
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Mobile Sticky Buy Bar */}
      <div className="fixed bottom-[56px] left-0 right-0 z-20 flex gap-3 border-t border-[#E4E4E0] bg-white/95 px-4 py-2.5 backdrop-blur-md sm:hidden">
        <button
          type="button"
          onClick={() => handleAddToCart(false)}
          disabled={variantStock <= 0}
          className="h-11 flex-1 rounded-lg border border-[#141413] text-xs font-semibold text-[#141413] disabled:opacity-40"
        >
          Thêm vào giỏ
        </button>
        <button
          type="button"
          onClick={() => handleAddToCart(true)}
          disabled={variantStock <= 0}
          className="h-11 flex-1 rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white disabled:opacity-40"
        >
          Mua ngay · {formatVND(product.price * qty)}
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
    </div>
  );
}
