import type { ShopInfo } from '../types';
import { escapeHtml, type PosReceiptRecord } from './features';

export type ReceiptPaperSize = 'k80' | 'k58';

export const RECEIPT_PAPER_STORAGE_KEY = 'soi_pos_receipt_paper_size';
export const DEFAULT_STORE_BRAND = 'SỢI STORE';
export const DEFAULT_STORE_ADDRESS = 'TP. Hồ Chí Minh';
export const DEFAULT_STORE_HOTLINE = '0938 906 681';
export const DEFAULT_STORE_WEBSITE = 'soistore.id.vn';

export interface ReceiptPaperSpec {
  size: ReceiptPaperSize;
  label: string;
  shortLabel: string;
  pageWidthMm: number;
  contentWidthMm: number;
  fontSizePx: number;
  brandSizePx: number;
  totalSizePx: number;
  paddingMm: string;
}

export const RECEIPT_PAPER_SPECS: Record<ReceiptPaperSize, ReceiptPaperSpec> = {
  k80: {
    size: 'k80',
    label: 'K80 (80mm)',
    shortLabel: 'K80',
    pageWidthMm: 80,
    contentWidthMm: 72,
    fontSizePx: 11.5,
    brandSizePx: 18,
    totalSizePx: 15,
    paddingMm: '3mm 2mm',
  },
  k58: {
    size: 'k58',
    label: 'K58 (58mm)',
    shortLabel: 'K58',
    pageWidthMm: 58,
    contentWidthMm: 48,
    fontSizePx: 10.5,
    brandSizePx: 15,
    totalSizePx: 13.5,
    paddingMm: '2.5mm 1.5mm',
  },
};

export interface ThermalReceiptItem {
  key: string;
  name: string;
  color: string;
  size: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface ThermalReceiptData {
  receiptCode: string;
  createdAtLabel: string;
  cashierName: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethodLabel: string;
  items: ThermalReceiptItem[];
  subtotal: number;
  discount: number;
  total: number;
  cashGiven?: number;
  changeDue?: number;
  brandName: string;
  address: string;
  hotline: string;
  website: string;
  exchangeDays?: number;
}

export function getReceiptPaperSpec(size: ReceiptPaperSize): ReceiptPaperSpec {
  return RECEIPT_PAPER_SPECS[size];
}

export function loadSavedReceiptPaperSize(): ReceiptPaperSize {
  if (typeof window === 'undefined') return 'k80';
  try {
    const raw = window.localStorage.getItem(RECEIPT_PAPER_STORAGE_KEY);
    return raw === 'k58' ? 'k58' : 'k80';
  } catch {
    return 'k80';
  }
}

export function saveReceiptPaperSize(size: ReceiptPaperSize): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECEIPT_PAPER_STORAGE_KEY, size);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function formatReceiptVnd(amount: number): string {
  const safe = Math.round(Number(amount) || 0);
  return `${safe.toLocaleString('vi-VN')}đ`;
}

export function formatShortReceiptDateTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const hour = pad(date.getHours());
  const minute = pad(date.getMinutes());
  return `${day}/${month} · ${hour}:${minute}`;
}

export function formatFullReceiptDateTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hour = pad(date.getHours());
  const minute = pad(date.getMinutes());
  return `${day}/${month}/${year} ${hour}:${minute}`;
}

export function formatReceiptPaymentLabel(method: string, language: 'vi' | 'en' = 'vi'): string {
  const isEn = language === 'en';
  switch (method) {
    case 'vietqr':
      return isEn ? 'Bank Transfer' : 'Chuyển khoản';
    case 'card':
      return isEn ? 'Card' : 'Quẹt thẻ';
    case 'gift_card':
      return isEn ? 'Gift Card' : 'Thẻ quà tặng';
    case 'cash':
    default:
      return isEn ? 'Cash' : 'Tiền mặt';
  }
}

export function extractCustomerNameFromNote(note?: string): string {
  if (!note) return '';
  const match = note.match(/(?:^|·\s*)Khách:\s*([^·]+)/i);
  return match?.[1]?.trim() || '';
}

