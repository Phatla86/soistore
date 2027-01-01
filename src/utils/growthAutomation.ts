import { formatVND, normalizePhoneForLookup } from './commerce';
import type { Product, ShippingCarrier, ShopInfo, SizeOption } from '../types';

export type LiveHoldStatus = 'holding' | 'confirmed' | 'cancelled' | 'expired';

export interface LiveOrderHold {
  id: string;
  holdCode: string;
  productId: string;
  sku: string;
  productName: string;
  color: string;
  size: SizeOption;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  customerPhone: string;
  customerName: string;
  status: LiveHoldStatus;
  createdAt: string;
  expiresAt: string;
  confirmedAt?: string;
  cancelledAt?: string;
  receiptCode?: string;
  inventoryRestored?: boolean;
  createdBy: string;
}

export interface ParsedLiveOrderResult {
  ok: boolean;
  error?: string;
  product?: Product;
  sku?: string;
  color?: string;
  size?: SizeOption;
  customerPhone?: string;
  customerName?: string;
  quantity?: number;
}

export interface AbandonedCartItemSummary {
  productId: string;
  name: string;
  sku?: string;
  color: string;
  size: SizeOption;
  quantity: number;
  price: number;
}

export type AbandonedCartStatus = 'abandoned' | 'reminded' | 'recovered' | 'dismissed';

export interface AbandonedCartRecord {
  id: string;
  sessionKey: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  items: AbandonedCartItemSummary[];
  subtotal: number;
  total: number;
  status: AbandonedCartStatus;
  reminderCount: number;
  lastVoucherCode?: string;
  lastRemindedAt?: string;
  recoveredOrderCode?: string;
  createdAt: string;
  updatedAt: string;
}

export type AbandonedAgeFilter = 'all' | '30m' | '2h' | '24h';

export type ProductTagPaperFormat = 'thermal_50x30' | 'roll_k80' | 'grid_a4';

export interface ProductTagPrintConfig {
  brandName: string;
  productName: string;
  sku: string;
  color: string;
  size: SizeOption;
  price: number;
  quantity: number;
  format: ProductTagPaperFormat;
  skuQrDataUrl: string;
  careQrDataUrl: string;
  careUrl: string;
}

const VALID_SIZES: SizeOption[] = ['S', 'M', 'L', 'XL', 'XXL'];

export function foldVietnamese(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .trim()
    .toLowerCase();
}

