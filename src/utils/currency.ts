import type { AppLanguage } from './localeDetection';

export type CurrencyCode = 'VND' | 'USD';

export const CURRENCY_STORAGE_KEY = 'soi_store_currency';
export const DEFAULT_USD_EXCHANGE_RATE = 25500;
export const MIN_USD_EXCHANGE_RATE = 1000;
export const MAX_USD_EXCHANGE_RATE = 100000;

const VIETNAM_TIMEZONES: ReadonlySet<string> = new Set([
  'Asia/Ho_Chi_Minh',
  'Asia/Saigon',
]);

export interface CurrencyDetectionEnv {
  search?: string;
  getStorage?: (key: string) => string | null;
  setStorage?: (key: string, value: string) => void;
  getTimeZone?: () => string | undefined;
  getBrowserLanguages?: () => readonly string[];
}

export function isCurrencyCode(value: string | null | undefined): value is CurrencyCode {
  return value === 'VND' || value === 'USD';
}

export function normalizeCurrencyParam(value: string | null | undefined): CurrencyCode | null {
  if (!value) return null;
  const cleaned = value.trim().toUpperCase();
  if (cleaned === 'VND' || cleaned === 'VN' || cleaned === 'D') return 'VND';
  if (cleaned === 'USD' || cleaned === 'US') return 'USD';
  return null;
}

export function normalizeUsdExchangeRate(
  raw: unknown,
  fallback: number = DEFAULT_USD_EXCHANGE_RATE,
): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.max(MIN_USD_EXCHANGE_RATE, Math.min(MAX_USD_EXCHANGE_RATE, Math.round(num)));
}