export function countReceiptItems(receipt: Pick<PosReceiptRecord, 'items'>): number {
  return (receipt.items || []).reduce(
    (sum, item) => sum + Math.max(0, Math.floor(Number(item.quantity) || 0)),
    0,
  );
}

export function toThermalReceiptData(
  receipt: PosReceiptRecord,
  shopInfo: Partial<Pick<ShopInfo, 'brandName' | 'address' | 'hotline'>> & {
    exchangeDays?: number;
    website?: string;
  },
  extra?: {
    customerName?: string;
    cashGiven?: number;
    changeDue?: number;
    language?: 'vi' | 'en';
  },
): ThermalReceiptData {
  const lang = extra?.language ?? 'vi';
  const noteCustomer = extractCustomerNameFromNote(receipt.note);
  const resolvedCustomer = (extra?.customerName || noteCustomer || '').trim();
  const cashGiven =
    typeof extra?.cashGiven === 'number' && Number.isFinite(extra.cashGiven) && extra.cashGiven > 0
      ? Math.round(extra.cashGiven)
      : undefined;
  const changeDue =
    cashGiven !== undefined
      ? Math.max(0, Math.round(extra?.changeDue ?? cashGiven - receipt.total))
      : undefined;

  return {
    receiptCode: receipt.receiptCode,
    createdAtLabel: formatFullReceiptDateTime(receipt.createdAt),
    cashierName: receipt.cashierName || (lang === 'en' ? 'Cashier' : 'Thu ngân'),
    customerName: resolvedCustomer || undefined,
    customerPhone: (receipt.customerPhone || '').trim() || undefined,
    paymentMethodLabel: formatReceiptPaymentLabel(receipt.paymentMethod, lang),
    items: (receipt.items || []).map((item, idx) => ({
      key: `${item.productId}-${item.color}-${item.size}-${idx}`,
      name: item.name,
      color: item.color || (lang === 'en' ? 'Default' : 'Mặc định'),
      size: item.size || '',
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
      unitPrice: Math.round(Number(item.unitPrice) || 0),
      lineTotal:
        Math.max(1, Math.floor(Number(item.quantity) || 1)) *
        Math.round(Number(item.unitPrice) || 0),
    })),
    subtotal: Math.round(Number(receipt.subtotal) || 0),
    discount: Math.round(Number(receipt.discount) || 0),
    total: Math.round(Number(receipt.total) || 0),
    cashGiven,
    changeDue,
    brandName: (shopInfo.brandName || DEFAULT_STORE_BRAND).trim() || DEFAULT_STORE_BRAND,
    address: (shopInfo.address || DEFAULT_STORE_ADDRESS).trim() || DEFAULT_STORE_ADDRESS,
    hotline: (shopInfo.hotline || DEFAULT_STORE_HOTLINE).trim() || DEFAULT_STORE_HOTLINE,
    website: (shopInfo.website || DEFAULT_STORE_WEBSITE).trim() || DEFAULT_STORE_WEBSITE,
    exchangeDays:
      typeof shopInfo.exchangeDays === 'number' && Number.isFinite(shopInfo.exchangeDays)
        ? Math.max(1, Math.round(shopInfo.exchangeDays))
        : 7,
  };
}

