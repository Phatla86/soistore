import crypto from 'crypto';
import type { ShopInfo } from '../../src/types';
import type { OtRequestRecord } from '../../src/utils/hrWorkforce';
import { env, resolvePublicStoreUrl } from '../config/env';

export function isSafeExternalAlertWebhook(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host) ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function extractTelegramTokenFromWebhookUrl(rawUrl?: string | null): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  const match = /https:\/\/api\.telegram\.org\/bot([^/\s?]+)(?:\/|$)/i.exec(clean);
  if (!match?.[1]) return '';
  try {
    return decodeURIComponent(match[1]).trim();
  } catch {
    return match[1].trim();
  }
}

export interface ResolvedTelegramCredentials {
  botToken: string;
  chatId: string;
  authorizedChatIds: string[];
  webhookSecret: string;
  shopAlertWebhookUrl: string;
  tokenSource: 'env' | 'webhook_url' | 'none';
}

export function resolveTelegramCredentials(shopInfo?: Partial<ShopInfo>): ResolvedTelegramCredentials {
  const directToken = (process.env.TELEGRAM_BOT_TOKEN || env.telegramBotToken || '').trim();
  const webhookUrl = (process.env.SHOP_ALERT_WEBHOOK_URL || env.shopAlertWebhookUrl || '').trim();
  const extractedToken = directToken ? '' : extractTelegramTokenFromWebhookUrl(webhookUrl);
  const botToken = directToken || extractedToken;

  const rawChatIds = [
    String(shopInfo?.telegramChatId || '').trim(),
    (process.env.TELEGRAM_CHAT_ID || env.telegramChatId || '').trim(),
  ]
    .filter(Boolean)
    .flatMap((v) => v.split(/[,\s;]+/))
    .map((v) => v.trim())
    .filter(Boolean);

  const authorizedChatIds = Array.from(new Set(rawChatIds));
  const chatId = authorizedChatIds[0] || '';
  const webhookSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || env.telegramWebhookSecret || '').trim();

  return {
    botToken,
    chatId,
    authorizedChatIds,
    webhookSecret,
    shopAlertWebhookUrl: webhookUrl,
    tokenSource: directToken ? 'env' : extractedToken ? 'webhook_url' : 'none',
  };
}

