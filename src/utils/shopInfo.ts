import type { ShopInfo } from '../types';
import { DEFAULT_GA4_MEASUREMENT_ID, isValidGaMeasurementId, sanitizeGaMeasurementId } from './analytics';
import { sanitizePixelId } from './attribution';
import { FREESHIP_THRESHOLD_VND } from './commerce';
import { normalizeCarrier } from './shipping';

export const DEFAULT_SHOP_INFO: ShopInfo = {
  id: 'shop',
  brandName: 'SỢI STORE',
  tagline: 'Áo thun thời trang nam nữ unisex',
  description:
    'Áo thun nam nữ từ cotton chải kỹ 250–280GSM dày dặn, đứng dáng và bền phom sau nhiều lần giặt.',
  heroBadge: 'Bộ sưu tập mới · Cotton 280GSM',
  hotline: '0901 234 567',
  email: 'hello@soistore.vn',
  address: 'TP. Hồ Chí Minh, Việt Nam',
  workingHours: '08:30 – 21:30 (T2 – CN)',
  zaloPhone: '',
  facebookUrl: '',
  instagramUrl: '',
  tiktokUrl: '',
  bankName: 'Vietcombank (VCB)',
  bankCode: 'VCB',
  accountNumber: '1042 888 999',
  accountName: 'CONG TY TNHH SOI STORE',
  transferPrefix: 'SOI',
  enableVietQR: true,
  enableCard: true,
  enableCOD: true,
  useLiveVietQR: false,
  paymentNote: 'Vui lòng giữ đúng nội dung chuyển khoản để shop đối soát và xác nhận đơn nhanh chóng.',
  enableSecondaryBank: true,
  secondaryBankLabel: 'Chuyển khoản Ngân hàng 2 (MBBank)',
  secondaryBankName: 'MBBank (MB)',
  secondaryBankCode: 'MB',
  secondaryAccountNumber: '8888 6868 999',
  secondaryAccountName: 'CONG TY TNHH SOI STORE',
  secondaryTransferPrefix: 'SOI2',
  secondaryUseLiveVietQR: false,
  secondaryPaymentNote: 'Tài khoản ngân hàng dự phòng — vui lòng ghi đúng nội dung chuyển khoản để shop xác nhận đơn.',
  shippingFee: 30000,
  freeShipThreshold: FREESHIP_THRESHOLD_VND,
  shippingNote: 'Giao nhanh 1–3 ngày toàn quốc, kiểm tra hàng trước khi thanh toán.',
  enableCarrierShipping: true,
  defaultCarrier: 'ghn',
  enableOrderAlerts: true,
  alertOnNewOrder: true,
  alertOnPaymentConfirmed: true,
  alertOnReturnRequest: true,
  telegramChatId: '',
  facebookPixelId: '',
  tiktokPixelId: '',
  gaMeasurementId: DEFAULT_GA4_MEASUREMENT_ID,
  combo2DiscountPct: 10,
  combo3DiscountPct: 15,
  wholesale5DiscountPct: 20,
  wholesale10DiscountPct: 25,
  wholesale20DiscountPct: 30,
  enableAutoCustomerNotify: true,
  notifyViaEmail: true,
  notifyViaZaloZns: true,
  returnDays: 7,
  returnPolicy: 'Hỗ trợ đổi size miễn phí trong 7 ngày khi sản phẩm còn nguyên tem mác và chưa qua sử dụng.',
  invoiceFooter: 'Đổi size miễn phí trong 7 ngày · soistore.id.vn',
  defaultTheme: 'y2k',
  allowCustomerThemeSwitch: true,
  codDepositThreshold: 0,
  codDepositPct: 20,
  enableAutoDailyReport: true,
  lastDailyReportDate: '',
};

