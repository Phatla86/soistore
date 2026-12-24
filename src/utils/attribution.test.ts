import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateAttributionStats,
  formatAttributionLabel,
  parseAttributionFromUrl,
  sanitizePixelId,
} from './attribution';
import type { Order } from '../types';

test('parseAttributionFromUrl extracts UTM params, click IDs, and referrer domains', () => {
  const fb = parseAttributionFromUrl('?utm_source=facebook&utm_medium=cpc&utm_campaign=summer_sale');
  assert.equal(fb.utmSource, 'facebook');
  assert.equal(fb.utmMedium, 'cpc');
  assert.equal(fb.utmCampaign, 'summer_sale');

  const ttclid = parseAttributionFromUrl('?ttclid=abc123xyz');
  assert.equal(ttclid.utmSource, 'tiktok');
  assert.equal(ttclid.utmMedium, 'paid_social');

  const refZalo = parseAttributionFromUrl('', 'https://chat.zalo.me/thread/123');
  assert.equal(refZalo.utmSource, 'zalo');
  assert.equal(refZalo.referrer, 'chat.zalo.me');

  const direct = parseAttributionFromUrl('', '');
  assert.equal(direct.utmSource, 'direct');
});

test('formatAttributionLabel and aggregateAttributionStats summarize revenue by campaign', () => {
  assert.equal(
    formatAttributionLabel({ utmSource: 'facebook', utmMedium: 'cpc', utmCampaign: 'BoxyDrop', referrer: '' }),
    'Facebook · BoxyDrop',
  );
  assert.equal(formatAttributionLabel(undefined), 'Trực tiếp');

  const baseOrder: Omit<Order, 'id' | 'orderCode' | 'total' | 'status' | 'attribution'> = {
    userId: 'guest',
    customerName: 'Test',
    customerEmail: 't@example.com',
    customerPhone: '0912345678',
    shippingAddress: 'HCM',
    note: '',
    items: [],
    subtotal: 300000,
    discount: 0,
    shippingFee: 0,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    paymentRef: '',
    trackingNote: '',
  };

  const rows = aggregateAttributionStats([
    { ...baseOrder, id: '1', orderCode: 'SOI-1', total: 400000, status: 'delivered', attribution: { utmSource: 'facebook', utmMedium: 'cpc', utmCampaign: 'Summer', referrer: '' } },
    { ...baseOrder, id: '2', orderCode: 'SOI-2', total: 250000, status: 'pending', attribution: { utmSource: 'facebook', utmMedium: 'cpc', utmCampaign: 'Summer', referrer: '' } },
    { ...baseOrder, id: '3', orderCode: 'SOI-3', total: 999000, status: 'cancelled', attribution: { utmSource: 'tiktok', utmMedium: 'paid_social', utmCampaign: 'Live', referrer: '' } },
    { ...baseOrder, id: '4', orderCode: 'SOI-4', total: 350000, status: 'confirmed' },
  ]);

  assert.equal(rows.length, 2);
  assert.equal(rows[0].source, 'facebook');
  assert.equal(rows[0].ordersCount, 2);
  assert.equal(rows[0].revenue, 650000);
  assert.equal(rows[1].source, 'direct');
});

test('sanitizePixelId strips unsafe characters', () => {
  assert.equal(sanitizePixelId(' 1234567890<script> '), '1234567890script');
});