export function escapeHtmlText(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Parses 1-line Livestream quick syntax:
 *   SKU MÀU SIZE SĐT [TÊN_KHÁCH]
 * Example:
 *   "SOI-001 DEN M 0901234567 Minh"
 *   "SOI-001 Trắng XL 0901234567 Nguyễn Minh Anh"
 * Also tolerates omitted color (uses product's first color) if token[1] is a valid size.
 */
export function parseLiveOrderLine(rawLine: string, products: Product[]): ParsedLiveOrderResult {
  const cleaned = rawLine.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { ok: false, error: 'Nhập cú pháp: SKU MÀU SIZE SĐT [TÊN_KHÁCH] (VD: SOI-001 DEN M 0901234567 Minh).' };
  }

  const tokens = cleaned.split(' ');
  if (tokens.length < 3) {
    return { ok: false, error: 'Thiếu thông tin. Cú pháp chuẩn: SKU MÀU SIZE SĐT [TÊN_KHÁCH].' };
  }

  const skuToken = tokens[0].trim();
  const skuFold = foldVietnamese(skuToken);
  const product =
    products.find((p) => foldVietnamese(p.sku) === skuFold) ||
    products.find((p) => foldVietnamese(p.sku).includes(skuFold) || skuFold.includes(foldVietnamese(p.sku)));

  if (!product) {
    return { ok: false, error: `Không tìm thấy sản phẩm có mã SKU "${skuToken}".` };
  }

  // Locate phone token (9-11 Vietnamese digits)
  let phoneIdx = -1;
  let normalizedPhone = '';
  for (let i = 1; i < tokens.length; i += 1) {
    const digits = normalizePhoneForLookup(tokens[i]);
    if (/^0\d{8,10}$/.test(digits)) {
      phoneIdx = i;
      normalizedPhone = digits;
      break;
    }
  }

  if (phoneIdx === -1) {
    return { ok: false, error: 'Chưa thấy SĐT hợp lệ (VD: 0901234567) trong dòng chốt đơn.' };
  }

  // Locate size token before phoneIdx (scan backwards from phoneIdx - 1)
  let sizeIdx = -1;
  let matchedSize: SizeOption | null = null;
  for (let i = phoneIdx - 1; i >= 1; i -= 1) {
    const candidate = tokens[i].toUpperCase() as SizeOption;
    if (VALID_SIZES.includes(candidate)) {
      sizeIdx = i;
      matchedSize = candidate;
      break;
    }
  }

  if (!matchedSize || sizeIdx === -1) {
    return { ok: false, error: 'Chưa thấy Size hợp lệ (S, M, L, XL, XXL) trước số điện thoại.' };
  }

  const availableSizes = product.sizes?.length ? product.sizes : VALID_SIZES;
  if (!availableSizes.includes(matchedSize)) {
    return {
      ok: false,
      error: `Sản phẩm ${product.sku} chỉ có các size: ${availableSizes.join(', ')}.`,
    };
  }

  const rawColorText = tokens.slice(1, sizeIdx).join(' ').trim();
  const productColors = product.colors?.length ? product.colors : [{ name: 'Mặc định', hex: '#141413' }];
  let matchedColor = productColors[0].name;

  if (rawColorText) {
    const colorFold = foldVietnamese(rawColorText);
    const exactColor = productColors.find((c) => foldVietnamese(c.name) === colorFold);
    const partialColor = productColors.find(
      (c) => foldVietnamese(c.name).includes(colorFold) || colorFold.includes(foldVietnamese(c.name)),
    );
    matchedColor = exactColor?.name || partialColor?.name || rawColorText;
  }

  const customerName = tokens.slice(phoneIdx + 1).join(' ').trim() || 'Khách Live';

  return {
    ok: true,
    product,
    sku: product.sku,
    color: matchedColor,
    size: matchedSize,
    customerPhone: normalizedPhone,
    customerName,
    quantity: 1,
  };
}

export function getLiveHoldRemainingMs(expiresAtIso: string, nowMs = Date.now()): number {
  const exp = Date.parse(expiresAtIso);
  if (!Number.isFinite(exp)) return 0;
  return Math.max(0, exp - nowMs);
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function buildLiveOrderCloseMessage(hold: LiveOrderHold, shopInfo: ShopInfo): string {
  const brand = shopInfo.brandName || 'SỢI STORE';
  const transferContent = `${shopInfo.transferPrefix || 'SOI'} ${hold.holdCode}`;
  return [
    `[${brand} — CHỐT ĐƠN LIVESTREAM #${hold.holdCode}]`,
    `Chào ${hold.customerName} (${hold.customerPhone}), shop đã giữ kho 15 phút cho đơn của bạn:`,
    `• Sản phẩm: ${hold.productName} (${hold.sku})`,
    `• Phân loại: Màu ${hold.color} · Size ${hold.size} · SL: ${hold.quantity}`,
    `• Tổng thanh toán: ${formatVND(hold.totalAmount)}`,
    `• Chuyển khoản VietQR: ${shopInfo.bankName} — STK: ${shopInfo.accountNumber} (${shopInfo.accountName})`,
    `• Nội dung CK: ${transferContent}`,
    `Bạn vui lòng CK trong 15 phút để shop chốt đơn và giữ đúng size nhé!`,
  ].join('\n');
}

export function filterAbandonedCartsByAge(
  carts: AbandonedCartRecord[],
  filter: AbandonedAgeFilter,
  nowMs = Date.now(),
): AbandonedCartRecord[] {
  const minAgeMsMap: Record<AbandonedAgeFilter, number> = {
    all: 0,
    '30m': 30 * 60 * 1000,
    '2h': 2 * 60 * 60 * 1000,
    '24h': 24 * 60 * 60 * 1000,
  };
  const minAge = minAgeMsMap[filter] ?? 0;

  return carts
    .filter((c) => c.status !== 'recovered' && c.status !== 'dismissed')
    .filter((c) => {
      if (minAge === 0) return true;
      const updatedMs = Date.parse(c.updatedAt || c.createdAt);
      if (!Number.isFinite(updatedMs)) return false;
      return nowMs - updatedMs >= minAge;
    })
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt));
}