export const POPULAR_VN_BANKS: Array<{ code: string; name: string }> = [
  { code: 'VCB', name: 'Vietcombank (VCB)' },
  { code: 'MB', name: 'MBBank (MB)' },
  { code: 'TCB', name: 'Techcombank (TCB)' },
  { code: 'ACB', name: 'ACB' },
  { code: 'BIDV', name: 'BIDV' },
  { code: 'ICB', name: 'VietinBank (CTG)' },
  { code: 'TPB', name: 'TPBank' },
  { code: 'VPB', name: 'VPBank' },
  { code: 'VIB', name: 'VIB' },
  { code: 'STB', name: 'Sacombank' },
  { code: 'VBA', name: 'Agribank' },
  { code: 'SHB', name: 'SHB' },
  { code: 'OCB', name: 'OCB' },
  { code: 'MSB', name: 'MSB' },
];

export function isSafeHttpUrl(raw: string): boolean {
  const val = raw.trim();
  if (!val) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeBankCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
}

export function normalizeAccountNumber(raw: string): string {
  return raw.replace(/[^0-9A-Za-z]/g, '').slice(0, 32);
}

export function buildVietQrImageUrl(params: {
  bankCode: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  transferContent: string;
}): string | null {
  const bank = normalizeBankCode(params.bankCode);
  const acc = normalizeAccountNumber(params.accountNumber);
  if (!bank || acc.length < 5) return null;
  const amount = Math.max(0, Math.round(params.amount));
  const query = new URLSearchParams();
  if (amount > 0) query.set('amount', String(amount));
  if (params.transferContent.trim()) query.set('addInfo', params.transferContent.trim().slice(0, 60));
  if (params.accountName.trim()) query.set('accountName', params.accountName.trim().slice(0, 80));
  return `https://img.vietqr.io/image/${encodeURIComponent(bank)}-${encodeURIComponent(acc)}-compact2.png?${query.toString()}`;
}

