import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeDeadStock,
  buildComparisonRows,
  buildPrintableOrderHtml,
  buildProductsCsv,
  computeCheckinBonus,
  computeCohortMetrics,
  computeDropCountdown,
  extractGsmFromMaterial,
  generateGiftCardCode,
  parseProductsCsv,
  smartMatchProduct,
  stripViAccents,
} from './features';
import type { Order, Product } from '../types';

const sampleProduct: Product = {
  id: 'p1',
  sku: 'SOI-BX-01',
  name: 'Áo Thun Boxy Đen Cổ Cao',
  category: 'unisex',
  price: 299000,
  costPrice: 120000,
  description: 'Form boxy rộng rãi, cotton dày dặn',
  material: '100% Cotton Organic 280GSM',
  fit: 'Boxy Unisex',
  imageUrl: 'https://example.com/a.jpg',
  colors: [{ name: 'Đen', hex: '#141413' }],
  sizes: ['S', 'M', 'L', 'XL'],
  stock: 40,
  ratingAvg: 4.9,
  ratingCount: 12,
  featured: true,
  active: true,
};

test('stripViAccents and smartMatchProduct match accent-insensitive multi-token queries', () => {
  assert.equal(stripViAccents('Áo Đen Tối Giản'), 'ao den toi gian');
  assert.equal(smartMatchProduct(sampleProduct, 'ao den 280gsm'), true);
  assert.equal(smartMatchProduct(sampleProduct, 'boxy cap doi'), true);
  assert.equal(smartMatchProduct(sampleProduct, 'baby tee hong'), false);
});

test('extractGsmFromMaterial extracts numeric fabric weight safely', () => {
  assert.equal(extractGsmFromMaterial('100% Cotton 280GSM'), 280);
  assert.equal(extractGsmFromMaterial('Cotton chải kỹ'), null);
});

test('buildComparisonRows returns aligned comparison rows', () => {
  const rows = buildComparisonRows([sampleProduct, { ...sampleProduct, id: 'p2', price: 320000 }]);
  const priceRow = rows.find((r) => r.label === 'Giá bán');
  assert.ok(priceRow);
  assert.equal(priceRow.values.length, 2);
  assert.notEqual(priceRow.values[0], priceRow.values[1]);
});

test('generateGiftCardCode produces normalized uppercase code', () => {
  const code = generateGiftCardCode(42);
  assert.match(code, /^GIFT-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
});

test('computeCheckinBonus scales across 7-day streak', () => {
  assert.equal(computeCheckinBonus(1), 5);
  assert.equal(computeCheckinBonus(3), 10);
  assert.equal(computeCheckinBonus(5), 15);
  assert.equal(computeCheckinBonus(7), 30);
});

test('computeDropCountdown handles active and expired windows', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');
  const active = computeDropCountdown('2026-12-23T02:03:04Z', now);
  assert.equal(active.active, true);
  assert.equal(active.days, 1);
  assert.equal(active.hours, 2);
  assert.equal(active.minutes, 3);
  assert.equal(active.seconds, 4);
  const expired = computeDropCountdown('2026-12-21T00:00:00Z', now);
  assert.equal(expired.active, false);
});

test('buildProductsCsv and parseProductsCsv roundtrip safely', () => {
  const csv = buildProductsCsv([sampleProduct]);
  const parsed = parseProductsCsv(csv);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, sampleProduct.name);
  assert.equal(parsed[0].price, 299000);
  assert.equal(parsed[0].category, 'unisex');
  assert.deepEqual(parsed[0].sizes, ['S', 'M', 'L', 'XL']);
});

test('computeCohortMetrics and analyzeDeadStock calculate accurate analytics', () => {
  const orders: Order[] = [
    {
      id: 'o1',
      orderCode: 'SOI-1',
      userId: 'u1',
      customerName: 'An',
      customerEmail: 'a@example.com',
      customerPhone: '0901234567',
      shippingAddress: 'HCM',
      note: '',
      items: [{ productId: 'p1', name: 'A', price: 299000, imageUrl: '', size: 'M', color: 'Đen', quantity: 1 }],
      subtotal: 299000,
      discount: 0,
      shippingFee: 0,
      total: 299000,
      voucherCode: '',
      paymentMethod: 'cod',
      paymentStatus: 'unpaid',
      paymentRef: '',
      status: 'delivered',
      trackingNote: '',
      createdAt: Date.now() - 86400 * 1000,
    },
    {
      id: 'o2',
      orderCode: 'SOI-2',
      userId: 'u1',
      customerName: 'An',
      customerEmail: 'a@example.com',
      customerPhone: '0901234567',
      shippingAddress: 'HCM',
      note: '',
      items: [{ productId: 'p1', name: 'A', price: 299000, imageUrl: '', size: 'L', color: 'Đen', quantity: 1 }],
      subtotal: 299000,
      discount: 0,
      shippingFee: 0,
      total: 299000,
      voucherCode: '',
      paymentMethod: 'vietqr',
      paymentStatus: 'paid',
      paymentRef: '',
      status: 'delivered',
      trackingNote: '',
      createdAt: Date.now(),
    },
  ];
  const cohort = computeCohortMetrics(orders);
  assert.equal(cohort.uniqueCustomers, 1);
  assert.equal(cohort.repeatCustomers, 1);
  assert.equal(cohort.repeatRatePct, 100);
  const dead = analyzeDeadStock([sampleProduct, { ...sampleProduct, id: 'p2', name: 'Tồn kho', stock: 50 }], orders);
  assert.equal(dead[0].product.id, 'p2');
});