export function buildAbandonedCartZaloMessage(
  cart: AbandonedCartRecord,
  shopInfo: ShopInfo,
  voucherCode?: string,
): string {
  const brand = shopInfo.brandName || 'SỢI STORE';
  const firstItem = cart.items[0];
  const itemSummary = firstItem
    ? `${firstItem.name} (${firstItem.color} / Size ${firstItem.size})${cart.items.length > 1 ? ` và ${cart.items.length - 1} món khác` : ''}`
    : 'mẫu áo bạn vừa chọn';
  const voucherLine = voucherCode
    ? `Shop gửi riêng bạn mã ưu đãi ${voucherCode.toUpperCase()} để áp ngay khi hoàn tất đơn.`
    : 'Size bạn chọn hiện vẫn còn sẵn kho tại xưởng.';
  return `Chào ${cart.customerName || 'bạn'}, ${brand} thấy bạn còn để quên ${itemSummary} (tổng ${formatVND(cart.total)}) trong giỏ hàng. ${voucherLine} Bạn cần shop giữ size hoặc tư vấn thêm số đo cứ nhắn lại ngay nhé!`;
}

export function buildAbandonedCartEmailContent(
  cart: AbandonedCartRecord,
  shopInfo: ShopInfo,
  voucherCode?: string,
  storeUrl?: string,
): { subject: string; text: string } {
  const brand = shopInfo.brandName || 'SỢI STORE';
  const itemLines = cart.items
    .map((it) => `- ${it.name} (${it.color} · Size ${it.size}) x${it.quantity} — ${formatVND(it.price * it.quantity)}`)
    .join('\n');
  const subject = voucherCode
    ? `[${brand}] Giỏ hàng của bạn đang chờ + Tặng mã ${voucherCode.toUpperCase()}`
    : `[${brand}] Đừng bỏ lỡ mẫu áo bạn vừa chọn nhé!`;
  const text = [
    `Chào ${cart.customerName || 'Quý khách'},`,
    '',
    `${brand} nhận thấy bạn chưa hoàn tất đơn hàng cho các sản phẩm sau:`,
    itemLines || '- Sản phẩm trong giỏ hàng của bạn',
    `Tổng dự kiến: ${formatVND(cart.total)}`,
    '',
    voucherCode
      ? `Ưu đãi dành riêng cho bạn: Nhập mã ${voucherCode.toUpperCase()} tại bước thanh toán để nhận khuyến mãi ngay.`
      : 'Số lượng từng size có hạn, bạn hoàn tất sớm để shop giữ đúng size nhé.',
    storeUrl ? `Quay lại cửa hàng: ${storeUrl}` : '',
    '',
    `${brand} · Hotline: ${shopInfo.hotline || ''}`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
  return { subject, text };
}

export function buildProductTagPrintHtml(config: ProductTagPrintConfig): string {
  const qty = Math.max(1, Math.min(100, Math.floor(config.quantity || 1)));
  const brand = escapeHtmlText(config.brandName || 'SỢI STORE');
  const productName = escapeHtmlText(config.productName);
  const sku = escapeHtmlText(config.sku);
  const color = escapeHtmlText(config.color || 'Mặc định');
  const size = escapeHtmlText(config.size);
  const priceText = escapeHtmlText(formatVND(config.price));
  const skuQr = escapeHtmlText(config.skuQrDataUrl);
  const careQr = escapeHtmlText(config.careQrDataUrl);

  const pageCss =
    config.format === 'thermal_50x30'
      ? `@page { size: 50mm 30mm; margin: 0; }
         .sheet { display: block; }
         .tag { width: 50mm; height: 30mm; padding: 1.8mm 2mm; border: none; page-break-after: always; }
         .tag:last-child { page-break-after: auto; }
         .brand { font-size: 7pt; }
         .name { font-size: 6.8pt; -webkit-line-clamp: 1; }
         .meta { font-size: 6pt; }
         .price { font-size: 8.5pt; }
         .qr-box img { width: 12.5mm; height: 12.5mm; }
         .qr-cap { font-size: 4.6pt; }`
      : config.format === 'roll_k80'
        ? `@page { size: 80mm auto; margin: 2mm; }
           .sheet { display: flex; flex-direction: column; gap: 3mm; width: 76mm; margin: 0 auto; }
           .tag { width: 76mm; min-height: 40mm; padding: 3mm; border: 1px dashed #94a3b8; border-radius: 3mm; page-break-inside: avoid; }
           .brand { font-size: 9pt; }
           .name { font-size: 8.5pt; -webkit-line-clamp: 2; }
           .meta { font-size: 7.5pt; }
           .price { font-size: 11pt; }
           .qr-box img { width: 18mm; height: 18mm; }
           .qr-cap { font-size: 5.8pt; }`
        : `@page { size: A4 portrait; margin: 8mm; }
           .sheet { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; width: 100%; }
           .tag { min-height: 38mm; padding: 3mm; border: 1px solid #cbd5e1; border-radius: 2.5mm; break-inside: avoid; }
           .brand { font-size: 8.5pt; }
           .name { font-size: 8pt; -webkit-line-clamp: 2; }
           .meta { font-size: 7pt; }
           .price { font-size: 10pt; }
           .qr-box img { width: 15.5mm; height: 15.5mm; }
           .qr-cap { font-size: 5.5pt; }`;

  const singleTag = `
    <article class="tag">
      <div class="top">
        <span class="brand">${brand}</span>
        <span class="sku">${sku}</span>
      </div>
      <div class="body">
        <div class="info">
          <div class="name">${productName}</div>
          <div class="meta">Màu: <strong>${color}</strong> · Size: <strong>${size}</strong></div>
          <div class="price">${priceText}</div>
        </div>
        <div class="qrs">
          <div class="qr-box">
            <img src="${skuQr}" alt="QR POS ${sku}" />
            <span class="qr-cap">POS · SKU</span>
          </div>
          <div class="qr-box">
            <img src="${careQr}" alt="QR Care ${sku}" />
            <span class="qr-cap">GIẶT &amp; ĐỔI SIZE</span>
          </div>
        </div>
      </div>
    </article>`;

  const tagsMarkup = Array.from({ length: qty }, () => singleTag).join('\n');

  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>In tem tag ${sku} - ${brand}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; background: #ffffff; }
    .tag { display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; background: #ffffff; }
    .top { display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #111827; padding-bottom: 1mm; margin-bottom: 1mm; gap: 2mm; }
    .brand { font-weight: 900; letter-spacing: 0.06em; text-transform: uppercase; white-space: nowrap; }
    .sku { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 6.5pt; font-weight: 700; white-space: nowrap; }
    .body { display: flex; align-items: center; justify-content: space-between; gap: 2mm; flex: 1; }
    .info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.8mm; }
    .name { font-weight: 700; line-height: 1.2; display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }
    .meta { color: #374151; line-height: 1.2; }
    .price { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 900; color: #111827; margin-top: 0.5mm; }
    .qrs { display: flex; align-items: center; gap: 1.5mm; flex-shrink: 0; }
    .qr-box { display: flex; flex-direction: column; align-items: center; gap: 0.4mm; }
    .qr-box img { display: block; border: 0.5px solid #e5e7eb; }
    .qr-cap { font-weight: 800; letter-spacing: 0.03em; color: #374151; white-space: nowrap; }
    ${pageCss}
  </style>
</head>
<body>
  <section class="sheet">${tagsMarkup}</section>
</body>
</html>`;
}

export interface CarrierSyncCheckpoint {
  stageIndex: number;
  carrierStatusCode: string;
  label: string;
  orderStatus: 'shipping' | 'delivered';
}

const SIMULATED_CARRIER_STAGES: CarrierSyncCheckpoint[] = [
  { stageIndex: 0, carrierStatusCode: 'ready_to_pick', label: 'ĐVVC đã tiếp nhận vận đơn, chờ lấy hàng', orderStatus: 'shipping' },
  { stageIndex: 1, carrierStatusCode: 'picking', label: 'Shipper đang đến kho lấy hàng', orderStatus: 'shipping' },
  { stageIndex: 2, carrierStatusCode: 'transporting', label: 'Đang trung chuyển tới bưu cục khu vực', orderStatus: 'shipping' },
  { stageIndex: 3, carrierStatusCode: 'delivering', label: 'Bưu tá đang đi phát hàng cho khách', orderStatus: 'shipping' },
  { stageIndex: 4, carrierStatusCode: 'delivered', label: 'Giao hàng thành công — ĐVVC đã xác nhận', orderStatus: 'delivered' },
];

export function computeNextSimulatedCarrierCheckpoint(
  carrier: ShippingCarrier,
  waybillCode: string,
  previousNote = '',
): CarrierSyncCheckpoint {
  const lower = previousNote.toLowerCase();
  let nextIdx = 0;
  if (lower.includes('đang đi phát')) nextIdx = 4;
  else if (lower.includes('trung chuyển')) nextIdx = 3;
  else if (lower.includes('đến kho lấy')) nextIdx = 2;
  else if (lower.includes('tiếp nhận') || lower.includes('đã lên vận đơn') || lower.includes('đẩy vận đơn')) nextIdx = 1;
  else if (lower.includes('giao hàng thành công')) nextIdx = 4;

  const stage = SIMULATED_CARRIER_STAGES[nextIdx];
  return {
    ...stage,
    label: `[${carrier.toUpperCase()} ${waybillCode}] ${stage.label}`,
  };
}

export const DEFAULT_PUBLIC_APP_URL = 'https://soistore.id.vn';
export const DEFAULT_RESEND_FROM_ADDRESS = 'donhang@soistore.id.vn';
export const DEFAULT_RESEND_FROM_HEADER = 'SỢI STORE <donhang@soistore.id.vn>';

const RESEND_BLOCKED_FREE_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.com.vn',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'soistudio.vn',
  'soistore.vn',
  'example.com',
]);

/**
 * Resolves the canonical public storefront URL for order tracking, invoices, and KOL links.
 * Defaults to https://soistore.id.vn whenever APP_URL is unset, invalid, or points to an internal runtime host (*.run.app, localhost).
 */
export function resolvePublicStoreUrl(rawAppUrl?: string | null): string {
  const clean = (rawAppUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return DEFAULT_PUBLIC_APP_URL;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_PUBLIC_APP_URL;
    }
    const h = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !h ||
      !h.includes('.') ||
      h === 'localhost' ||
      h.endsWith('.localhost') ||
      h === '0.0.0.0' ||
      h === '::1' ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(h) ||
      h === 'run.app' ||
      h.endsWith('.run.app') ||
      h.endsWith('.googleusercontent.com') ||
      h.endsWith('.appspot.com') ||
      h.endsWith('.google.com')
    ) {
      return DEFAULT_PUBLIC_APP_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_PUBLIC_APP_URL;
  }
}

/**
 * Extracts pure email address from either `user@domain.com` or `Display Name <user@domain.com>`.
 */
export function extractEmailAddress(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const match = trimmed.match(/<([^<>\s@]+@[^<>\s@]+\.[^<>\s@]+)>/);
  if (match?.[1]) return match[1].trim();
  return trimmed;
}

/**
 * Resolves a verified sender address and RFC-5322 From header for Resend.
 * Reads RESEND_FROM_EMAIL -> EMAIL_FROM -> NOTIFY_FROM_EMAIL.
 * Automatically defaults to `SỢI STORE <donhang@soistore.id.vn>` if empty, invalid,
 * consumer webmail, unverified domain, or sandbox `onboarding@resend.dev`.
 */
export function resolveResendFromEmail(
  envFromEmail?: string | null,
  fallbackCandidates?: Array<string | undefined | null>,
): {
  email: string;
  fromHeader: string;
  usedFallback: boolean;
  reason?: string;
} {
  const candidates = [envFromEmail, ...(fallbackCandidates || [])]
    .map((v) => (v || '').trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const addr = extractEmailAddress(candidate);
    if (!addr || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr)) continue;
    const lowerAddr = addr.toLowerCase();
    const domain = lowerAddr.split('@')[1] || '';
    if (lowerAddr === 'onboarding@resend.dev' || RESEND_BLOCKED_FREE_DOMAINS.has(domain)) {
      continue;
    }
    const cleanHeader =
      candidate.includes('<') && candidate.includes('>')
        ? candidate.replace(/[\r\n]+/g, ' ').trim()
        : `SỢI STORE <${addr}>`;
    return {
      email: addr,
      fromHeader: cleanHeader,
      usedFallback: false,
    };
  }

  return {
    email: DEFAULT_RESEND_FROM_ADDRESS,
    fromHeader: DEFAULT_RESEND_FROM_HEADER,
    usedFallback: candidates.length > 0,
    reason:
      candidates.length > 0
        ? `Tự động chuyển sang tên miền chính thức ${DEFAULT_RESEND_FROM_HEADER}`
        : `Mặc định tên miền đã xác thực ${DEFAULT_RESEND_FROM_HEADER}`,
  };
}

export type EmailProviderId = 'gmail' | 'resend' | 'none';

/**
 * Resolves the active transactional email provider.
 * Uses Resend (`soistore.id.vn`) as primary whenever RESEND_API_KEY is configured,
 * with Gmail SMTP (`GMAIL_USER` + `GMAIL_APP_PASSWORD`) supported alongside/fallback.
 */
export function resolveActiveEmailProvider(env: {
  gmailUser?: string | null;
  gmailAppPassword?: string | null;
  resendApiKey?: string | null;
  resendFromEmail?: string | null;
  emailFrom?: string | null;
  notifyFromEmail?: string | null;
}): {
  emailConfigured: boolean;
  emailProvider: EmailProviderId;
  providerLabel: string;
  gmailConfigured: boolean;
  resendConfigured: boolean;
  fromEmail: string;
  fromHeader: string;
  fromFallbackReason: string;
} {
  const gmailUser = (env.gmailUser || '').trim();
  const gmailAppPassword = (env.gmailAppPassword || '').replace(/\s+/g, '').trim();
  const resendApiKey = (env.resendApiKey || '').trim();

  const gmailConfigured = Boolean(
    gmailUser && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(gmailUser) && gmailAppPassword.length > 0,
  );
  const resendConfigured = resendApiKey.length > 0;
  const resolvedResend = resolveResendFromEmail(env.resendFromEmail, [env.emailFrom, env.notifyFromEmail]);

  if (resendConfigured) {
    return {
      emailConfigured: true,
      emailProvider: 'resend',
      providerLabel: 'Resend',
      gmailConfigured,
      resendConfigured: true,
      fromEmail: resolvedResend.email,
      fromHeader: resolvedResend.fromHeader,
      fromFallbackReason: resolvedResend.reason || '',
    };
  }

  if (gmailConfigured) {
    return {
      emailConfigured: true,
      emailProvider: 'gmail',
      providerLabel: 'Gmail SMTP',
      gmailConfigured: true,
      resendConfigured: false,
      fromEmail: gmailUser,
      fromHeader: formatSafeFromHeader('SỢI STORE', gmailUser),
      fromFallbackReason: '',
    };
  }

  return {
    emailConfigured: false,
    emailProvider: 'none',
    providerLabel: 'Chưa cấu hình',
    gmailConfigured: false,
    resendConfigured: false,
    fromEmail: resolvedResend.email,
    fromHeader: resolvedResend.fromHeader,
    fromFallbackReason: resolvedResend.reason || '',
  };
}

/**
 * Formats a safe RFC-5322 "Display Name <email>" header, stripping CR/LF/quotes/angle brackets
 * from the display name to prevent SMTP header injection.
 */
export function formatSafeFromHeader(brandName: string | undefined | null, fromEmail: string): string {
  const safeBrand = (brandName || 'SỢI STORE')
    .replace(/[\r\n<>"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'SỢI STORE';
  const safeEmail = fromEmail.replace(/[\r\n<>\s]/g, '').trim();
  return `"${safeBrand}" <${safeEmail}>`;
}

export interface BrandedEmailItem {
  name: string;
  color?: string;
  size?: string;
  quantity: number;
  price: number;
}

export function buildBrandedOrderEmailHtml(params: {
  shopInfo: ShopInfo;
  subject: string;
  recipientName?: string;
  orderCode?: string;
  waybillCode?: string;
  shippingAddress?: string;
  paymentMethodLabel?: string;
  total?: number;
  items?: BrandedEmailItem[];
  message: string;
  appUrl?: string;
}): string {
  const brand = escapeHtmlText(params.shopInfo.brandName || 'SỢI STORE');
  const hotline = escapeHtmlText(params.shopInfo.hotline || '');
  const address = escapeHtmlText(params.shopInfo.address || '');
  const returnDays = params.shopInfo.returnDays || 30;
  const recipient = escapeHtmlText(params.recipientName || 'Quý khách');
  const orderCode = params.orderCode ? escapeHtmlText(params.orderCode) : '';
  const waybillCode = params.waybillCode ? escapeHtmlText(params.waybillCode) : '';
  const shippingAddr = params.shippingAddress ? escapeHtmlText(params.shippingAddress) : '';
  const paymentLabel = params.paymentMethodLabel ? escapeHtmlText(params.paymentMethodLabel) : '';
  const messageHtml = escapeHtmlText(params.message).replace(/\n/g, '<br/>');
  const items = Array.isArray(params.items) ? params.items.slice(0, 20) : [];
  const baseUrl = resolvePublicStoreUrl(params.appUrl);
  const trackUrl = params.orderCode
    ? `${baseUrl}/?track=${encodeURIComponent(params.orderCode)}`
    : `${baseUrl}/`;
  const safeTrackUrl = escapeHtmlText(trackUrl);
  const safeBaseUrl = escapeHtmlText(baseUrl);

  const itemsRowsHtml =
    items.length > 0
      ? `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-top:16px;border:1px solid #e4e4e0;border-radius:10px;overflow:hidden;">
          <thead>
            <tr style="background:#f7f7f5;color:#5c5c58;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;">
              <th align="left" style="padding:10px 12px;border-bottom:1px solid #e4e4e0;">Sản phẩm</th>
              <th align="center" style="padding:10px 8px;border-bottom:1px solid #e4e4e0;">SL</th>
              <th align="right" style="padding:10px 12px;border-bottom:1px solid #e4e4e0;">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            ${items
              .map(
                (it) => `<tr>
              <td style="padding:10px 12px;border-bottom:1px solid #f1f1ed;font-size:13px;color:#141413;">
                <div style="font-weight:700;">${escapeHtmlText(it.name)}</div>
                <div style="font-size:12px;color:#5c5c58;margin-top:2px;">${escapeHtmlText(
                  [it.color, it.size ? `Size ${it.size}` : ''].filter(Boolean).join(' · '),
                )}</div>
              </td>
              <td align="center" style="padding:10px 8px;border-bottom:1px solid #f1f1ed;font-size:13px;font-family:monospace;color:#141413;">×${Math.max(1, Math.round(it.quantity || 1))}</td>
              <td align="right" style="padding:10px 12px;border-bottom:1px solid #f1f1ed;font-size:13px;font-family:monospace;font-weight:700;color:#141413;">${escapeHtmlText(formatVND(Math.max(0, (it.price || 0) * Math.max(1, it.quantity || 1))))}</td>
            </tr>`,
              )
              .join('')}
          </tbody>
        </table>`
      : '';

  const metaRows: string[] = [];
  if (orderCode) {
    metaRows.push(
      `<tr><td style="padding:6px 0;color:#5c5c58;font-size:13px;">Mã đơn hàng</td><td align="right" style="padding:6px 0;font-family:monospace;font-weight:700;font-size:13px;color:#141413;">${orderCode}</td></tr>`,
    );
  }
  if (waybillCode) {
    metaRows.push(
      `<tr><td style="padding:6px 0;color:#5c5c58;font-size:13px;">Mã vận đơn</td><td align="right" style="padding:6px 0;font-family:monospace;font-weight:700;font-size:13px;color:#1d4ed8;">${waybillCode}</td></tr>`,
    );
  }
  if (paymentLabel) {
    metaRows.push(
      `<tr><td style="padding:6px 0;color:#5c5c58;font-size:13px;">Thanh toán</td><td align="right" style="padding:6px 0;font-size:13px;font-weight:600;color:#141413;">${paymentLabel}</td></tr>`,
    );
  }
  if (shippingAddr) {
    metaRows.push(
      `<tr><td style="padding:6px 0;color:#5c5c58;font-size:13px;vertical-align:top;">Địa chỉ giao</td><td align="right" style="padding:6px 0;font-size:13px;color:#141413;max-width:300px;">${shippingAddr}</td></tr>`,
    );
  }
  if (typeof params.total === 'number' && params.total > 0) {
    metaRows.push(
      `<tr><td style="padding:10px 0 4px;border-top:1px solid #e4e4e0;font-weight:700;font-size:14px;color:#141413;">Tổng thanh toán</td><td align="right" style="padding:10px 0 4px;border-top:1px solid #e4e4e0;font-family:monospace;font-weight:800;font-size:16px;color:#141413;">${escapeHtmlText(formatVND(params.total))}</td></tr>`,
    );
  }

  const metaBoxHtml =
    metaRows.length > 0
      ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#fafaf8;border:1px solid #e4e4e0;border-radius:12px;padding:12px 16px;">${metaRows.join('')}</table>`
      : '';

  return `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8" /><title>${escapeHtmlText(params.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f4f5f7;font-family:'Be Vietnam Pro',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141413;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="background:#111113;padding:20px 24px;color:#ffffff;">
        <div style="font-size:18px;font-weight:900;letter-spacing:0.08em;text-transform:uppercase;">${brand}</div>
        <div style="margin-top:4px;font-size:12px;color:#d9ff00;font-weight:600;">${escapeHtmlText(params.subject)}</div>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <p style="margin:0 0 10px;font-size:15px;font-weight:700;color:#141413;">Chào ${recipient},</p>
        <p style="margin:0;font-size:14px;line-height:1.6;color:#3f3f46;">${messageHtml}</p>
        ${itemsRowsHtml}
        ${metaBoxHtml}
        <div style="margin-top:20px;text-align:center;">
          <a href="${safeTrackUrl}" style="display:inline-block;padding:11px 22px;background:#111113;color:#d9ff00;text-decoration:none;font-size:13px;font-weight:800;border-radius:10px;">
            ${orderCode ? 'Theo dõi đơn hàng &amp; Hóa đơn' : 'Truy cập SỢI STORE'}
          </a>
          <div style="margin-top:8px;font-size:11px;color:#71717a;">
            <a href="${safeBaseUrl}" style="color:#52525b;text-decoration:underline;">${safeBaseUrl}</a>
          </div>
        </div>
        <p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#71717a;">
          Hỗ trợ đổi size trong ${returnDays} ngày toàn quốc. Nếu cần hỗ trợ nhanh, vui lòng liên hệ Hotline <strong>${hotline}</strong>${address ? ` · ${address}` : ''}.
        </p>
      </td>
    </tr>
    <tr>
      <td style="background:#f7f7f5;padding:14px 24px;border-top:1px solid #e4e4e0;font-size:11px;color:#71717a;text-align:center;">
        © ${new Date().getFullYear()} ${brand} · Email tự động từ hệ thống đơn hàng
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildPosTelegramLines(receipt: {
  receiptCode: string;
  cashierName: string;
  createdAt: string;
  paymentMethod: 'cash' | 'vietqr' | 'card';
  items: Array<{ name: string; color: string; size: string; quantity: number; unitPrice: number }>;
  subtotal: number;
  discount: number;
  total: number;
  customerPhone?: string;
  note?: string;
}): string[] {
  const pmLabel =
    receipt.paymentMethod === 'vietqr'
      ? 'VietQR'
      : receipt.paymentMethod === 'card'
        ? 'Quẹt thẻ POS'
        : 'Tiền mặt';
  const timeStr = new Date(receipt.createdAt).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const lines: string[] = [
    `Thu ngân: ${receipt.cashierName || 'Thu ngân'} · ${timeStr}`,
    `Thanh toán: ${pmLabel}`,
    'Sản phẩm:',
    ...receipt.items.map(
      (i) => `• ${i.name} · ${i.color || 'Mặc định'} · Size ${i.size} × ${i.quantity} (${formatVND(i.unitPrice * i.quantity)})`,
    ),
  ];
  if (receipt.discount > 0) {
    lines.push(`Giảm giá / Ưu đãi: -${formatVND(receipt.discount)}`);
  }
  if (receipt.note && receipt.note.trim()) {
    lines.push(`Ghi chú: ${receipt.note.trim()}`);
  }
  lines.push(`Tổng thu: ${formatVND(receipt.total)}`);
  if (receipt.customerPhone && receipt.customerPhone.trim()) {
    lines.push(`SĐT khách: ${receipt.customerPhone.trim()}`);
  }
  return lines;
}