export function mergeShopInfo(raw?: Partial<ShopInfo> | null): ShopInfo {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SHOP_INFO };
  const num = (v: unknown, fallback: number, min: number, max: number) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
    return Math.min(max, Math.max(min, v));
  };
  const str = (v: unknown, fallback: string, max: number) =>
    typeof v === 'string' ? v.slice(0, max) : fallback;
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);

  const rawBrandName = str(raw.brandName, DEFAULT_SHOP_INFO.brandName, 60).trim();
  const normalizedBrandName =
    !rawBrandName || /^s[oợ]i\s+studio$/i.test(rawBrandName)
      ? DEFAULT_SHOP_INFO.brandName
      : rawBrandName;

  return {
    id: 'shop',
    brandName: normalizedBrandName,
    tagline: str(raw.tagline, DEFAULT_SHOP_INFO.tagline, 120),
    description: str(raw.description, DEFAULT_SHOP_INFO.description, 400),
    heroBadge: str(raw.heroBadge, DEFAULT_SHOP_INFO.heroBadge, 80),
    hotline: str(raw.hotline, DEFAULT_SHOP_INFO.hotline, 30),
    email: str(raw.email, DEFAULT_SHOP_INFO.email, 120),
    address: str(raw.address, DEFAULT_SHOP_INFO.address, 240),
    workingHours: str(raw.workingHours, DEFAULT_SHOP_INFO.workingHours, 100),
    zaloPhone: str(raw.zaloPhone, DEFAULT_SHOP_INFO.zaloPhone, 30),
    facebookUrl: str(raw.facebookUrl, DEFAULT_SHOP_INFO.facebookUrl, 300),
    instagramUrl: str(raw.instagramUrl, DEFAULT_SHOP_INFO.instagramUrl, 300),
    tiktokUrl: str(raw.tiktokUrl, DEFAULT_SHOP_INFO.tiktokUrl, 300),
    bankName: str(raw.bankName, DEFAULT_SHOP_INFO.bankName, 80),
    bankCode: normalizeBankCode(str(raw.bankCode, DEFAULT_SHOP_INFO.bankCode, 16)) || DEFAULT_SHOP_INFO.bankCode,
    accountNumber: str(raw.accountNumber, DEFAULT_SHOP_INFO.accountNumber, 40),
    accountName: str(raw.accountName, DEFAULT_SHOP_INFO.accountName, 100),
    transferPrefix: str(raw.transferPrefix, DEFAULT_SHOP_INFO.transferPrefix, 16).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'SOI',
    enableVietQR: bool(raw.enableVietQR, DEFAULT_SHOP_INFO.enableVietQR),
    enableCard: bool(raw.enableCard, DEFAULT_SHOP_INFO.enableCard),
    enableCOD: bool(raw.enableCOD, DEFAULT_SHOP_INFO.enableCOD),
    useLiveVietQR: bool(raw.useLiveVietQR, DEFAULT_SHOP_INFO.useLiveVietQR),
    paymentNote: str(raw.paymentNote, DEFAULT_SHOP_INFO.paymentNote, 400),
    enableSecondaryBank: bool(raw.enableSecondaryBank, DEFAULT_SHOP_INFO.enableSecondaryBank),
    secondaryBankLabel: str(raw.secondaryBankLabel, DEFAULT_SHOP_INFO.secondaryBankLabel, 80),
    secondaryBankName: str(raw.secondaryBankName, DEFAULT_SHOP_INFO.secondaryBankName, 80),
    secondaryBankCode:
      normalizeBankCode(str(raw.secondaryBankCode, DEFAULT_SHOP_INFO.secondaryBankCode, 16)) ||
      DEFAULT_SHOP_INFO.secondaryBankCode,
    secondaryAccountNumber: str(raw.secondaryAccountNumber, DEFAULT_SHOP_INFO.secondaryAccountNumber, 40),
    secondaryAccountName: str(raw.secondaryAccountName, DEFAULT_SHOP_INFO.secondaryAccountName, 100),
    secondaryTransferPrefix:
      str(raw.secondaryTransferPrefix, DEFAULT_SHOP_INFO.secondaryTransferPrefix, 16)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '') || 'SOI2',
    secondaryUseLiveVietQR: bool(raw.secondaryUseLiveVietQR, DEFAULT_SHOP_INFO.secondaryUseLiveVietQR),
    secondaryPaymentNote: str(raw.secondaryPaymentNote, DEFAULT_SHOP_INFO.secondaryPaymentNote, 400),
    shippingFee: num(raw.shippingFee, DEFAULT_SHOP_INFO.shippingFee, 0, 1000000),
    freeShipThreshold: (() => {
      const parsed = num(raw.freeShipThreshold, FREESHIP_THRESHOLD_VND, 0, 50000000);
      const retiredThreshold = 49 * 10000;
      return parsed === retiredThreshold ? FREESHIP_THRESHOLD_VND : parsed;
    })(),
    shippingNote: str(raw.shippingNote, DEFAULT_SHOP_INFO.shippingNote, 300),
    enableCarrierShipping: bool(raw.enableCarrierShipping, DEFAULT_SHOP_INFO.enableCarrierShipping),
    defaultCarrier: normalizeCarrier(raw.defaultCarrier ?? DEFAULT_SHOP_INFO.defaultCarrier),
    enableOrderAlerts: bool(raw.enableOrderAlerts, DEFAULT_SHOP_INFO.enableOrderAlerts),
    alertOnNewOrder: bool(raw.alertOnNewOrder, DEFAULT_SHOP_INFO.alertOnNewOrder),
    alertOnPaymentConfirmed: bool(raw.alertOnPaymentConfirmed, DEFAULT_SHOP_INFO.alertOnPaymentConfirmed),
    alertOnReturnRequest: bool(raw.alertOnReturnRequest, DEFAULT_SHOP_INFO.alertOnReturnRequest),
    telegramChatId: str(raw.telegramChatId, DEFAULT_SHOP_INFO.telegramChatId, 64).trim(),
    facebookPixelId: sanitizePixelId(str(raw.facebookPixelId, DEFAULT_SHOP_INFO.facebookPixelId, 32)),
    tiktokPixelId: sanitizePixelId(str(raw.tiktokPixelId, DEFAULT_SHOP_INFO.tiktokPixelId, 32)),
    gaMeasurementId:
      typeof raw.gaMeasurementId === 'string'
        ? sanitizeGaMeasurementId(raw.gaMeasurementId)
        : DEFAULT_SHOP_INFO.gaMeasurementId || DEFAULT_GA4_MEASUREMENT_ID,
    combo2DiscountPct: num(raw.combo2DiscountPct, DEFAULT_SHOP_INFO.combo2DiscountPct, 0, 50),
    combo3DiscountPct: num(raw.combo3DiscountPct, DEFAULT_SHOP_INFO.combo3DiscountPct, 0, 50),
    wholesale5DiscountPct: num(raw.wholesale5DiscountPct, DEFAULT_SHOP_INFO.wholesale5DiscountPct, 0, 60),
    wholesale10DiscountPct: num(raw.wholesale10DiscountPct, DEFAULT_SHOP_INFO.wholesale10DiscountPct, 0, 60),
    wholesale20DiscountPct: num(raw.wholesale20DiscountPct, DEFAULT_SHOP_INFO.wholesale20DiscountPct, 0, 60),
    enableAutoCustomerNotify: bool(raw.enableAutoCustomerNotify, DEFAULT_SHOP_INFO.enableAutoCustomerNotify),
    notifyViaEmail: bool(raw.notifyViaEmail, DEFAULT_SHOP_INFO.notifyViaEmail),
    notifyViaZaloZns: bool(raw.notifyViaZaloZns, DEFAULT_SHOP_INFO.notifyViaZaloZns),
    returnDays: (() => {
      const parsed = num(raw.returnDays, DEFAULT_SHOP_INFO.returnDays, 0, 365);
      return parsed === 30 ? 7 : parsed;
    })(),
    returnPolicy: str(raw.returnPolicy, DEFAULT_SHOP_INFO.returnPolicy, 500),
    invoiceFooter: str(raw.invoiceFooter, DEFAULT_SHOP_INFO.invoiceFooter, 300),
    defaultTheme:
      raw.defaultTheme && ['y2k', 'editorial', 'social', 'vintage', 'varsity'].includes(raw.defaultTheme)
        ? raw.defaultTheme
        : DEFAULT_SHOP_INFO.defaultTheme,
    allowCustomerThemeSwitch: bool(
      raw.allowCustomerThemeSwitch,
      DEFAULT_SHOP_INFO.allowCustomerThemeSwitch ?? true,
    ),
    codDepositThreshold: num(raw.codDepositThreshold, DEFAULT_SHOP_INFO.codDepositThreshold ?? 0, 0, 50000000),
    codDepositPct: num(raw.codDepositPct, DEFAULT_SHOP_INFO.codDepositPct ?? 20, 0, 100),
    enableAutoDailyReport: bool(raw.enableAutoDailyReport, DEFAULT_SHOP_INFO.enableAutoDailyReport ?? true),
    lastDailyReportDate: str(raw.lastDailyReportDate, DEFAULT_SHOP_INFO.lastDailyReportDate ?? '', 16).trim(),
    updatedAt: raw.updatedAt,
  };
}

