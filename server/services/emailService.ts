import crypto from 'crypto';
import nodemailer from 'nodemailer';
import type {
  CustomerNotificationEvent,
  CustomerNotificationLog,
  NotificationChannel,
  OrderEmailLog,
  OrderEmailType,
  ShippingCarrier,
  ShopInfo,
} from '../../src/types';
import { buildVietQrImageUrl, normalizeAccountNumber, normalizeBankCode } from '../../src/utils/shopInfo';
import {
  DEFAULT_OT_HOURLY_RATE,
  numberToVietnameseWords,
  type PayslipRecord,
} from '../../src/utils/hrWorkforce';
import { env, isNonPublicRuntimeHost, resolvePublicStoreUrl } from '../config/env';
import type {
  EmailDepartment,
  EmailItemSummary,
  EmailSendResult,
  OrderEmailDispatchInput,
  RestockEmailInput,
  ServerEmailConfig,
} from '../types';
import {
  appendOrderEmailLog,
  customerNotificationLogsStore,
  getOrderEmailLogs,
  saveCustomerNotifications,
} from '../repositories/orderRepository';
import { isSafeExternalAlertWebhook } from './telegramService';

const DEFAULT_RESEND_FALLBACK_FROM = 'onboarding@resend.dev';
const DEFAULT_DOMAIN_FROM_EMAIL = 'donhang@soistore.id.vn';
export const DEFAULT_DEPARTMENT_SENDERS: Record<
  EmailDepartment,
  { department: EmailDepartment; label: string; fromHeader: string; fromEmail: string; replyTo: string }
> = {
  orders: {
    department: 'orders',
    label: 'Đơn hàng & CSKH',
    fromHeader: 'SỢI STORE <donhang@soistore.id.vn>',
    fromEmail: 'donhang@soistore.id.vn',
    replyTo: 'donhang@soistore.id.vn',
  },
  hr: {
    department: 'hr',
    label: 'Nhân sự & Phiếu lương',
    fromHeader: 'SỢI STORE — Nhân sự <hr@soistore.id.vn>',
    fromEmail: 'hr@soistore.id.vn',
    replyTo: 'hr@soistore.id.vn',
  },
  kol: {
    department: 'kol',
    label: 'Đối tác KOL / Affiliate',
    fromHeader: 'SỢI STORE — Đối tác <kol@soistore.id.vn>',
    fromEmail: 'kol@soistore.id.vn',
    replyTo: 'kol@soistore.id.vn',
  },
};

const CARRIER_LABELS: Record<string, string> = {
  ghn: 'Giao Hàng Nhanh (GHN)',
  ghtk: 'Giao Hàng Tiết Kiệm (GHTK)',
  vtp: 'Viettel Post',
  standard: 'Vận chuyển tiêu chuẩn SỢI STORE',
};

export function sanitizeEmailLinkUrl(rawUrl: string | undefined, storeUrl?: string): string {
  const cleanStoreUrl = resolvePublicStoreUrl(storeUrl);
  const raw = (rawUrl || '').trim();
  if (!raw) return cleanStoreUrl;
  if (raw.startsWith('/')) {
    return `${cleanStoreUrl}${raw}`;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return cleanStoreUrl;
    }
    if (isNonPublicRuntimeHost(parsed.hostname)) {
      const pathAndQuery =
        parsed.pathname === '/' && !parsed.search && !parsed.hash
          ? ''
          : `${parsed.pathname}${parsed.search}${parsed.hash}`;
      return `${cleanStoreUrl}${pathAndQuery}`;
    }
    return parsed.pathname === '/' && !parsed.search && !parsed.hash ? parsed.origin : parsed.toString();
  } catch {
    return cleanStoreUrl;
  }
}

export function buildCarrierTrackingUrl(carrier: string | undefined, waybillCode: string | undefined): string {
  const code = (waybillCode || '').trim();
  const c = (carrier || 'standard').toLowerCase();
  const storeUrl = resolvePublicStoreUrl();
  if (!code) return `${storeUrl}/?track=1`;
  if (c === 'ghn') return `https://donhang.ghn.vn/?order_code=${encodeURIComponent(code)}`;
  if (c === 'ghtk') return `https://i.ghtk.vn/${encodeURIComponent(code)}`;
  if (c === 'vtp') return `https://viettelpost.com.vn/tra-cuu-hanh-trinh-don/?id=${encodeURIComponent(code)}`;
  return `${storeUrl}/?track=${encodeURIComponent(code)}`;
}

export function getCarrierDisplayName(carrier?: ShippingCarrier | string): string {
  const key = (carrier || 'standard').toLowerCase();
  return CARRIER_LABELS[key] || CARRIER_LABELS.standard;
}

export function isValidCustomerEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return false;
  if (trimmed === 'guest@soistudio.vn' || trimmed === 'guest@soistore.vn' || trimmed === 'guest@soistore.id.vn') {
    return false;
  }
  return true;
}

