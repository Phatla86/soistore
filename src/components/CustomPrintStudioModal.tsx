import { useEffect, useMemo, useRef, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  Paintbrush,
  RotateCcw,
  SlidersHorizontal,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { computeComboDiscount, formatColorLabel, formatVND, isSafeImageUrl } from '../utils/commerce';
import { prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import type { Product, SizeOption, UniformPrintPosition, UniformRequest } from '../types';

interface CustomPrintStudioModalProps {
  open: boolean;
  onClose: () => void;
  initialProduct?: Product | null;
}

const SIZES: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];
const TEXT_COLOR_PRESETS = [
  { label: 'Trắng Sữa', hex: '#FFFFFF' },
  { label: 'Đen Mực', hex: '#141413' },
  { label: 'Xanh Cobalt', hex: '#1D4ED8' },
  { label: 'Vàng Kem', hex: '#FDE68A' },
  { label: 'Đỏ Đô', hex: '#DC2626' },
  { label: 'Xám Bạc', hex: '#A1A1AA' },
];

type FontStyleChoice = 'sans' | 'mono' | 'serif';

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function sanitizeSvgToDataUrl(rawSvg: string): string {
  const trimmed = rawSvg.trim();
  if (!trimmed.startsWith('<svg') || !trimmed.includes('</svg>')) return '';
  const cleaned = trimmed
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/\s(href|xlink:href)\s*=\s*(['"])\s*javascript:.*?\2/gi, '');
  if (!cleaned.includes('xmlns=')) {
    const withNs = cleaned.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withNs)}`;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleaned)}`;
}

async function rasterizeSvgDataUrlToPngDataUrl(svgDataUrl: string): Promise<string> {
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = svgDataUrl;
    });
    if (!img) return '';
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.clearRect(0, 0, 512, 512);
    ctx.drawImage(img, 0, 0, 512, 512);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

async function renderMockupToBlob(params: {
  teeColorHex: string;
  viewSide: 'front' | 'back';
  customText: string;
  textColorHex: string;
  fontStyle: FontStyleChoice;
  printScale: number;
  logoUrl: string;
}): Promise<Blob | null> {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 540;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#F7F7F5';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(1.5, 1.5);

    // Draw T-shirt silhouette path in 360x400 coordinate space
    ctx.beginPath();
    ctx.moveTo(118, 42);
    if (params.viewSide === 'front') {
      ctx.quadraticCurveTo(180, 76, 242, 42);
    } else {
      ctx.quadraticCurveTo(180, 52, 242, 42);
    }
    ctx.lineTo(318, 72);
    ctx.lineTo(346, 152);
    ctx.lineTo(292, 174);
    ctx.lineTo(274, 128);
    ctx.lineTo(274, 366);
    ctx.lineTo(86, 366);
    ctx.lineTo(86, 128);
    ctx.lineTo(68, 174);
    ctx.lineTo(14, 152);
    ctx.lineTo(42, 72);
    ctx.closePath();

    ctx.fillStyle = params.teeColorHex;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = isLightHex(params.teeColorHex) ? 'rgba(20,20,19,0.22)' : 'rgba(255,255,255,0.25)';
    ctx.stroke();

    // Draw uploaded logo if present
    const scaleFactor = Math.max(0.6, Math.min(1.4, params.printScale / 100));
    if (params.logoUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const box = 76 * scaleFactor;
          ctx.drawImage(img, 180 - box / 2, params.customText ? 122 : 148, box, box);
          resolve();
        };
        img.onerror = () => resolve();
        img.src = params.logoUrl;
      });
    }

    // Draw custom text inside safe zone
    if (params.customText.trim()) {
      const fontFamily =
        params.fontStyle === 'mono'
          ? 'ui-monospace, monospace'
          : params.fontStyle === 'serif'
            ? 'Georgia, serif'
            : 'system-ui, -apple-system, sans-serif';
      const fontSize = Math.round(18 * scaleFactor);
      ctx.font = `700 ${fontSize}px ${fontFamily}`;
      ctx.fillStyle = params.textColorHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const yPos = params.logoUrl ? 225 : 184;
      ctx.fillText(params.customText.trim().slice(0, 48), 180, yPos, 148);
    }

    ctx.restore();

    return await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  } catch {
    return null;
  }
}