test('buildPrintableOrderHtml escapes untrusted strings safely', () => {
  const order: Order = {
    id: 'o1',
    orderCode: 'SOI-999',
    userId: 'u1',
    customerName: '<script>alert(1)</script>',
    customerEmail: 'x@y.com',
    customerPhone: '0901112222',
    shippingAddress: '123 Test',
    note: '',
    items: [{ productId: 'p1', name: 'Áo', price: 100000, imageUrl: '', size: 'M', color: 'Đen', quantity: 1 }],
    subtotal: 100000,
    discount: 0,
    shippingFee: 0,
    total: 100000,
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'unpaid',
    paymentRef: '',
    status: 'confirmed',
    trackingNote: '',
  };
  const html = buildPrintableOrderHtml(order, 'SỢI Studio', 'HCM', '0901', 'a6');
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('THU HỘ (COD)'));
});

test('getPreOrderSizeRemaining and computePreOrderDeposit compute exact slots and balances', async () => {
  const { DEFAULT_PREORDER_DROPS, getPreOrderSizeRemaining, computePreOrderDeposit } = await import('./features');
  const drop = DEFAULT_PREORDER_DROPS[0];
  assert.equal(getPreOrderSizeRemaining(drop, 'S'), 9);
  assert.equal(getPreOrderSizeRemaining(drop, 'M'), 16);

  const dep = computePreOrderDeposit(389000, 150000, 2);
  assert.equal(dep.qty, 2);
  assert.equal(dep.retailTotal, 778000);
  assert.equal(dep.depositTotal, 300000);
  assert.equal(dep.remainingTotal, 478000);

  const codHold = computePreOrderDeposit(389000, 0, 1);
  assert.equal(codHold.depositTotal, 0);
  assert.equal(codHold.remainingTotal, 389000);
});

test('computeAffiliateAvailableCommission subtracts paid and pending payouts accurately', async () => {
  const { computeAffiliateAvailableCommission } = await import('./features');
  const summary = computeAffiliateAvailableCommission(
    { commissionTotal: 500000, commissionPaid: 120000 },
    [
      {
        id: 'p1',
        affiliateCode: 'KOL-LINHCHI',
        displayName: 'Linh Chi',
        amount: 100000,
        bankInfo: 'VCB',
        note: '',
        status: 'pending',
        createdAt: '2026-12-24T00:00:00Z',
      },
      {
        id: 'p2',
        affiliateCode: 'KOL-OTHER',
        displayName: 'Other',
        amount: 200000,
        bankInfo: 'TCB',
        note: '',
        status: 'pending',
        createdAt: '2026-12-24T00:00:00Z',
      },
    ],
    'KOL-LINHCHI',
  );
  assert.equal(summary.earned, 500000);
  assert.equal(summary.paid, 120000);
  assert.equal(summary.pending, 100000);
  assert.equal(summary.available, 280000);
});

test('normalizeAffiliateCode strips unsafe characters and uppercases cleanly', async () => {
  const { normalizeAffiliateCode } = await import('./features');
  assert.equal(normalizeAffiliateCode(' kol-minh_anh!@# '), 'KOL-MINH_ANH');
  assert.equal(normalizeAffiliateCode('  ab  '), 'AB');
});

test('canDeleteStaffMember enforces owner-only and protects self/bootstrap accounts', async () => {
  const { canDeleteStaffMember } = await import('./features');
  const owner = { uid: 'uid-owner', email: 'owner@shop.vn', isBootstrapAdmin: true };
  const manager = { uid: 'uid-mgr', email: 'mgr@shop.vn', isBootstrapAdmin: false };
  const staff = { uid: 'uid-staff', email: 'staff@shop.vn' };

  assert.deepEqual(canDeleteStaffMember(staff, owner, 'owner@shop.vn'), { allowed: true });
  assert.equal(canDeleteStaffMember(staff, manager, 'owner@shop.vn').allowed, false);
  assert.equal(canDeleteStaffMember({ uid: 'uid-owner', email: 'other@shop.vn' }, owner, 'owner@shop.vn').allowed, false);
  assert.equal(canDeleteStaffMember({ uid: 'uid-other', email: 'OWNER@shop.vn' }, owner, 'owner@shop.vn').allowed, false);
  assert.equal(canDeleteStaffMember({ uid: '   ', email: 'staff@shop.vn' }, owner, 'owner@shop.vn').allowed, false);
});