export function escapeHtmlText(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatSafeFromHeader(brandName: string, rawEmail: string): string {
  const cleanEmail = rawEmail.trim();
  if (cleanEmail.includes('<') && cleanEmail.includes('>')) {
    return cleanEmail.replace(/[\r\n]/g, '');
  }
  const safeName = (brandName || 'SỢI STORE').replace(/[\r\n<>"]/g, '').trim() || 'SỢI STORE';
  return `${safeName} <${cleanEmail}>`;
}

export function resolveEmailDepartment(raw?: string | null): EmailDepartment {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'hr' || clean === 'hr@soistore.id.vn' || clean.includes('hr@soistore.id.vn')) {
    return 'hr';
  }
  if (clean === 'kol' || clean === 'kol@soistore.id.vn' || clean.includes('kol@soistore.id.vn')) {
    return 'kol';
  }
  return 'orders';
}

function parseSenderCandidate(rawFrom: string, defaultEmail: string, defaultHeader: string, defaultReplyTo: string) {
  const angleMatch = /<([^>]+)>/.exec(rawFrom);
  const extractedEmail = (angleMatch ? angleMatch[1] : rawFrom).trim();
  const isResendEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(extractedEmail);
  const domainPart = isResendEmailValid ? extractedEmail.split('@')[1]?.toLowerCase() || '' : '';
  const freeDomains = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com']);

  if (isResendEmailValid && !freeDomains.has(domainPart)) {
    const header = rawFrom.includes('<') && rawFrom.includes('>')
      ? rawFrom.replace(/[\r\n]/g, '').trim()
      : defaultHeader.replace(/<[^>]+>/, `<${extractedEmail}>`);
    return {
      fromEmail: extractedEmail,
      fromHeader: header,
      replyTo: defaultReplyTo,
      fromFallbackReason: '',
    };
  }
  if (isResendEmailValid && freeDomains.has(domainPart)) {
    return {
      fromEmail: DEFAULT_RESEND_FALLBACK_FROM,
      fromHeader: `SỢI STORE <${DEFAULT_RESEND_FALLBACK_FROM}>`,
      replyTo: defaultReplyTo,
      fromFallbackReason: `Tên miền công cộng (${domainPart}) không được Resend xác thực; tạm dùng ${DEFAULT_RESEND_FALLBACK_FROM}.`,
    };
  }
  return {
    fromEmail: defaultEmail,
    fromHeader: defaultHeader,
    replyTo: defaultReplyTo,
    fromFallbackReason: '',
  };
}

export function resolveDepartmentSender(department: EmailDepartment = 'orders'): {
  department: EmailDepartment;
  label: string;
  fromEmail: string;
  fromHeader: string;
  replyTo: string;
  fromFallbackReason: string;
} {
  const base = DEFAULT_DEPARTMENT_SENDERS[department] || DEFAULT_DEPARTMENT_SENDERS.orders;
  const envVal =
    department === 'hr'
      ? (process.env.RESEND_HR_FROM_EMAIL || '').trim()
      : department === 'kol'
        ? (process.env.RESEND_KOL_FROM_EMAIL || '').trim()
        : (process.env.RESEND_FROM_EMAIL || '').trim();
  const parsed = parseSenderCandidate(envVal || base.fromHeader, base.fromEmail, base.fromHeader, base.replyTo);
  return {
    department: base.department,
    label: base.label,
    ...parsed,
  };
}

export function getEmailBrandLogoUrl(appUrl?: string): string {
  return `${resolvePublicStoreUrl(appUrl)}/assets/branding/icon-vintage.png`;
}

export function buildEmailBrandHeaderHtml(params: {
  brandName: string;
  storeUrl: string;
  subtitle: string;
  badgeText?: string;
  rightBadgeText?: string;
}): string {
  const brand = escapeHtmlText(params.brandName || 'SỢI STORE');
  const logoUrl = getEmailBrandLogoUrl(params.storeUrl);
  const badgeHtml = params.badgeText
    ? `<div style="display:inline-block;padding:2px 8px;border:1px solid rgba(255,255,255,0.25);background:#1e293b;border-radius:5px;font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#f1f5f9;margin-bottom:5px;">${escapeHtmlText(params.badgeText)}</div>`
    : '';
  const rightCellHtml = params.rightBadgeText
    ? `<td align="right" valign="top" style="white-space:nowrap;padding-left:10px;">
        <span style="display:inline-block;padding:4px 10px;border:1px solid #475569;background:#1e293b;border-radius:6px;font-size:10px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#f8fafc;">${escapeHtmlText(params.rightBadgeText)}</span>
      </td>`
    : '';
  return `<td style="background:#0f172a;padding:22px 26px;color:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" valign="middle">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td valign="middle" width="50" style="width:50px;padding-right:12px;">
                          <img src="${escapeHtmlText(logoUrl)}" alt="${brand}" width="38" height="38" style="display:block;width:38px;height:38px;border-radius:8px;background:#f8fafc;padding:2px;box-sizing:border-box;" />
                        </td>
                        <td valign="middle">
                          ${badgeHtml}
                          <div style="font-size:20px;font-weight:800;letter-spacing:2px;color:#ffffff;line-height:1.2;">${brand}</div>
                          <div style="font-size:12px;color:#cbd5e1;margin-top:3px;line-height:1.35;">${escapeHtmlText(params.subtitle)}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                  ${rightCellHtml}
                </tr>
              </table>
            </td>`;
}

export function getServerEmailConfig(): ServerEmailConfig {
  const gmailUser = env.gmailUser;
  const gmailAppPassword = env.gmailAppPassword;
  const resendApiKey = env.resendApiKey;
  const resendConfigured = Boolean(resendApiKey);
  const gmailConfigured = Boolean(gmailUser && gmailAppPassword);
  const departments = {
    orders: resolveDepartmentSender('orders'),
    hr: resolveDepartmentSender('hr'),
    kol: resolveDepartmentSender('kol'),
  };
  const primary = departments.orders;
  const replyTo = primary.replyTo;

  if (resendConfigured) {
    return {
      emailConfigured: true,
      emailProvider: 'resend',
      providerLabel: 'Resend API',
      fromEmail: primary.fromEmail,
      fromHeader: primary.fromHeader,
      replyTo,
      departments,
      fromFallbackReason: primary.fromFallbackReason,
      gmailConfigured,
      resendConfigured: true,
      gmailUser,
      gmailAppPassword,
      resendApiKey,
    };
  }

  if (gmailConfigured) {
    return {
      emailConfigured: true,
      emailProvider: 'gmail',
      providerLabel: 'Gmail SMTP',
      fromEmail: gmailUser,
      fromHeader: `SỢI STORE <${gmailUser}>`,
      replyTo: replyTo || gmailUser,
      departments,
      fromFallbackReason: '',
      gmailConfigured: true,
      resendConfigured: false,
      gmailUser,
      gmailAppPassword,
      resendApiKey,
    };
  }

  return {
    emailConfigured: false,
    emailProvider: 'none',
    providerLabel: 'Chưa cấu hình',
    fromEmail: primary.fromEmail || DEFAULT_DOMAIN_FROM_EMAIL,
    fromHeader: primary.fromHeader,
    replyTo,
    departments,
    fromFallbackReason: primary.fromFallbackReason,
    gmailConfigured: false,
    resendConfigured: false,
    gmailUser: '',
    gmailAppPassword: '',
    resendApiKey: '',
  };
}

export interface UnifiedEmailTemplateParams {
  shopInfo: ShopInfo;
  badgeText: string;
  headline: string;
  recipientName: string;
  introText: string;
  orderCode?: string;
  paymentStatusLabel?: string;
  shippingAddress?: string;
  items?: EmailItemSummary[];
  total?: number;
  shippingCarrier?: string;
  waybillCode?: string;
  trackingUrl?: string;
  includeUnboxingReminder?: boolean;
  includeCareGuide?: boolean;
  voucherCode?: string;
  voucherExpiryDate?: string;
  qrPaymentBlock?: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    transferContent: string;
    amount: number;
    qrImageUrl?: string | null;
  };
  restockCard?: {
    productName: string;
    color: string;
    size: string;
    price?: number;
    imageUrl?: string;
  };
  extraNote?: string;
  ctaLabel: string;
  ctaUrl: string;
  secondaryCtaLabel?: string;
  secondaryCtaUrl?: string;
  headerSubtitle?: string;
  appUrl?: string;
}

export function buildSoiStoreEmailHtml(params: UnifiedEmailTemplateParams): string {
  const brand = escapeHtmlText(params.shopInfo.brandName || 'SỢI STORE');
  const storeUrl = resolvePublicStoreUrl(params.appUrl);
  const storeHost = (() => {
    try {
      return new URL(storeUrl).hostname;
    } catch {
      return 'soistore.id.vn';
    }
  })();
  const safeCtaUrl = sanitizeEmailLinkUrl(params.ctaUrl, storeUrl);
  const safeSecondaryCtaUrl = params.secondaryCtaUrl ? sanitizeEmailLinkUrl(params.secondaryCtaUrl, storeUrl) : undefined;
  const safeTrackingUrl = params.trackingUrl ? sanitizeEmailLinkUrl(params.trackingUrl, storeUrl) : undefined;
  const hotline = escapeHtmlText(params.shopInfo.hotline || '0901 234 567');
  const zaloRaw = (params.shopInfo.zaloPhone || params.shopInfo.hotline || '').replace(/[^0-9]/g, '');
  const zaloUrl = zaloRaw ? `https://zalo.me/${zaloRaw}` : storeUrl;
  const returnDays = Number(params.shopInfo.returnDays || 7);
  const returnPolicy = escapeHtmlText(
    params.shopInfo.returnPolicy || `Hỗ trợ đổi size / đổi mẫu miễn phí trong ${returnDays} ngày nếu còn nguyên tem mác.`,
  );

  const itemsSection =
    Array.isArray(params.items) && params.items.length > 0
      ? `
      <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:18px 0 10px;border:1px solid #e5e5e3;border-radius:10px;overflow:hidden;">
        <thead>
          <tr style="background:#f5f5f3;">
            <th align="left" style="padding:10px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.6px;color:#525250;border-bottom:1px solid #e5e5e3;">Sản phẩm</th>
            <th align="center" style="padding:10px 8px;font-size:11px;text-transform:uppercase;letter-spacing:0.6px;color:#525250;border-bottom:1px solid #e5e5e3;">Phân loại</th>
            <th align="center" style="padding:10px 8px;font-size:11px;text-transform:uppercase;letter-spacing:0.6px;color:#525250;border-bottom:1px solid #e5e5e3;">SL</th>
            <th align="right" style="padding:10px 12px;font-size:11px;text-transform:uppercase;letter-spacing:0.6px;color:#525250;border-bottom:1px solid #e5e5e3;">Thành tiền</th>
          </tr>
        </thead>
        <tbody>
          ${params.items
            .map(
              (item) => `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #f0f0ee;font-size:13px;font-weight:600;color:#141413;">${escapeHtmlText(item.name)}</td>
            <td align="center" style="padding:10px 8px;border-bottom:1px solid #f0f0ee;font-size:12px;color:#525250;">${escapeHtmlText(item.color || '-')} / <strong>${escapeHtmlText(item.size || '-')}</strong></td>
            <td align="center" style="padding:10px 8px;border-bottom:1px solid #f0f0ee;font-size:13px;color:#141413;">x${Number(item.quantity || 1)}</td>
            <td align="right" style="padding:10px 12px;border-bottom:1px solid #f0f0ee;font-size:13px;font-weight:600;color:#141413;">${Math.round(Number(item.price || 0) * Number(item.quantity || 1)).toLocaleString('vi-VN')}₫</td>
          </tr>`,
            )
            .join('')}
        </tbody>
      </table>`
      : '';

  const totalSection =
    typeof params.total === 'number' && params.total > 0
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;margin:8px 0 18px;background:#141413;color:#ffffff;border-radius:10px;">
          <tr>
            <td width="60%" align="left" valign="middle" style="padding:14px 16px 14px 18px;font-size:13px;font-weight:500;color:#d4d4d0;text-align:left;">Tổng giá trị đơn hàng</td>
            <td width="40%" align="right" valign="middle" style="padding:14px 18px 14px 16px;font-size:17px;font-weight:700;color:#ffffff;letter-spacing:0.3px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">${Math.round(params.total).toLocaleString('vi-VN')}₫</td>
          </tr>
        </table>`
      : '';

  const restockCardHtml = params.restockCard
    ? `<div style="margin:18px 0;padding:16px;border:1px solid #e5e5e3;border-radius:12px;background:#fafaf8;">
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            ${
              params.restockCard.imageUrl
                ? `<td width="104" valign="top" style="padding-right:14px;">
                    <img src="${escapeHtmlText(params.restockCard.imageUrl)}" alt="${escapeHtmlText(params.restockCard.productName)}" width="96" height="116" style="width:96px;height:116px;object-fit:cover;border-radius:8px;border:1px solid #e5e5e3;display:block;" />
                   </td>`
                : ''
            }
            <td valign="top">
              <div style="font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#15803d;margin-bottom:4px;">Đã có hàng trở lại</div>
              <div style="font-size:16px;font-weight:700;color:#141413;margin-bottom:6px;">${escapeHtmlText(params.restockCard.productName)}</div>
              <div style="font-size:13px;color:#525250;margin-bottom:6px;">Màu: <strong>${escapeHtmlText(params.restockCard.color)}</strong> &nbsp;·&nbsp; Size vừa về: <strong style="display:inline-block;padding:2px 8px;background:#141413;color:#fff;border-radius:4px;">${escapeHtmlText(params.restockCard.size)}</strong></div>
              ${
                typeof params.restockCard.price === 'number' && params.restockCard.price > 0
                  ? `<div style="font-size:16px;font-weight:700;color:#141413;">${Math.round(params.restockCard.price).toLocaleString('vi-VN')}₫</div>`
                  : ''
              }
            </td>
          </tr>
        </table>
      </div>`
    : '';

  const shippingWaybillHtml = params.waybillCode
    ? `<div style="margin:18px 0;padding:16px;background:#f4f7fb;border:1px solid #cbd5e1;border-radius:12px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#334155;">Thông tin vận chuyển</div>
        <div style="margin-top:8px;font-size:13px;color:#1e293b;">Đơn vị vận chuyển: <strong>${escapeHtmlText(getCarrierDisplayName(params.shippingCarrier))}</strong></div>
        <div style="margin-top:8px;font-size:13px;color:#1e293b;">Mã vận đơn (chạm để sao chép):</div>
        <div style="margin-top:6px;display:inline-block;padding:10px 16px;background:#ffffff;border:1.5px dashed #141413;border-radius:8px;font-family:Consolas,Menlo,monospace;font-size:18px;font-weight:800;letter-spacing:1.2px;color:#141413;">${escapeHtmlText(params.waybillCode)}</div>
        ${
          safeTrackingUrl
            ? `<div style="margin-top:10px;font-size:12px;"><a href="${escapeHtmlText(safeTrackingUrl)}" style="color:#0f172a;font-weight:700;text-decoration:underline;">Tra cứu hành trình đơn hàng trực tiếp →</a></div>`
            : ''
        }
        ${
          params.includeUnboxingReminder
            ? `<div style="margin-top:12px;padding:10px 12px;background:#fffbeb;border-left:3px solid #d97706;border-radius:6px;font-size:12.5px;line-height:1.5;color:#78350f;">
                <strong>Lưu ý quan trọng:</strong> Quý khách vui lòng <strong>quay video mở hộp (unboxing)</strong> nguyên vẹn từ lúc còn tem niêm phong để ${brand} hỗ trợ đổi trả siêu tốc trong trường hợp phát sinh lỗi vận chuyển.
              </div>`
            : ''
        }
      </div>`
    : '';

  const careAndVoucherHtml = params.includeCareGuide
    ? `<div style="margin:18px 0;padding:16px;background:#fafaf8;border:1px solid #e5e5e3;border-radius:12px;">
        <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;color:#141413;margin-bottom:8px;">Hướng dẫn bảo quản áo Cotton 250–300GSM</div>
        <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;color:#3f3f3d;">
          <li><strong>Giặt bằng nước lạnh</strong> (dưới 30°C) và hạn chế dùng chất tẩy mạnh để giữ cấu trúc sợi vải bền màu.</li>
          <li><strong>Lộn trái áo khi giặt và khi phơi</strong> trong bóng râm thoáng gió, tránh nắng gắt trực tiếp lên bề mặt vải &amp; hình in.</li>
          <li>Không sấy nhiệt độ cao; nên treo ngang hoặc gấp gọn sau khi khô để cổ bo rib không bị giãn.</li>
        </ul>
      </div>
      ${
        params.voucherCode
          ? `<div style="margin:16px 0;padding:18px;background:#141413;color:#ffffff;border-radius:12px;text-align:center;">
              <div style="font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#d4d4d0;">Quà tri ân dành riêng cho bạn</div>
              <div style="margin-top:6px;font-size:15px;font-weight:700;">Giảm ngay 10% cho đơn hàng tiếp theo</div>
              <div style="margin:12px auto;display:inline-block;padding:10px 22px;background:#ffffff;color:#141413;border-radius:8px;font-family:Consolas,Menlo,monospace;font-size:19px;font-weight:800;letter-spacing:1.5px;">${escapeHtmlText(params.voucherCode)}</div>
              <div style="font-size:12px;color:#d4d4d0;">Hiệu lực 30 ngày${params.voucherExpiryDate ? ` (đến ${escapeHtmlText(params.voucherExpiryDate)})` : ''} · Áp dụng tại ${escapeHtmlText(storeUrl)}</div>
            </div>`
          : ''
      }`
    : '';

  const qrBlockHtml = params.qrPaymentBlock
    ? `<div style="margin:18px 0;padding:16px;background:#fff7ed;border:1px solid #fed7aa;border-radius:12px;text-align:center;">
        <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.8px;color:#9a3412;">Thông tin chuyển khoản nhanh VietQR</div>
        ${
          params.qrPaymentBlock.qrImageUrl
            ? `<div style="margin:12px auto;"><img src="${escapeHtmlText(params.qrPaymentBlock.qrImageUrl)}" alt="VietQR" width="210" style="width:210px;max-width:100%;border-radius:10px;border:1px solid #e5e5e3;" /></div>`
            : ''
        }
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px;text-align:left;font-size:13px;color:#431407;">
          <tr><td style="padding:3px 0;color:#7c2d12;">Ngân hàng:</td><td align="right" style="font-weight:700;">${escapeHtmlText(params.qrPaymentBlock.bankName)}</td></tr>
          <tr><td style="padding:3px 0;color:#7c2d12;">Số tài khoản:</td><td align="right" style="font-weight:700;font-family:monospace;">${escapeHtmlText(params.qrPaymentBlock.accountNumber)}</td></tr>
          <tr><td style="padding:3px 0;color:#7c2d12;">Chủ tài khoản:</td><td align="right" style="font-weight:700;">${escapeHtmlText(params.qrPaymentBlock.accountName)}</td></tr>
          <tr><td style="padding:3px 0;color:#7c2d12;">Số tiền:</td><td align="right" style="font-weight:800;font-size:15px;">${Math.round(params.qrPaymentBlock.amount).toLocaleString('vi-VN')}₫</td></tr>
          <tr><td style="padding:3px 0;color:#7c2d12;">Nội dung CK:</td><td align="right" style="font-weight:800;font-family:monospace;">${escapeHtmlText(params.qrPaymentBlock.transferContent)}</td></tr>
        </table>
      </div>`
    : '';

  const orderMetaRows = [
    params.orderCode ? `<tr><td style="padding:5px 0;color:#6b6b68;font-size:13px;">Mã đơn hàng</td><td align="right" style="padding:5px 0;font-size:13px;font-weight:700;font-family:monospace;color:#141413;">${escapeHtmlText(params.orderCode)}</td></tr>` : '',
    params.paymentStatusLabel ? `<tr><td style="padding:5px 0;color:#6b6b68;font-size:13px;">Thanh toán</td><td align="right" style="padding:5px 0;font-size:13px;font-weight:600;color:#141413;">${escapeHtmlText(params.paymentStatusLabel)}</td></tr>` : '',
    params.shippingAddress ? `<tr><td style="padding:5px 0;color:#6b6b68;font-size:13px;vertical-align:top;">Địa chỉ nhận</td><td align="right" style="padding:5px 0;font-size:13px;color:#141413;max-width:340px;">${escapeHtmlText(params.shippingAddress)}</td></tr>` : '',
  ]
    .filter(Boolean)
    .join('');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtmlText(params.headline)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141413;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f1;padding:24px 12px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e6e2;">
          <tr>
            ${buildEmailBrandHeaderHtml({
              brandName: params.shopInfo.brandName || 'SỢI STORE',
              storeUrl,
              badgeText: params.badgeText,
              subtitle: params.headerSubtitle || `Heavyweight Cotton T-Shirts · ${storeHost}`,
            })}
          </tr>
          <tr>
            <td style="padding:26px 28px;">
              <h1 style="margin:0 0 12px;font-size:19px;line-height:1.35;color:#141413;">${escapeHtmlText(params.headline)}</h1>
              <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#333330;">Xin chào <strong>${escapeHtmlText(params.recipientName || 'Quý khách')}</strong>,</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#333330;white-space:pre-line;">${escapeHtmlText(params.introText)}</p>
              ${
                orderMetaRows
                  ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;padding:12px 16px;background:#fafaf8;border:1px solid #ebebea;border-radius:10px;">${orderMetaRows}</table>`
                  : ''
              }
              ${restockCardHtml}
              ${itemsSection}
              ${totalSection}
              ${shippingWaybillHtml}
              ${qrBlockHtml}
              ${careAndVoucherHtml}
              ${
                params.extraNote
                  ? `<div style="margin:14px 0;padding:12px 14px;background:#f7f7f5;border-radius:8px;font-size:13px;color:#3f3f3d;line-height:1.6;">${escapeHtmlText(params.extraNote)}</div>`
                  : ''
              }
              <div style="margin:24px 0 8px;text-align:center;">
                <a href="${escapeHtmlText(safeCtaUrl)}" style="display:inline-block;padding:13px 28px;background:#141413;color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:0.3px;">${escapeHtmlText(params.ctaLabel)}</a>
                ${
                  params.secondaryCtaLabel && safeSecondaryCtaUrl
                    ? `<div style="margin-top:10px;"><a href="${escapeHtmlText(safeSecondaryCtaUrl)}" style="display:inline-block;padding:10px 22px;background:#f4f4f1;color:#141413;border:1px solid #d4d4d0;text-decoration:none;border-radius:10px;font-size:13px;font-weight:600;">${escapeHtmlText(params.secondaryCtaLabel)}</a></div>`
                    : ''
                }
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px;background:#fafaf8;border-top:1px solid #ebebea;font-size:12px;line-height:1.65;color:#5c5c58;">
              <div style="font-weight:700;color:#141413;margin-bottom:4px;">${brand} — Hỗ trợ khách hàng</div>
              <div>Hotline: <strong style="color:#141413;">${hotline}</strong> &nbsp;·&nbsp; Zalo CSKH: <a href="${escapeHtmlText(zaloUrl)}" style="color:#141413;font-weight:600;">Nhắn Zalo ngay</a></div>
              <div>Website: <a href="${escapeHtmlText(storeUrl)}" style="color:#141413;font-weight:600;">${escapeHtmlText(storeUrl)}</a></div>
              <div style="margin-top:8px;padding-top:8px;border-top:1px dashed #e0e0dc;color:#6b6b68;">
                <strong>Chính sách đổi trả ${returnDays} ngày:</strong> ${returnPolicy}
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
  brandName?: string;
  fromNameOverride?: string;
  department?: EmailDepartment;
  replyToOverride?: string;
}): Promise<EmailSendResult> {
  const cfg = getServerEmailConfig();
  const department: EmailDepartment = params.department || 'orders';
  const deptSender = resolveDepartmentSender(department);
  const resolvedFromHeader = params.fromNameOverride
    ? formatSafeFromHeader(params.fromNameOverride, deptSender.fromEmail)
    : deptSender.fromHeader;
  const resolvedReplyTo = (params.replyToOverride || deptSender.replyTo || cfg.replyTo).trim();

  if (!cfg.emailConfigured) {
    return {
      ok: false,
      provider: 'none',
      providerLabel: 'Chưa cấu hình',
      fromEmail: deptSender.fromEmail,
      from: resolvedFromHeader,
      replyTo: resolvedReplyTo,
      department,
      fromFallbackReason: deptSender.fromFallbackReason,
      error: 'Chưa cấu hình RESEND_API_KEY hoặc Gmail SMTP trên máy chủ.',
    };
  }

  const brand = params.fromNameOverride || params.brandName || 'SỢI STORE';
  const errors: string[] = [];

  if (cfg.resendConfigured) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const fromHeader = resolvedFromHeader;
      const payload: Record<string, unknown> = {
        from: fromHeader,
        to: [params.to],
        subject: params.subject,
        text: params.text,
        html: params.html,
      };
      if (resolvedReplyTo) {
        payload.reply_to = resolvedReplyTo;
      }

      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string; name?: string };
      if (resp.ok && data.id) {
        return {
          ok: true,
          provider: 'resend',
          providerLabel: 'Resend API',
          from: fromHeader,
          fromEmail: deptSender.fromEmail,
          replyTo: resolvedReplyTo,
          department,
          fromFallbackReason: deptSender.fromFallbackReason,
          messageId: String(data.id),
        };
      }
      errors.push(`Resend (${resp.status}): ${data.message || data.name || 'Không gửi được email'}`);
    } catch (err) {
      errors.push(`Resend: ${err instanceof Error ? err.message : 'Lỗi kết nối API'}`);
    } finally {
      clearTimeout(timer);
    }
  }

  if (cfg.gmailConfigured) {
    try {
      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
        auth: {
          user: cfg.gmailUser,
          pass: cfg.gmailAppPassword,
        },
      });
      const gmailFrom = formatSafeFromHeader(brand, cfg.gmailUser);
      const info = await transporter.sendMail({
        from: gmailFrom,
        to: params.to,
        ...(resolvedReplyTo ? { replyTo: resolvedReplyTo } : {}),
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return {
        ok: true,
        provider: 'gmail',
        providerLabel: 'Gmail SMTP',
        from: gmailFrom,
        fromEmail: cfg.gmailUser,
        replyTo: resolvedReplyTo || cfg.gmailUser,
        department,
        fromFallbackReason: '',
        messageId: info.messageId || `gmail-${Date.now()}`,
      };
    } catch (err) {
      errors.push(`Gmail SMTP: ${err instanceof Error ? err.message : 'Lỗi SMTP'}`);
    }
  }

  return {
    ok: false,
    provider: cfg.emailProvider,
    providerLabel: cfg.providerLabel,
    from: resolvedFromHeader,
    fromEmail: deptSender.fromEmail,
    replyTo: resolvedReplyTo,
    department,
    fromFallbackReason: deptSender.fromFallbackReason,
    error: errors.join(' | ') || 'Không thể gửi email.',
  };
}

