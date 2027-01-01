import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  CURRENCY_STORAGE_KEY,
  DEFAULT_USD_EXCHANGE_RATE,
  detectInitialCurrency,
  formatPrice as formatPriceHelper,
  isCurrencyCode,
  normalizeUsdExchangeRate,
  persistCurrency,
  type CurrencyCode,
} from '../utils/currency';
import { useBranding } from './BrandingContext';
import { useI18n } from './LanguageContext';
import type { AppLanguage } from '../utils/localeDetection';

export interface CurrencyContextValue {
  currency: CurrencyCode;
  exchangeRate: number;
  setCurrency: (next: CurrencyCode) => void;
  toggleCurrency: () => void;
  formatPrice: (amountVnd: number, langOverride?: AppLanguage) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const { language } = useI18n();
  const { branding } = useBranding();
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => detectInitialCurrency());

  const exchangeRate = useMemo(
    () => normalizeUsdExchangeRate(branding.usdExchangeRate, DEFAULT_USD_EXCHANGE_RATE),
    [branding.usdExchangeRate],
  );

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== CURRENCY_STORAGE_KEY) return;
      if (isCurrencyCode(event.newValue)) {
        setCurrencyState(event.newValue);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage);
      return () => window.removeEventListener('storage', onStorage);
    }
    return undefined;
  }, []);

  const setCurrency = useCallback((next: CurrencyCode) => {
    setCurrencyState(next);
    persistCurrency(next);
  }, []);

  const toggleCurrency = useCallback(() => {
    setCurrency(currency === 'VND' ? 'USD' : 'VND');
  }, [currency, setCurrency]);

  const formatPrice = useCallback(
    (amountVnd: number, langOverride?: AppLanguage) =>
      formatPriceHelper(amountVnd, currency, langOverride ?? language, exchangeRate),
    [currency, language, exchangeRate],
  );

  const value = useMemo<CurrencyContextValue>(
    () => ({
      currency,
      exchangeRate,
      setCurrency,
      toggleCurrency,
      formatPrice,
    }),
    [currency, exchangeRate, setCurrency, toggleCurrency, formatPrice],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) {
    return {
      currency: 'VND',
      exchangeRate: DEFAULT_USD_EXCHANGE_RATE,
      setCurrency: () => {},
      toggleCurrency: () => {},
      formatPrice: (amountVnd: number, langOverride?: AppLanguage) =>
        formatPriceHelper(amountVnd, 'VND', langOverride ?? 'vi', DEFAULT_USD_EXCHANGE_RATE),
    };
  }
  return ctx;
}
