import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import {
  formatReceiptVnd,
  getReceiptPaperSpec,
  loadSavedReceiptPaperSize,
  saveReceiptPaperSize,
  type ReceiptPaperSize,
  type ThermalReceiptData,
} from '../utils/thermalReceipt';
import { useBranding } from '../contexts/BrandingContext';
import { useI18n } from '../contexts/LanguageContext';
import { BodyPortal } from './BodyPortal';

interface ThermalReceiptPreviewModalProps {
  open: boolean;
  data: ThermalReceiptData | null;
  onClose: () => void;
  onPrint: (paperSize: ReceiptPaperSize) => void;
}

const PAPER_SIZE_OPTIONS: ReadonlyArray<{ id: ReceiptPaperSize; label: string }> = [
  { id: 'k80', label: 'K80 (80mm)' },
  { id: 'k58', label: 'K58 (58mm)' },
];

export function ThermalReceiptPreviewModal({
  open,
  data,
  onClose,
  onPrint,
}: ThermalReceiptPreviewModalProps) {
  const { branding } = useBranding();
  const { t, tr } = useI18n();
  const [paperSize, setPaperSize] = useState<ReceiptPaperSize>(() => loadSavedReceiptPaperSize());

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !data) return null;

  const paperClass = paperSize === 'k58' ? 'receipt-k58' : 'receipt-k80';
  const spec = getReceiptPaperSpec(paperSize);

  const handleSelectPaper = (size: ReceiptPaperSize) => {
    setPaperSize(size);
    saveReceiptPaperSize(size);
  };

  return (
    <BodyPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr(`Xem trước hóa đơn ${data.receiptCode}`, `Receipt preview ${data.receiptCode}`)}
        className="thermal-print-backdrop fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/60 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:p-5"
      >
        <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-zinc-800">
            <div className="min-w-0">
              <h3 className="truncate font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {t('ops.printReceipt')}
              </h3>
              <p className="truncate font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                {data.receiptCode} · {spec.contentWidthMm}mm
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common.close')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <div className="shrink-0 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-950">
            <div
              role="group"
              aria-label={t('ops.printReceipt')}
              className="grid grid-cols-2 gap-1 rounded-xl bg-slate-200/80 p-1 dark:bg-zinc-800"
            >
              {PAPER_SIZE_OPTIONS.map((option) => {
                const active = paperSize === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectPaper(option.id)}
                    className={`min-h-[38px] rounded-lg px-3 text-xs font-bold transition-colors ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="receipt-preview-stage min-h-0 flex-1 overflow-y-auto overflow-x-auto bg-slate-100 px-3 py-5 dark:bg-zinc-950">
            <article
              id="pos-print-area"
              className={`receipt-sheet ${paperClass} mx-auto`}
              data-paper-size={paperSize}
            >
              <header className="receipt-header">
                <h1 className="receipt-brand">{branding.brandName || data.brandName}</h1>
                <p className="receipt-sub">{branding.address || data.address}</p>
                <p className="receipt-sub">{t('receipt.phone')}: {branding.hotline || data.hotline}</p>
                <p className="receipt-title">{t('receipt.salesReceipt')}</p>
              </header>

              <hr className="receipt-divider" />

              <section className="receipt-meta">
                <div className="receipt-meta-row">
                  <span className="receipt-meta-label">{t('receipt.orderCode')}</span>
                  <span className="receipt-meta-value font-mono">{data.receiptCode}</span>
                </div>
                <div className="receipt-meta-row">
                  <span className="receipt-meta-label">{t('receipt.date')}</span>
                  <span className="receipt-meta-value tabular-nums">{data.createdAtLabel}</span>
                </div>
                <div className="receipt-meta-row">
                  <span className="receipt-meta-label">{t('receipt.cashier')}</span>
                  <span className="receipt-meta-value">{data.cashierName}</span>
                </div>
                {data.customerName && (
                  <div className="receipt-meta-row">
                    <span className="receipt-meta-label">{t('receipt.customer')}</span>
                    <span className="receipt-meta-value">{data.customerName}</span>
                  </div>
                )}
                {data.customerPhone && (
                  <div className="receipt-meta-row">
                    <span className="receipt-meta-label">{t('receipt.phone')}</span>
                    <span className="receipt-meta-value tabular-nums">{data.customerPhone}</span>
                  </div>
                )}
                <div className="receipt-meta-row">
                  <span className="receipt-meta-label">{t('checkout.paymentMethod')}</span>
                  <span className="receipt-meta-value">{data.paymentMethodLabel}</span>
                </div>
              </section>

              <hr className="receipt-divider" />

              <section className="receipt-items">
                {data.items.map((item) => {
                  const variantText = [item.color, item.size ? t('product.selectedSize', { size: item.size }) : '']
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <div key={item.key} className="receipt-item">
                      <div className="receipt-item-name">
                        {item.name}
                        {variantText && (
                          <span className="receipt-item-variant"> ({variantText})</span>
                        )}
                      </div>
                      <div className="receipt-item-price-row">
                        <span className="tabular-nums">
                          {item.quantity} x {formatReceiptVnd(item.unitPrice)}
                        </span>
                        <span className="receipt-item-total tabular-nums">
                          {formatReceiptVnd(item.lineTotal)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </section>

              <hr className="receipt-divider" />

              <section className="receipt-summary">
                <div className="receipt-summary-row">
                  <span>{t('receipt.subtotal')}</span>
                  <span className="tabular-nums">{formatReceiptVnd(data.subtotal)}</span>
                </div>
                {data.discount > 0 && (
                  <div className="receipt-summary-row">
                    <span>{t('receipt.discount')}</span>
                    <span className="tabular-nums">-{formatReceiptVnd(data.discount)}</span>
                  </div>
                )}
                <div className="receipt-total-row">
                  <span>{t('receipt.total')}</span>
                  <span className="tabular-nums">{formatReceiptVnd(data.total)}</span>
                </div>
                {data.cashGiven !== undefined && (
                  <>
                    <div className="receipt-summary-row mt-1">
                      <span>{tr('Tiền khách đưa', 'Cash Tendered')}</span>
                      <span className="tabular-nums">{formatReceiptVnd(data.cashGiven)}</span>
                    </div>
                    <div className="receipt-summary-row">
                      <span>{tr('Tiền thừa', 'Change')}</span>
                      <span className="tabular-nums">
                        {formatReceiptVnd(data.changeDue ?? 0)}
                      </span>
                    </div>
                  </>
                )}
              </section>

              <div className="receipt-status-box">{t('receipt.paid')}</div>

              <footer className="receipt-footer">
                <p>{t('receipt.freeExchange', { days: branding.exchangeDays || 7 })}</p>
                <p>{t('receipt.thankYou')}</p>
                <p>{branding.website || data.website}</p>
              </footer>
            </article>
          </div>

          <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-slate-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              {t('common.close')}
            </button>
            <button
              type="button"
              onClick={() => onPrint(paperSize)}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition-colors hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              <Printer className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              {t('ops.printReceipt')} ({spec.shortLabel})
            </button>
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}