export function verifyTelegramWebhookSecret(
  headerValue: string | string[] | undefined,
  configuredSecret?: string,
): boolean {
  const expected = (
    typeof configuredSecret === 'string'
      ? configuredSecret
      : process.env.TELEGRAM_WEBHOOK_SECRET || env.telegramWebhookSecret || ''
  ).trim();
  if (!expected) return true;
  const raw = (Array.isArray(headerValue) ? headerValue[0] : headerValue || '').trim();
  if (!raw) return false;
  const a = Buffer.from(raw, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isAuthorizedTelegramApprover(
  incomingChatId: string | number | undefined | null,
  shopInfo?: Partial<ShopInfo>,
): boolean {
  if (incomingChatId === undefined || incomingChatId === null) return false;
  const normalized = String(incomingChatId).trim();
  if (!normalized) return false;
  const { authorizedChatIds } = resolveTelegramCredentials(shopInfo);
  if (authorizedChatIds.length === 0) return false;
  return authorizedChatIds.includes(normalized);
}

export function parseTelegramOtCallbackData(
  rawData?: string | null,
): { action: 'approve' | 'reject'; otId: string } | null {
  const clean = String(rawData || '').trim();
  const m = /^ot_(approve|reject):([a-zA-Z0-9_-]{3,80})$/.exec(clean);
  if (!m) return null;
  return {
    action: m[1] === 'approve' ? 'approve' : 'reject',
    otId: m[2],
  };
}

export type TelegramApprovalKind =
  | 'ot'
  | 'order'
  | 'return'
  | 'leave'
  | 'kpi'
  | 'advance'
  | 'payout'
  | 'review'
  | 'uniform'
  | 'stock';

export interface ParsedTelegramCallback {
  kind: TelegramApprovalKind;
  decision: 'approve' | 'reject';
  rawAction: string;
  targetId: string;
}

const CALLBACK_PATTERNS: Array<{
  regex: RegExp;
  kind: TelegramApprovalKind;
  approveTokens: string[];
}> = [
  { regex: /^ot_(approve|reject):([a-zA-Z0-9_.-]{2,80})$/, kind: 'ot', approveTokens: ['approve'] },
  { regex: /^order_(confirm|cancel):([a-zA-Z0-9_.-]{2,80})$/, kind: 'order', approveTokens: ['confirm'] },
  { regex: /^return_(approve|reject):([a-zA-Z0-9_.-]{2,80})$/, kind: 'return', approveTokens: ['approve'] },
  { regex: /^leave_(approve|reject):([a-zA-Z0-9_.-]{2,80})$/, kind: 'leave', approveTokens: ['approve'] },
  { regex: /^kpi_(approve|reject):([a-zA-Z0-9_.-]{2,80})$/, kind: 'kpi', approveTokens: ['approve'] },
  { regex: /^advance_(approve|reject):([a-zA-Z0-9_.-]{2,80})$/, kind: 'advance', approveTokens: ['approve'] },
  { regex: /^payout_(approve|reject):([a-zA-Z0-9_.-]{2,80})$/, kind: 'payout', approveTokens: ['approve'] },
  { regex: /^review_(approve|hide):([a-zA-Z0-9_.-]{2,80})$/, kind: 'review', approveTokens: ['approve'] },
  { regex: /^uniform_(accept|skip):([a-zA-Z0-9_.-]{2,80})$/, kind: 'uniform', approveTokens: ['accept'] },
  { regex: /^stock_(ok|revert):([a-zA-Z0-9_.-]{2,80})$/, kind: 'stock', approveTokens: ['ok'] },
];

export function parseTelegramCallbackData(rawData?: string | null): ParsedTelegramCallback | null {
  const clean = String(rawData || '').trim();
  if (!clean || clean.length > 120) return null;
  for (const p of CALLBACK_PATTERNS) {
    const m = p.regex.exec(clean);
    if (m) {
      return {
        kind: p.kind,
        decision: p.approveTokens.includes(m[1]) ? 'approve' : 'reject',
        rawAction: m[1],
        targetId: m[2],
      };
    }
  }
  return null;
}

const VIETQR_BANK_ALIASES: Array<{ keywords: string[]; bankId: string }> = [
  { keywords: ['vietcombank', 'vcb'], bankId: 'VCB' },
  { keywords: ['techcombank', 'tcb'], bankId: 'TCB' },
  { keywords: ['mbbank', 'mb bank', 'quan doi', 'mb'], bankId: 'MB' },
  { keywords: ['vietinbank', 'vietin', 'ctg'], bankId: 'ICB' },
  { keywords: ['bidv'], bankId: 'BIDV' },
  { keywords: ['agribank', 'agri'], bankId: 'VBA' },
  { keywords: ['acb', 'a chau'], bankId: 'ACB' },
  { keywords: ['vpbank', 'vpb'], bankId: 'VPB' },
  { keywords: ['tpbank', 'tien phong', 'tpb'], bankId: 'TPB' },
  { keywords: ['sacombank', 'stb'], bankId: 'STB' },
  { keywords: ['hdbank', 'hdb'], bankId: 'HDB' },
  { keywords: ['vib'], bankId: 'VIB' },
  { keywords: ['ocb', 'phuong dong'], bankId: 'OCB' },
  { keywords: ['msb', 'maritime'], bankId: 'MSB' },
  { keywords: ['shb'], bankId: 'SHB' },
  { keywords: ['seabank'], bankId: 'SEAB' },
  { keywords: ['eximbank', 'eib'], bankId: 'EIB' },
  { keywords: ['lpbank', 'lienviet'], bankId: 'LPB' },
  { keywords: ['namabank', 'nam a'], bankId: 'NAB' },
  { keywords: ['timo', 'ban viet', 'bvbank'], bankId: 'VCCB' },
];

export function buildVietQrQuickLink(
  bankInfo: string,
  amount: number,
  addInfo: string,
): { bankId: string; accountNo: string; url: string } | null {
  const raw = String(bankInfo || '').trim();
  if (!raw) return null;
  const lower = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const accMatch = /(\d{6,20})/.exec(raw.replace(/[\s.-]+/g, ''));
  const accountNo = accMatch?.[1] || '';
  if (!accountNo) return null;

  let bankId = '';
  for (const entry of VIETQR_BANK_ALIASES) {
    if (entry.keywords.some((kw) => new RegExp(`(^|[^a-z])${kw}($|[^a-z])`).test(lower) || lower.includes(kw))) {
      bankId = entry.bankId;
      break;
    }
  }
  if (!bankId) return null;

  const safeAmount = Math.max(0, Math.round(Number(amount) || 0));
  const safeInfo = String(addInfo || 'SOI STORE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

  const params = new URLSearchParams();
  if (safeAmount > 0) params.set('amount', String(safeAmount));
  if (safeInfo) params.set('addInfo', safeInfo);
  const url = `https://img.vietqr.io/image/${bankId}-${accountNo}-compact2.png?${params.toString()}`;
  return { bankId, accountNo, url };
}

function formatHoursCompact(hours: number): string {
  const rounded = Math.round((Number(hours) || 0) * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`.replace(/\.0+$/, '');
}

export function formatVietnamTimeHHmm(dateInput: Date | string = new Date()): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const safe = Number.isFinite(d.getTime()) ? d : new Date();
  try {
    return safe.toLocaleTimeString('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    const hh = String(safe.getHours()).padStart(2, '0');
    const mm = String(safe.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}

export type TelegramInlineKeyboardMarkup = {
  inline_keyboard: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
};

export interface TelegramApprovalSendResult {
  sent: boolean;
  chatId?: string;
  messageId?: number;
  warning?: string;
}

export async function sendTelegramApprovalMessage(
  text: string,
  replyMarkup: TelegramInlineKeyboardMarkup,
  shopInfo?: Partial<ShopInfo>,
): Promise<TelegramApprovalSendResult> {
  const creds = resolveTelegramCredentials(shopInfo);
  if (!creds.botToken || !creds.chatId) {
    return {
      sent: false,
      warning: 'Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID trên máy chủ.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(creds.botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: creds.chatId,
        text,
        disable_web_page_preview: true,
        reply_markup: replyMarkup,
      }),
      signal: controller.signal,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { message_id?: number; chat?: { id?: number | string } };
      description?: string;
    };
    if (resp.ok && data.ok) {
      return {
        sent: true,
        chatId: String(data.result?.chat?.id ?? creds.chatId),
        messageId: typeof data.result?.message_id === 'number' ? data.result.message_id : undefined,
      };
    }
    return {
      sent: false,
      warning: data.description || `Telegram HTTP ${resp.status}`,
    };
  } catch {
    return {
      sent: false,
      warning: 'Không kết nối được Telegram Bot API',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function buildOtTelegramMessageText(ot: OtRequestRecord, brandName = 'SỢI STORE'): string {
  const payText = `${Math.round(ot.estimatedPay || 0).toLocaleString('vi-VN')}đ`;
  const rateText = `${Math.round(ot.ratePerHour || 50_000).toLocaleString('vi-VN')}đ/h`;
  const hrsText = formatHoursCompact(ot.hours);
  return [
    `⏱ [${brandName}] BÁO CÁO TĂNG CA (OT) CHỜ DUYỆT`,
    `• Nhân viên: ${ot.employeeName}`,
    `• Chức vụ: ${ot.positionLabel || 'Nhân viên'}`,
    `• Ngày & giờ OT: ${ot.date} · ${ot.startTime} – ${ot.endTime}`,
    `• Số giờ OT: ${hrsText} giờ`,
    `• Tiền dự kiến: +${payText} (× ${rateText})`,
    `• Nội dung công việc: ${ot.workDescription}`,
  ].join('\n');
}

export function buildOtTelegramInlineKeyboard(ot: OtRequestRecord): TelegramInlineKeyboardMarkup {
  const payText = `${Math.round(ot.estimatedPay || 0).toLocaleString('vi-VN')}đ`;
  return {
    inline_keyboard: [
      [
        { text: `✅ Duyệt OT (+${payText})`, callback_data: `ot_approve:${ot.id}` },
        { text: '❌ Không duyệt', callback_data: `ot_reject:${ot.id}` },
      ],
    ],
  };
}

export type TelegramOtSendResult = TelegramApprovalSendResult;

export async function sendTelegramOtApprovalMessage(
  ot: OtRequestRecord,
  shopInfo?: Partial<ShopInfo>,
): Promise<TelegramOtSendResult> {
  const text = buildOtTelegramMessageText(ot, shopInfo?.brandName || 'SỢI STORE');
  const replyMarkup = buildOtTelegramInlineKeyboard(ot);
  return sendTelegramApprovalMessage(text, replyMarkup, shopInfo);
}

// (2) New Order Approval
export function buildOrderApprovalTelegramPayload(params: {
  orderId: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  total: number;
  paymentMethod?: string;
  paymentStatus?: string;
  itemsSummary?: string;
  shippingAddress?: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const payLabel =
    params.paymentStatus === 'paid'
      ? `Đã thanh toán (${(params.paymentMethod || 'QR').toUpperCase()})`
      : (params.paymentMethod || 'COD').toUpperCase();
  const text = [
    `🛒 [${brand}] ĐƠN HÀNG MỚI CHỜ XÁC NHẬN: ${params.orderCode}`,
    `• Khách hàng: ${params.customerName} (${params.customerPhone})`,
    params.customerEmail ? `• Email: ${params.customerEmail}` : '',
    `• Tổng tiền: ${Math.round(params.total || 0).toLocaleString('vi-VN')}đ · ${payLabel}`,
    params.itemsSummary ? `• Sản phẩm: ${params.itemsSummary}` : '',
    params.shippingAddress ? `• Địa chỉ: ${params.shippingAddress}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Xác nhận đơn', callback_data: `order_confirm:${params.orderId}` },
          { text: '❌ Không xác nhận', callback_data: `order_cancel:${params.orderId}` },
        ],
      ],
    },
  };
}

