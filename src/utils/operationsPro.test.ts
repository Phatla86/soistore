import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order, Product } from '../types';
import {
  buildGroupOrderCsv,
  buildPackingProofUrl,
  computeDeadStockItems,
  computeEnhancedCodRisk,
  computeGroupOrderSummary,
  computePerProductNetProfit,
  computePostPurchaseFollowUps,
  extractGroupCodeFromSearch,
  sanitizeGroupCode,
} from './operationsPro';

const baseProduct: Product = {
  id: 'prod-1',
  sku: 'SOI-01',
  name: 'Áo Boxy Heavy 280',
  category: 'unisex',
  price: 300000,
  costPrice: 120000,
  description: 'Cotton 280GSM',
  material: 'Cotton 280GSM',
  fit: 'Boxy',
  imageUrl: 'https://example.com/1.jpg',
  colors: [{ name: 'Đen', hex: '#111111' }],
  sizes: ['S', 'M', 'L', 'XL'],
  stock: 20,
  ratingAvg: 5,
  ratingCount: 3,
  featured: true,
  active: true,
};

const baseOrder = (overrides: Partial<Order> = {}): Order => ({
  id: 'ord-1',
  orderCode: 'SOI-1001',
  userId: 'u1',
  customerName: 'Nguyễn An',
  customerEmail: 'an@example.com',
  customerPhone: '0901234567',
  shippingAddress: '123 Lê Lợi, Phường Bến Nghé, Quận 1, TP.HCM',
  note: '',
  items: [
    {
      productId: 'prod-1',
      name: 'Áo Boxy Heavy 280',
      price: 300000,
      costPrice: 120000,
      imageUrl: 'https://example.com/1.jpg',
      size: 'M',
      color: 'Đen',
      quantity: 2,
    },
  ],
  subtotal: 600000,
  discount: 50000,
  shippingFee: 0,
  total: 550000,
  voucherCode: 'SOI50',
  paymentMethod: 'cod',
  paymentStatus: 'unpaid',
  paymentRef: '',
  status: 'pending',
  trackingNote: '',
  createdAt: Date.now() - 5 * 86_400_000,
  updatedAt: Date.now() - 5 * 86_400_000,
  ...overrides,
});

test('sanitizeGroupCode and extractGroupCodeFromSearch normalize group codes safely', () => {
  assert.equal(sanitizeGroupCode(' grp-ab12! '), 'GRP-AB12');
  assert.equal(extractGroupCodeFromSearch('?group=grp-7788&foo=1'), 'GRP-7788');
  assert.equal(extractGroupCodeFromSearch('?group=ab'), '');
});

test('computeGroupOrderSummary applies wholesale tiers and tracks size matrix', () => {
  const summary = computeGroupOrderSummary(
    {
      unitPrice: 300000,
      items: [
        { id: '1', name: 'An', phone: '0901111111', color: 'Đen', size: 'M', quantity: 2, paid: true, createdAt: '' },
        { id: '2', name: 'Bình', phone: '0902222222', color: 'Đen', size: 'L', quantity: 3, paid: false, createdAt: '' },
      ],
    },
    { wholesale5DiscountPct: 20, wholesale10DiscountPct: 25, wholesale20DiscountPct: 30 },
  );
  assert.equal(summary.totalQty, 5);
  assert.equal(summary.discountPct, 20);
  assert.equal(summary.unitPriceAfterDiscount, 240000);
  assert.equal(summary.finalTotal, 1200000);
  assert.equal(summary.sizeBreakdown.M, 2);
  assert.equal(summary.sizeBreakdown.L, 3);
});

test('buildGroupOrderCsv outputs UTF-8 BOM CSV with formula neutralization', () => {
  const csv = buildGroupOrderCsv({
    id: 'g1',
    code: 'GRP-TEST',
    productId: 'prod-1',
    productName: 'Áo Boxy',
    productImageUrl: '',
    unitPrice: 200000,
    colors: ['Đen'],
    sizes: ['M'],
    organizerName: 'An',
    organizerPhone: '0901234567',
    organizationName: 'Lớp 12A',
    note: '',
    status: 'open',
    items: [
      { id: '1', name: '=CMD()', phone: '0901111111', color: 'Đen', size: 'M', quantity: 1, paid: false, createdAt: '' },
    ],
    createdAt: '',
    updatedAt: '',
  });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes(`"'=CMD()"`));
});

test('computeEnhancedCodRisk flags high-value COD and incomplete addresses', () => {
  const risky = baseOrder({
    total: 1600000,
    shippingAddress: 'Hà Nội',
    paymentMethod: 'cod',
  });
  const result = computeEnhancedCodRisk([risky], risky);
  assert.equal(result.level, 'high');
  assert.equal(result.requiresCallConfirm, true);
  assert.ok(result.reasons.length >= 2);

  const prepaid = baseOrder({ paymentMethod: 'vietqr', total: 2000000, shippingAddress: 'HN' });
  assert.equal(computeEnhancedCodRisk([prepaid], prepaid).level, 'low');
});

test('computePerProductNetProfit subtracts COGS, discounts, expenses, and KOL commission', () => {
  const orders = [
    baseOrder({ referralCode: 'KOL-TEST', status: 'delivered' }),
    baseOrder({ id: 'ord-2', status: 'cancelled' }),
  ];
  const rows = computePerProductNetProfit([baseProduct], orders, [{ amount: 50000 }], 10);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].unitsSold, 2);
  assert.equal(rows[0].returnedOrCancelledUnits, 2);
  assert.equal(rows[0].cogs, 240000);
  assert.equal(rows[0].allocatedExpenses, 50000);
  assert.equal(rows[0].estimatedCommission, 55000); // 10% of (600k - 50k)
  assert.equal(rows[0].netProfit, 205000);
  assert.equal(rows[0].status, 'healthy');
});

test('computePostPurchaseFollowUps picks delivered orders between 3 and 30 days', () => {
  const now = Date.now();
  const orders = [
    baseOrder({ id: 'o1', orderCode: 'SOI-1', status: 'delivered', updatedAt: now - 4 * 86_400_000 }),
    baseOrder({ id: 'o2', orderCode: 'SOI-2', status: 'delivered', updatedAt: now - 1 * 86_400_000 }),
    baseOrder({ id: 'o3', orderCode: 'SOI-3', status: 'shipping', updatedAt: now - 5 * 86_400_000 }),
  ];
  const list = computePostPurchaseFollowUps(orders, 'SỢI Studio', now, 3, 30);
  assert.equal(list.length, 1);
  assert.equal(list[0].orderCode, 'SOI-1');
  assert.ok(list[0].mailtoHref.startsWith('mailto:'));
});

test('computeDeadStockItems flags active products with >= 5 units unsold >= 30 days', () => {
  const now = Date.now();
  const oldProd: Product = { ...baseProduct, id: 'old-p', stock: 10, createdAt: now - 50 * 86_400_000 };
  const freshProd: Product = { ...baseProduct, id: 'new-p', stock: 10, createdAt: now - 10 * 86_400_000 };
  const dead = computeDeadStockItems([oldProd, freshProd], [], now, 30);
  assert.equal(dead.length, 1);
  assert.equal(dead[0].productId, 'old-p');
  assert.equal(dead[0].capitalTied, 1200000);
  assert.equal(dead[0].suggestedDiscountPct, 25);
});

test('buildPackingProofUrl builds dedicated /staff scanner link', () => {
  assert.equal(
    buildPackingProofUrl('https://soistudio.vn/', 'soi-1234'),
    'https://soistudio.vn/staff?scan=SOI-1234',
  );
});
