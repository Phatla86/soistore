import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order } from '../types';
import { assessCodRisk, buildCustomerCrmProfiles, classifyCustomerTier } from './crm';

function makeOrder(partial: Partial<Order>): Order {
  return {
    id: partial.id || 'o1',
    orderCode: partial.orderCode || 'SOI-001',
    userId: partial.userId || 'guest',
    customerName: partial.customerName || 'Khách A',
    customerEmail: partial.customerEmail || 'a@example.com',
    customerPhone: partial.customerPhone || '0912345678',
    shippingAddress: partial.shippingAddress || 'Quận 1, TP.HCM',
    note: '',
    items: partial.items || [
      { productId: 'p1', name: 'Áo Tee', price: 300000, imageUrl: '/a.jpg', size: 'M', color: 'Đen', quantity: 1 },
    ],
    subtotal: partial.subtotal ?? 300000,
    discount: partial.discount ?? 0,
    shippingFee: partial.shippingFee ?? 0,
    total: partial.total ?? 300000,
    voucherCode: '',
    paymentMethod: partial.paymentMethod || 'cod',
    paymentStatus: partial.paymentStatus || 'unpaid',
    paymentRef: '',
    status: partial.status || 'pending',
    trackingNote: '',
    createdAt: partial.createdAt || '2026-12-20T10:00:00Z',
  };
}

test('classifyCustomerTier identifies new, loyal, vip, and wholesale customers', () => {
  assert.equal(classifyCustomerTier({ totalSpent: 300000, validOrdersCount: 1, totalItemsBought: 1, maxOrderQty: 1 }), 'new');
  assert.equal(classifyCustomerTier({ totalSpent: 900000, validOrdersCount: 2, totalItemsBought: 3, maxOrderQty: 2 }), 'loyal');
  assert.equal(classifyCustomerTier({ totalSpent: 5500000, validOrdersCount: 3, totalItemsBought: 8, maxOrderQty: 3 }), 'vip');
  assert.equal(classifyCustomerTier({ totalSpent: 1500000, validOrdersCount: 1, totalItemsBought: 6, maxOrderQty: 6 }), 'wholesale');
});

test('assessCodRisk flags phones with high cancellation rate or duplicate open COD orders', () => {
  const history: Order[] = [
    makeOrder({ id: '1', orderCode: 'SOI-A1', customerPhone: '0911222333', status: 'cancelled', paymentMethod: 'cod' }),
    makeOrder({ id: '2', orderCode: 'SOI-A2', customerPhone: '+84 911 222 333', status: 'cancelled', paymentMethod: 'cod' }),
    makeOrder({ id: '3', orderCode: 'SOI-A3', customerPhone: '0911222333', status: 'shipping', paymentMethod: 'cod' }),
  ];

  const highRisk = assessCodRisk(history, '0911222333', 'cod');
  assert.equal(highRisk.level, 'high');
  assert.equal(highRisk.cancelledOrders, 2);
  assert.equal(highRisk.openCodOrdersCount, 1);
  assert.equal(highRisk.requiresConfirmation, true);

  const dupCod = assessCodRisk(
    [makeOrder({ id: '4', orderCode: 'SOI-B1', customerPhone: '0988111222', status: 'pending', paymentMethod: 'cod' })],
    '0988111222',
    'cod',
  );
  assert.equal(dupCod.level, 'medium');
  assert.equal(dupCod.openCodOrdersCount, 1);
  assert.equal(dupCod.requiresConfirmation, true);

  const clean = assessCodRisk(history, '0909000999', 'cod');
  assert.equal(clean.level, 'low');
  assert.equal(clean.requiresConfirmation, false);
});

test('buildCustomerCrmProfiles aggregates normalized phones across orders and sorts by spend', () => {
  const profiles = buildCustomerCrmProfiles([
    makeOrder({
      id: '1',
      orderCode: 'SOI-1',
      customerName: 'Nguyễn Minh',
      customerPhone: '+84912345678',
      status: 'delivered',
      total: 3200000,
      items: [{ productId: 'p1', name: 'Áo', price: 320000, imageUrl: '/a.jpg', size: 'L', color: 'Đen', quantity: 10 }],
    }),
    makeOrder({
      id: '2',
      orderCode: 'SOI-2',
      customerName: 'Nguyễn Minh',
      customerPhone: '0912 345 678',
      status: 'delivered',
      total: 2200000,
      items: [{ productId: 'p1', name: 'Áo', price: 320000, imageUrl: '/a.jpg', size: 'M', color: 'Đen', quantity: 2 }],
    }),
    makeOrder({
      id: '3',
      orderCode: 'SOI-3',
      customerName: 'Trần Lan',
      customerPhone: '0977666555',
      status: 'cancelled',
      total: 300000,
    }),
  ]);

  assert.equal(profiles.length, 2);
  assert.equal(profiles[0].phone, '0912345678');
  assert.equal(profiles[0].tier, 'wholesale');
  assert.equal(profiles[0].totalSpent, 5400000);
  assert.equal(profiles[1].cancelledOrders, 1);
  assert.equal(profiles[1].codRisk.level, 'medium');
});