// (3) Return / Exchange Approval
export function buildReturnApprovalTelegramPayload(params: {
  id: string;
  orderCode: string;
  customerName: string;
  customerPhone: string;
  type: 'exchange' | 'return';
  requestedSize?: string;
  itemSummary?: string;
  reason: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const typeLabel = params.type === 'exchange' ? `Đổi size${params.requestedSize ? ` → ${params.requestedSize}` : ''}` : 'Trả hàng / Hoàn tiền';
  const text = [
    `🔄 [${brand}] YÊU CẦU ĐỔI TRẢ / ĐỔI SIZE CHỜ DUYỆT`,
    `• Đơn hàng: ${params.orderCode}`,
    `• Khách: ${params.customerName} (${params.customerPhone})`,
    `• Yêu cầu: ${typeLabel}`,
    params.itemSummary ? `• Sản phẩm: ${params.itemSummary}` : '',
    `• Lý do: ${params.reason}`,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Duyệt đổi/trả', callback_data: `return_approve:${params.id}` },
          { text: '❌ Từ chối', callback_data: `return_reject:${params.id}` },
        ],
      ],
    },
  };
}

// (4) Leave / Shift Swap Approval
export function buildLeaveSwapApprovalTelegramPayload(params: {
  id: string;
  requesterName: string;
  type: 'leave' | 'swap';
  date: string;
  shiftLabel: string;
  targetEmployeeName?: string;
  reason: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const text = [
    `📅 [${brand}] ĐƠN ${params.type === 'swap' ? 'XIN ĐỔI CA' : 'XIN NGHỈ PHÉP'} CHỜ DUYỆT`,
    `• Nhân viên: ${params.requesterName}`,
    `• Ngày & ca: ${params.date} (${params.shiftLabel})`,
    params.type === 'swap' && params.targetEmployeeName ? `• Đổi ca với: ${params.targetEmployeeName}` : '',
    `• Lý do: ${params.reason}`,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Duyệt nghỉ/đổi ca', callback_data: `leave_approve:${params.id}` },
          { text: '❌ Không duyệt', callback_data: `leave_reject:${params.id}` },
        ],
      ],
    },
  };
}

