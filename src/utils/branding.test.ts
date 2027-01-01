import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BRANDING,
  buildFallbackBrandingFromShopInfo,
  hasCustomWhiteLabelLogo,
  normalizeBrandingConfig,
  normalizeExchangeDays,
  normalizeHexColor,
  validateBrandingInput,
} from './branding';

test('DEFAULT_BRANDING matches SỢI STORE baseline configuration', () => {
  assert.equal(DEFAULT_BRANDING.brandName, 'SỢI STORE');
  assert.equal(DEFAULT_BRANDING.hotline, '0938 906 681');
  assert.equal(DEFAULT_BRANDING.address, 'TP. Hồ Chí Minh');
  assert.equal(DEFAULT_BRANDING.exchangeDays, 7);
  assert.equal(DEFAULT_BRANDING.logoUrl, 'https://soistore.id.vn/assets/branding/icon-vintage.png');
  assert.equal(DEFAULT_BRANDING.accentColor, '#8C5A3C');
});

test('normalizeBrandingConfig sanitizes fields and falls back safely', () => {
  const result = normalizeBrandingConfig({
    brandName: '  ATELIER 88  ',
    logoUrl: 'javascript:alert(1)',
    accentColor: 'not-a-color',
    exchangeDays: 14,
    bankCode: 'mb bank',
    bankAccountNo: '0938 906 681',
    bankAccountName: 'atelier 88',
  });
  assert.equal(result.brandName, 'ATELIER 88');
  assert.equal(result.logoUrl, DEFAULT_BRANDING.logoUrl);
  assert.equal(result.accentColor, DEFAULT_BRANDING.accentColor);
  assert.equal(result.exchangeDays, 14);
  assert.equal(result.bankCode, 'MBBANK');
  assert.equal(result.bankAccountNo, '0938906681');
  assert.equal(result.bankAccountName, 'ATELIER 88');
});

test('normalizeHexColor and normalizeExchangeDays enforce valid bounds', () => {
  assert.equal(normalizeHexColor('#8c5a3c'), '#8C5A3C');
  assert.equal(normalizeHexColor('red'), '#8C5A3C');
  assert.equal(normalizeExchangeDays(0), 1);
  assert.equal(normalizeExchangeDays(120), 90);
  assert.equal(normalizeExchangeDays(NaN), 7);
});

test('validateBrandingInput rejects invalid brand payloads', () => {
  assert.equal(validateBrandingInput(DEFAULT_BRANDING), null);
  assert.ok(validateBrandingInput({ ...DEFAULT_BRANDING, brandName: '' }));
  assert.ok(validateBrandingInput({ ...DEFAULT_BRANDING, accentColor: '123456' }));
  assert.ok(validateBrandingInput({ ...DEFAULT_BRANDING, logoUrl: 'ftp://example.com/logo.png' }));
  assert.ok(validateBrandingInput({ ...DEFAULT_BRANDING, exchangeDays: 0 }));
});

test('buildFallbackBrandingFromShopInfo and hasCustomWhiteLabelLogo behave accurately', () => {
  const fb = buildFallbackBrandingFromShopInfo({
    brandName: 'XƯỞNG BÔNG',
    hotline: '0900 111 222',
    bankCode: 'ACB',
    accountNumber: '123456789',
    accountName: 'XUONG BONG',
  });
  assert.equal(fb.brandName, 'XƯỞNG BÔNG');
  assert.equal(fb.hotline, '0900 111 222');
  assert.equal(fb.bankCode, 'ACB');
  assert.equal(fb.bankAccountNo, '123456789');
  assert.equal(hasCustomWhiteLabelLogo(DEFAULT_BRANDING.logoUrl), false);
  assert.equal(hasCustomWhiteLabelLogo('https://cdn.example.com/logo.png'), true);
});

test('usdExchangeRate and demoModeEnabled defaults and bounds', () => {
  assert.equal(DEFAULT_BRANDING.usdExchangeRate, 25500);
  assert.equal(DEFAULT_BRANDING.demoModeEnabled, true);
  const normalized = normalizeBrandingConfig({
    usdExchangeRate: 26000,
    demoModeEnabled: false,
  });
  assert.equal(normalized.usdExchangeRate, 26000);
  assert.equal(normalized.demoModeEnabled, false);
  assert.ok(validateBrandingInput({ ...DEFAULT_BRANDING, usdExchangeRate: 500 }));
  assert.ok(validateBrandingInput({ ...DEFAULT_BRANDING, usdExchangeRate: 200000 }));
});