export function validateShopInfoPayload(d: Omit<ShopInfo, 'updatedAt'>): string | null {
  if (d.id !== 'shop') return 'Mã cấu hình shop không hợp lệ.';
  const strChecks: Array<[string, string, number, number]> = [
    ['Tên thương hiệu', d.brandName, 1, 60],
    ['Khẩu hiệu (Tagline)', d.tagline, 0, 120],
    ['Mô tả giới thiệu', d.description, 0, 400],
    ['Nhãn Hero', d.heroBadge, 0, 80],
    ['Hotline', d.hotline, 0, 30],
    ['Email', d.email, 0, 120],
    ['Địa chỉ', d.address, 0, 240],
    ['Giờ mở cửa', d.workingHours, 0, 100],
    ['Số Zalo', d.zaloPhone, 0, 30],
    ['Facebook URL', d.facebookUrl, 0, 300],
    ['Instagram URL', d.instagramUrl, 0, 300],
    ['TikTok URL', d.tiktokUrl, 0, 300],
    ['Tên ngân hàng', d.bankName, 0, 80],
    ['Mã ngân hàng', d.bankCode, 0, 16],
    ['Số tài khoản', d.accountNumber, 0, 40],
    ['Tên chủ tài khoản', d.accountName, 0, 100],
    ['Tiền tố nội dung CK', d.transferPrefix, 1, 16],
    ['Ghi chú thanh toán', d.paymentNote, 0, 400],
    ['Nhãn ngân hàng 2', d.secondaryBankLabel, 0, 80],
    ['Tên ngân hàng 2', d.secondaryBankName, 0, 80],
    ['Mã ngân hàng 2', d.secondaryBankCode, 0, 16],
    ['Số tài khoản 2', d.secondaryAccountNumber, 0, 40],
    ['Tên chủ tài khoản 2', d.secondaryAccountName, 0, 100],
    ['Tiền tố CK ngân hàng 2', d.secondaryTransferPrefix, 0, 16],
    ['Ghi chú thanh toán 2', d.secondaryPaymentNote, 0, 400],
    ['Ghi chú giao hàng', d.shippingNote, 0, 300],
    ['Telegram Chat ID', d.telegramChatId, 0, 64],
    ['Facebook Pixel ID', d.facebookPixelId, 0, 32],
    ['TikTok Pixel ID', d.tiktokPixelId, 0, 32],
    ['Mã Google Analytics 4 (GA4)', d.gaMeasurementId ?? '', 0, 32],
    ['Chính sách đổi trả', d.returnPolicy, 0, 500],
    ['Chân trang hóa đơn', d.invoiceFooter, 0, 300],
    ['Ngày báo cáo cuối ngày gần nhất', d.lastDailyReportDate ?? '', 0, 16],
  ];
  for (const [label, value, min, max] of strChecks) {
    if (typeof value !== 'string') return `${label} không hợp lệ.`;
    if (value.length < min) return `${label} không được để trống.`;
    if (value.length > max) return `${label} vượt quá giới hạn ${max} ký tự.`;
  }
  const numChecks: Array<[string, number, number, number]> = [
    ['Phí giao hàng', d.shippingFee, 0, 1_000_000],
    ['Ngưỡng Freeship', d.freeShipThreshold, 0, 50_000_000],
    ['Giảm Combo 2', d.combo2DiscountPct, 0, 50],
    ['Giảm Combo 3+', d.combo3DiscountPct, 0, 50],
    ['Giá sỉ 5+', d.wholesale5DiscountPct, 0, 60],
    ['Giá sỉ 10+', d.wholesale10DiscountPct, 0, 60],
    ['Giá sỉ 20+', d.wholesale20DiscountPct, 0, 60],
    ['Số ngày đổi size', d.returnDays, 0, 365],
  ];
  for (const [label, value, min, max] of numChecks) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
      return `${label} phải nằm trong khoảng ${min}–${max}.`;
    }
  }
  if (!['standard', 'ghn', 'ghtk', 'vtp'].includes(d.defaultCarrier)) {
    return 'Hãng vận chuyển mặc định không hợp lệ.';
  }
  const cleanGaId = sanitizeGaMeasurementId(d.gaMeasurementId ?? '');
  if (cleanGaId && !isValidGaMeasurementId(cleanGaId)) {
    return 'Mã Google Analytics 4 (GA4) không đúng định dạng (ví dụ: G-G53DMTN538).';
  }
  return null;
}