// (5) Shift / Role KPI Approval
export function buildKpiApprovalTelegramPayload(params: {
  id: string;
  staffName: string;
  dateOrMonth: string;
  shiftOrRoleLabel: string;
  summaryLine: string;
  note?: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const text = [
    `📊 [${brand}] BÁO CÁO KPI CA TRỰC CHỜ DUYỆT`,
    `• Nhân viên: ${params.staffName}`,
    `• Thời gian / Ca: ${params.dateOrMonth} · ${params.shiftOrRoleLabel}`,
    `• Số liệu: ${params.summaryLine}`,
    params.note ? `• Ghi chú: ${params.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Duyệt KPI', callback_data: `kpi_approve:${params.id}` },
          { text: '❌ Không duyệt', callback_data: `kpi_reject:${params.id}` },
        ],
      ],
    },
  };
}

// (6) Salary Advance Approval
export function buildAdvanceApprovalTelegramPayload(params: {
  id: string;
  employeeName: string;
  month: string;
  amount: number;
  reason: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const amt = `${Math.round(params.amount || 0).toLocaleString('vi-VN')}đ`;
  const text = [
    `💸 [${brand}] YÊU CẦU TẠM ỨNG LƯƠNG CHỜ DUYỆT`,
    `• Nhân viên: ${params.employeeName}`,
    `• Kỳ lương: ${params.month}`,
    `• Số tiền xin ứng: ${amt}`,
    `• Lý do: ${params.reason}`,
  ].join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: `✅ Duyệt ứng (${amt})`, callback_data: `advance_approve:${params.id}` },
          { text: '❌ Từ chối', callback_data: `advance_reject:${params.id}` },
        ],
      ],
    },
  };
}

// (7) KOL / CTV Payout Approval with VietQR quick transfer link
export function buildKolPayoutApprovalTelegramPayload(params: {
  id: string;
  kolName: string;
  affiliateCode: string;
  amount: number;
  bankInfo: string;
  note?: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const amt = `${Math.round(params.amount || 0).toLocaleString('vi-VN')}đ`;
  const qr = buildVietQrQuickLink(params.bankInfo, params.amount, `HOA HONG ${params.affiliateCode}`);
  const text = [
    `💰 [${brand}] KOL / CTV YÊU CẦU RÚT HOA HỒNG`,
    `• KOL/CTV: ${params.kolName} (Mã: ${params.affiliateCode})`,
    `• Số tiền rút: ${amt}`,
    `• Ngân hàng & STK: ${params.bankInfo}`,
    qr ? `• Link VietQR nhanh: ${qr.url}` : '• VietQR: Kiểm tra đúng STK trước khi chuyển',
    params.note ? `• Ghi chú: ${params.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const keyboard: TelegramInlineKeyboardMarkup['inline_keyboard'] = [
    [
      { text: '✅ Đã chuyển khoản', callback_data: `payout_approve:${params.id}` },
      { text: '❌ Từ chối', callback_data: `payout_reject:${params.id}` },
    ],
  ];
  if (qr) {
    keyboard.push([{ text: '📱 Mở mã VietQR chuyển nhanh', url: qr.url }]);
  }
  return {
    text,
    replyMarkup: { inline_keyboard: keyboard },
  };
}

// (8) Product Review Moderation Approval (Red priority tag if 1-2 stars)
export function buildReviewApprovalTelegramPayload(params: {
  id: string;
  productName: string;
  userName: string;
  rating: number;
  sizePurchased?: string;
  comment: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const isLowRating = params.rating <= 2;
  const stars = '★'.repeat(Math.max(1, Math.min(5, Math.round(params.rating || 5))));
  const header = isLowRating
    ? `🚨 [ƯU TIÊN CAO - ĐÁNH GIÁ ${params.rating} SAO] [${brand}] REVIEW CHỜ DUYỆT`
    : `⭐ [${brand}] ĐÁNH GIÁ SẢN PHẨM MỚI CHỜ DUYỆT`;
  const text = [
    header,
    `• Số sao: ${stars} (${params.rating}/5)`,
    `• Sản phẩm: ${params.productName}${params.sizePurchased ? ` (Size ${params.sizePurchased})` : ''}`,
    `• Khách hàng: ${params.userName}`,
    `• Nội dung: "${params.comment}"`,
  ].join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Hiện lên web', callback_data: `review_approve:${params.id}` },
          { text: '🙈 Ẩn review', callback_data: `review_hide:${params.id}` },
        ],
      ],
    },
  };
}

