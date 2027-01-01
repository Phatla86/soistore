import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENCY_STORAGE_KEY,
  DEFAULT_USD_EXCHANGE_RATE,
  computeDisplayPricingBreakdown,
  convertVndToUsd,
  detectInitialCurrency,
  formatHourlyRate,
  formatPrice,
  normalizeUsdExchangeRate,
} from './currency';

test('formatPrice formats VND in Vietnamese and English conventions', () => {
  assert.equal(formatPrice(300000, 'VND', 'vi'), '300.000₫');
  assert.equal(formatPrice(300000, 'VND', 'en'), '300,000 VND');
  assert.equal(formatPrice(499000, 'VND', 'vi'), '499.000₫');
  assert.equal(formatPrice(499000, 'VND', 'en'), '499,000 VND');
});

test('formatPrice formats USD cleanly rounded to 2 decimal places', () => {
  assert.equal(formatPrice(300000, 'USD', 'en', 25500), '$11.76');
  assert.equal(formatPrice(300000, 'USD', 'vi', 25500), '$11.76');
  assert.equal(formatPrice(499000, 'USD', 'en', 25500), '$19.57');
  assert.equal(formatPrice(0, 'USD', 'en', 25500), '$0.00');
  assert.equal(formatPrice(-25500, 'USD', 'en', 25500), '-$1.00');
});

test('convertVndToUsd uses configured exchange rate safely', () => {
  assert.equal(convertVndToUsd(25500, 25500), 1);
  assert.equal(convertVndToUsd(51000, 25500), 2);
  assert.equal(convertVndToUsd(250000, 25000), 10);
  assert.equal(normalizeUsdExchangeRate(0), DEFAULT_USD_EXCHANGE_RATE);
  assert.equal(normalizeUsdExchangeRate(500), 1000);
  assert.equal(normalizeUsdExchangeRate(200000), 100000);
  assert.equal(normalizeUsdExchangeRate(25800.4), 25800);
});

test('detectInitialCurrency honors query param, storage, timezone, and international default', () => {
  const store = new Map<string, string>();
  const getStorage = (k: string) => store.get(k) ?? null;
  const setStorage = (k: string, v: string) => {
    store.set(k, v);
  };

  assert.equal(
    detectInitialCurrency({
      search: '',
      getStorage,
      setStorage,
      getTimeZone: () => 'Asia/Ho_Chi_Minh',
      getBrowserLanguages: () => ['vi-VN'],
    }),
    'VND',
  );

  assert.equal(
    detectInitialCurrency({
      search: '',
      getStorage,
      setStorage,
      getTimeZone: () => 'America/New_York',
      getBrowserLanguages: () => ['en-US'],
    }),
    'USD',
  );

  assert.equal(
    detectInitialCurrency({
      search: '?currency=usd',
      getStorage,
      setStorage,
      getTimeZone: () => 'Asia/Ho_Chi_Minh',
      getBrowserLanguages: () => ['vi-VN'],
    }),
    'USD',
  );
  assert.equal(store.get(CURRENCY_STORAGE_KEY), 'USD');
});

test('computeDisplayPricingBreakdown eliminates $0.01 USD rounding drift across Cart, POS, and Checkout', () => {
  // 559,000 VND with 5% discount (27,950 VND) at 25,500 VND/USD:
  // Raw: 559000/25500 = 21.9215 -> $21.92, 27950/25500 = 1.096 -> $1.10
  // Naive total: (559000-27950)/25500 = 20.8254 -> $20.83 (WRONG: 21.92 - 1.10 = 20.82!)
  const breakdown = computeDisplayPricingBreakdown({
    subtotalVnd: 559000,
    discountVnd: 27950,
    currency: 'USD',
    lang: 'en',
    exchangeRate: 25500,
  });

  assert.equal(breakdown.formattedSubtotal, '$21.92');
  assert.equal(breakdown.formattedDiscountTotal, '$1.10');
  assert.equal(breakdown.formattedTotal, '$20.82');
  assert.equal(
    Math.round((breakdown.subtotal - breakdown.discountTotal) * 100),
    Math.round(breakdown.total * 100),
  );

  const multiLine = computeDisplayPricingBreakdown({
    subtotalVnd: 859000,
    discountLines: [
      { key: 'combo', amountVnd: 85900 },
      { key: 'voucher', amountVnd: 50000 },
    ],
    giftFeeVnd: 25000,
    shippingVnd: 30000,
    currency: 'USD',
    lang: 'en',
    exchangeRate: 25500,
  });
  const recomputedTotalCents =
    Math.round(multiLine.subtotal * 100) -
    Math.round(multiLine.discountTotal * 100) +
    Math.round(multiLine.giftFee * 100) +
    Math.round(multiLine.shippingFee * 100);
  assert.equal(recomputedTotalCents, Math.round(multiLine.total * 100));
});

test('formatHourlyRate dynamically formats 50,000 VND/hr across USD, EN+VND, and VI+VND', () => {
  assert.equal(formatHourlyRate(50000, 'USD', 'en', 25500), '$1.96/hr');
  assert.equal(formatHourlyRate(50000, 'VND', 'en', 25500), '50,000 VND/hr');
  assert.equal(formatHourlyRate(50000, 'VND', 'vi', 25500), '50.000₫/giờ');
});
