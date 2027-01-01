import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../../src/types';
import { FREESHIP_THRESHOLD_VND } from '../../src/utils/commerce';
import {
  calculateShippingFee,
  CarrierNotConfiguredError,
  createShipmentOrder,
  getCarrierAvailability,
} from './shippingCarrier';

function buildSampleOrder(): Order {
  return {
    id: 'ord-test-1',
    orderCode: 'SOI-TEST01',
    userId: 'usr-1',
    customerName: 'Nguyen Van A',
    customerEmail: 'a@example.com',
    customerPhone: '0909123456',
    shippingAddress: '123 Le Loi, Quan 1, TP. Ho Chi Minh',
    shippingProvince: 'TP. Hồ Chí Minh',
    shippingDistrict: 'Quận 1',
    note: '',
    items: [
      {
        productId: 'p1',
        name: 'Basic Cotton Tee',
        price: 299000,
        imageUrl: '/uploads/tee.jpg',
        size: 'L',
        color: 'Đen',
        quantity: 1,
      },
    ],
    subtotal: 299000,
    discount: 0,
    shippingFee: 30000,
    total: 329000,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    paymentRef: '',
    status: 'confirmed',
    trackingNote: '',
  };
}

test('calculateShippingFee falls back cleanly to flat-rate logic and FREESHIP_THRESHOLD_VND when carrier env vars are absent', async () => {
  const prevGhnToken = process.env.GHN_API_TOKEN;
  const prevGhnShop = process.env.GHN_SHOP_ID;
  const prevGhtkToken = process.env.GHTK_API_TOKEN;
  delete process.env.GHN_API_TOKEN;
  delete process.env.GHN_SHOP_ID;
  delete process.env.GHTK_API_TOKEN;

  try {
    const availability = getCarrierAvailability();
    assert.equal(availability.ghnEnabled, false);
    assert.equal(availability.ghtkEnabled, false);
    assert.equal(availability.anyEnabled, false);

    // Below FREESHIP_THRESHOLD_VND (499,000 VND) -> flat rate applies
    const underThreshold = await calculateShippingFee({
      subtotalVnd: 299000,
      carrier: 'ghn',
      province: 'HCM',
    });
    assert.equal(underThreshold.source, 'flat_fallback');
    assert.equal(underThreshold.freeShipApplied, false);
    assert.ok(underThreshold.feeVnd > 0);

    // At or above FREESHIP_THRESHOLD_VND (499,000 VND) -> free shipping
    const atThreshold = await calculateShippingFee({
      subtotalVnd: FREESHIP_THRESHOLD_VND,
      carrier: 'ghtk',
      province: 'HN',
    });
    assert.equal(atThreshold.source, 'flat_fallback');
    assert.equal(atThreshold.freeShipApplied, true);
    assert.equal(atThreshold.feeVnd, 0);
  } finally {
    if (prevGhnToken !== undefined) process.env.GHN_API_TOKEN = prevGhnToken;
    if (prevGhnShop !== undefined) process.env.GHN_SHOP_ID = prevGhnShop;
    if (prevGhtkToken !== undefined) process.env.GHTK_API_TOKEN = prevGhtkToken;
  }
});

test('createShipmentOrder throws CarrierNotConfiguredError instead of fabricating tracking codes when env vars are unset', async () => {
  const prevGhnToken = process.env.GHN_API_TOKEN;
  const prevGhnShop = process.env.GHN_SHOP_ID;
  const prevGhtkToken = process.env.GHTK_API_TOKEN;
  delete process.env.GHN_API_TOKEN;
  delete process.env.GHN_SHOP_ID;
  delete process.env.GHTK_API_TOKEN;

  try {
    const sampleOrder = buildSampleOrder();

    await assert.rejects(
      () => createShipmentOrder({ order: sampleOrder, carrier: 'ghn' }),
      (err: unknown) => err instanceof CarrierNotConfiguredError && err.carrier === 'ghn',
    );

    await assert.rejects(
      () => createShipmentOrder({ order: sampleOrder, carrier: 'ghtk' }),
      (err: unknown) => err instanceof CarrierNotConfiguredError && err.carrier === 'ghtk',
    );
  } finally {
    if (prevGhnToken !== undefined) process.env.GHN_API_TOKEN = prevGhnToken;
    if (prevGhnShop !== undefined) process.env.GHN_SHOP_ID = prevGhnShop;
    if (prevGhtkToken !== undefined) process.env.GHTK_API_TOKEN = prevGhtkToken;
  }
});
