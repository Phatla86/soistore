import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order, Product } from '../types';
import { computeUnifiedSlowStock } from './slowStock';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: 'p1',
    sku: 'SOI-001',
    name: 'Áo thun Boxy 280GSM',
    category: 'unisex',
    price: 300000,
    costPrice: 120000,
    fit: 'Boxy',
    material: 'Cotton 280GSM',
    stock: 20,
    sizes: ['S', 'M', 'L'],
    colors: [{ name: 'Đen', hex: '#141413' }],
    imageUrl: '',
    description: '',
    featured: false,
    active: true,
    ratingAvg: 4.8,
    ratingCount: 10,
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: 'o1',
    orderCode: 'SOI-1001',
    userId: 'u1',
    customerName: 'Minh',
    customerPhone: '0901234567',
    customerEmail: 'minh@example.com',
    shippingAddress: 'Q1, HCM',
    note: '',
    paymentMethod: 'cod',
    paymentStatus: 'paid',
    paymentRef: '',
    voucherCode: '',
    trackingNote: '',
    status: 'delivered',
    items: [],
    subtotal: 300000,
    discount: 0,
    shippingFee: 0,
    total: 300000,
    createdAt: new Date('2026-12-20T00:00:00Z').toISOString(),
    ...overrides,
  };
}

test('computeUnifiedSlowStock classifies slow, fast, and steady stock consistently', () => {
  const nowMs = Date.parse('2026-12-26T00:00:00Z');
  const products: Product[] = [
    makeProduct({ id: 'slow-1', sku: 'SOI-SLOW', stock: 30, costPrice: 100000 }),
    makeProduct({ id: 'fast-1', sku: 'SOI-FAST', stock: 4, costPrice: 100000 }),
    makeProduct({ id: 'steady-1', sku: 'SOI-STD', stock: 10, costPrice: 100000 }),
    makeProduct({ id: 'inactive-1', sku: 'SOI-OFF', stock: 50, active: false }),
  ];

  const orders: Order[] = [
    makeOrder({
      id: 'o-fast',
      createdAt: new Date(nowMs - 5 * 86_400_000).toISOString(),
      items: [
        {
          productId: 'fast-1',
          name: 'Fast Tee',
          color: 'Đen',
          size: 'M',
          quantity: 12,
          price: 300000,
          imageUrl: '',
        },
        {
          productId: 'steady-1',
          name: 'Steady Tee',
          color: 'Đen',
          size: 'M',
          quantity: 10,
          price: 300000,
          imageUrl: '',
        },
      ],
    }),
    makeOrder({
      id: 'o-cancelled',
      status: 'cancelled',
      createdAt: new Date(nowMs - 2 * 86_400_000).toISOString(),
      items: [
        {
          productId: 'slow-1',
          name: 'Slow Tee',
          color: 'Đen',
          size: 'M',
          quantity: 20,
          price: 300000,
          imageUrl: '',
        },
      ],
    }),
  ];

  const report = computeUnifiedSlowStock(products, orders, { nowMs, windowDays: 30 });
  assert.equal(report.items.length, 3);
  assert.equal(report.slowCount, 1);
  assert.equal(report.fastCount, 1);
  assert.equal(report.slowItems[0].productId, 'slow-1');
  assert.equal(report.slowStockCapital, 3_000_000);
  assert.equal(report.totalStockUnits, 44);
  assert.equal(report.slowItems[0].suggestedDiscountPct, 25);
});