export function CustomPrintStudioModal({
  open,
  onClose,
  initialProduct,
}: CustomPrintStudioModalProps) {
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
    initialProduct?.colors[0]?.name || 'Đen Obsidian',
  );
  const [printPosition, setPrintPosition] = useState<UniformPrintPosition>('front');
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');

  const [customText, setCustomText] = useState('SỢI MINIMAL');
  const [customTextColor, setCustomTextColor] = useState('#FFFFFF');
  const [fontStyle, setFontStyle] = useState<FontStyleChoice>('sans');
  const [printScale, setPrintScale] = useState(100);
  const [verticalOffset, setVerticalOffset] = useState(0);

  const [logoUrl, setLogoUrl] = useState('');
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const logoFileRef = useRef<HTMLInputElement | null>(null);

  const [sizes, setSizes] = useState<Record<SizeOption, number>>({
    S: 0,
    M: 1,
    L: 0,
    XL: 0,
    XXL: 0,
  });

  const [customerName, setCustomerName] = useState(
    profile?.displayName || user?.displayName || '',
  );
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(profile?.email || user?.email || '');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRequest, setSubmittedRequest] = useState<UniformRequest | null>(null);

  const { language, tr } = useI18n();
  // Print concept generator state
  const [aiIdea, setAiIdea] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStyleNote, setAiStyleNote] = useState('');
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    if (!open) return;
    setFormError('');
    setUploadError('');
    setSubmittedRequest(null);
    if (initialProduct) {
      setProductId(initialProduct.id);
      setColor(initialProduct.colors[0]?.name || 'Mặc định');
    } else if (!productId && activeProducts[0]) {
      setProductId(activeProducts[0].id);
      setColor(activeProducts[0].colors[0]?.name || 'Mặc định');
    }
  }, [open, initialProduct, activeProducts, productId]);

  useEffect(() => {
    if (!selectedProduct) return;
    if (selectedProduct.colors.length > 0 && !selectedProduct.colors.some((c) => c.name === color)) {
      setColor(selectedProduct.colors[0].name);
    }
  }, [selectedProduct, color]);

  useEffect(() => {
    if (printPosition === 'back') setPreviewSide('back');
    else if (printPosition === 'front') setPreviewSide('front');
  }, [printPosition]);

  // Auto-switch ink contrast when choosing light tee color if still default white
  const selectedColorHex =
    selectedProduct?.colors.find((c) => c.name === color)?.hex || '#141413';
  const isLightTee = isLightHex(selectedColorHex);

  useEffect(() => {
    if (isLightTee && customTextColor === '#FFFFFF') {
      setCustomTextColor('#141413');
    } else if (!isLightTee && customTextColor === '#141413') {
      setCustomTextColor('#FFFFFF');
    }
  }, [isLightTee, customTextColor]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const basePrice = selectedProduct?.price || 299000;
  const totalQty = SIZES.reduce((sum, sz) => sum + Math.max(0, Math.floor(sizes[sz] || 0)), 0);
  const printSurcharge =
    totalQty >= 5
      ? printPosition === 'both'
        ? 25000
        : 0
      : printPosition === 'both'
        ? 70000
        : 45000;
  const effectiveUnitBase = basePrice + printSurcharge;

  const tier = computeComboDiscount(
    totalQty > 0 ? [{ price: effectiveUnitBase, quantity: totalQty }] : [],
    shopInfo,
  );
  const estimatedSubtotal = effectiveUnitBase * totalQty;
  const estimatedTotal = Math.max(0, estimatedSubtotal - tier.discount);

  const handleSizeChange = (sz: SizeOption, raw: string) => {
    const num = Math.min(200, Math.max(0, Math.floor(Number(raw) || 0)));
    setSizes((prev) => ({ ...prev, [sz]: num }));
  };

  const handleGenerateAiConcept = async () => {
    if (!aiIdea.trim()) {
      setAiError('Vui lòng nhập mô tả ý tưởng (VD: tối giản cà phê sáng Sài Gòn).');
      return;
    }
    setAiLoading(true);
    setAiError('');
    setAiStyleNote('');
    try {
      const resp = await fetch('/api/ai/print-concept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea: aiIdea.trim(), shirtColor: color }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        slogan?: string;
        textColorHex?: string;
        styleNote?: string;
        svgMarkup?: string;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'Chưa tạo được gợi ý thiết kế.');
      if (data.slogan) setCustomText(data.slogan.slice(0, 48));
      if (data.textColorHex && /^#[0-9a-fA-F]{6}$/.test(data.textColorHex)) {
        setCustomTextColor(data.textColorHex);
      }
      if (data.svgMarkup) {
        const safeDataUrl = sanitizeSvgToDataUrl(data.svgMarkup);
        if (safeDataUrl) setLogoUrl(safeDataUrl);
      }
      setAiStyleNote(data.styleNote || 'Đã áp dụng slogan và biểu tượng SVG tối giản lên bản xem trước.');
      notify('Đã tạo concept hình in gợi ý!', 'success');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Lỗi kết nối dịch vụ thiết kế.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setUploadError('');
    setUploadingLogo(true);
    try {
      const dataUrl = await prepareImageDataUrlForUpload(file, { maxDim: 1200, quality: 0.88 });
      const uploaded = await uploadImageDataUrl(dataUrl);
      setLogoUrl(uploaded.url);
      notify('Đã tải ảnh thiết kế lên bản xem trước.', 'success');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Lỗi tải ảnh lên.');
    } finally {
      setUploadingLogo(false);
      if (logoFileRef.current) logoFileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!selectedProduct) {
      setFormError('Vui lòng chọn mẫu áo.');
      return;
    }
    if (!customText.trim() && !logoUrl.trim()) {
      setFormError('Vui lòng nhập chữ in lên áo hoặc tải lên ảnh/logo của bạn.');
      return;
    }
    if (totalQty < 1) {
      setFormError('Vui lòng chọn ít nhất 1 áo.');
      return;
    }
    if (!customerName.trim()) {
      setFormError('Vui lòng nhập tên người nhận.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 9) {
      setFormError('Vui lòng nhập số điện thoại liên hệ hợp lệ.');
      return;
    }

    setSubmitting(true);
    try {
      let finalPreviewUrl = logoUrl.trim();
      const mockupBlob = await renderMockupToBlob({
        teeColorHex: selectedColorHex,
        viewSide: previewSide,
        customText,
        textColorHex: customTextColor,
        fontStyle,
        printScale,
        logoUrl: logoUrl.trim(),
      });
      if (mockupBlob) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Không thể đọc ảnh mockup.'));
          reader.readAsDataURL(mockupBlob);
        }).catch(() => '');
        if (dataUrl) {
          const uploaded = await uploadImageDataUrl(dataUrl).catch(() => null);
          if (uploaded?.url) finalPreviewUrl = uploaded.url;
        }
      }

      // If finalPreviewUrl is still an SVG data URL, rasterize to PNG and upload before submitting
      if (finalPreviewUrl.startsWith('data:image/svg+xml')) {
        const pngDataUrl = await rasterizeSvgDataUrlToPngDataUrl(finalPreviewUrl);
        if (pngDataUrl) {
          const uploadedPng = await uploadImageDataUrl(pngDataUrl).catch(() => null);
          if (uploadedPng?.url) finalPreviewUrl = uploadedPng.url;
        }
      }

      // Never forward unsafe data: URLs to /api/uniform-requests (server rejects non-HTTP/relative URLs)
      const hadUnuploadedLogo = Boolean(finalPreviewUrl) && !isSafeImageUrl(finalPreviewUrl);
      const safeLogoUrl = isSafeImageUrl(finalPreviewUrl) ? finalPreviewUrl : '';
      const resolvedCustomText =
        customText.trim() || (hadUnuploadedLogo ? tr('Thiết kế in riêng', 'Custom print design') : '');

      const fontLabel = fontStyle === 'mono' ? 'Mono' : fontStyle === 'serif' ? 'Serif' : 'Sans';
      const created = await submitUniformRequest({
        requestType: 'custom_print',
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        color,
        printPosition,
        sizeBreakdown: sizes,
        unitPrice: effectiveUnitBase,
        ...(safeLogoUrl ? { logoUrl: safeLogoUrl } : {}),
        ...(resolvedCustomText ? { customText: resolvedCustomText.slice(0, 80) } : {}),
        customTextColor,
        customPrintScale: printScale,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        ...(customerEmail.trim() ? { customerEmail: customerEmail.trim() } : {}),
        note: [
          `Font ${fontLabel}`,
          hadUnuploadedLogo
            ? tr(
                'Khách có chọn hình đồ họa SVG (gửi kèm chữ & ghi chú thiết kế)',
                'Customer selected SVG graphic (sent with slogan & design notes)',
              )
            : '',
          note.trim(),
        ]
          .filter(Boolean)
          .join(' · '),
      });
      setSubmittedRequest(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Không thể gửi thiết kế in riêng.');
    } finally {
      setSubmitting(false);
    }
  };

  const fontClass =
    fontStyle === 'mono'
      ? 'font-mono tracking-wider'
      : fontStyle === 'serif'
        ? 'font-serif tracking-wide'
        : 'font-display tracking-tight';

  const scaleFactor = Math.max(0.6, Math.min(1.4, printScale / 100));

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-studio-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E4E4E0] bg-white text-[#141413] shadow-2xl dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E4E4E0] px-6 py-4 dark:border-zinc-800">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-blue-400">
              <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
              SỢI Custom Print Studio · Nhận in từ 1 áo
            </p>
            <h2 id="print-studio-title" className="mt-0.5 font-display text-xl font-extrabold dark:text-zinc-50">
              Thiết Kế Áo In Riêng & Xem Trước Trực Tiếp
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng studio thiết kế"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] text-[#52525B] hover:border-[#141413] hover:text-[#141413] dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submittedRequest ? (
          <div className="flex-1 overflow-y-auto p-6 sm:p-8">
            <div className="mx-auto max-w-lg rounded-2xl border border-[#E4E4E0] bg-[#F7F7F5] p-6 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="mt-4 font-display text-xl font-extrabold dark:text-zinc-50">
                Đã lưu thiết kế {submittedRequest.requestCode}!
              </h3>
              <p className="mt-2 text-sm text-[#52525B] dark:text-zinc-400">
                Xưởng in SỢI STORE đã tiếp nhận bản mockup của bạn và sẽ liên hệ qua số{' '}
                <strong className="text-[#141413] dark:text-zinc-100">{submittedRequest.customerPhone}</strong> để xác nhận file in trước khi sản xuất.
              </p>

              {submittedRequest.logoUrl && (
                <div className="mx-auto mt-4 h-44 w-40 overflow-hidden rounded-xl border border-[#E4E4E0] bg-white p-2 dark:border-zinc-700 dark:bg-zinc-950">
                  <img
                    src={submittedRequest.logoUrl}
                    alt="Bản mockup áo in riêng"
                    className="h-full w-full object-contain"
                  />
                </div>
              )}

              <div className="mt-5 space-y-2 rounded-xl border border-[#E4E4E0] bg-white p-4 text-left text-xs dark:border-zinc-800 dark:bg-zinc-950">
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-zinc-400">Phôi áo</span>
                  <span className="font-semibold dark:text-zinc-100">{submittedRequest.productName} ({submittedRequest.color})</span>
                </div>
                {submittedRequest.customText && (
                  <div className="flex justify-between">
                    <span className="text-[#52525B] dark:text-zinc-400">Chữ in</span>
                    <span className="font-bold dark:text-zinc-100">"{submittedRequest.customText}"</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-[#52525B] dark:text-zinc-400">Số lượng</span>
                  <span className="font-mono font-bold dark:text-zinc-100">{submittedRequest.totalQty} áo</span>
                </div>
                <div className="flex justify-between border-t border-[#E4E4E0] pt-2 dark:border-zinc-800">
                  <span className="font-semibold dark:text-zinc-100">Tạm tính cả công in</span>
                  <span className="font-mono text-sm font-extrabold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                    {formatVND(submittedRequest.estimatedTotal)}
                  </span>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setSubmittedRequest(null)}
                  className="inline-flex h-10 items-center justify-center rounded-lg border border-[#E4E4E0] bg-white px-4 text-xs font-semibold hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  Thiết kế thêm mẫu khác
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 items-center justify-center rounded-lg bg-[#141413] px-5 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                >
                  Quay lại cửa hàng
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
            {/* Left: Interactive Live SVG T-Shirt Preview */}
            <div className="flex flex-col justify-between border-b border-[#E4E4E0] bg-[#F7F7F5] p-5 lg:col-span-5 lg:border-b-0 lg:border-r dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-[#E4E4E0] bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
                  <button
                    type="button"
                    onClick={() => setPreviewSide('front')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      previewSide === 'front'
                        ? 'bg-[#141413] text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'text-[#52525B] hover:text-[#141413] dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    Mặt trước
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewSide('back')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                      previewSide === 'back'
                        ? 'bg-[#141413] text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'text-[#52525B] hover:text-[#141413] dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    Mặt sau
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCustomText('SỢI MINIMAL');
                    setPrintScale(100);
                    setVerticalOffset(0);
                    setLogoUrl('');
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-[11px] font-semibold text-[#52525B] hover:text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Đặt lại
                </button>
              </div>

              {/* T-Shirt Stage */}
              <div className="relative my-4 flex flex-1 items-center justify-center">
                <div className="relative w-full max-w-[330px] aspect-[360/400] select-none">
                  <svg
                    viewBox="0 0 360 400"
                    className="h-full w-full drop-shadow-md"
                    role="img"
                    aria-label={`Xem trước áo ${selectedProduct?.name || ''} màu ${color} ${previewSide === 'front' ? 'mặt trước' : 'mặt sau'}`}
                  >
                    {/* Body & Sleeves */}
                    <path
                      d={
                        previewSide === 'front'
                          ? 'M118 42 Q180 76 242 42 L318 72 L346 152 L292 174 L274 128 L274 366 L86 366 L86 128 L68 174 L14 152 L42 72 Z'
                          : 'M118 42 Q180 52 242 42 L318 72 L346 152 L292 174 L274 128 L274 366 L86 366 L86 128 L68 174 L14 152 L42 72 Z'
                      }
                      fill={selectedColorHex}
                      stroke={isLightTee ? '#D4D4D0' : 'rgba(255,255,255,0.22)'}
                      strokeWidth="2"
                    />
                    {/* Collar Ribbing */}
                    <path
                      d={
                        previewSide === 'front'
                          ? 'M118 42 Q180 86 242 42'
                          : 'M118 42 Q180 58 242 42'
                      }
                      fill="none"
                      stroke={isLightTee ? 'rgba(20,20,19,0.22)' : 'rgba(255,255,255,0.28)'}
                      strokeWidth="3.5"
                    />
                    {/* Subtle Sleeve & Hem Stitch Lines */}
                    <line
                      x1="88"
                      y1="354"
                      x2="272"
                      y2="354"
                      stroke={isLightTee ? 'rgba(20,20,19,0.12)' : 'rgba(255,255,255,0.15)'}
                      strokeDasharray="3 3"
                    />
                    {/* Print Safe Area Box */}
                    <rect
                      x="112"
                      y="104"
                      width="136"
                      height="184"
                      rx="6"
                      fill="none"
                      stroke={isLightTee ? 'rgba(29,78,216,0.28)' : 'rgba(147,197,253,0.38)'}
                      strokeDasharray="4 4"
                    />
                  </svg>

                  {/* Live Artwork Overlay inside Print Safe Area */}
                  <div
                    className="pointer-events-none absolute left-[31%] right-[31%] top-[27%] bottom-[28%] flex flex-col items-center justify-center overflow-hidden text-center"
                    style={{
                      transform: `translateY(${verticalOffset}px)`,
                    }}
                  >
                    {logoUrl && (
                      <img
                        src={logoUrl}
                        alt="Logo in trên áo"
                        className="max-h-24 max-w-full object-contain transition-transform"
                        style={{
                          transform: `scale(${scaleFactor})`,
                        }}
                      />
                    )}
                    {customText.trim() && (
                      <p
                        className={`mt-1.5 break-words px-1 font-extrabold leading-tight transition-all ${fontClass}`}
                        style={{
                          color: customTextColor,
                          fontSize: `${Math.round(16 * scaleFactor)}px`,
                          textShadow:
                            customTextColor === '#FFFFFF'
                              ? '0 1px 2px rgba(0,0,0,0.35)'
                              : 'none',
                        }}
                      >
                        {customText}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Studio Tips + Price Summary */}
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center justify-between">
                  <span className="text-[#52525B] dark:text-zinc-400">Công nghệ in</span>
                  <span className="font-semibold dark:text-zinc-100">In DTG / Pet nhiệt sắc nét</span>
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-[#52525B] dark:text-zinc-400">Đơn giá 1 áo (gồm in)</span>
                  <span className="font-mono font-bold tabular-nums dark:text-zinc-100">{formatVND(effectiveUnitBase)}</span>
                </div>
                {tier.discount > 0 && (
                  <div className="mt-1.5 flex items-center justify-between text-[#1D4ED8] dark:text-blue-400">
                    <span>{tier.label}</span>
                    <span className="font-mono font-bold tabular-nums">-{formatVND(tier.discount)}</span>
                  </div>
                )}
                <div className="mt-2 flex items-center justify-between border-t border-[#E4E4E0] pt-2 dark:border-zinc-800">
                  <span className="font-bold dark:text-zinc-100">Tổng dự kiến ({totalQty} áo)</span>
                  <span className="font-mono text-base font-extrabold text-[#141413] tabular-nums dark:text-zinc-50">
                    {formatVND(estimatedTotal)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#1D4ED8] dark:text-blue-400">
                  <span>Đặt cọc 50% khi chốt file in</span>
                  <span className="font-mono font-bold tabular-nums">
                    {formatVND(Math.round(estimatedTotal * 0.5))}
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Configuration & Customer Form */}
            <div className="space-y-4 p-5 sm:p-6 lg:col-span-7">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-[#52525B] dark:text-zinc-400">Chọn phôi áo</label>
                  <select
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {activeProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatVND(p.price)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#52525B] dark:text-zinc-400">Vị trí in</label>
                  <select
                    value={printPosition}
                    onChange={(e) => setPrintPosition(e.target.value as UniformPrintPosition)}
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs font-semibold text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="front">In mặt trước (+45.000₫/áo lẻ)</option>
                    <option value="back">In mặt sau (+45.000₫/áo lẻ)</option>
                    <option value="both">In cả 2 mặt (+70.000₫/áo lẻ)</option>
                  </select>
                </div>
              </div>

              {/* Fabric Color Swatches */}
              <div>
                <span className="block text-xs font-semibold text-[#52525B] dark:text-zinc-400">
                  {tr('Màu vải áo:', 'Fabric color:')}{' '}
                  <strong className="text-[#141413] dark:text-zinc-100">{formatColorLabel(color, language)}</strong>
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(selectedProduct?.colors || []).map((c) => {
                    const active = c.name === color;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        onClick={() => setColor(c.name)}
                        className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#141413] bg-[#141413] text-white shadow-xs dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                            : 'border-[#D4D4D0] bg-white text-[#141413] hover:border-[#141413] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500'
                        }`}
                      >
                        <span
                          className={`h-3.5 w-3.5 shrink-0 rounded-full border ${
                            active
                              ? 'border-white/80 ring-1 ring-white/30 dark:border-black/40 dark:ring-black/15'
                              : 'border-black/25 dark:border-white/30'
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{formatColorLabel(c.name, language)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Print Concept Designer */}
              <div className="rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF]/70 p-4 space-y-2.5 dark:border-blue-500/30 dark:bg-blue-950/30">
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#1D4ED8] dark:text-blue-400">
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr('Gợi ý slogan & icon in tự động', 'Automatic Slogan & Graphic Suggestions')}
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={aiIdea}
                    onChange={(e) => setAiIdea(e.target.value)}
                    placeholder={tr(
                      'VD: Chuyến cắm trại Đà Lạt tối giản, CLB chạy bộ cuối tuần...',
                      'e.g. Minimalist mountain trip, weekend run club...',
                    )}
                    className="h-9 flex-1 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void handleGenerateAiConcept()}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <SlidersHorizontal className="h-3.5 w-3.5" />}
                    {aiLoading
                      ? tr('Đang gợi ý...', 'Generating...')
                      : tr('Gợi ý ý tưởng', 'Generate Idea')}
                  </button>
                </div>
                {aiStyleNote && <p className="text-[11px] text-[#1E3A8A] dark:text-blue-300">{aiStyleNote}</p>}
                {aiError && <p className="text-[11px] text-rose-600 dark:text-rose-400">{aiError}</p>}
              </div>

              {/* Custom Text & Logo Controls */}
              <div className="rounded-xl border border-[#E4E4E0] bg-[#F7F7F5] p-4 space-y-3 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="custom-print-text" className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-zinc-200">
                      <Type className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                      Chữ / Slogan in trên áo
                    </label>
                    <input
                      id="custom-print-text"
                      type="text"
                      maxLength={48}
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      placeholder="VD: SỢI CLUB, HANOI 2026..."
                      className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-medium text-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#141413] dark:text-zinc-200">Kiểu chữ</label>
                    <div className="mt-1 grid grid-cols-3 gap-1.5">
                      {(['sans', 'mono', 'serif'] as FontStyleChoice[]).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setFontStyle(f)}
                          className={`h-10 rounded-lg border text-xs font-semibold transition-colors ${
                            fontStyle === f
                              ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                              : 'border-[#E4E4E0] bg-white text-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200'
                          }`}
                        >
                          {f === 'sans' ? 'Hiện đại' : f === 'mono' ? 'Kỹ thuật' : 'Cổ điển'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Ink Color & Scale Sliders */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-[#52525B] mr-1 dark:text-zinc-400">Màu mực:</span>
                    {TEXT_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        title={preset.label}
                        onClick={() => setCustomTextColor(preset.hex)}
                        aria-label={`Chọn màu mực ${preset.label}`}
                        className={`h-7 w-7 rounded-full border-2 ${
                          customTextColor === preset.hex ? 'border-[#1D4ED8] scale-110 dark:border-blue-400' : 'border-[#E4E4E0] dark:border-zinc-600'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={logoFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handleUploadLogo(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      disabled={uploadingLogo}
                      onClick={() => logoFileRef.current?.click()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-semibold hover:border-[#141413] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:border-zinc-500"
                    >
                      {logoUrl ? <ImagePlus className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" /> : <Upload className="h-3.5 w-3.5" />}
                      {uploadingLogo ? 'Đang tải...' : logoUrl ? 'Đổi ảnh/logo' : 'Tải ảnh/logo'}
                    </button>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl('')}
                        className="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                      >
                        Xóa ảnh
                      </button>
                    )}
                  </div>
                </div>

                {uploadError && <p className="text-xs text-rose-600 dark:text-rose-400">{uploadError}</p>}

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="flex justify-between text-[11px] font-medium text-[#52525B] dark:text-zinc-400">
                      <span>Cỡ hình/chữ</span>
                      <span className="font-mono">{printScale}%</span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={140}
                      value={printScale}
                      onChange={(e) => setPrintScale(Number(e.target.value))}
                      aria-label="Tỉ lệ cỡ in"
                      className="mt-1 w-full accent-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] font-medium text-[#52525B] dark:text-zinc-400">
                      <span>Vị trí cao/thấp</span>
                      <span className="font-mono">{verticalOffset > 0 ? `+${verticalOffset}` : verticalOffset}px</span>
                    </div>
                    <input
                      type="range"
                      min={-25}
                      max={30}
                      value={verticalOffset}
                      onChange={(e) => setVerticalOffset(Number(e.target.value))}
                      aria-label="Vị trí lên xuống"
                      className="mt-1 w-full accent-[#1D4ED8]"
                    />
                  </div>
                </div>
              </div>

              {/* Size Quantity Breakdown */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#52525B] dark:text-zinc-400">Chọn số lượng theo size (từ 1 áo)</span>
                  <span className="font-mono font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                    Tổng: {totalQty} áo {totalQty >= 5 ? '· Đã mở khóa giá sỉ!' : ''}
                  </span>
                </div>
                <div className="mt-1.5 grid grid-cols-5 gap-2">
                  {SIZES.map((sz) => (
                    <div key={sz} className="rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] p-2 text-center dark:border-zinc-800 dark:bg-zinc-900">
                      <label htmlFor={`print-sz-${sz}`} className="block font-mono text-[11px] font-bold dark:text-zinc-200">
                        {sz}
                      </label>
                      <input
                        id={`print-sz-${sz}`}
                        type="number"
                        min={0}
                        max={200}
                        value={sizes[sz]}
                        onChange={(e) => handleSizeChange(sz, e.target.value)}
                        className="mt-1 h-8 w-full rounded border border-[#E4E4E0] bg-white text-center font-mono text-xs font-bold tabular-nums text-[#141413] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Contact Fields */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-[#52525B] dark:text-zinc-400">Họ và tên *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nguyễn Hoàng Anh"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52525B] dark:text-zinc-400">Số điện thoại *</label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0901 234 567"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 font-mono text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52525B] dark:text-zinc-400">Email (tuỳ chọn)</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="email@domain.com"
                    className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#52525B] dark:text-zinc-400">Ghi chú thêm cho xưởng in</label>
                <input
                  type="text"
                  maxLength={240}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Muốn in chữ kích thước ngang 22cm, giao gấp trước cuối tuần..."
                  className="mt-1 h-10 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-3 text-xs text-[#141413] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              {formError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {formError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-11 items-center justify-center rounded-xl border border-[#E4E4E0] px-4 text-xs font-semibold hover:border-[#141413] dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#141413] px-6 text-xs font-bold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                >
                  <Paintbrush className="h-4 w-4" aria-hidden="true" />
                  {submitting ? 'Đang tạo bản in...' : 'Đặt in theo thiết kế này'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
    </BodyPortal>
  );
}
