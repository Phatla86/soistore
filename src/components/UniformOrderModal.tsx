import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ImagePlus, Layers, Upload, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { computeComboDiscount, formatVND, getWholesaleTiers } from '../utils/commerce';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import type { Product, SizeOption, UniformPrintPosition, UniformRequest } from '../types';
import { BodyPortal } from './BodyPortal';
import { ProductImage } from './ProductImage';

interface UniformOrderModalProps {
  open: boolean;
  onClose: () => void;
  initialProduct?: Product | null;
  initialColor?: string;
}

const SIZES: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];
const PRINT_POSITION_LABELS: Record<UniformPrintPosition, string> = {
  front: 'In mặt trước (ngực / giữa áo)',
  back: 'In lưng áo (logo / slogan lớn)',
  both: 'In cả 2 mặt (ngực + lưng)',
};

export function UniformOrderModal({
  open,
  onClose,
  initialProduct,
  initialColor,
}: UniformOrderModalProps) {
  const { user, profile, products, shopInfo, submitUniformRequest, notify } = useApp();

  const activeProducts = useMemo(
    () => products.filter((p) => p.active !== false),
    [products],
  );

  const [productId, setProductId] = useState(
    initialProduct?.id || activeProducts[0]?.id || '',
  );
  const selectedProduct = useMemo(
    () => activeProducts.find((p) => p.id === productId) || activeProducts[0] || null,
    [activeProducts, productId],
  );

  const [color, setColor] = useState(
    initialColor || initialProduct?.colors[0]?.name || 'Đen Obsidian',
  );
  const [printPosition, setPrintPosition] = useState<UniformPrintPosition>('front');
  const [sizes, setSizes] = useState<Record<SizeOption, number>>({
    S: 1,
    M: 2,
    L: 2,
    XL: 0,
    XXL: 0,
  });

  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const logoFileRef = useRef<HTMLInputElement | null>(null);

  const [organizationName, setOrganizationName] = useState('');
  const [customerName, setCustomerName] = useState(
    profile?.displayName || user?.displayName || '',
  );
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(profile?.email || user?.email || '');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRequest, setSubmittedRequest] = useState<UniformRequest | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setUploadError('');
    setSubmittedRequest(null);
    if (initialProduct) {
      setProductId(initialProduct.id);
      setColor(initialColor || initialProduct.colors[0]?.name || 'Mặc định');
    } else if (!productId && activeProducts[0]) {
      setProductId(activeProducts[0].id);
      setColor(activeProducts[0].colors[0]?.name || 'Mặc định');
    }
  }, [open, initialProduct, initialColor, activeProducts, productId]);

  useEffect(() => {
    if (!selectedProduct) return;
    if (selectedProduct.colors.length > 0 && !selectedProduct.colors.some((c) => c.name === color)) {
      setColor(selectedProduct.colors[0].name);
    }
  }, [selectedProduct, color]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const unitPrice = selectedProduct?.price || 299000;
  const totalQty = SIZES.reduce((sum, sz) => sum + Math.max(0, Math.floor(sizes[sz] || 0)), 0);
  const printSurcharge = printPosition === 'both' ? 25000 : 0;
  const effectiveUnitBase = unitPrice + printSurcharge;

  const tier = computeComboDiscount(
    totalQty > 0 ? [{ price: effectiveUnitBase, quantity: totalQty }] : [],
    {
      combo2DiscountPct: shopInfo.combo2DiscountPct,
      combo3DiscountPct: shopInfo.combo3DiscountPct,
      wholesale5DiscountPct: shopInfo.wholesale5DiscountPct,
      wholesale10DiscountPct: shopInfo.wholesale10DiscountPct,
      wholesale20DiscountPct: shopInfo.wholesale20DiscountPct,
    },
  );
  const wholesaleTiers = getWholesaleTiers(shopInfo);
  const estimatedSubtotal = effectiveUnitBase * totalQty;
  const estimatedTotal = Math.max(0, estimatedSubtotal - tier.discount);
  const estimatedUnitPrice = totalQty > 0 ? Math.round(estimatedTotal / totalQty) : effectiveUnitBase;

  const handleSizeChange = (sz: SizeOption, raw: string) => {
    const num = Math.min(200, Math.max(0, Math.floor(Number(raw) || 0)));
    setSizes((prev) => ({ ...prev, [sz]: num }));
  };

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setUploadError('');
    setUploadingLogo(true);
    try {
      const dataUrl = await prepareImageDataUrlForUpload(file, { maxDim: 1200, quality: 0.88 });
      const uploaded = await uploadImageDataUrl(dataUrl);
      setLogoUrl(uploaded.url);
      notify('Đã tải ảnh/logo thiết kế lên thành công.', 'success');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi tải logo.');
    } finally {
      setUploadingLogo(false);
      if (logoFileRef.current) logoFileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (totalQty < 5) {
      setFormError('Đơn đặt đồng phục / giá sỉ áp dụng từ tối thiểu 5 áo.');
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError('Vui lòng nhập họ tên người liên hệ.');
      return;
    }
    const cleanPhone = customerPhone.replace(/\s+/g, '');
    if (!/^(0|\+84)[0-9]{8,10}$/.test(cleanPhone)) {
      setFormError('Số điện thoại không hợp lệ (VD: 0912345678).');
      return;
    }

    setSubmitting(true);
    try {
      const created = await submitUniformRequest({
        productId: selectedProduct?.id || '',
        productName: selectedProduct?.name || 'Áo thun đồng phục SỢI STORE',
        color: color.trim() || 'Mặc định',
        printPosition,
        sizeBreakdown: sizes,
        unitPrice: effectiveUnitBase,
        ...(logoUrl ? { logoUrl } : {}),
        customerName: customerName.trim(),
        customerPhone: cleanPhone,
        customerEmail: customerEmail.trim(),
        organizationName: organizationName.trim(),
        note: note.trim(),
      });
      setSubmittedRequest(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu đồng phục.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="uniform-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100">
        <div className="flex items-center justify-between border-b border-[#E4E4E0] px-5 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#1D4ED8]/10 text-[#1D4ED8] dark:bg-blue-500/20 dark:text-blue-400">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="uniform-modal-title" className="font-display text-lg font-bold text-[#141413] dark:text-zinc-50">
                Đặt đồng phục nhóm & Giá sỉ
              </h2>
              <p className="text-xs text-[#5C5C58] dark:text-zinc-400">
                Tải logo in theo yêu cầu · Báo giá tự động theo số lượng từ 5 áo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng form đồng phục"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5C5C58] hover:bg-[#F7F7F5] hover:text-[#141413] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {submittedRequest ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h3 className="mt-4 font-display text-xl font-bold text-[#141413] dark:text-zinc-50">
                Đã tiếp nhận yêu cầu đồng phục
              </h3>
              <p className="mt-1.5 text-sm text-[#5C5C58] dark:text-zinc-400">
                Mã yêu cầu: <strong className="font-mono text-[#1D4ED8] dark:text-blue-400">{submittedRequest.requestCode}</strong>
              </p>
              <dl className="mx-auto mt-5 max-w-md space-y-2 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 text-left text-xs dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex justify-between">
                  <dt className="text-[#5C5C58] dark:text-zinc-400">Mẫu áo & Màu</dt>
                  <dd className="font-semibold text-[#141413] dark:text-zinc-100">{submittedRequest.productName} · {submittedRequest.color}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5C58] dark:text-zinc-400">Tổng số lượng</dt>
                  <dd className="font-mono font-semibold text-[#141413] tabular-nums dark:text-zinc-100">{submittedRequest.totalQty} áo</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5C5C58] dark:text-zinc-400">Chiết khấu sỉ áp dụng</dt>
                  <dd className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">-{submittedRequest.estimatedDiscountPct}%</dd>
                </div>
                <div className="flex justify-between border-t border-[#E4E4E0] pt-2 text-sm font-bold text-[#141413] dark:border-zinc-800 dark:text-zinc-50">
                  <dt>Tạm tính dự kiến</dt>
                  <dd className="font-mono text-[#1D4ED8] tabular-nums dark:text-blue-400">{formatVND(submittedRequest.estimatedTotal)}</dd>
                </div>
              </dl>
              <p className="mt-4 text-xs text-[#5C5C58] dark:text-zinc-400">
                Đội ngũ SỢI STORE sẽ liên hệ qua SĐT {submittedRequest.customerPhone} trong 30 phút làm việc để gửi mockup duyệt in.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 h-11 rounded-lg bg-[#141413] px-6 text-xs font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                Đóng cửa sổ
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Wholesale Tiers Table */}
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-3 dark:border-zinc-800 dark:bg-zinc-900">
                {wholesaleTiers.map((wt) => {
                  const isActiveTier = totalQty >= wt.minQty && tier.discountPct === wt.discountPct;
                  const tierPrice = Math.round(effectiveUnitBase * (1 - wt.discountPct / 100));
                  return (
                    <div
                      key={wt.minQty}
                      className={`rounded-lg border p-2.5 text-center transition-colors ${
                        isActiveTier
                          ? 'border-[#1D4ED8] bg-white shadow-xs dark:border-blue-500 dark:bg-zinc-950'
                          : 'border-[#E4E4E0] bg-white/70 dark:border-zinc-800 dark:bg-zinc-950/60'
                      }`}
                    >
                      <p className="text-[11px] font-bold text-[#141413] dark:text-zinc-100">Từ {wt.minQty} áo</p>
                      <p className="mt-0.5 font-mono text-xs font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                        {formatVND(tierPrice)}/áo
                      </p>
                      <p className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">Giảm {wt.discountPct}%</p>
                    </div>
                  );
                })}
              </div>

              {/* Product & Color */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="uni-product" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Chọn phom áo phôi *
                  </label>
                  <select
                    id="uni-product"
                    value={selectedProduct?.id || ''}
                    onChange={(e) => setProductId(e.target.value)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatVND(p.price)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="uni-color" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Màu vải áo *
                  </label>
                  {selectedProduct && selectedProduct.colors.length > 0 ? (
                    <select
                      id="uni-color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                    >
                      {selectedProduct.colors.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id="uni-color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      placeholder="VD: Đen Obsidian, Trắng..."
                      className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  )}
                </div>
              </div>

              {selectedProduct && (
                <div className="flex items-center gap-3 rounded-xl border border-[#E4E4E0] bg-[#F7F7F5]/60 p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
                  <div className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-[#ECECE8] dark:bg-zinc-800">
                    <ProductImage src={selectedProduct.imageUrl} alt={selectedProduct.name} className="h-full w-full" />
                  </div>
                  <div className="min-w-0 flex-1 text-xs">
                    <p className="truncate font-semibold text-[#141413] dark:text-zinc-100">{selectedProduct.name}</p>
                    <p className="mt-0.5 text-[#5C5C58] dark:text-zinc-400">{selectedProduct.material} · {selectedProduct.fit}</p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#141413] tabular-nums dark:text-zinc-100">
                    {formatVND(effectiveUnitBase)}/áo
                  </span>
                </div>
              )}

              {/* Size Breakdown */}
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Số lượng từng size (tối thiểu 5 áo) *
                  </span>
                  <span className={`font-mono text-xs font-bold tabular-nums ${totalQty >= 5 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                    Tổng: {totalQty} áo
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {SIZES.map((sz) => (
                    <div key={sz} className="rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-2 text-center dark:border-zinc-800 dark:bg-zinc-900">
                      <label htmlFor={`uni-size-${sz}`} className="block font-mono text-[11px] font-bold text-[#141413] dark:text-zinc-200">
                        {sz}
                      </label>
                      <input
                        id={`uni-size-${sz}`}
                        type="number"
                        min={0}
                        max={200}
                        value={sizes[sz]}
                        onChange={(e) => handleSizeChange(sz, e.target.value)}
                        className="mt-1 h-9 w-full rounded border border-[#E4E4E0] bg-white text-center font-mono text-xs font-semibold text-[#141413] focus:border-[#1D4ED8] focus:outline-none tabular-nums dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Print Position & Logo Upload */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="uni-position" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Vị trí in logo / hình thiết kế
                  </label>
                  <select
                    id="uni-position"
                    value={printPosition}
                    onChange={(e) => setPrintPosition(e.target.value as UniformPrintPosition)}
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-medium text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                  >
                    {(Object.keys(PRINT_POSITION_LABELS) as UniformPrintPosition[]).map((pos) => (
                      <option key={pos} value={pos}>
                        {PRINT_POSITION_LABELS[pos]}{pos === 'both' ? ' (+25.000₫/áo)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Tải file logo / hình in (JPG, PNG, WebP ≤ 4MB)
                  </span>
                  <div className="mt-1.5 flex items-center gap-2.5">
                    <label className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#1D4ED8]/50 bg-[#1D4ED8]/5 px-3 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8]/10 dark:border-blue-500/50 dark:bg-blue-950/30 dark:text-blue-300 dark:hover:bg-blue-950/50">
                      {uploadingLogo ? (
                        <Upload className="h-4 w-4 animate-bounce" aria-hidden="true" />
                      ) : (
                        <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{uploadingLogo ? 'Đang tải...' : logoUrl ? 'Đổi ảnh logo' : 'Tải ảnh/logo'}</span>
                      <input
                        ref={logoFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        disabled={uploadingLogo}
                        onChange={(e) => void handleUploadLogo(e.target.files?.[0])}
                      />
                    </label>
                    {logoUrl && (
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E0] bg-white dark:border-zinc-700 dark:bg-zinc-900">
                        <img
                          src={logoUrl}
                          alt="Logo đồng phục đã tải"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="h-full w-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setLogoUrl('')}
                          aria-label="Gỡ logo"
                          className="absolute right-0 top-0 inline-flex h-4 w-4 items-center justify-center bg-black/75 text-white"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  {uploadError && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{uploadError}</p>}
                </div>
              </div>

              {/* Contact info */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="uni-org" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Tên nhóm / Lớp / Công ty
                  </label>
                  <input
                    id="uni-org"
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="VD: CLB Bóng rổ, Team Marketing..."
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                  />
                </div>
                <div>
                  <label htmlFor="uni-name" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Họ tên người đặt *
                  </label>
                  <input
                    id="uni-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nguyễn Hoàng Anh"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                  />
                </div>
                <div>
                  <label htmlFor="uni-phone" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Số điện thoại / Zalo *
                  </label>
                  <input
                    id="uni-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0912345678"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                  />
                </div>
                <div>
                  <label htmlFor="uni-email" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                    Email nhận báo giá (tùy chọn)
                  </label>
                  <input
                    id="uni-email"
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="ten@congty.vn"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="uni-note" className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">
                  Yêu cầu in ấn / thời gian nhận hàng
                </label>
                <textarea
                  id="uni-note"
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: In lụa kích thước 10cm ngực trái, cần giao trước thứ 6..."
                  className="mt-1 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-3 text-xs text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-blue-500 dark:focus:bg-zinc-900"
                />
              </div>

              {/* Instant Quote Summary */}
              <div className="rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF] p-4 dark:border-blue-500/30 dark:bg-blue-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#141413] dark:text-zinc-100">
                    Báo giá sỉ ước tính ({totalQty} áo{tier.discountPct > 0 ? ` · Giảm ${tier.discountPct}%` : ''})
                  </span>
                  <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                    ~{formatVND(estimatedUnitPrice)} / áo
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between border-t border-[#1D4ED8]/15 pt-2 dark:border-blue-500/20">
                  <span className="text-xs text-[#5C5C58] dark:text-zinc-400">
                    {tier.discount > 0
                      ? `Tiết kiệm ${formatVND(tier.discount)} so với giá lẻ`
                      : 'Nhập từ 5 áo trở lên để mở khóa giá sỉ'}
                  </span>
                  <span className="font-mono text-lg font-bold text-[#141413] tabular-nums dark:text-zinc-50">
                    {formatVND(estimatedTotal)}
                  </span>
                </div>
              </div>

              {formError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800/60 dark:bg-red-950/40 dark:text-red-300">
                  {formError}
                </p>
              )}

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 flex-1 rounded-lg border border-[#E4E4E0] text-xs font-semibold text-[#141413] hover:bg-[#F7F7F5] dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting || uploadingLogo}
                  className="h-11 flex-[2] rounded-lg bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {submitting ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu báo giá & duyệt mockup'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
    </BodyPortal>
  );
}
