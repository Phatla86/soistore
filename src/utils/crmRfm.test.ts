import assert from 'node:assert/strict';
import test from 'node:test';
import type { Order } from '../types';
import { UTF8_BOM } from './csvExport';
import {
  aggregateRfmCustomers,
  buildRfmCsvContent,
  classifyRfmSegment,
  computeRfmSummary,
  filterEligibleRecipients,
} from './crmRfm';

const NOW_MS = Date.parse('2026-12-31T10:00:00.000Z');

function makeOrder(partial: Partial<Order> & { id: string; customerPhone: string; total: number; createdAt: string }): Order {
  return {
    id: partial.id,
    orderCode: partial.orderCode ?? partial.id.toUpperCase(),
    userId: '',
    customerName: partial.customerName ?? 'Khách hàng',
    customerPhone: partial.customerPhone,
    customerEmail: partial.customerEmail ?? '',
    shippingAddress: 'TP.HCM',
    items: [],
    subtotal: partial.total,
    discount: 0,
    shippingFee: 0,
    total: partial.total,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    paymentRef: '',
    note: '',
    trackingNote: '',
    status: partial.status ?? 'delivered',
    createdAt: partial.createdAt,
  };
}

test('classifyRfmSegment classifies VIP, At-Risk, Repeat, and New deterministically', () => {
  assert.equal(classifyRfmSegment({ totalOrders: 3, lifetimeValue: 900000, daysSinceLastOrder: 10 }), 'vip');
  assert.equal(classifyRfmSegment({ totalOrders: 1, lifetimeValue: 2500000, daysSinceLastOrder: 80 }), 'vip');
  assert.equal(classifyRfmSegment({ totalOrders: 2, lifetimeValue: 700000, daysSinceLastOrder: 60 }), 'at_risk');
  assert.equal(classifyRfmSegment({ totalOrders: 2, lifetimeValue: 700000, daysSinceLastOrder: 20 }), 'repeat');
  assert.equal(classifyRfmSegment({ totalOrders: 1, lifetimeValue: 390000, daysSinceLastOrder: 5 }), 'new');
});

test('aggregateRfmCustomers excludes cancelled orders and merges by normalized phone', () => {
  const orders: Order[] = [
    makeOrder({ id: 'o1', customerName: 'Anh VIP', customerPhone: '0901 111 111', customerEmail: 'vip@example.com', total: 800000, createdAt: '2026-12-20T10:00:00.000Z' }),
    makeOrder({ id: 'o2', customerName: 'Anh VIP', customerPhone: '+84901111111', total: 700000, createdAt: '2026-12-25T10:00:00.000Z' }),
    makeOrder({ id: 'o3', customerName: 'Anh VIP', customerPhone: '0901111111', total: 600000, createdAt: '2026-12-29T10:00:00.000Z' }),
    makeOrder({ id: 'o4', customerName: 'Cancelled', customerPhone: '0901111111', total: 5000000, status: 'cancelled', createdAt: '2026-12-30T10:00:00.000Z' }),
    makeOrder({ id: 'o5', customerName: 'Chị Repeat', customerPhone: '0902222222', customerEmail: 'repeat@example.com', total: 400000, createdAt: '2026-12-10T10:00:00.000Z' }),
    makeOrder({ id: 'o6', customerName: 'Chị Repeat', customerPhone: '0902222222', total: 450000, createdAt: '2026-12-28T10:00:00.000Z' }),
    makeOrder({ id: 'o7', customerName: 'Anh AtRisk', customerPhone: '0903333333', customerEmail: 'atrisk@example.com', total: 390000, createdAt: '2026-10-01T10:00:00.000Z' }),
    makeOrder({ id: 'o8', customerName: 'Bạn New', customerPhone: '0904444444', total: 290000, createdAt: '2026-12-30T10:00:00.000Z' }),
  ];

  const profiles = aggregateRfmCustomers(orders, NOW_MS);
  assert.equal(profiles.length, 4);
  const summary = computeRfmSummary(profiles);
  assert.equal(summary.segments.vip.count, 1);
  assert.equal(summary.segments.vip.revenue, 2100000);
  assert.equal(summary.segments.repeat.count, 1);
  assert.equal(summary.segments.at_risk.count, 1);
  assert.equal(summary.segments.new.count, 1);

  const vipRecipients = filterEligibleRecipients(profiles, 'vip');
  assert.deepEqual(vipRecipients, [{ email: 'vip@example.com', name: 'Anh VIP' }]);

  const csvVi = buildRfmCsvContent(profiles, 'vi');
  assert.ok(csvVi.startsWith(UTF8_BOM));
  assert.ok(csvVi.includes('Phân nhóm RFM'));
  assert.ok(csvVi.includes('Anh VIP'));

  const csvEn = buildRfmCsvContent(profiles, 'en');
  assert.ok(csvEn.startsWith(UTF8_BOM));
  assert.ok(csvEn.includes('RFM Segment'));
});