export function buildThermalReceiptPrintCss(size: ReceiptPaperSize): string {
  const spec = getReceiptPaperSpec(size);
  return `
    @page {
      size: ${spec.pageWidthMm}mm auto;
      margin: 2mm 3mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: ${spec.fontSizePx}px;
      line-height: 1.4;
      -webkit-font-smoothing: none;
    }
    .receipt-sheet {
      width: ${spec.contentWidthMm}mm;
      max-width: 100%;
      margin: 0 auto;
      padding: ${spec.paddingMm};
      background: #ffffff;
      color: #000000;
      font-variant-numeric: tabular-nums;
    }
    .receipt-k80 {
      width: 72mm;
      font-size: 11.5px;
    }
    .receipt-k58 {
      width: 48mm;
      font-size: 10.5px;
    }
    .receipt-header {
      text-align: center;
      padding-bottom: 8px;
    }
    .receipt-brand {
      margin: 0;
      font-size: ${spec.brandSizePx}px;
      font-weight: 800;
      letter-spacing: 0.04em;
      line-height: 1.22;
    }
    .receipt-sub {
      margin: 2px 0 0;
      font-size: ${spec.size === 'k58' ? '9.5px' : '10.5px'};
      line-height: 1.35;
    }
    .receipt-title {
      margin: 8px 0 0;
      font-size: ${spec.size === 'k58' ? '11px' : '12.5px'};
      font-weight: 700;
      letter-spacing: 0.06em;
    }
    .receipt-divider {
      border: 0;
      border-top: 1px dashed #000000;
      margin: 8px 0;
    }
    .receipt-meta-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8px;
      margin: 2px 0;
    }
    .receipt-meta-label {
      flex-shrink: 0;
    }
    .receipt-meta-value {
      text-align: right;
      font-weight: 600;
      word-break: break-word;
    }
    .receipt-item {
      padding: 4px 0;
    }
    .receipt-item + .receipt-item {
      border-top: 1px dotted #000000;
    }
    .receipt-item-name {
      font-weight: 700;
      word-break: break-word;
    }
    .receipt-item-variant {
      font-weight: 400;
      white-space: nowrap;
    }
    .receipt-item-price-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin-top: 1px;
    }
    .receipt-item-total {
      font-weight: 700;
      white-space: nowrap;
    }
    .receipt-summary-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin: 2px 0;
    }
    .receipt-total-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin-top: 5px;
      padding-top: 5px;
      border-top: 1px solid #000000;
      font-size: ${spec.totalSizePx}px;
      font-weight: 800;
    }
    .receipt-status-box {
      margin: 10px auto 0;
      padding: 4px 8px;
      border: 1px solid #000000;
      text-align: center;
      font-weight: 700;
      letter-spacing: 0.05em;
    }
    .receipt-footer {
      margin-top: 8px;
      text-align: center;
      font-size: ${spec.size === 'k58' ? '9.5px' : '10.5px'};
      line-height: 1.45;
    }
    .receipt-footer p {
      margin: 2px 0;
    }
    @media screen {
      body {
        background: #f1f5f9;
        padding: 16px 8px;
      }
      .receipt-sheet {
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
      }
    }
    @media print {
      html, body {
        background: #ffffff;
        padding: 0;
      }
      .receipt-sheet {
        box-shadow: none;
        margin: 0 auto;
        padding: ${spec.paddingMm};
      }
    }
  `;
}