// (9a) Uniform / Wholesale Request Approval
export function buildUniformApprovalTelegramPayload(params: {
  id: string;
  requestCode: string;
  requestType?: 'uniform' | 'custom_print';
  customerName: string;
  customerPhone: string;
  organizationName?: string;
  productName: string;
  totalQty: number;
  estimatedTotal: number;
  note?: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const label = params.requestType === 'custom_print' ? 'ĐƠN IN ÁO RIÊNG' : 'ĐƠN ĐỒNG PHỤC / MUA SỈ';
  const text = [
    `👕 [${brand}] ${label} CHỜ NHẬN: ${params.requestCode}`,
    `• Khách/Đơn vị: ${params.customerName}${params.organizationName ? ` (${params.organizationName})` : ''}`,
    `• SĐT: ${params.customerPhone}`,
    `• Mẫu áo: ${params.productName} · SL: ${params.totalQty} áo`,
    `• Ước tính: ${Math.round(params.estimatedTotal || 0).toLocaleString('vi-VN')}đ`,
    params.note ? `• Ghi chú: ${params.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Nhận chốt đơn', callback_data: `uniform_accept:${params.id}` },
          { text: '❌ Bỏ qua', callback_data: `uniform_skip:${params.id}` },
        ],
      ],
    },
  };
}

// (9b) Staff Manual Stock Edit / Paid Order Cancel Alert with 1-Tap Revert
export function buildStaffAuditAlertTelegramPayload(params: {
  id: string;
  actionType: 'manual_stock_edit' | 'paid_order_cancel';
  actorName: string;
  actorEmail: string;
  targetLabel: string;
  summary: string;
  reason?: string;
  brandName?: string;
}): { text: string; replyMarkup: TelegramInlineKeyboardMarkup } {
  const brand = params.brandName || 'SỢI STORE';
  const title =
    params.actionType === 'paid_order_cancel'
      ? `🚨 [${brand}] CẢNH BÁO STAFF HỦY ĐƠN ĐÃ THU TIỀN`
      : `⚠️ [${brand}] CẢNH BÁO STAFF CHỈNH TỒN KHO TAY`;
  const text = [
    title,
    `• Nhân viên: ${params.actorName} (${params.actorEmail})`,
    `• Đối tượng: ${params.targetLabel}`,
    `• Thay đổi: ${params.summary}`,
    params.reason ? `• Lý do: ${params.reason}` : '',
    `• Hệ thống đã lưu snapshot cũ — bấm "↩️ Hoàn tác" để khôi phục ngay.`,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    text,
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Xác nhận hợp lệ', callback_data: `stock_ok:${params.id}` },
          { text: '↩️ Hoàn tác', callback_data: `stock_revert:${params.id}` },
        ],
      ],
    },
  };
}

export async function answerTelegramCallbackQuery(
  callbackQueryId: string,
  text: string,
  showAlert = false,
  shopInfo?: Partial<ShopInfo>,
): Promise<boolean> {
  const creds = resolveTelegramCredentials(shopInfo);
  if (!creds.botToken || !callbackQueryId) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(creds.botToken)}/answerCallbackQuery`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text: String(text || '').slice(0, 190),
          show_alert: showAlert,
        }),
        signal: controller.signal,
      },
    );
    return resp.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function escapeTelegramHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendTelegramMessage(
  htmlText: string,
  shopInfo?: Partial<ShopInfo>,
): Promise<TelegramApprovalSendResult> {
  const creds = resolveTelegramCredentials(shopInfo);
  if (!creds.botToken || !creds.chatId) {
    return {
      sent: false,
      warning: 'Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID trên máy chủ.',
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(creds.botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: creds.chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { message_id?: number; chat?: { id?: number | string } };
      description?: string;
    };
    if (resp.ok && data.ok) {
      return {
        sent: true,
        chatId: String(data.result?.chat?.id ?? creds.chatId),
        messageId: typeof data.result?.message_id === 'number' ? data.result.message_id : undefined,
      };
    }
    return {
      sent: false,
      warning: data.description || `Telegram HTTP ${resp.status}`,
    };
  } catch {
    return {
      sent: false,
      warning: 'Không kết nối được Telegram Bot API',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendTelegramPlainMessage(
  text: string,
  shopInfo?: Partial<ShopInfo>,
): Promise<TelegramApprovalSendResult> {
  const creds = resolveTelegramCredentials(shopInfo);
  if (!creds.botToken || !creds.chatId) {
    return {
      sent: false,
      warning: 'Chưa cấu hình TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID trên máy chủ.',
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(creds.botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: creds.chatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { message_id?: number; chat?: { id?: number | string } };
      description?: string;
    };
    if (resp.ok && data.ok) {
      return {
        sent: true,
        chatId: String(data.result?.chat?.id ?? creds.chatId),
        messageId: typeof data.result?.message_id === 'number' ? data.result.message_id : undefined,
      };
    }
    return {
      sent: false,
      warning: data.description || `Telegram HTTP ${resp.status}`,
    };
  } catch {
    return {
      sent: false,
      warning: 'Không kết nối được Telegram Bot API',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function editTelegramMessageText(
  chatId: string | number,
  messageId: number,
  text: string,
  shopInfo?: Partial<ShopInfo>,
  parseMode?: 'HTML',
): Promise<boolean> {
  const creds = resolveTelegramCredentials(shopInfo);
  if (!creds.botToken || !chatId || !messageId) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const bodyPayload: Record<string, unknown> = {
      chat_id: chatId,
      message_id: messageId,
      text,
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [] },
    };
    if (parseMode) {
      bodyPayload.parse_mode = parseMode;
    }
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(creds.botToken)}/editMessageText`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      },
    );
    return resp.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function registerTelegramWebhook(shopInfo?: Partial<ShopInfo>): Promise<{
  ok: boolean;
  webhookUrl: string;
  description?: string;
  error?: string;
  hasSecretToken: boolean;
}> {
  const creds = resolveTelegramCredentials(shopInfo);
  const storeUrl = resolvePublicStoreUrl();
  const webhookUrl = `${storeUrl}/api/telegram/webhook`;
  if (!creds.botToken) {
    return {
      ok: false,
      webhookUrl,
      hasSecretToken: Boolean(creds.webhookSecret),
      error: 'Chưa cấu hình TELEGRAM_BOT_TOKEN (hoặc URL Telegram bot trong SHOP_ALERT_WEBHOOK_URL).',
    };
  }

  const payload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ['callback_query', 'message'],
  };
  if (creds.webhookSecret) {
    payload.secret_token = creds.webhookSecret;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(creds.botToken)}/setWebhook`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      },
    );
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
    };
    if (resp.ok && data.ok) {
      return {
        ok: true,
        webhookUrl,
        description: data.description || 'Webhook đã được kích hoạt thành công.',
        hasSecretToken: Boolean(creds.webhookSecret),
      };
    }
    return {
      ok: false,
      webhookUrl,
      hasSecretToken: Boolean(creds.webhookSecret),
      error: data.description || `Telegram setWebhook thất bại (HTTP ${resp.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      webhookUrl,
      hasSecretToken: Boolean(creds.webhookSecret),
      error: err instanceof Error ? err.message : 'Không kết nối được Telegram API.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export type ShopAlertKind = 'new_order' | 'payment_paid' | 'return_request' | 'test' | 'daily_digest' | 'cod_risk' | 'low_stock';

export interface ShopAlertResult {
  sentTelegram: boolean;
  sentWebhook: boolean;
  warning?: string;
}

export async function dispatchShopAlert(
  shopInfo: ShopInfo,
  kind: ShopAlertKind,
  title: string,
  lines: string[],
): Promise<ShopAlertResult> {
  const isManualOrDigest = kind === 'test' || kind === 'daily_digest' || kind === 'cod_risk' || kind === 'low_stock';
  if (!isManualOrDigest) {
    if (!shopInfo.enableOrderAlerts) return { sentTelegram: false, sentWebhook: false };
    if (kind === 'new_order' && !shopInfo.alertOnNewOrder) return { sentTelegram: false, sentWebhook: false };
    if (kind === 'payment_paid' && !shopInfo.alertOnPaymentConfirmed) return { sentTelegram: false, sentWebhook: false };
    if (kind === 'return_request' && !shopInfo.alertOnReturnRequest) return { sentTelegram: false, sentWebhook: false };
  }

  const creds = resolveTelegramCredentials(shopInfo);
  const botToken = creds.botToken;
  const chatId = creds.chatId;
  const webhookUrl = creds.shopAlertWebhookUrl;
  const isTelegramBotWebhookUrl = Boolean(extractTelegramTokenFromWebhookUrl(webhookUrl));

  let sentTelegram = false;
  let sentWebhook = false;
  const warnings: string[] = [];

  const text = [`[${shopInfo.brandName || 'SỢI STORE'}] ${title}`, ...lines.filter(Boolean)].join('\n');

  if (botToken && chatId) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      });
      if (resp.ok) {
        sentTelegram = true;
      } else {
        warnings.push(`Telegram HTTP ${resp.status}`);
      }
    } catch {
      warnings.push('Không kết nối được Telegram API');
    } finally {
      clearTimeout(timer);
    }
  }

  if (webhookUrl && !isTelegramBotWebhookUrl && isSafeExternalAlertWebhook(webhookUrl)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand: shopInfo.brandName,
          kind,
          title,
          text,
          lines: lines.filter(Boolean),
          timestamp: new Date().toISOString(),
        }),
        signal: controller.signal,
      });
      if (resp.ok) {
        sentWebhook = true;
      } else {
        warnings.push(`Webhook HTTP ${resp.status}`);
      }
    } catch {
      warnings.push('Không kết nối được Webhook cảnh báo');
    } finally {
      clearTimeout(timer);
    }
  }

  if (!sentTelegram && !sentWebhook && warnings.length === 0) {
    warnings.push('Chưa cấu hình TELEGRAM_BOT_TOKEN + Chat ID hoặc SHOP_ALERT_WEBHOOK_URL trên máy chủ.');
  }

  return {
    sentTelegram,
    sentWebhook,
    ...(warnings.length > 0 ? { warning: warnings.join(' · ') } : {}),
  };
}
