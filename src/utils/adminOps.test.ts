import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order, Product } from '../types';
import {
  buildDailyDigestText,
  computeExpenseTotals,
  computePerSizeLowStock,
  computeStaffPerformance,
  computeTrueNetProfit,
  findOrderByScan,
  getNextOrderStatus,
  parseQrOrderPayload,
  sanitizeCustomerTags,
} from './adminOps';

const sampleOrder = (overrides: Partial<Order> = {}): Order => ({
  id: 'ord-1',
  orderCode: 'SOI-202501',
  userId: 'u1',
  customerName: 'Nguyễn An',
  customerEmail: 'an@example.com',
  customerPhone: '0901234567',
  shippingAddress: '123 Lê Lợi, Q1, HCM',
  note: '',
  items: [{ productId: 'p1', name: 'Áo Boxy', price: 250000, imageUrl: '', size: 'M', color: 'Đen', quantity: 2 }],
  subtotal: 500000,
  discount: 0,
  shippingFee: 0,
  total: 500000,
  voucherCode: '',
  paymentMethod: 'cod',
  paymentStatus: 'unpaid',
  paymentRef: '',
  status: 'pending',
  trackingNote: '',
  waybillCode: 'GHN8899',
  ...overrides,
});

test('getNextOrderStatus steps through pending -> confirmed -> shipping -> delivered', () => {
  assert.deepEqual(getNextOrderStatus('pending'), { status: 'confirmed', label: 'Xác nhận →' });
  assert.deepEqual(getNextOrderStatus('confirmed'), { status: 'shipping', label: 'Giao hàng →' });
  assert.deepEqual(getNextOrderStatus('shipping'), { status: 'delivered', label: 'Hoàn tất →' });
  assert.equal(getNextOrderStatus('delivered'), null);
  assert.equal(getNextOrderStatus('cancelled'), null);
});

test('parseQrOrderPayload and findOrderByScan locate orders by QR payload or waybill', () => {
  assert.deepEqual(parseQrOrderPayload('SOI:SOI-202501|GHN8899|COD:500000'), {
    orderCode: 'SOI-202501',
    waybillCode: 'GHN8899',
  });
  const orders = [sampleOrder()];
  assert.equal(findOrderByScan(orders, 'SOI:SOI-202501|GHN8899|COD:500000')?.id, 'ord-1');
  assert.equal(findOrderByScan(orders, 'ghn8899')?.id, 'ord-1');
  assert.equal(findOrderByScan(orders, 'UNKNOWN-999'), null);
});

test('computePerSizeLowStock reports exact color+size variants at or below threshold', () => {
  const products: Product[] = [
    {
      id: 'p1',
      sku: 'TEE-01',
      name: 'Heavy Tee',
      category: 'unisex',
      price: 250000,
      description: '',
      material: 'Cotton 280GSM',
      fit: 'Boxy',
      imageUrl: '',
      colors: [{ name: 'Đen', hex: '#111' }],
      sizes: ['S', 'M', 'L'],
      stock: 13,
      variantStock: { 'Đen__S': 1, 'Đen__M': 10, 'Đen__L': 2 },
      ratingAvg: 5,
      ratingCount: 1,
      featured: true,
      active: true,
    },
  ];
  const low = computePerSizeLowStock(products, 5);
  assert.equal(low.length, 2);
  assert.equal(low[0].size, 'S');
  assert.equal(low[0].stock, 1);
  assert.equal(low[1].size, 'L');
  assert.equal(low[1].stock, 2);
});

test('computeExpenseTotals and computeTrueNetProfit calculate real margins', () => {
  const totals = computeExpenseTotals([
    { category: 'ads_facebook', amount: 100000 },
    { category: 'ads_tiktok', amount: 50000 },
    { category: 'packaging', amount: 20000 },
    { category: 'shipping_subsidy', amount: 30000 },
    { category: 'other', amount: 10000 },
  ]);
  assert.equal(totals.adsTotal, 150000);
  assert.equal(totals.grandTotal, 210000);
  const net = computeTrueNetProfit(1000000, 400000, totals.grandTotal);
  assert.equal(net.grossProfit, 600000);
  assert.equal(net.trueNetProfit, 390000);
  assert.equal(net.trueMarginPct, 39);
});

test('computeStaffPerformance groups orders and ignores cancelled revenue', () => {
  const orders = [
    sampleOrder({ id: 'o1', total: 500000, status: 'delivered' }),
    sampleOrder({ id: 'o2', total: 300000, status: 'cancelled' }),
    sampleOrder({ id: 'o3', total: 250000, status: 'confirmed' }),
  ];
  const rows = computeStaffPerformance(orders, {
    o1: { orderId: 'o1', internalNote: '', internalPinned: false, followUpAt: '', processedByUid: 'nv1', processedByName: 'Lan Anh' },
    o2: { orderId: 'o2', internalNote: '', internalPinned: false, followUpAt: '', processedByUid: 'nv1', processedByName: 'Lan Anh' },
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].staffName, 'Lan Anh');
  assert.equal(rows[0].revenue, 500000);
  assert.equal(rows[0].cancelledCount, 1);
  assert.equal(rows[1].staffName, 'Chưa gắn NV');
});

test('sanitizeCustomerTags deduplicates and caps tags and buildDailyDigestText includes key KPIs', () => {
  assert.deepEqual(sanitizeCustomerTags(['Khách VIP', ' khách vip ', '  ', 'Khách sỉ']), [
    'Khách VIP',
    'Khách sỉ',
  ]);
  const text = buildDailyDigestText({
    brandName: 'SỢI Studio',
    dateLabel: '23/12/2026',
    todayOrdersCount: 5,
    todayRevenue: 1500000,
    totalExpenses: 300000,
    trueNetProfit: 450000,
    pendingOrdersCount: 2,
    highRiskCodCount: 1,
    pendingUniformsCount: 1,
    lowStockVariantCount: 4,
  });
  assert.ok(text.includes('SỢI Studio'));
  assert.ok(text.includes('1.500.000đ'));
  assert.ok(text.includes('Biến thể màu/size sắp hết hàng: 4'));
});