export function buildThermalReceiptHtml(
  data: ThermalReceiptData,
  size: ReceiptPaperSize,
  language: 'vi' | 'en' = 'vi',
): string {
  const isEn = language === 'en';
  const paperClass = size === 'k58' ? 'receipt-k58' : 'receipt-k80';
  const itemsMarkup = data.items
    .map((item) => {
      const variantParts = [item.color, item.size ? `Size ${item.size}` : '']
        .filter(Boolean)
        .join(' · ');
      return `
        <div class="receipt-item">
          <div class="receipt-item-name">
            ${escapeHtml(item.name)}${variantParts ? ` <span class="receipt-item-variant">(${escapeHtml(variantParts)})</span>` : ''}
          </div>
          <div class="receipt-item-price-row">
            <span>${item.quantity} x ${escapeHtml(formatReceiptVnd(item.unitPrice))}</span>
            <span class="receipt-item-total">${escapeHtml(formatReceiptVnd(item.lineTotal))}</span>
          </div>
        </div>
      `;
    })
    .join('');

  const customerRow = data.customerName
    ? `<div class="receipt-meta-row"><span class="receipt-meta-label">${isEn ? 'Customer' : 'Khách hàng'}</span><span class="receipt-meta-value">${escapeHtml(data.customerName)}</span></div>`
    : '';
  const phoneRow = data.customerPhone
    ? `<div class="receipt-meta-row"><span class="receipt-meta-label">${isEn ? 'Phone' : 'SĐT khách'}</span><span class="receipt-meta-value">${escapeHtml(data.customerPhone)}</span></div>`
    : '';
  const discountRow =
    data.discount > 0
      ? `<div class="receipt-summary-row"><span>${isEn ? 'Discount' : 'Giảm giá'}</span><span>-${escapeHtml(formatReceiptVnd(data.discount))}</span></div>`
      : '';
  const cashRows =
    data.cashGiven !== undefined
      ? `
        <div class="receipt-summary-row" style="margin-top:4px;"><span>${isEn ? 'Cash Tendered' : 'Tiền khách đưa'}</span><span>${escapeHtml(formatReceiptVnd(data.cashGiven))}</span></div>
        <div class="receipt-summary-row"><span>${isEn ? 'Change' : 'Tiền thừa'}</span><span>${escapeHtml(formatReceiptVnd(data.changeDue ?? 0))}</span></div>
      `
      : '';
  const exchangeDays = Math.max(1, Math.round(data.exchangeDays ?? 7));

  return `<!doctype html>
<html lang="${isEn ? 'en' : 'vi'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${isEn ? 'Receipt' : 'Hóa đơn'} ${escapeHtml(data.receiptCode)}</title>
  <style>${buildThermalReceiptPrintCss(size)}</style>
</head>
<body>
  <article class="receipt-sheet ${paperClass}">
    <header class="receipt-header">
      <h1 class="receipt-brand">${escapeHtml(data.brandName)}</h1>
      <p class="receipt-sub">${escapeHtml(data.address)}</p>
      <p class="receipt-sub">${isEn ? 'Phone' : 'SĐT'}: ${escapeHtml(data.hotline)}</p>
      <p class="receipt-title">${isEn ? 'SALES RECEIPT' : 'PHIẾU THANH TOÁN'}</p>
    </header>
    <hr class="receipt-divider" />
    <section>
      <div class="receipt-meta-row">
        <span class="receipt-meta-label">${isEn ? 'Order' : 'Mã bill'}</span>
        <span class="receipt-meta-value">${escapeHtml(data.receiptCode)}</span>
      </div>
      <div class="receipt-meta-row">
        <span class="receipt-meta-label">${isEn ? 'Date' : 'Ngày giờ'}</span>
        <span class="receipt-meta-value">${escapeHtml(data.createdAtLabel)}</span>
      </div>
      <div class="receipt-meta-row">
        <span class="receipt-meta-label">${isEn ? 'Cashier' : 'Thu ngân'}</span>
        <span class="receipt-meta-value">${escapeHtml(data.cashierName)}</span>
      </div>
      ${customerRow}
      ${phoneRow}
      <div class="receipt-meta-row">
        <span class="receipt-meta-label">${isEn ? 'Payment' : 'Thanh toán'}</span>
        <span class="receipt-meta-value">${escapeHtml(data.paymentMethodLabel)}</span>
      </div>
    </section>
    <hr class="receipt-divider" />
    <section>${itemsMarkup}</section>
    <hr class="receipt-divider" />
    <section>
      <div class="receipt-summary-row">
        <span>${isEn ? 'Subtotal' : 'Tạm tính'}</span>
        <span>${escapeHtml(formatReceiptVnd(data.subtotal))}</span>
      </div>
      ${discountRow}
      <div class="receipt-total-row">
        <span>${isEn ? 'TOTAL' : 'TỔNG CỘNG'}</span>
        <span>${escapeHtml(formatReceiptVnd(data.total))}</span>
      </div>
      ${cashRows}
    </section>
    <div class="receipt-status-box">${isEn ? 'PAID' : 'ĐÃ THANH TOÁN'}</div>
    <footer class="receipt-footer">
      <p>${isEn ? `${exchangeDays}-day free size exchange` : `Đổi size miễn phí trong ${exchangeDays} ngày`}</p>
      <p>${isEn ? 'Thank you for shopping with us!' : 'Cảm ơn quý khách &amp; hẹn gặp lại!'}</p>
      <p>${escapeHtml(data.website)}</p>
    </footer>
  </article>
</body>
</html>`;
}