export function generateThankYouVoucherCode(orderCode: string): { code: string; expiryDate: string } {
  const suffix = orderCode.replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase() || crypto.randomBytes(2).toString('hex').toUpperCase();
  const code = `CAMON10-${suffix}`;
  const expiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const expiryDate = expiry.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  return { code, expiryDate };
}

export function buildOrderLifecycleEmailContent(
  input: OrderEmailDispatchInput,
): { subject: string; text: string; html: string } {
  const brand = input.shopInfo.brandName || 'SỢI STORE';
  const storeUrl = resolvePublicStoreUrl();
  const zaloRaw = (input.shopInfo.zaloPhone || input.shopInfo.hotline || '').replace(/[^0-9]/g, '');
  const zaloUrl = zaloRaw ? `https://zalo.me/${zaloRaw}` : storeUrl;
  const trackUrl = `${storeUrl}/?track=${encodeURIComponent(input.orderCode)}`;

  const paymentLabel =
    input.paymentStatus === 'paid'
      ? `Đã thanh toán (${(input.paymentMethod || 'vietqr').toUpperCase()})`
      : input.paymentMethod === 'cod'
        ? 'Thanh toán khi nhận hàng (COD)'
        : `Chờ chuyển khoản (${(input.paymentMethod || 'vietqr').toUpperCase()})`;

  if (input.type === 'order_confirmed') {
    const subject = `[${brand}] Đã xác nhận đơn hàng ${input.orderCode}`;
    const introText = `Đơn hàng ${input.orderCode} của bạn đã được ${brand} xác nhận thành công và đang chuyển sang bộ phận kho kiểm tra chất lượng & đóng gói cẩn thận.`;
    const html = buildSoiStoreEmailHtml({
      shopInfo: input.shopInfo,
      badgeText: 'Xác nhận đơn hàng',
      headline: `Đơn hàng ${input.orderCode} đã được xác nhận`,
      recipientName: input.customerName,
      introText,
      orderCode: input.orderCode,
      paymentStatusLabel: paymentLabel,
      shippingAddress: input.shippingAddress,
      items: input.items,
      total: input.total,
      ctaLabel: 'Theo dõi đơn hàng',
      ctaUrl: trackUrl,
      appUrl: storeUrl,
    });
    return { subject, text: `${subject}\n\n${introText}\nTheo dõi đơn: ${trackUrl}`, html };
  }

  if (input.type === 'shipping_waybill') {
    const carrierName = getCarrierDisplayName(input.shippingCarrier);
    const waybill = (input.waybillCode || '').trim() || `STD-${input.orderCode}`;
    const trackingUrl = buildCarrierTrackingUrl(input.shippingCarrier, waybill);
    const subject = `[${brand}] Đơn ${input.orderCode} đã bàn giao ${carrierName} (${waybill})`;
    const introText = `Đơn hàng ${input.orderCode} đã được đóng gói hoàn tất và bàn giao cho ${carrierName}. Bạn có thể tra cứu trực tiếp hành trình giao nhận bằng mã vận đơn bên dưới.`;
    const html = buildSoiStoreEmailHtml({
      shopInfo: input.shopInfo,
      badgeText: 'Đang giao hàng',
      headline: `Đơn ${input.orderCode} đang trên đường tới bạn`,
      recipientName: input.customerName,
      introText,
      orderCode: input.orderCode,
      paymentStatusLabel: paymentLabel,
      shippingAddress: input.shippingAddress,
      items: input.items,
      total: input.total,
      shippingCarrier: input.shippingCarrier,
      waybillCode: waybill,
      trackingUrl,
      includeUnboxingReminder: true,
      ctaLabel: 'Tra cứu hành trình đơn',
      ctaUrl: trackingUrl,
      appUrl: storeUrl,
    });
    return {
      subject,
      text: `${subject}\nĐVVC: ${carrierName}\nMã vận đơn: ${waybill}\nTra cứu: ${trackingUrl}\nLưu ý: Vui lòng quay video khui hàng nguyên vẹn.`,
      html,
    };
  }

  if (input.type === 'order_completed') {
    const voucher = generateThankYouVoucherCode(input.orderCode);
    const subject = `[${brand}] Cảm ơn bạn! Hướng dẫn bảo quản áo & Quà giảm 10%`;
    const introText = `Cảm ơn bạn đã tin chọn ${brand}! Đơn hàng ${input.orderCode} đã được giao thành công. Hy vọng chiếc áo cotton chuẩn phom sẽ mang lại trải nghiệm mặc thoải mái nhất cho bạn.`;
    const html = buildSoiStoreEmailHtml({
      shopInfo: input.shopInfo,
      badgeText: 'Cảm ơn quý khách',
      headline: `Cảm ơn bạn đã đồng hành cùng ${brand}`,
      recipientName: input.customerName,
      introText,
      orderCode: input.orderCode,
      items: input.items,
      includeCareGuide: true,
      voucherCode: voucher.code,
      voucherExpiryDate: voucher.expiryDate,
      ctaLabel: 'Mua sắm tiếp với mã giảm 10%',
      ctaUrl: storeUrl,
      secondaryCtaLabel: 'Cần đổi size hoặc hỗ trợ? Nhắn Zalo ngay',
      secondaryCtaUrl: zaloUrl,
      appUrl: storeUrl,
    });
    return {
      subject,
      text: `${subject}\n\n${introText}\nMã tri ân giảm 10% (hạn ${voucher.expiryDate}): ${voucher.code}\nBảo quản: Giặt nước lạnh, lộn trái khi giặt/phơi.\nZalo hỗ trợ đổi size: ${zaloUrl}`,
      html,
    };
  }

  if (input.type === 'payment_qr_reminder') {
    const isBank2 = input.paymentMethod === 'bank2';
    const bankCode = normalizeBankCode(isBank2 ? input.shopInfo.secondaryBankCode : input.shopInfo.bankCode) || 'VCB';
    const accountNumber = normalizeAccountNumber(
      isBank2 ? input.shopInfo.secondaryAccountNumber : input.shopInfo.accountNumber,
    ) || '1042888999';
    const accountName = (isBank2 ? input.shopInfo.secondaryAccountName : input.shopInfo.accountName) || brand;
    const bankName = (isBank2 ? input.shopInfo.secondaryBankName : input.shopInfo.bankName) || 'Vietcombank';
    const prefix = isBank2 ? input.shopInfo.secondaryTransferPrefix || 'SOI2' : input.shopInfo.transferPrefix || 'SOI';
    const transferContent = `${prefix} ${input.orderCode}`;
    const qrImageUrl = buildVietQrImageUrl({
      bankCode,
      accountNumber,
      accountName,
      amount: Math.max(1000, Math.round(input.total || 0)),
      transferContent,
    });

    const subject = `[${brand}] Nhắc thanh toán QR đơn hàng ${input.orderCode}`;
    const introText = `Đơn hàng ${input.orderCode} của bạn hiện đang giữ tồn kho và chờ hoàn tất chuyển khoản. Vui lòng quét mã VietQR bên dưới để ${brand} đóng gói và gửi hàng sớm nhất nhé.`;
    const html = buildSoiStoreEmailHtml({
      shopInfo: input.shopInfo,
      badgeText: 'Nhắc thanh toán QR',
      headline: `Hoàn tất chuyển khoản cho đơn ${input.orderCode}`,
      recipientName: input.customerName,
      introText,
      orderCode: input.orderCode,
      items: input.items,
      total: input.total,
      qrPaymentBlock: {
        bankName,
        accountNumber,
        accountName,
        transferContent,
        amount: Math.max(0, Math.round(input.total || 0)),
        qrImageUrl,
      },
      ctaLabel: 'Kiểm tra trạng thái đơn hàng',
      ctaUrl: trackUrl,
      secondaryCtaLabel: 'Đã chuyển khoản? Nhắn Zalo xác nhận nhanh',
      secondaryCtaUrl: zaloUrl,
      appUrl: storeUrl,
    });
    return {
      subject,
      text: `${subject}\nSố tiền: ${Math.round(input.total || 0).toLocaleString('vi-VN')}đ\nNgân hàng: ${bankName} - STK: ${accountNumber} (${accountName})\nNội dung: ${transferContent}`,
      html,
    };
  }

  if (input.type === 'return_approved') {
    const typeLabel = input.returnType === 'return' ? 'trả hàng / hoàn tiền' : 'đổi size';
    const subject = `[${brand}] Đã duyệt yêu cầu ${typeLabel} đơn ${input.orderCode}`;
    const introText = `Yêu cầu ${typeLabel} cho đơn hàng ${input.orderCode}${input.requestedSize ? ` (đổi sang size ${input.requestedSize})` : ''} đã được bộ phận CSKH ${brand} phê duyệt.`;
    const extraNote = [
      input.adminNote ? `Ghi chú từ ${brand}: ${input.adminNote}` : '',
      'Vui lòng giữ áo nguyên tem mác, chưa qua giặt ủi. Đội ngũ CSKH sẽ liên hệ xác nhận lấy hàng/đổi size tận nơi trong giờ hành chính.',
    ]
      .filter(Boolean)
      .join('\n');
    const html = buildSoiStoreEmailHtml({
      shopInfo: input.shopInfo,
      badgeText: 'Duyệt đổi trả / đổi size',
      headline: `Yêu cầu ${typeLabel} đơn ${input.orderCode} đã được duyệt`,
      recipientName: input.customerName,
      introText,
      orderCode: input.orderCode,
      items: input.items,
      extraNote,
      ctaLabel: 'Nhắn Zalo xác nhận đổi size',
      ctaUrl: zaloUrl,
      secondaryCtaLabel: 'Xem lại đơn hàng',
      secondaryCtaUrl: trackUrl,
      appUrl: storeUrl,
    });
    return { subject, text: `${subject}\n\n${introText}\n${extraNote}`, html };
  }

  if (input.type === 'return_rejected') {
    const typeLabel = input.returnType === 'return' ? 'trả hàng / hoàn tiền' : 'đổi size';
    const subject = `[${brand}] Kết quả yêu cầu ${typeLabel} đơn ${input.orderCode}`;
    const introText = `Cảm ơn bạn đã liên hệ ${brand}. Rất tiếc yêu cầu ${typeLabel} cho đơn hàng ${input.orderCode} hiện chưa đủ điều kiện phê duyệt theo chính sách đổi trả của cửa hàng.`;
    const extraNote = [
      input.adminNote ? `Phản hồi từ ${brand}: ${input.adminNote}` : '',
      'Nếu bạn cần trao đổi thêm hoặc gửi bổ sung hình ảnh/video, vui lòng nhắn trực tiếp Zalo CSKH để được hỗ trợ nhanh nhất.',
    ]
      .filter(Boolean)
      .join('\n');
    const html = buildSoiStoreEmailHtml({
      shopInfo: input.shopInfo,
      badgeText: 'Phản hồi đổi trả / đổi size',
      headline: `Cập nhật yêu cầu ${typeLabel} đơn ${input.orderCode}`,
      recipientName: input.customerName,
      introText,
      orderCode: input.orderCode,
      items: input.items,
      extraNote,
      ctaLabel: 'Nhắn Zalo CSKH hỗ trợ thêm',
      ctaUrl: zaloUrl,
      secondaryCtaLabel: 'Xem lại đơn hàng',
      secondaryCtaUrl: trackUrl,
      appUrl: storeUrl,
    });
    return { subject, text: `${subject}\n\n${introText}\n${extraNote}`, html };
  }

  const subject = `[${brand}] Thông báo hủy đơn hàng ${input.orderCode}`;
  const introText = `Đơn hàng ${input.orderCode} của bạn đã được cập nhật trạng thái Hủy trên hệ thống ${brand}.${input.cancelReason ? `\nLý do: ${input.cancelReason}` : ''}`;
  const html = buildSoiStoreEmailHtml({
    shopInfo: input.shopInfo,
    badgeText: 'Thông báo hủy đơn',
    headline: `Đơn hàng ${input.orderCode} đã được hủy`,
    recipientName: input.customerName,
    introText,
    orderCode: input.orderCode,
    items: input.items,
    total: input.total,
    extraNote: 'Nếu bạn đã thanh toán trước hoặc muốn đặt lại sản phẩm/size khác, hãy nhắn trực tiếp Zalo CSKH để được hỗ trợ ngay lập tức.',
    ctaLabel: 'Quay lại cửa hàng SỢI STORE',
    ctaUrl: storeUrl,
    secondaryCtaLabel: 'Liên hệ Zalo CSKH',
    secondaryCtaUrl: zaloUrl,
    appUrl: storeUrl,
  });
  return { subject, text: `${subject}\n\n${introText}`, html };
}