test('classifyAffiliateOrderOutcome separates earned, pending, and cancelled/refunded orders strictly', async () => {
  const { classifyAffiliateOrderOutcome } = await import('./features');
  assert.equal(classifyAffiliateOrderOutcome('delivered', 'paid'), 'earned');
  assert.equal(classifyAffiliateOrderOutcome('delivered', 'unpaid'), 'earned');
  assert.equal(classifyAffiliateOrderOutcome('pending', 'unpaid'), 'pending');
  assert.equal(classifyAffiliateOrderOutcome('confirmed', 'paid'), 'pending');
  assert.equal(classifyAffiliateOrderOutcome('shipping', 'unpaid'), 'pending');
  assert.equal(classifyAffiliateOrderOutcome('cancelled', 'unpaid'), 'cancelled');
  assert.equal(classifyAffiliateOrderOutcome('cancelled', 'paid'), 'cancelled');
  assert.equal(classifyAffiliateOrderOutcome('delivered', 'refunded'), 'cancelled');
  assert.equal(classifyAffiliateOrderOutcome('failed', 'unpaid'), 'cancelled');
});

test('recomputeAffiliateStatFromOrders counts only delivered non-refunded orders as earned commission', async () => {
  const { recomputeAffiliateStatFromOrders, computeAffiliateAvailableCommission } = await import('./features');
  const baseStat = {
    code: 'KOL-PHATLA',
    displayName: 'Phát La',
    commissionRatePct: 10,
    clicks: 20,
    orders: 99,
    revenueTotal: 99999999,
    commissionTotal: 9999999,
    commissionPaid: 10000,
    updatedAt: '2026-12-24T00:00:00.000Z',
  };

  const recomputed = recomputeAffiliateStatFromOrders(
    baseStat,
    [
      { orderCode: 'SOI-001', orderTotal: 500000, status: 'delivered', paymentStatus: 'paid', createdAt: '2026-12-20T00:00:00Z' },
      // Duplicate orderCode should deduplicate and use latest status (cancelled -> 0₫)
      { orderCode: 'SOI-002', orderTotal: 400000, status: 'delivered', paymentStatus: 'paid', createdAt: '2026-12-21T00:00:00Z' },
      { orderCode: 'soi-002', orderTotal: 400000, status: 'cancelled', paymentStatus: 'unpaid', createdAt: '2026-12-21T00:00:00Z' },
      { orderCode: 'SOI-003', orderTotal: 300000, status: 'shipping', paymentStatus: 'unpaid', createdAt: '2026-12-22T00:00:00Z' },
      { orderCode: 'SOI-004', orderTotal: 600000, status: 'delivered', paymentStatus: 'refunded', createdAt: '2026-12-23T00:00:00Z' },
    ],
    '2026-12-24T01:00:00.000Z',
  );

  assert.equal(recomputed.totalReferredOrders, 4);
  assert.equal(recomputed.orders, 1);
  assert.equal(recomputed.pendingOrders, 1);
  assert.equal(recomputed.cancelledOrders, 2);
  assert.equal(recomputed.revenueTotal, 500000);
  assert.equal(recomputed.pendingRevenueTotal, 300000);
  assert.equal(recomputed.commissionTotal, 50000);
  assert.equal(recomputed.pendingCommissionTotal, 30000);

  const cancelledRow = recomputed.orderLedger?.find((o) => o.orderCode === 'SOI-002');
  const refundedRow = recomputed.orderLedger?.find((o) => o.orderCode === 'SOI-004');
  assert.equal(cancelledRow?.commission, 0);
  assert.equal(cancelledRow?.outcome, 'cancelled');
  assert.equal(refundedRow?.commission, 0);
  assert.equal(refundedRow?.outcome, 'cancelled');

  // Withdrawable commission excludes pending and cancelled/refunded orders
  const available = computeAffiliateAvailableCommission(recomputed, [], 'KOL-PHATLA');
  assert.equal(available.earned, 50000);
  assert.equal(available.available, 40000);
});

test('computeChecklistProgress calculates done/remaining/percentage cleanly', async () => {
  const { computeChecklistProgress, DEFAULT_ADMIN_CHECKLIST } = await import('./features');
  assert.deepEqual(computeChecklistProgress([]), { total: 0, done: 0, remaining: 0, pct: 0 });
  const sample = DEFAULT_ADMIN_CHECKLIST.slice(0, 4).map((item, idx) => ({
    ...item,
    completed: idx < 2,
  }));
  assert.deepEqual(computeChecklistProgress(sample), { total: 4, done: 2, remaining: 2, pct: 50 });
});



