import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Droplets,
  Flame,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Award,
  Star,
  Sun,
  Wind,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatVND } from '../utils/commerce';
import { BrandLogo } from './BrandLogo';
import { ProductImage } from './ProductImage';
import { ToastStack } from './ToastStack';

interface CareGuidePageProps {
  sku: string;
  onBackToStore: () => void;
}

export function CareGuidePage({ sku, onBackToStore }: CareGuidePageProps) {
  const { products, shopInfo, submitGuestReturnRequest, submitReview, user, signInWithGoogle, notify } = useApp();
  const brandName = shopInfo.brandName || 'SỢI STORE';

  const matchedProduct = useMemo(() => {
    const clean = (sku || '').trim().toUpperCase();
    if (!clean) return products[0] || null;
    return (
      products.find((p) => p.sku.toUpperCase() === clean) ||
      products.find((p) => p.id.toUpperCase() === clean) ||
      products[0] ||
      null
    );
  }, [products, sku]);

  // Quick Size Exchange modal/panel state
  const [showExchange, setShowExchange] = useState(false);
  const [exOrderCode, setExOrderCode] = useState('');
  const [exPhone, setExPhone] = useState('');
  const [exName, setExName] = useState('');
  const [exSize, setExSize] = useState<'S' | 'M' | 'L' | 'XL' | 'XXL'>('L');
  const [exSubmitting, setExSubmitting] = useState(false);
  const [exDone, setExDone] = useState(false);

  // Quick Review panel state
  const [showReview, setShowReview] = useState(false);
  const [revRating, setRevRating] = useState(5);
  const [revSize, setRevSize] = useState<'S' | 'M' | 'L' | 'XL' | 'XXL'>('M');
  const [revComment, setRevComment] = useState('');
  const [revSubmitting, setRevSubmitting] = useState(false);
  const [revDone, setRevDone] = useState(false);

  const handleExchangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exOrderCode.trim() || !exPhone.trim()) {
      notify('Vui lòng nhập mã đơn hàng và số điện thoại đặt hàng.', 'error');
      return;
    }
    setExSubmitting(true);
    try {
      await submitGuestReturnRequest({
        orderCode: exOrderCode.trim().toUpperCase(),
        customerName: exName.trim() || 'Khách hàng quét QR',
        customerPhone: exPhone.trim(),
        type: 'exchange',
        requestedSize: exSize,
        reason: `Yêu cầu đổi sang size ${exSize} cho mã ${matchedProduct?.sku || sku || 'áo thun'} từ trang QR tag áo.`,
      });
      setExDone(true);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Không thể gửi yêu cầu đổi size lúc này. Vui lòng nhắn trực tiếp hotline shop.',
        'error',
      );
    } finally {
      setExSubmitting(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedProduct) return;
    if (!user) {
      await signInWithGoogle();
      return;
    }
    if (revComment.trim().length < 5) {
      notify('Vui lòng chia sẻ cảm nhận tối thiểu 5 ký tự.', 'error');
      return;
    }
    setRevSubmitting(true);
    try {
      await submitReview({
        productId: matchedProduct.id,
        rating: revRating,
        comment: revComment.trim(),
        sizePurchased: revSize,
      });
      setRevDone(true);
      setRevComment('');
    } catch {
      notify('Không thể gửi đánh giá lúc này.', 'error');
    } finally {
      setRevSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#141413] dark:bg-[#09090B] dark:text-zinc-100">
      <ToastStack />
      <header className="sticky top-0 z-30 border-b border-[#E3DDD2] bg-[#FAF8F4]/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md dark:border-zinc-800 dark:bg-[#09090B]/95">
        <div className="mx-auto flex min-h-[56px] max-w-4xl items-center justify-between gap-4 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:min-h-[64px] sm:px-6">
          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex h-10 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-[#5C5C58] hover:text-[#141413] dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Về cửa hàng
          </button>
          <BrandLogo brandName={brandName} size="default" />
          <span className="inline-flex items-center gap-1 rounded-md border border-[#E3DDD2] bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
            <QrCode className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
            {(sku || matchedProduct?.sku || 'CARE').toUpperCase()}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8 pb-20 sm:px-6">
        {/* Product hero card */}
        <section className="overflow-hidden rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-[#111113]">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-12 sm:items-center">
            {matchedProduct && (
              <div className="aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#F3EFE7] sm:col-span-4 dark:bg-zinc-900">
                <ProductImage
                  src={matchedProduct.imageUrl}
                  alt={matchedProduct.name}
                  className="h-full w-full"
                  priority
                />
              </div>
            )}
            <div className={matchedProduct ? 'space-y-2.5 sm:col-span-8' : 'space-y-2.5 sm:col-span-12'}>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400">
                <Award className="h-3.5 w-3.5" aria-hidden="true" />
                Hướng dẫn bảo quản &amp; hậu mãi chính hãng {brandName}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#141413] sm:text-3xl dark:text-zinc-50">
                {matchedProduct ? matchedProduct.name : `Chăm sóc áo Cotton 250–300GSM (${sku || 'SOI'})`}
              </h1>
              <p className="text-sm leading-relaxed text-[#5C5C58] dark:text-zinc-400">
                {matchedProduct
                  ? `Chất liệu: ${matchedProduct.material} · Phom dáng: ${matchedProduct.fit} · Giá niêm yết: ${formatVND(matchedProduct.price)}.`
                  : 'Dành riêng cho các dòng áo thun Heavyweight Cotton 250–300GSM giữ form đứng dáng và hạn chế xù lông.'}
              </p>
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowReview((v) => !v);
                    setShowExchange(false);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                >
                  <Star className="h-4 w-4" aria-hidden="true" />
                  Đánh giá sản phẩm
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExchange((v) => !v);
                    setShowReview(false);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#141413] bg-white px-4 text-xs font-semibold text-[#141413] hover:bg-[#141413] hover:text-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Đổi size trong 7 ngày
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Review Drawer/Card */}
        {showReview && (
          <section className="rounded-2xl border border-[#1D4ED8]/30 bg-white p-5 sm:p-6 dark:border-blue-500/40 dark:bg-[#111113]">
            <h2 className="font-display text-lg font-bold text-[#141413] dark:text-zinc-50">
              Đánh giá trải nghiệm áo {matchedProduct?.name || ''}
            </h2>
            {revDone ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Cảm ơn bạn đã gửi đánh giá cho {brandName}!
              </div>
            ) : (
              <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setRevRating(n)}
                        className={`h-9 w-9 rounded-lg border text-sm font-bold ${
                          n <= revRating ? 'border-amber-400 bg-amber-50 text-amber-600 dark:border-amber-500/60 dark:bg-amber-950/50 dark:text-amber-400' : 'border-[#E3DDD2] text-[#9A968F] dark:border-zinc-700 dark:text-zinc-500'
                        }`}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <select
                    value={revSize}
                    onChange={(e) => setRevSize(e.target.value as 'S' | 'M' | 'L' | 'XL' | 'XXL')}
                    className="h-9 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => (
                      <option key={sz} value={sz}>Size đã mua: {sz}</option>
                    ))}
                  </select>
                </div>
                <textarea
                  rows={3}
                  value={revComment}
                  onChange={(e) => setRevComment(e.target.value)}
                  placeholder="Chất vải 250–300GSM mặc có thoáng mát, form áo vừa ý bạn không?"
                  className="w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-3 text-sm focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:bg-zinc-900"
                />
                <button
                  type="submit"
                  disabled={revSubmitting}
                  className="h-10 rounded-xl bg-[#1D4ED8] px-5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {!user ? 'Đăng nhập Google để gửi đánh giá' : revSubmitting ? 'Đang gửi...' : 'Gửi đánh giá ngay'}
                </button>
              </form>
            )}
          </section>
        )}

        {/* Quick Size Exchange Card */}
        {showExchange && (
          <section className="rounded-2xl border border-[#1D4ED8]/30 bg-white p-5 sm:p-6 dark:border-blue-500/40 dark:bg-[#111113]">
            <h2 className="font-display text-lg font-bold text-[#141413] dark:text-zinc-50">
              Yêu cầu đổi size nhanh (Miễn phí 7 ngày)
            </h2>
            {exDone ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Đã tiếp nhận yêu cầu đổi size! CSKH {brandName} sẽ liên hệ xác nhận trong 2 giờ làm việc.
              </div>
            ) : (
              <form onSubmit={handleExchangeSubmit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  required
                  value={exOrderCode}
                  onChange={(e) => setExOrderCode(e.target.value.toUpperCase())}
                  placeholder="Mã đơn hàng (VD: SOI-2026...)"
                  className="h-10 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 font-mono text-xs uppercase dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500"
                />
                <input
                  required
                  value={exPhone}
                  onChange={(e) => setExPhone(e.target.value)}
                  placeholder="Số điện thoại đặt hàng *"
                  className="h-10 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500"
                />
                <input
                  value={exName}
                  onChange={(e) => setExName(e.target.value)}
                  placeholder="Họ và tên của bạn"
                  className="h-10 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder-zinc-500"
                />
                <select
                  value={exSize}
                  onChange={(e) => setExSize(e.target.value as 'S' | 'M' | 'L' | 'XL' | 'XXL')}
                  className="h-10 rounded-lg border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs font-semibold dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {(['S', 'M', 'L', 'XL', 'XXL'] as const).map((sz) => (
                    <option key={sz} value={sz}>Đổi sang Size {sz}</option>
                  ))}
                </select>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={exSubmitting}
                    className="h-10 rounded-xl bg-[#141413] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-zinc-200"
                  >
                    {exSubmitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu đổi size'}
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        {/* Cotton 250-300GSM Care Steps */}
        <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-[#111113]">
          <h2 className="font-display text-lg font-bold text-[#141413] dark:text-zinc-50">
            4 quy tắc vàng giặt &amp; bảo quản áo Cotton 250–300GSM
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              {
                icon: Droplets,
                title: '1. Giặt nước lạnh ≤ 30°C & lộn trái áo',
                desc: 'Luôn lộn mặt trái trước khi cho vào túi giặt. Chọn chế độ giặt nhẹ, không dùng chất tẩy mạnh hoặc nước xả làm mềm vải quá nhiều để giữ độ đanh của sợi cotton 250–300GSM.',
              },
              {
                icon: Wind,
                title: '2. Không vắt xoắn mạnh & hạn chế sấy nhiệt cao',
                desc: 'Vắt nhẹ chế độ 600–800 vòng/phút. Tránh máy sấy nhiệt độ cao vì dễ làm co rút cổ bo rib và phai sắc độ vải nhuộm tự nhiên.',
              },
              {
                icon: Sun,
                title: '3. Phơi ngang thân áo trong bóng râm thoáng gió',
                desc: 'Nên vắt ngang áo qua thanh phơi thay vì treo móc nhỏ qua cổ áo khi áo còn nặng nước — cách này giúp cổ áo không bao giờ bị giãn chảy.',
              },
              {
                icon: Flame,
                title: '4. Ủi hơi nước mặt trái ở mức nhiệt trung bình',
                desc: 'Ủi ở mức Cotton trung bình (≤ 150°C), tuyệt đối không đặt bàn ủi trực tiếp lên vùng hình in lụa hoặc nhãn dệt cổ áo.',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.title} className="rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-4 dark:border-zinc-800 dark:bg-[#18181B]">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#1D4ED8] shadow-xs dark:bg-zinc-900 dark:text-blue-400">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <h3 className="font-display text-sm font-bold text-[#141413] dark:text-zinc-50">{step.title}</h3>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#5C5C58] dark:text-zinc-400">{step.desc}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-300">
            <span className="inline-flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              Bảo hành đường may &amp; bo cổ 7 ngày · Hỗ trợ đổi size tận nơi toàn quốc.
            </span>
            <span className="font-mono font-bold">Hotline: {shopInfo.hotline}</span>
          </div>
        </section>
      </main>
    </div>
  );
}