export function persistCurrency(
  currency: CurrencyCode,
  setStorage?: (key: string, value: string) => void,
): void {
  try {
    if (setStorage) {
      setStorage(CURRENCY_STORAGE_KEY, currency);
      return;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function readStoredCurrency(
  getStorage?: (key: string) => string | null,
): CurrencyCode | null {
  try {
    const raw = getStorage
      ? getStorage(CURRENCY_STORAGE_KEY)
      : typeof window !== 'undefined' && window.localStorage
        ? window.localStorage.getItem(CURRENCY_STORAGE_KEY)
        : null;
    return isCurrencyCode(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function detectInitialCurrency(env?: CurrencyDetectionEnv): CurrencyCode {
  try {
    const search =
      env?.search !== undefined
        ? env.search
        : typeof window !== 'undefined' && window.location
          ? window.location.search
          : '';
    if (search) {
      const params = new URLSearchParams(search);
      const fromQuery = normalizeCurrencyParam(params.get('currency'));
      if (fromQuery) {
        persistCurrency(fromQuery, env?.setStorage);
        return fromQuery;
      }
    }
  } catch {
    // Ignore URLSearchParams errors
  }

  const stored = readStoredCurrency(env?.getStorage);
  if (stored) {
    return stored;
  }

  try {
    const timeZone = env?.getTimeZone
      ? env.getTimeZone()
      : typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone
        : undefined;
    if (timeZone && VIETNAM_TIMEZONES.has(timeZone)) {
      return 'VND';
    }
  } catch {
    // Ignore Intl errors
  }

  try {
    const languages = env?.getBrowserLanguages
      ? env.getBrowserLanguages()
      : typeof navigator !== 'undefined'
        ? navigator.languages && navigator.languages.length > 0
          ? navigator.languages
          : navigator.language
            ? [navigator.language]
            : []
        : [];
    const primary = languages[0];
    if (typeof primary === 'string' && primary.trim().toLowerCase().startsWith('vi')) {
      return 'VND';
    }
  } catch {
    // Ignore navigator errors
  }

  return 'USD';
}

export function convertVndToUsd(
  amountVnd: number,
  exchangeRate: number = DEFAULT_USD_EXCHANGE_RATE,
): number {
  const safeAmount = Number.isFinite(amountVnd) ? amountVnd : 0;
  const safeRate = normalizeUsdExchangeRate(exchangeRate);
  return Math.round((safeAmount / safeRate) * 100) / 100;
}

export function formatUsdAmount(amountUsd: number): string {
  const safeUsd = Number.isFinite(amountUsd) ? Math.round(amountUsd * 100) / 100 : 0;
  const isNeg = safeUsd < 0;
  const formatted = Math.abs(safeUsd).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return isNeg ? `-$${formatted}` : `$${formatted}`;
}

export function formatPrice(
  amountVnd: number,
  currency: CurrencyCode,
  lang: AppLanguage,
  exchangeRate: number = DEFAULT_USD_EXCHANGE_RATE,
): string {
  const safeAmount = Number.isFinite(amountVnd) ? amountVnd : 0;
  if (currency === 'USD') {
    return formatUsdAmount(convertVndToUsd(safeAmount, exchangeRate));
  }
  const rounded = Math.round(safeAmount);
  if (lang === 'en') {
    return `${rounded.toLocaleString('en-US')} VND`;
  }
  return `${rounded.toLocaleString('vi-VN')}₫`;
}

export function formatHourlyRate(
  rateVnd: number,
  currency: CurrencyCode,
  lang: AppLanguage,
  exchangeRate: number = DEFAULT_USD_EXCHANGE_RATE,
): string {
  const base = formatPrice(rateVnd, currency, lang, exchangeRate);
  return `${base}${lang === 'en' ? '/hr' : '/giờ'}`;
}

export interface DisplayPricingDiscountLine {
  key: string;
  amountVnd: number;
}

export interface DisplayPricingInput {
  subtotalVnd: number;
  discountVnd?: number;
  discountLines?: ReadonlyArray<DisplayPricingDiscountLine>;
  shippingVnd?: number;
  giftFeeVnd?: number;
  currency: CurrencyCode;
  lang: AppLanguage;
  exchangeRate?: number;
}

export interface DisplayPricingBreakdown {
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  giftFee: number;
  total: number;
  discountsByKey: Record<string, number>;
  formattedSubtotal: string;
  formattedDiscountTotal: string;
  formattedShippingFee: string;
  formattedGiftFee: string;
  formattedTotal: string;
  formattedDiscounts: Record<string, string>;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeDisplayPricingBreakdown(
  input: DisplayPricingInput,
): DisplayPricingBreakdown {
  const rate = normalizeUsdExchangeRate(input.exchangeRate ?? DEFAULT_USD_EXCHANGE_RATE);
  const safeSubtotalVnd = Math.max(0, Number.isFinite(input.subtotalVnd) ? input.subtotalVnd : 0);
  const safeShippingVnd = Math.max(0, Number.isFinite(input.shippingVnd ?? 0) ? (input.shippingVnd ?? 0) : 0);
  const safeGiftFeeVnd = Math.max(0, Number.isFinite(input.giftFeeVnd ?? 0) ? (input.giftFeeVnd ?? 0) : 0);
  const lines = input.discountLines;

  if (input.currency === 'USD') {
    const subtotal = convertVndToUsd(safeSubtotalVnd, rate);
    const shippingFee = convertVndToUsd(safeShippingVnd, rate);
    const giftFee = convertVndToUsd(safeGiftFeeVnd, rate);

    const discountsByKey: Record<string, number> = {};
    const formattedDiscounts: Record<string, string> = {};
    let discountTotal = 0;

    if (lines && lines.length > 0) {
      let runningCents = 0;
      const maxDiscountCents = Math.round(subtotal * 100);
      for (const line of lines) {
        const lineVnd = Math.max(0, Number.isFinite(line.amountVnd) ? line.amountVnd : 0);
        const rawUsd = convertVndToUsd(lineVnd, rate);
        const rawCents = Math.round(rawUsd * 100);
        const clampedCents = Math.min(rawCents, Math.max(0, maxDiscountCents - runningCents));
        const clampedUsd = clampedCents / 100;
        runningCents += clampedCents;
        discountsByKey[line.key] = clampedUsd;
        formattedDiscounts[line.key] = formatUsdAmount(clampedUsd);
      }
      discountTotal = runningCents / 100;
    } else {
      const safeDiscountVnd = Math.max(0, Number.isFinite(input.discountVnd ?? 0) ? (input.discountVnd ?? 0) : 0);
      discountTotal = Math.min(subtotal, convertVndToUsd(safeDiscountVnd, rate));
    }

    const total = Math.max(0, round2(subtotal - discountTotal + giftFee + shippingFee));

    return {
      subtotal,
      discountTotal,
      shippingFee,
      giftFee,
      total,
      discountsByKey,
      formattedSubtotal: formatUsdAmount(subtotal),
      formattedDiscountTotal: formatUsdAmount(discountTotal),
      formattedShippingFee: formatUsdAmount(shippingFee),
      formattedGiftFee: formatUsdAmount(giftFee),
      formattedTotal: formatUsdAmount(total),
      formattedDiscounts,
    };
  }

  const subtotal = Math.round(safeSubtotalVnd);
  const shippingFee = Math.round(safeShippingVnd);
  const giftFee = Math.round(safeGiftFeeVnd);
  const discountsByKey: Record<string, number> = {};
  const formattedDiscounts: Record<string, string> = {};
  let discountTotal = 0;

  if (lines && lines.length > 0) {
    let running = 0;
    for (const line of lines) {
      const lineVnd = Math.max(0, Math.round(Number.isFinite(line.amountVnd) ? line.amountVnd : 0));
      const clamped = Math.min(lineVnd, Math.max(0, subtotal - running));
      running += clamped;
      discountsByKey[line.key] = clamped;
      formattedDiscounts[line.key] = formatPrice(clamped, 'VND', input.lang, rate);
    }
    discountTotal = running;
  } else {
    const safeDiscountVnd = Math.max(0, Math.round(Number.isFinite(input.discountVnd ?? 0) ? (input.discountVnd ?? 0) : 0));
    discountTotal = Math.min(subtotal, safeDiscountVnd);
  }

  const total = Math.max(0, subtotal - discountTotal + giftFee + shippingFee);

  return {
    subtotal,
    discountTotal,
    shippingFee,
    giftFee,
    total,
    discountsByKey,
    formattedSubtotal: formatPrice(subtotal, 'VND', input.lang, rate),
    formattedDiscountTotal: formatPrice(discountTotal, 'VND', input.lang, rate),
    formattedShippingFee: formatPrice(shippingFee, 'VND', input.lang, rate),
    formattedGiftFee: formatPrice(giftFee, 'VND', input.lang, rate),
    formattedTotal: formatPrice(total, 'VND', input.lang, rate),
    formattedDiscounts,
  };
}
