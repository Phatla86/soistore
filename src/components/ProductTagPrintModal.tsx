import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, QrCode, Tag, X } from 'lucide-react';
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

const PAPER_FORMATS: Array<{ id: ProductTagPaperFormat; label: string; desc: string }> = [
  { id: 'thermal_50x30', label: 'Tem nhiệt 50×30mm', desc: 'Máy in mã vạch Xprinter / tem dán túi zip' },
  { id: 'roll_k80', label: 'Cuộn K80 (80mm)', desc: 'Máy in bill nhiệt K80 tại quầy POS' },
  { id: 'grid_a4', label: 'Lưới A4 (3 cột)', desc: 'In nhiều tem trên giấy decal A4 cắt rời' },
];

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
  const [selectedColor, setSelectedColor] = useState('Mặc định');
  const [selectedSize, setSelectedSize] = useState<SizeOption>('L');
  const [quantity, setQuantity] = useState<number>(6);
  const [paperFormat, setPaperFormat] = useState<ProductTagPaperFormat>('thermal_50x30');
  const [skuQrDataUrl, setSkuQrDataUrl] = useState('');
  const [careQrDataUrl, setCareQrDataUrl] = useState('');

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

  const handlePrintTags = () => {
    if (!skuQrDataUrl || !careQrDataUrl) {
      notify?.('Đang tạo mã QR tem in, vui lòng thử lại sau 1 giây.', 'info');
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

    // Print via hidden iframe (safe inside AI Studio preview iframe, avoids window.open)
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
      notify?.('Không thể khởi tạo khung in trên trình duyệt này.', 'error');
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
      aria-label="In tem mã vạch QR dán túi zip và tag áo"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              In tem dán túi zip &amp; tag áo
            </p>
            <h2 className="mt-0.5 font-display text-lg font-bold text-slate-900">
              {product.name} <span className="font-mono text-sm text-slate-500">({product.sku})</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ in tem"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Options Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Màu sắc</span>
            <select
              value={selectedColor}
              onChange={(e) => setSelectedColor(e.target.value)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900"
            >
              {colors.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Size áo</span>
            <select
              value={selectedSize}
              onChange={(e) => setSelectedSize(e.target.value as SizeOption)}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs font-bold text-slate-900"
            >
              {sizes.map((sz) => (
                <option key={sz} value={sz}>
                  Size {sz}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-slate-700">Số lượng tem (1–100)</span>
            <input
              type="number"
              min={1}
              max={100}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm font-bold text-slate-900"
            />
          </label>
        </div>

        {/* Paper Format Selector */}
        <div className="space-y-2">
          <span className="block text-xs font-semibold text-slate-700">Chọn khổ giấy in</span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {PAPER_FORMATS.map((fmt) => {
              const active = paperFormat === fmt.id;
              return (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => setPaperFormat(fmt.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-[#141413] bg-[#141413] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-400'
                  }`}
                >
                  <p className="text-xs font-bold">{fmt.label}</p>
                  <p className={`mt-0.5 text-[11px] ${active ? 'text-zinc-300' : 'text-slate-500'}`}>
                    {fmt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Tag Preview */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">Xem trước tem thực tế (2 mã QR sắc nét)</span>
            <span className="font-mono text-[11px] text-slate-500">
              {quantity} tem · {PAPER_FORMATS.find((f) => f.id === paperFormat)?.label}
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
                  Màu: <strong className="text-slate-900">{selectedColor}</strong> · Size:{' '}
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
                  <span className="mt-0.5 font-mono text-[9px] font-bold text-slate-700">GIẶT &amp; ĐỔI SIZE</span>
                </div>
              </div>
            </div>
          </div>
          <p className="text-center text-[11px] text-slate-500">
            QR 1 quét bán nhanh tại quầy POS (<span className="font-mono">{product.sku}|{selectedColor}|{selectedSize}</span>) · QR 2 mở trang hướng dẫn giặt &amp; đổi size (<span className="font-mono">/care/{product.sku}</span>)
          </p>
        </div>

        {/* Footer Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={handlePrintTags}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#141413] px-5 text-xs font-bold text-white hover:bg-[#1D4ED8]"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            In {quantity} tem ngay ({PAPER_FORMATS.find((f) => f.id === paperFormat)?.label})
          </button>
        </div>
      </div>
    </div>
    </BodyPortal>
  );
}
