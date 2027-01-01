import type { ShopInfo } from '../types';
import { DEFAULT_USD_EXCHANGE_RATE, normalizeUsdExchangeRate } from './currency';
import { isSafeHttpUrl, normalizeAccountNumber, normalizeBankCode } from './shopInfo';

export interface BrandingConfig {
  brandName: string;
  hotline: string;
  address: string;
  exchangeDays: number;
  logoUrl: string;
  accentColor: string;
  bankCode: string;
  bankAccountNo: string;
  bankAccountName: string;
  usdExchangeRate: number;
  demoModeEnabled: boolean;
  website?: string;
  updatedAt?: unknown;
}

export const DEFAULT_BRANDING: BrandingConfig = {
  brandName: 'SỢI STORE',
  hotline: '0938 906 681',
  address: 'TP. Hồ Chí Minh',
  exchangeDays: 7,
  logoUrl: 'https://soistore.id.vn/assets/branding/icon-vintage.png',
  accentColor: '#8C5A3C',
  bankCode: 'VCB',
  bankAccountNo: '1042888999',
  bankAccountName: 'SOI STORE',
  usdExchangeRate: DEFAULT_USD_EXCHANGE_RATE,
  demoModeEnabled: true,
  website: 'soistore.id.vn',
};

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function normalizeHexColor(raw: unknown, fallback = DEFAULT_BRANDING.accentColor): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return fallback;
  return HEX_COLOR_RE.test(value) ? value.toUpperCase() : fallback;
}

export function normalizeExchangeDays(raw: unknown, fallback = DEFAULT_BRANDING.exchangeDays): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(90, Math.round(num)));
}

export function normalizeBrandingConfig(
  raw: Partial<BrandingConfig> | null | undefined,
  fallback: BrandingConfig = DEFAULT_BRANDING,
): BrandingConfig {
  const input = raw ?? {};
  const rawLogo = typeof input.logoUrl === 'string' ? input.logoUrl.trim() : '';
  const safeLogo =
    !rawLogo
      ? fallback.logoUrl
      : rawLogo.startsWith('/') || isSafeHttpUrl(rawLogo)
        ? rawLogo
        : fallback.logoUrl;

  const brandName = (typeof input.brandName === 'string' ? input.brandName.trim() : '').slice(0, 60);
  const hotline = (typeof input.hotline === 'string' ? input.hotline.trim() : '').slice(0, 30);
  const address = (typeof input.address === 'string' ? input.address.trim() : '').slice(0, 240);
  const website = (typeof input.website === 'string' ? input.website.trim() : '').slice(0, 120);
  const bankCode = normalizeBankCode(typeof input.bankCode === 'string' ? input.bankCode : '');
  const bankAccountNo = normalizeAccountNumber(
    typeof input.bankAccountNo === 'string' ? input.bankAccountNo : '',
  );
  const bankAccountName = (typeof input.bankAccountName === 'string' ? input.bankAccountName.trim() : '')
    .toUpperCase()
    .slice(0, 100);
  const usdExchangeRate =
    input.usdExchangeRate !== undefined
      ? normalizeUsdExchangeRate(input.usdExchangeRate, fallback.usdExchangeRate)
      : fallback.usdExchangeRate;
  const demoModeEnabled =
    typeof input.demoModeEnabled === 'boolean' ? input.demoModeEnabled : fallback.demoModeEnabled;

  return {
    brandName: brandName || fallback.brandName,
    hotline: hotline || fallback.hotline,
    address: address || fallback.address,
    exchangeDays:
      input.exchangeDays !== undefined
        ? normalizeExchangeDays(input.exchangeDays, fallback.exchangeDays)
        : fallback.exchangeDays,
    logoUrl: safeLogo,
    accentColor: normalizeHexColor(input.accentColor, fallback.accentColor),
    bankCode: bankCode || fallback.bankCode,
    bankAccountNo: bankAccountNo || fallback.bankAccountNo,
    bankAccountName: bankAccountName || fallback.bankAccountName,
    usdExchangeRate,
    demoModeEnabled,
    website: website || fallback.website || DEFAULT_BRANDING.website,
  };
}

export function buildFallbackBrandingFromShopInfo(
  shopInfo?: Partial<ShopInfo> | null,
): BrandingConfig {
  if (!shopInfo) return DEFAULT_BRANDING;
  return {
    brandName: shopInfo.brandName?.trim() || DEFAULT_BRANDING.brandName,
    hotline: shopInfo.hotline?.trim() || DEFAULT_BRANDING.hotline,
    address: shopInfo.address?.trim() || DEFAULT_BRANDING.address,
    exchangeDays:
      shopInfo.returnDays && shopInfo.returnDays !== 30
        ? normalizeExchangeDays(shopInfo.returnDays, DEFAULT_BRANDING.exchangeDays)
        : DEFAULT_BRANDING.exchangeDays,
    logoUrl: DEFAULT_BRANDING.logoUrl,
    accentColor: DEFAULT_BRANDING.accentColor,
    bankCode: normalizeBankCode(shopInfo.bankCode || '') || DEFAULT_BRANDING.bankCode,
    bankAccountNo:
      normalizeAccountNumber(shopInfo.accountNumber || '') || DEFAULT_BRANDING.bankAccountNo,
    bankAccountName:
      (shopInfo.accountName?.trim() || '').toUpperCase() || DEFAULT_BRANDING.bankAccountName,
    usdExchangeRate: DEFAULT_BRANDING.usdExchangeRate,
    demoModeEnabled: DEFAULT_BRANDING.demoModeEnabled,
    website: DEFAULT_BRANDING.website,
  };
}

export function validateBrandingInput(input: BrandingConfig): string | null {
  if (!input.brandName.trim()) {
    return 'Vui lòng nhập tên thương hiệu.';
  }
  if (input.logoUrl.trim() && !input.logoUrl.trim().startsWith('/') && !isSafeHttpUrl(input.logoUrl.trim())) {
    return 'Logo URL phải bắt đầu bằng https://, http:// hoặc đường dẫn nội bộ /.';
  }
  if (!HEX_COLOR_RE.test(input.accentColor.trim())) {
    return 'Mã màu nhấn (accentColor) phải là mã Hex hợp lệ (VD: #8C5A3C).';
  }
  if (!Number.isFinite(input.exchangeDays) || input.exchangeDays < 1 || input.exchangeDays > 90) {
    return 'Số ngày đổi size phải nằm trong khoảng 1 đến 90 ngày.';
  }
  if (
    !Number.isFinite(input.usdExchangeRate) ||
    input.usdExchangeRate < 1000 ||
    input.usdExchangeRate > 100000
  ) {
    return 'Tỷ giá USD phải nằm trong khoảng 1.000 đến 100.000 VND.';
  }
  return null;
}

export function hasCustomWhiteLabelLogo(logoUrl: string): boolean {
  const clean = (logoUrl || '').trim();
  return Boolean(clean && clean !== DEFAULT_BRANDING.logoUrl);
}