export async function sendOrderLifecycleEmail(input: OrderEmailDispatchInput): Promise<{
  sent: boolean;
  skippedDuplicate: boolean;
  log: OrderEmailLog;
  emailLogs: OrderEmailLog[];
  error?: string;
}> {
  const to = (input.customerEmail || input.to || '').trim();
  const orderId = input.orderId || input.orderCode;
  const existingLogs = await getOrderEmailLogs(orderId);

  if (!input.force && existingLogs.some((entry) => entry.type === input.type && entry.status === 'sent')) {
    const existingSent = existingLogs.find((entry) => entry.type === input.type && entry.status === 'sent')!;
    return {
      sent: false,
      skippedDuplicate: true,
      log: existingSent,
      emailLogs: existingLogs,
    };
  }

  const nowIso = new Date().toISOString();
  if (!isValidCustomerEmail(to)) {
    const failedLog: OrderEmailLog = {
      id: `eml-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      type: input.type,
      to: to || '(chưa có email)',
      sentAt: nowIso,
      status: 'failed',
      error: 'Đơn hàng chưa có địa chỉ email hợp lệ của khách.',
    };
    const emailLogs = await appendOrderEmailLog(input.orderId, failedLog);
    return { sent: false, skippedDuplicate: false, log: failedLog, emailLogs, error: failedLog.error };
  }

  const { subject, text, html } = buildOrderLifecycleEmailContent(input);
  const result = await sendTransactionalEmail({
    to,
    subject,
    text,
    html,
    brandName: input.shopInfo.brandName || 'SỢI STORE',
    department: 'orders',
  });

  const logEntry: OrderEmailLog = {
    id: `eml-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    type: input.type,
    to,
    sentAt: nowIso,
    status: result.ok ? 'sent' : 'failed',
    ...(result.messageId ? { resendId: result.messageId } : {}),
    ...(result.error ? { error: result.error } : {}),
    provider: result.provider,
  };

  const emailLogs = await appendOrderEmailLog(input.orderId, logEntry);

  const notifLog: CustomerNotificationLog = {
    id: logEntry.id!,
    event: input.type === 'order_completed' ? 'order_completed' : (input.type as CustomerNotificationEvent),
    channel: 'email',
    recipientPhone: '',
    recipientEmail: to,
    recipientName: input.customerName || 'Quý khách',
    orderCode: input.orderCode,
    waybillCode: input.waybillCode,
    subject,
    message: text.slice(0, 320),
    deliveryMode: result.ok ? 'live' : 'recorded',
    status: result.ok ? 'sent' : 'failed',
    fromEmail: result.fromEmail,
    ...(result.error ? { errorMessage: result.error } : {}),
    createdAt: nowIso,
  };
  customerNotificationLogsStore.unshift(notifLog);
  saveCustomerNotifications();

  return {
    sent: result.ok,
    skippedDuplicate: false,
    log: logEntry,
    emailLogs,
    ...(result.error ? { error: result.error } : {}),
  };
}

export interface RestockNotifyTargetInput {
  alertId?: unknown;
  productId?: unknown;
  size?: unknown;
  color?: unknown;
  variants?: unknown;
  allWaiting?: unknown;
}

export function selectMatchingRestockAlertIds(
  alerts: ReadonlyArray<{
    id: string;
    productId: string;
    color: string;
    size: string;
    status: string;
  }>,
  input: RestockNotifyTargetInput,
): Set<string> {
  const targetIds = new Set<string>();
  const norm = (val: unknown): string => (typeof val === 'string' ? val.trim().toLowerCase() : '');

  if (typeof input.alertId === 'string' && input.alertId.trim()) {
    const id = input.alertId.trim();
    if (alerts.some((a) => a.id === id)) {
      targetIds.add(id);
    }
    return targetIds;
  }

  if (input.allWaiting === true) {
    for (const a of alerts) {
      if (a.status === 'waiting') targetIds.add(a.id);
    }
    return targetIds;
  }

  if (typeof input.productId === 'string' && input.productId.trim()) {
    const pid = input.productId.trim();
    const rawVariants = Array.isArray(input.variants) ? input.variants : [];
    const normalizedVariants = rawVariants
      .filter((v): v is { color?: unknown; size?: unknown } => Boolean(v && typeof v === 'object'))
      .map((v) => ({ color: norm(v.color), size: norm(v.size) }))
      .filter((v) => Boolean(v.color || v.size));

    if (normalizedVariants.length > 0) {
      for (const a of alerts) {
        if (a.status !== 'waiting' || a.productId !== pid) continue;
        const alertColor = norm(a.color);
        const alertSize = norm(a.size);
        const matches = normalizedVariants.some(
          (v) => (!v.color || v.color === alertColor) && (!v.size || v.size === alertSize),
        );
        if (matches) targetIds.add(a.id);
      }
      return targetIds;
    }

    const sz = norm(input.size);
    const clr = norm(input.color);
    for (const a of alerts) {
      if (
        a.status === 'waiting' &&
        a.productId === pid &&
        (!sz || norm(a.size) === sz) &&
        (!clr || norm(a.color) === clr)
      ) {
        targetIds.add(a.id);
      }
    }
  }

  return targetIds;
}

export async function sendRestockAlertEmail(input: RestockEmailInput): Promise<{
  sent: boolean;
  provider: string;
  resendId?: string;
  error?: string;
}> {
  const to = (input.customerEmail || input.to || '').trim();
  const brand = input.shopInfo.brandName || 'SỢI STORE';
  const storeUrl = resolvePublicStoreUrl();
  const productUrl = `${storeUrl}/?product=${encodeURIComponent(input.productId)}`;

  if (!isValidCustomerEmail(to)) {
    return { sent: false, provider: 'none', error: 'Khách hàng không để lại email hợp lệ.' };
  }

  const subject = `[${brand}] ${input.productName} (Size ${input.size}) đã về hàng trở lại!`;
  const introText = `Tin vui dành cho bạn! Mẫu áo ${input.productName} màu ${input.color} – Size ${input.size} mà bạn đăng ký nhận thông báo đã chính thức về kho tại ${brand}. Số lượng đợt này có hạn, đặt ngay để giữ size nhé!`;

  const html = buildSoiStoreEmailHtml({
    shopInfo: input.shopInfo,
    badgeText: 'Báo có hàng · Restock',
    headline: `${input.productName} — Size ${input.size} đã về hàng!`,
    recipientName: input.customerPhone ? `Khách hàng (${input.customerPhone})` : 'Bạn',
    introText,
    restockCard: {
      productName: input.productName,
      color: input.color,
      size: input.size,
      price: input.price,
      imageUrl: input.imageUrl,
    },
    ctaLabel: 'Mua ngay trước khi hết size',
    ctaUrl: productUrl,
    appUrl: storeUrl,
  });

  const result = await sendTransactionalEmail({
    to,
    subject,
    text: `${subject}\n\n${introText}\nMua ngay: ${productUrl}`,
    html,
    brandName: brand,
    department: 'orders',
  });

  const notifLog: CustomerNotificationLog = {
    id: `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    event: 'back_in_stock',
    channel: 'email',
    recipientPhone: input.customerPhone || '',
    recipientEmail: to,
    recipientName: 'Khách đăng ký báo có hàng',
    productName: `${input.productName} (${input.color} · ${input.size})`,
    subject,
    message: introText,
    deliveryMode: result.ok ? 'live' : 'recorded',
    status: result.ok ? 'sent' : 'failed',
    fromEmail: result.fromEmail,
    ...(result.error ? { errorMessage: result.error } : {}),
    createdAt: new Date().toISOString(),
  };
  customerNotificationLogsStore.unshift(notifLog);
  saveCustomerNotifications();

  return {
    sent: result.ok,
    provider: result.provider,
    resendId: result.messageId,
    error: result.error,
  };
}

export async function dispatchCustomerNotification(params: {
  shopInfo: ShopInfo;
  event: CustomerNotificationEvent;
  recipientPhone: string;
  recipientEmail: string;
  recipientName: string;
  orderCode?: string;
  waybillCode?: string;
  shippingCarrier?: string;
  shippingAddress?: string;
  paymentMethodLabel?: string;
  total?: number;
  items?: EmailItemSummary[];
  productName?: string;
  subject: string;
  message: string;
}): Promise<CustomerNotificationLog> {
  const preferredChannel: NotificationChannel =
    params.shopInfo.notifyViaEmail && params.shopInfo.notifyViaZaloZns
      ? 'both'
      : params.shopInfo.notifyViaZaloZns
        ? 'zalo_zns'
        : 'email';

  const hasValidEmail = isValidCustomerEmail(params.recipientEmail);
  const emailCfg = getServerEmailConfig();
  const zaloToken = env.zaloZnsAccessToken;
  const webhookUrl = env.customerNotifyWebhookUrl;

  let deliveryMode: 'live' | 'recorded' = 'recorded';
  let status: 'sent' | 'recorded' | 'failed' = 'recorded';
  let deliveredFromEmail = '';
  const failureReasons: string[] = [];

  if (params.shopInfo.notifyViaEmail && hasValidEmail && emailCfg.emailConfigured) {
    const storeUrl = resolvePublicStoreUrl();
    const trackingUrl = params.waybillCode
      ? buildCarrierTrackingUrl(params.shippingCarrier, params.waybillCode)
      : params.orderCode
        ? `${storeUrl}/?track=${encodeURIComponent(params.orderCode)}`
        : storeUrl;

    const html = buildSoiStoreEmailHtml({
      shopInfo: params.shopInfo,
      badgeText: params.event === 'shipping_waybill' ? 'Đang giao hàng' : 'Thông báo đơn hàng',
      headline: params.subject,
      recipientName: params.recipientName || 'Quý khách',
      introText: params.message,
      orderCode: params.orderCode,
      paymentStatusLabel: params.paymentMethodLabel,
      shippingAddress: params.shippingAddress,
      items: params.items,
      total: params.total,
      shippingCarrier: params.shippingCarrier,
      waybillCode: params.waybillCode,
      trackingUrl,
      includeUnboxingReminder: params.event === 'shipping_waybill',
      includeCareGuide: params.event === 'order_delivered' || params.event === 'order_completed',
      ctaLabel: params.waybillCode ? 'Tra cứu hành trình đơn' : 'Theo dõi đơn hàng',
      ctaUrl: trackingUrl,
      appUrl: storeUrl,
    });

    const emailRes = await sendTransactionalEmail({
      to: params.recipientEmail.trim(),
      subject: params.subject,
      text: params.message,
      html,
      brandName: params.shopInfo.brandName || 'SỢI STORE',
      department: 'orders',
    });

    if (emailRes.ok) {
      deliveryMode = 'live';
      status = 'sent';
      deliveredFromEmail = emailRes.fromEmail || '';
    } else {
      status = 'failed';
      deliveredFromEmail = emailRes.fromEmail || '';
      if (emailRes.error) failureReasons.push(emailRes.error);
    }
  }

  if (webhookUrl && isSafeExternalAlertWebhook(webhookUrl)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brand: params.shopInfo.brandName,
          event: params.event,
          channel: preferredChannel,
          recipientPhone: params.recipientPhone,
          recipientEmail: params.recipientEmail,
          recipientName: params.recipientName,
          orderCode: params.orderCode,
          waybillCode: params.waybillCode,
          productName: params.productName,
          subject: params.subject,
          message: params.message,
          zaloZnsConfigured: Boolean(zaloToken),
          timestamp: new Date().toISOString(),
        }),
        signal: controller.signal,
      });
      if (resp.ok) {
        deliveryMode = 'live';
        status = 'sent';
      }
    } catch {
      if (status !== 'sent') status = 'failed';
    } finally {
      clearTimeout(timer);
    }
  }

  const log: CustomerNotificationLog = {
    id: `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    event: params.event,
    channel: preferredChannel,
    recipientPhone: params.recipientPhone,
    recipientEmail: params.recipientEmail,
    recipientName: params.recipientName,
    ...(params.orderCode ? { orderCode: params.orderCode } : {}),
    ...(params.waybillCode ? { waybillCode: params.waybillCode } : {}),
    ...(params.productName ? { productName: params.productName } : {}),
    subject: params.subject,
    message: params.message,
    deliveryMode,
    status,
    ...(deliveredFromEmail ? { fromEmail: deliveredFromEmail } : {}),
    ...(failureReasons.length > 0 ? { errorMessage: failureReasons.join(' | ').slice(0, 260) } : {}),
    createdAt: new Date().toISOString(),
  };

  customerNotificationLogsStore.unshift(log);
  saveCustomerNotifications();
  return log;
}

function fmtPayslipVnd(amount: number): string {
  return `${Math.round(amount || 0).toLocaleString('vi-VN')}đ`;
}

function fmtPayslipHours(hours: number): string {
  const rounded = Math.round((Number(hours) || 0) * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`.replace(/\.0+$/, '');
}

export function buildPayslipEmailHtml(
  payslip: PayslipRecord,
  shopInfo?: Partial<ShopInfo>,
  appUrl?: string,
): string {
  const brand = escapeHtmlText(shopInfo?.brandName || 'SỢI STORE');
  const storeUrl = resolvePublicStoreUrl(appUrl);
  const staffPortalUrl = `${storeUrl}/staff`;
  const hotline = escapeHtmlText(shopInfo?.hotline || '0901 234 567');
  const otRate =
    payslip.overtimeRatePerHour && payslip.overtimeRatePerHour > 0
      ? payslip.overtimeRatePerHour
      : DEFAULT_OT_HOURLY_RATE;
  const totalGross = Math.max(
    0,
    Math.round(
      payslip.grossPay ||
        (payslip.basePay || 0) +
          (payslip.overtimePay || 0) +
          (payslip.mealAllowance || 0) +
          (payslip.kpiBonus || 0) +
          (payslip.salesCommission || 0),
    ),
  );
  const totalDeductions = Math.max(
    0,
    Math.round((payslip.latePenalty || 0) + (payslip.advanceDeducted || 0)),
  );
  const netWords = escapeHtmlText(numberToVietnameseWords(payslip.netPay || 0));

  const earningRows = [
    {
      label: 'Lương giờ chuẩn',
      sub: `${payslip.workedDays} ngày công · ${fmtPayslipHours(payslip.workedHours)} giờ chuẩn`,
      amount: `+${fmtPayslipVnd(payslip.basePay)}`,
    },
    {
      label: 'Tăng ca (OT)',
      sub: `${fmtPayslipHours(payslip.overtimeHours)} giờ OT đã duyệt × ${Math.round(otRate).toLocaleString('vi-VN')}đ`,
      amount: `+${fmtPayslipVnd(payslip.overtimePay)}`,
    },
    {
      label: 'Phụ cấp ăn trưa',
      sub: `${payslip.workedDays} ngày công thực tế`,
      amount: `+${fmtPayslipVnd(payslip.mealAllowance)}`,
    },
    {
      label: 'Thưởng KPI vai trò',
      sub: `Đánh giá hiệu suất kỳ ${payslip.month}`,
      amount: `+${fmtPayslipVnd(payslip.kpiBonus)}`,
    },
    {
      label: 'Hoa hồng doanh số',
      sub: 'Doanh thu ghi nhận trong kỳ',
      amount: `+${fmtPayslipVnd(payslip.salesCommission)}`,
    },
  ];

  const deductionRows = [
    {
      label: 'Khấu trừ đi muộn',
      sub: `${payslip.lateMinutes} phút đi muộn`,
      amount: `-${fmtPayslipVnd(payslip.latePenalty)}`,
    },
    {
      label: 'Đã tạm ứng trong kỳ',
      sub: 'Các khoản tạm ứng đã chi',
      amount: `-${fmtPayslipVnd(payslip.advanceDeducted)}`,
    },
  ];

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Phiếu lương kỳ ${escapeHtmlText(payslip.month)} — ${brand}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <!-- Dark Header -->
          <tr>
            ${buildEmailBrandHeaderHtml({
              brandName: shopInfo?.brandName || 'SỢI STORE',
              storeUrl,
              subtitle: `PHIẾU LƯƠNG KỲ ${payslip.month}`,
              rightBadgeText: 'BẢO MẬT',
            })}
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:24px 26px;">
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
                Xin chào <strong style="color:#0f172a;">${escapeHtmlText(payslip.employeeName)}</strong>, bộ phận Nhân sự ${brand} gửi bạn bảng kê chi tiết thu nhập kỳ <strong style="color:#0f172a;">${escapeHtmlText(payslip.month)}</strong>.
              </p>

              <!-- Staff Info Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:20px;">
                <tr>
                  <td width="50%" valign="top" style="padding:12px 14px;border-bottom:1px solid #e2e8f0;border-right:1px solid #e2e8f0;">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;margin-bottom:3px;">Họ tên</div>
                    <div style="font-size:13.5px;font-weight:700;color:#0f172a;">${escapeHtmlText(payslip.employeeName)}</div>
                  </td>
                  <td width="50%" valign="top" style="padding:12px 14px;border-bottom:1px solid #e2e8f0;">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;margin-bottom:3px;">Chức vụ &amp; Bậc lương</div>
                    <div style="font-size:13.5px;font-weight:700;color:#0f172a;">${escapeHtmlText(payslip.positionLabel)} · Bậc ${payslip.gradeLevel}</div>
                  </td>
                </tr>
                <tr>
                  <td width="50%" valign="top" style="padding:12px 14px;border-right:1px solid #e2e8f0;">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;margin-bottom:3px;">Kỳ lương</div>
                    <div style="font-size:13.5px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${escapeHtmlText(payslip.month)}</div>
                  </td>
                  <td width="50%" valign="top" style="padding:12px 14px;">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748b;margin-bottom:3px;">Ngày công / Giờ chuẩn</div>
                    <div style="font-size:13.5px;font-weight:700;color:#0f172a;font-variant-numeric:tabular-nums;">${payslip.workedDays} ngày / ${fmtPayslipHours(payslip.workedHours)}h</div>
                  </td>
                </tr>
              </table>

              <!-- Earnings & Deductions Table -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;margin-bottom:18px;">
                <tr>
                  <td colspan="2" style="background:#ecfdf5;padding:9px 14px;font-size:11.5px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;color:#047857;border-bottom:1px solid #d1fae5;">
                    I. Khoản thu nhập (+)
                  </td>
                </tr>
                ${earningRows
                  .map(
                    (row) => `
                <tr>
                  <td align="left" valign="top" style="padding:10px 14px;border-bottom:1px solid #f1f5f9;">
                    <div style="font-size:13px;font-weight:600;color:#0f172a;">${escapeHtmlText(row.label)}</div>
                    <div style="font-size:11.5px;color:#64748b;margin-top:2px;">${escapeHtmlText(row.sub)}</div>
                  </td>
                  <td align="right" valign="middle" style="padding:10px 14px;border-bottom:1px solid #f1f5f9;font-size:13.5px;font-weight:700;color:#047857;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">
                    ${escapeHtmlText(row.amount)}
                  </td>
                </tr>`,
                  )
                  .join('')}
                <tr style="background:#f8fafc;">
                  <td align="left" style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:12.5px;font-weight:700;color:#0f172a;">Tổng thu nhập</td>
                  <td align="right" style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-size:13.5px;font-weight:800;color:#047857;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">${escapeHtmlText(fmtPayslipVnd(totalGross))}</td>
                </tr>

                <tr>
                  <td colspan="2" style="background:#fef2f2;padding:9px 14px;font-size:11.5px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;color:#dc2626;border-bottom:1px solid #fecaca;">
                    II. Khoản khấu trừ (-)
                  </td>
                </tr>
                ${deductionRows
                  .map(
                    (row) => `
                <tr>
                  <td align="left" valign="top" style="padding:10px 14px;border-bottom:1px solid #f1f5f9;">
                    <div style="font-size:13px;font-weight:600;color:#0f172a;">${escapeHtmlText(row.label)}</div>
                    <div style="font-size:11.5px;color:#64748b;margin-top:2px;">${escapeHtmlText(row.sub)}</div>
                  </td>
                  <td align="right" valign="middle" style="padding:10px 14px;border-bottom:1px solid #f1f5f9;font-size:13.5px;font-weight:700;color:#dc2626;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">
                    ${escapeHtmlText(row.amount)}
                  </td>
                </tr>`,
                  )
                  .join('')}
                <tr style="background:#f8fafc;">
                  <td align="left" style="padding:10px 14px;font-size:12.5px;font-weight:700;color:#0f172a;">Tổng khấu trừ</td>
                  <td align="right" style="padding:10px 14px;font-size:13.5px;font-weight:800;color:#dc2626;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">-${escapeHtmlText(fmtPayslipVnd(totalDeductions))}</td>
                </tr>
              </table>

              <!-- Highlighted NET PAY Block -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate;border-spacing:0;background:#0f172a;color:#ffffff;border-radius:12px;margin-bottom:22px;">
                <tr>
                  <td width="55%" align="left" valign="middle" style="padding:16px 14px 12px 18px;text-align:left;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#94a3b8;">THỰC LĨNH (NET PAY)</div>
                    <div style="font-size:12px;color:#cbd5e1;margin-top:3px;">Chuyển khoản kỳ ${escapeHtmlText(payslip.month)}</div>
                  </td>
                  <td width="45%" align="right" valign="middle" style="padding:16px 18px 12px 14px;text-align:right;white-space:nowrap;">
                    <span style="font-size:22px;font-weight:800;color:#ffffff;letter-spacing:0.3px;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">${escapeHtmlText(fmtPayslipVnd(payslip.netPay))}</span>
                  </td>
                </tr>
                <tr>
                  <td colspan="2" style="padding:0 18px 14px 18px;font-size:11.5px;color:#cbd5e1;border-top:1px solid rgba(255,255,255,0.12);padding-top:9px;">
                    Bằng chữ: <strong style="color:#ffffff;">${netWords}</strong>
                  </td>
                </tr>
              </table>

              <!-- CTA Button -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding:4px 0 8px;">
                    <a href="${escapeHtmlText(staffPortalUrl)}" style="display:inline-block;padding:14px 28px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:0.2px;">Xem bản PDF &amp; Xác nhận phiếu lương</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;">
              <div style="font-weight:700;color:#0f172a;margin-bottom:3px;">${brand} — Bộ phận Nhân sự</div>
              <div>Cổng nhân viên: <a href="${escapeHtmlText(staffPortalUrl)}" style="color:#0f172a;font-weight:600;">${escapeHtmlText(staffPortalUrl)}</a> &nbsp;·&nbsp; Website: <a href="${escapeHtmlText(storeUrl)}" style="color:#0f172a;font-weight:600;">${escapeHtmlText(storeUrl)}</a></div>
              <div>Hotline hỗ trợ: <strong style="color:#0f172a;">${hotline}</strong></div>
              <div style="margin-top:6px;font-size:11px;color:#94a3b8;">Thông tin phiếu lương mang tính bảo mật nội bộ. Nếu có sai sót số liệu, vui lòng phản hồi với Quản lý trong vòng 48 giờ.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildPayslipEmailText(
  payslip: PayslipRecord,
  shopInfo?: Partial<ShopInfo>,
  appUrl?: string,
): string {
  const brand = shopInfo?.brandName || 'SỢI STORE';
  const storeUrl = resolvePublicStoreUrl(appUrl);
  const otRate =
    payslip.overtimeRatePerHour && payslip.overtimeRatePerHour > 0
      ? payslip.overtimeRatePerHour
      : DEFAULT_OT_HOURLY_RATE;
  return [
    `${brand} — PHIẾU LƯƠNG KỲ ${payslip.month} (BẢO MẬT)`,
    `Họ tên: ${payslip.employeeName} (${payslip.positionLabel} · Bậc ${payslip.gradeLevel})`,
    `Ngày công / Giờ chuẩn: ${payslip.workedDays} ngày / ${fmtPayslipHours(payslip.workedHours)}h`,
    '',
    'I. Khoản thu nhập (+):',
    `• Lương giờ chuẩn: +${fmtPayslipVnd(payslip.basePay)}`,
    `• Tăng ca (${fmtPayslipHours(payslip.overtimeHours)} giờ OT đã duyệt × ${Math.round(otRate).toLocaleString('vi-VN')}đ): +${fmtPayslipVnd(payslip.overtimePay)}`,
    `• Phụ cấp ăn trưa: +${fmtPayslipVnd(payslip.mealAllowance)}`,
    `• Thưởng KPI vai trò: +${fmtPayslipVnd(payslip.kpiBonus)}`,
    `• Hoa hồng doanh số: +${fmtPayslipVnd(payslip.salesCommission)}`,
    '',
    'II. Khoản khấu trừ (-):',
    `• Khấu trừ đi muộn (${payslip.lateMinutes} phút): -${fmtPayslipVnd(payslip.latePenalty)}`,
    `• Đã tạm ứng trong kỳ: -${fmtPayslipVnd(payslip.advanceDeducted)}`,
    '',
    `THỰC LĨNH (NET PAY): ${fmtPayslipVnd(payslip.netPay)}`,
    `Bằng chữ: ${numberToVietnameseWords(payslip.netPay || 0)}`,
    '',
    `Xem bản PDF & Xác nhận phiếu lương tại: ${storeUrl}/staff`,
  ].join('\n');
}

export async function sendPayslipEmail(
  payslip: PayslipRecord,
  shopInfo?: Partial<ShopInfo>,
): Promise<EmailSendResult> {
  const to = (payslip.employeeEmail || '').trim();
  if (!isValidCustomerEmail(to)) {
    return {
      ok: false,
      provider: 'none',
      providerLabel: 'Chưa cấu hình',
      fromEmail: '',
      fromFallbackReason: '',
      error: 'Email nhân viên không hợp lệ.',
    };
  }
  const brand = (shopInfo?.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const subject = `[${brand}] Phiếu lương bảo mật kỳ ${payslip.month} — ${payslip.employeeName}`;
  const html = buildPayslipEmailHtml(payslip, shopInfo);
  const text = buildPayslipEmailText(payslip, shopInfo);

  return sendTransactionalEmail({
    to,
    subject,
    text,
    html,
    brandName: brand,
    department: 'hr',
  });
}

export async function sendKolPayoutEmail(params: {
  to?: string;
  kolName: string;
  affiliateCode: string;
  amount: number;
  bankInfo: string;
  decision: 'paid' | 'rejected';
  note?: string;
  shopInfo: ShopInfo;
}): Promise<EmailSendResult> {
  const to = (params.to || '').trim();
  if (!isValidCustomerEmail(to)) {
    return {
      ok: false,
      provider: 'none',
      providerLabel: 'Chưa cấu hình',
      fromEmail: '',
      fromFallbackReason: '',
      error: 'KOL/CTV chưa có địa chỉ email hợp lệ.',
    };
  }
  const brand = (params.shopInfo.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const storeUrl = resolvePublicStoreUrl();
  const kolUrl = `${storeUrl}/kol`;
  const amtText = `${Math.round(params.amount || 0).toLocaleString('vi-VN')}₫`;
  const isPaid = params.decision === 'paid';

  const subject = isPaid
    ? `[${brand}] Đã chuyển khoản hoa hồng ${amtText} cho ${params.kolName}`
    : `[${brand}] Cập nhật yêu cầu rút hoa hồng (${amtText})`;

  const introText = isPaid
    ? `Chúc mừng ${params.kolName}! Yêu cầu rút hoa hồng mã đối tác ${params.affiliateCode} với số tiền ${amtText} đã được ${brand} xác nhận chuyển khoản thành công tới tài khoản: ${params.bankInfo}.`
    : `Yêu cầu rút hoa hồng mã đối tác ${params.affiliateCode} với số tiền ${amtText} hiện chưa được phê duyệt. Vui lòng kiểm tra lại số dư khả dụng hoặc thông tin tài khoản ngân hàng trên cổng Đối tác KOL.`;

  const extraNote = [
    `Mã đối tác: ${params.affiliateCode}`,
    `Số tiền: ${amtText}`,
    `Tài khoản nhận: ${params.bankInfo}`,
    params.note ? `Ghi chú: ${params.note}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const html = buildSoiStoreEmailHtml({
    shopInfo: params.shopInfo,
    badgeText: isPaid ? 'Đã chuyển khoản hoa hồng' : 'Phản hồi rút hoa hồng',
    headerSubtitle: 'Đối tác KOL / Affiliate · soistore.id.vn',
    headline: isPaid ? `Đã chuyển khoản ${amtText} thành công` : 'Yêu cầu rút hoa hồng chưa được duyệt',
    recipientName: params.kolName,
    introText,
    extraNote,
    ctaLabel: 'Mở Cổng Đối tác KOL / CTV',
    ctaUrl: kolUrl,
    appUrl: storeUrl,
  });

  return sendTransactionalEmail({
    to,
    subject,
    text: `${subject}\n\n${introText}\n\n${extraNote}\nCổng KOL: ${kolUrl}`,
    html,
    brandName: brand,
    department: 'kol',
  });
}

export type HrRequestKind = 'ot' | 'leave_swap' | 'advance' | 'role_kpi' | 'shift_kpi';

export interface HrDecisionEmailInput {
  to?: string;
  employeeName: string;
  requestKind: HrRequestKind;
  decision: 'approved' | 'rejected';
  detailLines: string[];
  approverName: string;
  decidedAtVn: string;
  note?: string;
  shopInfo: ShopInfo;
}

const HR_REQUEST_KIND_LABELS: Record<HrRequestKind, string> = {
  ot: 'Tăng ca (OT · 50.000₫/giờ)',
  leave_swap: 'Nghỉ phép / Đổi ca',
  advance: 'Tạm ứng lương',
  role_kpi: 'Đánh giá KPI vai trò',
  shift_kpi: 'Duyệt KPI ca trực',
};

export function buildHrDecisionEmailHtml(input: HrDecisionEmailInput, appUrl?: string): {
  subject: string;
  html: string;
  text: string;
} {
  const brand = (input.shopInfo.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const storeUrl = resolvePublicStoreUrl(appUrl);
  const staffUrl = `${storeUrl}/staff`;
  const kindLabel = HR_REQUEST_KIND_LABELS[input.requestKind] || 'Yêu cầu nhân sự';
  const isApproved = input.decision === 'approved';
  const resultLabel = isApproved ? 'ĐÃ DUYỆT' : 'TỪ CHỐI';

  const subject = `[${brand} · Nhân sự] ${resultLabel}: ${kindLabel} — ${input.employeeName}`;
  const introText = isApproved
    ? `Yêu cầu "${kindLabel}" của bạn đã được phê duyệt. Chi tiết kết quả xử lý như sau:`
    : `Yêu cầu "${kindLabel}" của bạn chưa được phê duyệt. Chi tiết phản hồi từ quản lý như sau:`;

  const extraLines = [
    `Loại yêu cầu: ${kindLabel}`,
    `Kết quả: ${resultLabel}`,
    ...input.detailLines.filter((l) => Boolean(l && l.trim())),
    `Người phê duyệt: ${input.approverName}`,
    `Thời gian phê duyệt: ${input.decidedAtVn}`,
    input.note && input.note.trim() ? `Ghi chú: ${input.note.trim()}` : '',
  ].filter(Boolean);
  const extraNote = extraLines.join('\n');

  const html = buildSoiStoreEmailHtml({
    shopInfo: input.shopInfo,
    badgeText: isApproved ? `Nhân sự · Đã duyệt` : `Nhân sự · Từ chối`,
    headerSubtitle: 'Bộ phận Nhân sự & Vận hành · soistore.id.vn',
    headline: `${resultLabel}: ${kindLabel}`,
    recipientName: input.employeeName,
    introText,
    extraNote,
    ctaLabel: 'Xem chi tiết trên Cổng Nhân viên',
    ctaUrl: staffUrl,
    appUrl: storeUrl,
  });

  const text = `${subject}\n\nXin chào ${input.employeeName},\n${introText}\n\n${extraNote}\n\nCổng Nhân viên: ${staffUrl}`;
  return { subject, html, text };
}

export async function sendHrDecisionEmail(input: HrDecisionEmailInput): Promise<EmailSendResult> {
  const to = (input.to || '').trim();
  if (!isValidCustomerEmail(to)) {
    return {
      ok: false,
      provider: 'none',
      providerLabel: 'Chưa cấu hình',
      fromEmail: '',
      fromFallbackReason: '',
      error: 'Nhân viên chưa có địa chỉ email hợp lệ.',
    };
  }
  const brand = (input.shopInfo.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const { subject, html, text } = buildHrDecisionEmailHtml(input);
  return sendTransactionalEmail({
    to,
    subject,
    text,
    html,
    brandName: brand,
    department: 'hr',
  });
}

export async function sendCustomerBirthdayEmail(params: {
  to: string;
  customerName: string;
  voucherCode: string;
  discountPercent?: number;
  expiresAtLabel: string;
  shopInfo: ShopInfo;
}): Promise<EmailSendResult> {
  const to = (params.to || '').trim();
  if (!isValidCustomerEmail(to)) {
    return {
      ok: false,
      provider: 'none',
      providerLabel: 'Chưa cấu hình',
      fromEmail: '',
      fromFallbackReason: '',
      error: 'Email khách hàng không hợp lệ.',
    };
  }
  const brand = (params.shopInfo.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const storeUrl = resolvePublicStoreUrl();
  const discountPct = params.discountPercent || 15;
  const subject = `[${brand}] Chúc mừng sinh nhật ${params.customerName} — Tặng riêng ưu đãi giảm ${discountPct}%`;
  const introText = `${brand} gửi lời chúc mừng sinh nhật thật rực rỡ đến ${params.customerName}! Như một món quà nhỏ tri ân bạn đã đồng hành cùng chúng mình, ${brand} gửi tặng riêng mã ưu đãi giảm ${discountPct}% cho đơn hàng tiếp theo.`;
  const extraNote = [
    `Mã ưu đãi sinh nhật: ${params.voucherCode}`,
    `Mức giảm: Giảm ${discountPct}% (tối đa 300.000₫ · dùng 1 lần duy nhất)`,
    `Hạn sử dụng: Đến hết ngày ${params.expiresAtLabel}`,
    `Cách dùng: Nhập mã ${params.voucherCode} tại bước Thanh toán trên soistore.id.vn.`,
  ].join('\n');

  const html = buildSoiStoreEmailHtml({
    shopInfo: params.shopInfo,
    badgeText: `Quà sinh nhật · Giảm ${discountPct}%`,
    headerSubtitle: 'Chúc mừng sinh nhật · soistore.id.vn',
    headline: `Chúc mừng sinh nhật ${params.customerName}!`,
    recipientName: params.customerName,
    introText,
    extraNote,
    ctaLabel: 'Dùng ưu đãi sinh nhật ngay',
    ctaUrl: storeUrl,
    appUrl: storeUrl,
  });

  return sendTransactionalEmail({
    to,
    subject,
    text: `${subject}\n\n${introText}\n\n${extraNote}\nMua sắm ngay tại: ${storeUrl}`,
    html,
    brandName: brand,
    department: 'orders',
  });
}

export interface GiftCardEmailInput {
  code: string;
  initialAmount: number;
  balance?: number;
  recipientName?: string;
  recipientEmail: string;
  senderName?: string;
  message?: string;
  expiresAt?: string;
  shopInfo?: Partial<ShopInfo>;
  appUrl?: string;
}

function formatGiftCardVnd(amount: number): string {
  return `${Math.round(Number(amount || 0)).toLocaleString('vi-VN')}₫`;
}

function formatGiftCardExpiry(expiresAt?: string): string {
  if (!expiresAt || !expiresAt.trim()) return 'Không giới hạn thời gian';
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(expiresAt.trim());
  if (isoDateMatch && /T23:59:59/.test(expiresAt)) {
    return `${isoDateMatch[3]}/${isoDateMatch[2]}/${isoDateMatch[1]}`;
  }
  const parsed = new Date(expiresAt);
  if (Number.isNaN(parsed.getTime())) return 'Không giới hạn thời gian';
  return parsed.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

export function buildGiftCardEmailContent(input: GiftCardEmailInput): {
  subject: string;
  html: string;
  text: string;
  storeUrl: string;
} {
  const rawBrand = (input.shopInfo?.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const brand = escapeHtmlText(rawBrand);
  const storeUrl = resolvePublicStoreUrl(input.appUrl);
  const storeHost = (() => {
    try {
      return new URL(storeUrl).hostname;
    } catch {
      return 'soistore.id.vn';
    }
  })();

  const rawCode = String(input.code || '').trim().toUpperCase();
  const safeCode = escapeHtmlText(rawCode);
  const rawRecipient = (input.recipientName || '').trim() || 'Quý khách';
  const safeRecipient = escapeHtmlText(rawRecipient);
  const rawSender = (input.senderName || '').trim() || rawBrand;
  const safeSender = escapeHtmlText(rawSender);
  const rawMessage = (input.message || '').trim();
  const safeMessage = escapeHtmlText(rawMessage);
  const initialAmount = Math.max(0, Math.round(Number(input.initialAmount || 0)));
  const balance =
    typeof input.balance === 'number' && Number.isFinite(input.balance)
      ? Math.max(0, Math.round(input.balance))
      : initialAmount;
  const amountLabel = formatGiftCardVnd(initialAmount);
  const balanceLabel = formatGiftCardVnd(balance);
  const showRemainingBalance = balance !== initialAmount;
  const expiryLabel = formatGiftCardExpiry(input.expiresAt);
  const safeExpiry = escapeHtmlText(expiryLabel);
  const hotline = escapeHtmlText(input.shopInfo?.hotline || '0901 234 567');
  const zaloRaw = (input.shopInfo?.zaloPhone || input.shopInfo?.hotline || '').replace(/[^0-9]/g, '');
  const zaloUrl = zaloRaw ? `https://zalo.me/${zaloRaw}` : storeUrl;
  const safeStoreUrl = escapeHtmlText(storeUrl);

  const subject = `[${rawBrand}] Bạn nhận được Thẻ quà tặng trị giá ${amountLabel}`;

  const messageBlockHtml = rawMessage
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 18px;border-collapse:separate;border-spacing:0;">
        <tr>
          <td style="padding:14px 16px;background:#fafaf8;border-left:3px solid #0f172a;border-radius:0 10px 10px 0;">
            <div style="font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#64748b;margin-bottom:5px;">Lời chúc từ ${safeSender}</div>
            <div style="font-size:14px;line-height:1.65;color:#1e293b;font-style:italic;white-space:pre-line;">&ldquo;${safeMessage}&rdquo;</div>
          </td>
        </tr>
      </table>`
    : '';

  const balanceRowHtml = showRemainingBalance
    ? `<tr>
        <td style="padding:8px 0;font-size:13px;color:#64748b;border-top:1px solid #f1f5f9;">Số dư hiện còn</td>
        <td align="right" style="padding:8px 0;font-size:14px;font-weight:800;color:#047857;border-top:1px solid #f1f5f9;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">${escapeHtmlText(balanceLabel)}</td>
      </tr>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtmlText(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141413;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f4f1;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e6e6e2;">
          <tr>
            ${buildEmailBrandHeaderHtml({
              brandName: rawBrand,
              storeUrl,
              badgeText: 'Thẻ quà tặng',
              subtitle: `E-Gift Card · ${storeHost}`,
            })}
          </tr>
          <tr>
            <td style="padding:26px 26px 24px;">
              <h1 style="margin:0 0 10px;font-size:20px;line-height:1.35;color:#0f172a;">Quà tặng đặc biệt dành riêng cho bạn</h1>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#334155;">
                Xin chào <strong>${safeRecipient}</strong>,<br />
                Bạn vừa nhận được một <strong>Thẻ quà tặng điện tử</strong> từ <strong>${safeSender}</strong>${rawSender.toLowerCase() === rawBrand.toLowerCase() ? '' : ` tại <strong>${brand}</strong>`}. Hãy dùng mã thẻ bên dưới để mua sắm trực tiếp trên website hoặc tại cửa hàng.
              </p>

              ${messageBlockHtml}

              <!-- E-Gift Card Highlight Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 18px;border-collapse:separate;border-spacing:0;background:#0f172a;border-radius:14px;border:1px solid #1e293b;">
                <tr>
                  <td style="padding:20px 22px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td align="left" valign="middle">
                          <div style="font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#94a3b8;">THẺ QUÀ TẶNG ĐIỆN TỬ</div>
                          <div style="font-size:13px;font-weight:600;color:#e2e8f0;margin-top:2px;">${brand}</div>
                        </td>
                        <td align="right" valign="middle">
                          <div style="font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#fbbf24;">MỆNH GIÁ</div>
                          <div style="font-size:22px;font-weight:800;color:#ffffff;margin-top:2px;white-space:nowrap;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">${escapeHtmlText(amountLabel)}</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 22px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff;border-radius:10px;border:2px dashed #94a3b8;">
                      <tr>
                        <td align="center" style="padding:14px 16px;">
                          <div style="font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#64748b;margin-bottom:5px;">MÃ THẺ QUÀ TẶNG</div>
                          <div style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:22px;font-weight:800;letter-spacing:2.2px;color:#0f172a;word-break:break-all;">${safeCode}</div>
                          <div style="font-size:11px;color:#64748b;margin-top:5px;">Chạm giữ mã để sao chép nhanh</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Card Details -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
                <tr>
                  <td style="padding:12px 16px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding:6px 0;font-size:13px;color:#64748b;">Người gửi</td>
                        <td align="right" style="padding:6px 0;font-size:13px;font-weight:700;color:#0f172a;">${safeSender}</td>
                      </tr>
                      <tr>
                        <td style="padding:8px 0;font-size:13px;color:#64748b;border-top:1px solid #f1f5f9;">Mệnh giá thẻ</td>
                        <td align="right" style="padding:8px 0;font-size:14px;font-weight:800;color:#0f172a;border-top:1px solid #f1f5f9;font-variant-numeric:tabular-nums;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;">${escapeHtmlText(amountLabel)}</td>
                      </tr>
                      ${balanceRowHtml}
                      <tr>
                        <td style="padding:8px 0;font-size:13px;color:#64748b;border-top:1px solid #f1f5f9;">Hạn sử dụng</td>
                        <td align="right" style="padding:8px 0;font-size:13px;font-weight:700;color:#0f172a;border-top:1px solid #f1f5f9;">${safeExpiry}</td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Redemption Guide -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 22px;background:#fafaf8;border:1px solid #e5e5e3;border-radius:10px;">
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="font-size:11.5px;font-weight:800;letter-spacing:0.8px;text-transform:uppercase;color:#0f172a;margin-bottom:8px;">Hướng dẫn dùng khi thanh toán</div>
                    <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.7;color:#334155;">
                      <li>Chọn sản phẩm yêu thích tại <a href="${safeStoreUrl}" style="color:#0f172a;font-weight:700;">${escapeHtmlText(storeHost)}</a> và thêm vào giỏ hàng.</li>
                      <li>Ở bước <strong>Thanh toán</strong>, nhập mã thẻ <strong>${safeCode}</strong> vào ô <strong>Thẻ quà tặng (Gift Card)</strong> rồi nhấn <strong>Áp dụng</strong>.</li>
                      <li>Số dư sẽ được trừ trực tiếp vào tổng đơn hàng (có thể dùng nhiều lần cho đến khi hết số dư hoặc hết hạn).</li>
                    </ol>
                  </td>
                </tr>
              </table>

              <!-- Primary CTA -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding:4px 0 8px;">
                    <a href="${safeStoreUrl}" style="display:inline-block;padding:14px 30px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:700;letter-spacing:0.2px;">Dùng thẻ quà tặng ngay</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.65;color:#64748b;">
              <div style="font-weight:700;color:#0f172a;margin-bottom:3px;">${brand} — Hỗ trợ khách hàng</div>
              <div>Hotline: <strong style="color:#0f172a;">${hotline}</strong> &nbsp;·&nbsp; Zalo CSKH: <a href="${escapeHtmlText(zaloUrl)}" style="color:#0f172a;font-weight:600;">Nhắn Zalo ngay</a></div>
              <div>Website: <a href="${safeStoreUrl}" style="color:#0f172a;font-weight:600;">${safeStoreUrl}</a> &nbsp;·&nbsp; Email: <a href="mailto:donhang@soistore.id.vn" style="color:#0f172a;font-weight:600;">donhang@soistore.id.vn</a></div>
              <div style="margin-top:6px;font-size:11px;color:#94a3b8;">Vui lòng bảo mật mã thẻ quà tặng của bạn. Thẻ quà tặng áp dụng trực tuyến tại ${escapeHtmlText(storeHost)} và tại quầy POS ${brand}.</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `${rawBrand} — THẺ QUÀ TẶNG ĐIỆN TỬ`,
    '',
    `Xin chào ${rawRecipient},`,
    `Bạn nhận được một Thẻ quà tặng từ ${rawSender}${rawSender.toLowerCase() === rawBrand.toLowerCase() ? '' : ` tại ${rawBrand}`}.`,
    ...(rawMessage ? ['', `Lời chúc: "${rawMessage}"`] : []),
    '',
    `Mã thẻ quà tặng: ${rawCode}`,
    `Mệnh giá: ${amountLabel}`,
    ...(showRemainingBalance ? [`Số dư hiện còn: ${balanceLabel}`] : []),
    `Hạn sử dụng: ${expiryLabel}`,
    '',
    'Hướng dẫn sử dụng:',
    `1. Chọn sản phẩm tại ${storeUrl} và thêm vào giỏ hàng.`,
    `2. Tại bước Thanh toán, nhập mã ${rawCode} vào ô Thẻ quà tặng và nhấn Áp dụng.`,
    '3. Số dư sẽ được trừ trực tiếp vào giá trị đơn hàng.',
    '',
    `Dùng thẻ quà tặng ngay: ${storeUrl}`,
  ];

  return {
    subject,
    html,
    text: textLines.join('\n'),
    storeUrl,
  };
}

export async function sendGiftCardEmail(input: GiftCardEmailInput): Promise<EmailSendResult> {
  const to = (input.recipientEmail || '').trim();
  if (!isValidCustomerEmail(to)) {
    return {
      ok: false,
      provider: 'none',
      providerLabel: 'Chưa cấu hình',
      fromEmail: '',
      fromFallbackReason: '',
      error: 'Email người nhận không hợp lệ.',
    };
  }
  const brand = (input.shopInfo?.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const { subject, html, text } = buildGiftCardEmailContent(input);
  return sendTransactionalEmail({
    to,
    subject,
    text,
    html,
    brandName: brand,
    department: 'orders',
    replyToOverride: DEFAULT_DOMAIN_FROM_EMAIL,
  });
}
