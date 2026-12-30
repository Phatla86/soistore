import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVietQrImageUrl,
  DEFAULT_SHOP_INFO,
  mergeShopInfo,
  normalizeAccountNumber,
  normalizeBankCode,
} from './shopInfo';

test('mergeShopInfo populates secondary bank defaults when legacy Firestore docs omit them', () => {
  const merged = mergeShopInfo({
    brandName: 'SỢI Legacy',
    bankCode: 'vcb',
    accountNumber: '12345678',
  });
  assert.equal(merged.brandName, 'SỢI Legacy');
  assert.equal(merged.bankCode, 'VCB');
  assert.equal(merged.enableSecondaryBank, DEFAULT_SHOP_INFO.enableSecondaryBank);
  assert.equal(merged.secondaryBankCode, DEFAULT_SHOP_INFO.secondaryBankCode);
  assert.equal(merged.secondaryAccountNumber, DEFAULT_SHOP_INFO.secondaryAccountNumber);
  assert.equal(merged.secondaryTransferPrefix, 'SOI2');
});

test('mergeShopInfo normalizes secondary bank code and transfer prefix', () => {
  const merged = mergeShopInfo({
    enableSecondaryBank: false,
    secondaryBankLabel: 'Chuyển khoản ACB',
    secondaryBankName: 'ACB',
    secondaryBankCode: ' acb-1 ',
    secondaryAccountNumber: '99887766',
    secondaryAccountName: 'NGUYEN VAN A',
    secondaryTransferPrefix: ' acb-2! ',
    secondaryUseLiveVietQR: true,
    secondaryPaymentNote: 'Ghi chú cổng 2',
  });
  assert.equal(merged.enableSecondaryBank, false);
  assert.equal(merged.secondaryBankLabel, 'Chuyển khoản ACB');
  assert.equal(merged.secondaryBankCode, 'ACB1');
  assert.equal(merged.secondaryTransferPrefix, 'ACB2');
  assert.equal(merged.secondaryUseLiveVietQR, true);
  assert.equal(merged.secondaryPaymentNote, 'Ghi chú cổng 2');
});

test('buildVietQrImageUrl builds clean VietQR compact2 image URLs for secondary bank accounts', () => {
  assert.equal(normalizeBankCode('mb '), 'MB');
  assert.equal(normalizeAccountNumber('8888 6868 999'), '88886868999');

  const url = buildVietQrImageUrl({
    bankCode: 'MB',
    accountNumber: '8888 6868 999',
    accountName: 'CONG TY TNHH SOI STUDIO',
    amount: 350000,
    transferContent: 'SOI2 SOI-ABC123',
  });
  assert.ok(url);
  assert.ok(url.startsWith('https://img.vietqr.io/image/MB-88886868999-compact2.png?'));
  assert.ok(url.includes('amount=350000'));
  assert.ok(url.includes('addInfo=SOI2+SOI-ABC123'));
});

test('mergeShopInfo defaults and sanitizes carrier shipping, alerts, and ads pixels', () => {
  const defaults = mergeShopInfo({});
  assert.equal(defaults.enableCarrierShipping, DEFAULT_SHOP_INFO.enableCarrierShipping);
  assert.equal(defaults.defaultCarrier, DEFAULT_SHOP_INFO.defaultCarrier);
  assert.equal(defaults.enableOrderAlerts, DEFAULT_SHOP_INFO.enableOrderAlerts);
  assert.equal(defaults.facebookPixelId, '');
  assert.equal(defaults.gaMeasurementId, 'G-G53DMTN538');

  const custom = mergeShopInfo({
    enableCarrierShipping: false,
    defaultCarrier: 'vtp',
    enableOrderAlerts: false,
    telegramChatId: '-100998877',
    facebookPixelId: '123456789012345',
    tiktokPixelId: 'C8ABC999',
    gaMeasurementId: ' g-test12345 ',
  });
  assert.equal(custom.enableCarrierShipping, false);
  assert.equal(custom.defaultCarrier, 'vtp');
  assert.equal(custom.enableOrderAlerts, false);
  assert.equal(custom.telegramChatId, '-100998877');
  assert.equal(custom.facebookPixelId, '123456789012345');
  assert.equal(custom.tiktokPixelId, 'C8ABC999');
  assert.equal(custom.gaMeasurementId, 'G-TEST12345');
});

test('mergeShopInfo populates and clamps wholesale tiers and customer notification flags', () => {
  const defaults = mergeShopInfo({});
  assert.equal(defaults.wholesale5DiscountPct, 20);
  assert.equal(defaults.wholesale10DiscountPct, 25);
  assert.equal(defaults.wholesale20DiscountPct, 30);
  assert.equal(defaults.enableAutoCustomerNotify, true);

  const custom = mergeShopInfo({
    wholesale5DiscountPct: 18,
    wholesale10DiscountPct: 24,
    wholesale20DiscountPct: 99,
    enableAutoCustomerNotify: false,
    notifyViaZaloZns: false,
  });
  assert.equal(custom.wholesale5DiscountPct, 18);
  assert.equal(custom.wholesale10DiscountPct, 24);
  assert.equal(custom.wholesale20DiscountPct, 60);
  assert.equal(custom.enableAutoCustomerNotify, false);
  assert.equal(custom.notifyViaZaloZns, false);
});

test('DEFAULT_SHOP_INFO satisfies validateShopInfoPayload and firestore.rules isValidShopInfo keys', async () => {
  const { readFileSync } = await import('node:fs');
  const { validateShopInfoPayload } = await import('./shopInfo');
  assert.equal(validateShopInfoPayload(DEFAULT_SHOP_INFO), null);
  assert.equal(validateShopInfoPayload({ ...DEFAULT_SHOP_INFO, brandName: 'A'.repeat(61) }) !== null, true);
  assert.equal(validateShopInfoPayload({ ...DEFAULT_SHOP_INFO, shippingFee: Number.NaN }) !== null, true);

  const rules = readFileSync('firestore.rules', 'utf8');
  const fnMatch = rules.match(/function isValidShopInfo\(d\) \{([\s\S]*?)\n    \}/);
  assert.ok(fnMatch, 'isValidShopInfo must exist in firestore.rules');
  const hasAll = [...fnMatch[1].match(/hasAll\(\[([\s\S]*?)\]\)/)![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const hasOnly = [...fnMatch[1].match(/hasOnly\(\[([\s\S]*?)\]\)/)![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const payloadKeys = [...Object.keys(DEFAULT_SHOP_INFO), 'updatedAt'];
  assert.deepEqual(payloadKeys.filter((k) => !hasOnly.includes(k)), []);
  assert.deepEqual(hasAll.filter((k) => !payloadKeys.includes(k)), []);
  assert.deepEqual(hasOnly.filter((k) => !payloadKeys.includes(k)), []);
});


