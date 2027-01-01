import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, QrCode, Tag, X } from 'lucide-react';
import { useI18n } from '../contexts/LanguageContext';
import { BodyPortal } from './BodyPortal';
import type { Product, ShopInfo, SizeOption } from '../types';
import { formatVND } from '../utils/commerce';
import {
  buildProductTagPrintHtml,
  type ProductTagPaperFormat,
} from '../utils/growthAutomation';

interface ProductTagPrintModalProps {
  open: boolean;
  product: Product | null;
  shopInfo: ShopInfo;
  initialColor?: string;
  initialSize?: SizeOption;
  initialQuantity?: number;
  onClose: () => void;
  notify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export function ProductTagPrintModal({
  open,
  product,
  shopInfo,
  initialColor,
  initialSize,
  initialQuantity,
  onClose,
  notify,
}: ProductTagPrintModalProps) {
  const { tr } = useI18n();
  const [selectedColor, setSelectedColor] = useState('Mặc định');
  const [selectedSize, setSelectedSize] = useState<SizeOption>('L');
  const [quantity, setQuantity] = useState<number>(6);
  const [paperFormat, setPaperFormat] = useState<ProductTagPaperFormat>('thermal_50x30');
  const [skuQrDataUrl, setSkuQrDataUrl] = useState('');
  const [careQrDataUrl, setCareQrDataUrl] = useState('');

  const paperFormats: Array<{ id: ProductTagPaperFormat; label: string; desc: string }> = [
    {
      id: 'thermal_50x30',
      label: tr('Tem nhiệt 50×30mm', 'Thermal 50×30mm'),
      desc: tr('Máy in mã vạch Xprinter / tem dán túi zip', 'Xprinter barcode printer / polybag label'),
    },
    {
      id: 'roll_k80',
      label: tr('Cuộn K80 (80mm)', 'K80 Roll (80mm)'),
      desc: tr('Máy in bill nhiệt K80 tại quầy POS', 'K80 thermal receipt printer at POS'),
    },
    {
      id: 'grid_a4',
      label: tr('Lưới A4 (3 cột)', 'A4 Grid (3 cols)'),
      desc: tr('In nhiều tem trên giấy decal A4 cắt rời', 'Batch tags on cut-sheet A4 sticker paper'),
    },
  ];

  useEffect(() => {
    if (!open || !product) return;
    const defaultColor = initialColor || product.colors?.[0]?.name || 'Mặc định';
    const defaultSize = initialSize || product.sizes?.[1] || product.sizes?.[0] || 'L';
    setSelectedColor(defaultColor);
    setSelectedSize(defaultSize);
    setQuantity(Math.max(1, Math.min(100, initialQuantity || 6)));
  }, [open, product, initialColor, initialSize, initialQuantity]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const careUrl = useMemo(() => {
    if (!product) return '';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://soistore.vn';
    return `${origin}/care/${encodeURIComponent(product.sku)}`;
  }, [product]);

  useEffect(() => {
    if (!open || !product) return;
    let active = true;
    const skuPayload = `${product.sku}|${selectedColor}|${selectedSize}`;
    void Promise.all([
      QRCode.toDataURL(skuPayload, { width: 180, margin: 1, errorCorrectionLevel: 'M' }),
      QRCode.toDataURL(careUrl, { width: 180, margin: 1, errorCorrectionLevel: 'M' }),
    ])
      .then(([qr1, qr2]) => {
        if (!active) return;
        setSkuQrDataUrl(qr1);
        setCareQrDataUrl(qr2);
      })
      .catch(() => {
        if (!active) return;
        setSkuQrDataUrl('');
        setCareQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, product, selectedColor, selectedSize, careUrl]);

  if (!open || !product) return null;

  const brandName = shopInfo.brandName || 'SỢI STORE';
  const colors = product.colors?.length ? product.colors : [{ name: 'Mặc định', hex: '#141413' }];
  const sizes = product.sizes?.length ? product.sizes : (['S', 'M', 'L', 'XL'] as SizeOption[]);
  const activeFormatLabel = paperFormats.find((f) => f.id === paperFormat)?.label || '';

  const handlePrintTags = () => {
    if (!skuQrDataUrl || !careQrDataUrl) {
      notify?.(
        tr('Đang tạo mã QR tem in, vui lòng thử lại sau 1 giây.', 'Generating tag QR codes, please retry in a second.'),
        'info',
      );
      return;
    }
    const html = buildProductTagPrintHtml({
      brandName,
      productName: product.name,
      sku: product.sku,
      color: selectedColor,
      size: selectedSize,
      price: product.price,
      quantity,
      format: paperFormat,
      skuQrDataUrl,
      careQrDataUrl,
      careUrl,
    });

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      notify?.(
        tr('Không thể khởi tạo khung in trên trình duyệt này.', 'Unable to initialize print frame in this browser.'),
        'error',
      );
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 1200);
      }
    }, 250);
  };

