import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCarrierShippingQuote,
  findProvince,
  formatCarrierLabel,
  generateWaybillCode,
  getCarrierTrackingUrl,
  normalizeCarrier,
} from './shipping';
import type { Voucher } from '../types';

test('normalizeCarrier & formatCarrierLabel normalize safely', () => {
  assert.equal(normalizeCarrier('ghn'), 'ghn');
  assert.equal(normalizeCarrier('ghtk'), 'ghtk');
  assert.equal(normalizeCarrier('vtp'), 'vtp');
  assert.equal(normalizeCarrier('unknown'), 'standard');
  assert.equal(formatCarrierLabel('ghn'), 'GHN');
  assert.equal(formatCarrierLabel('vtp'), 'Viettel Post');
  assert.equal(formatCarrierLabel(undefined), 'Tiêu chuẩn');
});

test('findProvince resolves codes, Vietnamese names, and fallbacks', () => {
  assert.equal(findProvince('HCM').zone, 'hcm');
  assert.equal(findProvince('Hà Nội').zone, 'hn');
  assert.equal(findProvince('Thành phố Đà Nẵng').zone, 'central');
  assert.equal(findProvince('').code, 'HCM');
});

test('calculateCarrierShippingQuote computes regional tariffs, freeShipThreshold, and freeship vouchers', () => {
  const hcmGhtk = calculateCarrierShippingQuote({
    subtotal: 300000,
    carrier: 'ghtk',
    province: 'HCM',
    baseShippingFee: 30000,
    freeShipThreshold: 499000,
  });
  assert.equal(hcmGhtk.shippingFee, 20000);
  assert.equal(hcmGhtk.freeShipApplied, false);

  const hnGhn = calculateCarrierShippingQuote({
    subtotal: 300000,
    carrier: 'ghn',
    province: 'HN',
    baseShippingFee: 30000,
    freeShipThreshold: 499000,
  });
  assert.equal(hnGhn.shippingFee, 34000);
  assert.equal(hnGhn.zone, 'hn');

  const freeThreshold = calculateCarrierShippingQuote({
    subtotal: 500000,
    carrier: 'ghn',
    province: 'HN',
    baseShippingFee: 30000,
    freeShipThreshold: 499000,
  });
  assert.equal(freeThreshold.shippingFee, 0);
  assert.equal(freeThreshold.freeShipApplied, true);

  const freeshipVoucher: Voucher = {
    id: 'v-fs',
    code: 'FREESHIP30',
    title: 'Freeship',
    description: '',
    discountType: 'freeship',
    discountValue: 30000,
    minOrderAmount: 200000,
    maxDiscountAmount: 25000,
    usageLimit: 100,
    usedCount: 0,
    active: true,
    expiresAt: '2029-12-31T00:00:00Z',
  };
  const withVoucher = calculateCarrierShippingQuote({
    subtotal: 300000,
    carrier: 'ghn',
    province: 'HN',
    baseShippingFee: 30000,
    freeShipThreshold: 499000,
    voucher: freeshipVoucher,
  });
  assert.equal(withVoucher.shippingFee, 9000);
});

test('generateWaybillCode & getCarrierTrackingUrl produce valid tracking outputs', () => {
  const code = generateWaybillCode('ghn', 'SOI-AB12CD');
  assert.match(code, /^GHN-AB12CD\d{4}$/);
  assert.equal(
    getCarrierTrackingUrl('ghn', code),
    `https://donhang.ghn.vn/?order_code=${encodeURIComponent(code)}`,
  );
  assert.equal(getCarrierTrackingUrl('ghtk', 'GHTK-123'), 'https://i.ghtk.vn/GHTK-123');
  assert.equal(getCarrierTrackingUrl('standard', 'SOIEX-123'), null);
});