  return (
    <BodyPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label={tr('In tem mã vạch QR dán túi zip và tag áo', 'Print QR product tags and polybag labels')}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-zinc-800">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400">
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('In tem dán túi zip & tag áo', 'Polybag & Garment Hangtag Print')}
              </p>
              <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900 dark:text-zinc-100">
                {product.name} <span className="font-mono text-sm text-slate-500 dark:text-zinc-400">({product.sku})</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={tr('Đóng cửa sổ in tem', 'Close tag print modal')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Options Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Màu sắc', 'Color')}</span>
              <select
                value={selectedColor}
                onChange={(e) => setSelectedColor(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              >
                {colors.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">{tr('Size áo', 'Size')}</span>
              <select
                value={selectedSize}
                onChange={(e) => setSelectedSize(e.target.value as SizeOption)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs font-bold text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              >
                {sizes.map((sz) => (
                  <option key={sz} value={sz}>
                    Size {sz}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
                {tr('Số lượng tem (1–100)', 'Tag quantity (1–100)')}
              </span>
              <input
                type="number"
                min={1}
                max={100}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm font-bold text-slate-900 tabular-nums dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
              />
            </label>
          </div>

          {/* Paper Format Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
              {tr('Chọn khổ giấy in', 'Paper format')}
            </span>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {paperFormats.map((fmt) => {
                const active = paperFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setPaperFormat(fmt.id)}
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      active
                        ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-400 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-600'
                    }`}
                  >
                    <p className="text-xs font-bold">{fmt.label}</p>
                    <p className={`mt-0.5 text-[11px] ${active ? 'text-zinc-300 dark:text-zinc-700' : 'text-slate-500 dark:text-zinc-400'}`}>
                      {fmt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Tag Preview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-zinc-200">
                {tr('Xem trước tem thực tế (2 mã QR sắc nét)', 'Live tag preview (dual QR)')}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400 tabular-nums">
                {quantity} {tr('tem', 'tags')} · {activeFormatLabel}
              </span>
            </div>

            <div className="mx-auto max-w-[360px] rounded-xl border-2 border-dashed border-slate-400 bg-white p-3.5 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-900 pb-1.5">
                <span className="font-display text-xs font-black uppercase tracking-wider text-slate-900">
                  {brandName}
                </span>
                <span className="font-mono text-[11px] font-bold text-slate-700">{product.sku}</span>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="line-clamp-2 text-xs font-bold text-slate-900">{product.name}</p>
                  <p className="text-[11px] text-slate-600">
                    {tr('Màu:', 'Color:')} <strong className="text-slate-900">{selectedColor}</strong> · Size:{' '}
                    <strong className="text-slate-900">{selectedSize}</strong>
                  </p>
                  <p className="font-mono text-base font-black text-slate-900 tabular-nums">
                    {formatVND(product.price)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <div className="flex flex-col items-center">
                    {skuQrDataUrl ? (
                      <img src={skuQrDataUrl} alt="QR POS SKU" className="h-16 w-16 rounded border border-slate-200" />
                    ) : (
                      <div className="flex h-16 w-16 items-center justify-center rounded border border-slate-200 bg-slate-100">
                        <QrCode className="h-6 w-6 text-slate-400" />
                      </div>
                    )}
                    <span className="mt-0.5 font-mono text-[9px] font-bold text-slate-700">POS · SKU</span>
                  </div>
                  <div className="flex flex-col items-center">
                    {careQrDataUrl ? (
                      <img src={careQrDataUrl} alt="QR Care Guide" className="h-16 w-16 rounded border border-slate-200" />
                    ) : (
                      <div className="flex h-16 w-16 items-center justify-center rounded border border-slate-200 bg-slate-100">
                        <QrCode className="h-6 w-6 text-slate-400" />
                      </div>
                    )}
                    <span className="mt-0.5 font-mono text-[9px] font-bold text-slate-700">
                      {tr('GIẶT & ĐỔI SIZE', 'CARE & EXCHANGE')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <p className="text-center text-[11px] text-slate-500 dark:text-zinc-400">
              {tr(
                'QR 1 quét bán nhanh tại quầy POS',
                'QR 1 scans directly at POS',
              )}{' '}
              (<span className="font-mono">{product.sku}|{selectedColor}|{selectedSize}</span>) ·{' '}
              {tr(
                'QR 2 mở trang hướng dẫn giặt & đổi size',
                'QR 2 opens care & size exchange guide',
              )}{' '}
              (<span className="font-mono">/care/{product.sku}</span>)
            </p>
          </div>

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3.5 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {tr('Đóng', 'Close')}
            </button>
            <button
              type="button"
              onClick={handlePrintTags}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#141413] px-5 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              {tr(`In ${quantity} tem ngay (${activeFormatLabel})`, `Print ${quantity} tags (${activeFormatLabel})`)}
            </button>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
