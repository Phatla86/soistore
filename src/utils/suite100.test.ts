import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SUITE_100_FEATURES,
  SUITE100_ARRAY_SECTION_KEYS,
  buildFacebookCatalogCsv,
  checkFraudRiskScore,
  computeBomUnitCost,
  computeBreakEvenRevenue,
  computeBuyXGetYDiscount,
  computeCashflowForecast,
  computeCurrencyDisplay,
  computeCustomerBadges,
  computeGiftProgress,
  computeNegativeMarginAlert,
  computePnlStatement,
  computeWavePickingList,
  createDefaultSuite100State,
  estimateDeliveryWindow,
  parseCodReconciliationCsv,
  recommendSizeFromFitProfile,
  runDataHealthCheck,
  sanitizeSuite100RbacMatrix,
  sanitizeSuite100Settings,
  sanitizeSuite100State,
  stripUnsafeObjectKeys,
} from './suite100';
import type { Order, Product } from '../types';

test('SUITE_100_FEATURES contains exactly 100 unique numbered features', () => {
  assert.equal(SUITE_100_FEATURES.length, 100);
  const nums = new Set(SUITE_100_FEATURES.map((f) => f.num));
  const codes = new Set(SUITE_100_FEATURES.map((f) => f.code));
  assert.equal(nums.size, 100);
  assert.equal(codes.size, 100);
  assert.equal(Math.min(...nums), 1);
  assert.equal(Math.max(...nums), 100);
});

test('computeGiftProgress calculates unlocked and next tier accurately', () => {
  const tiers = [
    { id: '1', threshold: 300000, label: 'Tất', reward: '1 tất' },
    { id: '2', threshold: 700000, label: 'Tote', reward: '1 tote' },
  ];
  const res = computeGiftProgress(450000, tiers);
  assert.equal(res.unlocked.length, 1);
  assert.equal(res.nextTier?.id, '2');
  assert.equal(res.remaining, 250000);
});

test('computeBuyXGetYDiscount selects best eligible rule', () => {
  const rules = [
    { id: '1', title: '2 giảm 10%', minQty: 2, discountType: 'pct_nth' as const, discountValue: 10, active: true },
    { id: '2', title: '4 giảm 100k', minQty: 4, discountType: 'fixed' as const, discountValue: 100000, active: true },
  ];
  const two = computeBuyXGetYDiscount([{ unitPrice: 300000, quantity: 2 }], rules);
  assert.equal(two.discount, 30000);
  const four = computeBuyXGetYDiscount([{ unitPrice: 300000, quantity: 4 }], rules);
  assert.equal(four.discount, 100000);
});

test('recommendSizeFromFitProfile respects fit preference and dimensions', () => {
  const slim = recommendSizeFromFitProfile({ heightCm: 170, weightKg: 62, fitPref: 'slim' });
  const over = recommendSizeFromFitProfile({ heightCm: 170, weightKg: 62, fitPref: 'oversized' });
  assert.notEqual(slim, over);
});

test('estimateDeliveryWindow returns faster ETA for HCMC', () => {
  assert.equal(estimateDeliveryWindow('TP. Hồ Chí Minh').daysLabel, '1–2 ngày');
  assert.equal(estimateDeliveryWindow('Lào Cai').daysLabel, '3–5 ngày');
});

test('computeNegativeMarginAlert flags unprofitable order combinations', () => {
  const alert = computeNegativeMarginAlert({
    unitPrice: 250000,
    unitCost: 150000,
    voucherDiscount: 100000,
    shippingSubsidy: 30000,
    affiliateRatePct: 10,
  });
  assert.equal(alert.isNegative, true);
  assert.ok(alert.netProfit < 0);
});

test('parseCodReconciliationCsv detects match, short, and missing orders', () => {
  const csv = 'MaDon,COD\nSOI-1,300000\nSOI-2,250000\nSOI-99,100000';
  const rows = parseCodReconciliationCsv(csv, [
    { orderCode: 'SOI-1', total: 300000, paymentMethod: 'cod' },
    { orderCode: 'SOI-2', total: 300000, paymentMethod: 'cod' },
  ]);
  assert.equal(rows[0].status, 'match');
  assert.equal(rows[1].status, 'short');
  assert.equal(rows[1].diff, -50000);
  assert.equal(rows[2].status, 'missing');
});

test('computeBomUnitCost, P&L, cashflow, break-even, currency and fraud score', () => {
  assert.equal(
    computeBomUnitCost({ fabricCost: 60000, sewingCost: 25000, trimCost: 5000, printCost: 0, packagingCost: 10000 }),
    100000,
  );
  const pnl = computePnlStatement({
    revenue: 100_000_000,
    cogs: 40_000_000,
    shippingAndPack: 5_000_000,
    adSpend: 15_000_000,
    affiliateCommission: 5_000_000,
    fixedCosts: 15_000_000,
    payroll: 10_000_000,
  });
  assert.equal(pnl.netProfit, 10_000_000);
  assert.equal(computeBreakEvenRevenue(20_000_000, 50), 40_000_000);
  const cf = computeCashflowForecast({
    openingCash: 50_000_000,
    pendingCod: 20_000_000,
    expectedMonthlyRev: 100_000_000,
    supplierDebtsDue: 10_000_000,
    fixedMonthlyCosts: 20_000_000,
  });
  assert.ok(cf.d30 > 0);
  assert.equal(computeCurrencyDisplay(254000, 'USD', { usdRate: 25400, jpyRate: 165, krwRate: 18 }), '$10.00');
  assert.equal(checkFraudRiskScore({ total: 2_500_000, recentOrdersSamePhone: 4, cancelRatePct: 35, isCod: true }).level, 'high');
});

test('wave picking, badges, data health and catalog CSV work properly', () => {
  const sampleOrder = {
    id: 'o1',
    orderCode: 'SOI-1',
    status: 'pending',
    total: 300000,
    paymentMethod: 'cod',
    items: [{ productId: 'p1', name: 'Boxy Tee', color: 'Đen', size: 'L', quantity: 2, unitPrice: 150000 }],
    customerName: 'A',
    customerPhone: '0900000000',
  } as unknown as Order;
  const sampleProduct = {
    id: 'p1',
    name: 'Boxy Tee',
    sku: 'BT-1',
    price: 300000,
    costPrice: 120000,
    imageUrl: 'https://example.com/a.jpg',
    stock: { 'Đen_L': 5 },
    active: true,
    description: 'Heavy',
    material: 'Cotton',
  } as unknown as Product;
  assert.equal(computeWavePickingList([sampleOrder])[0].totalQty, 2);
  assert.ok(computeCustomerBadges([sampleOrder], 1).length >= 2);
  assert.equal(runDataHealthCheck([sampleProduct], [sampleOrder]).every((x) => x.severity === 'ok'), true);
  assert.match(buildFacebookCatalogCsv([sampleProduct]), /BT-1/);
});

test('stripUnsafeObjectKeys removes prototype-pollution keys and handles non-objects', () => {
  const malicious = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"x":1},"prototype":{"y":2},"safe":42}');
  const cleaned = stripUnsafeObjectKeys(malicious);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, 'prototype'), false);
  assert.equal(cleaned.safe, 42);
  assert.deepEqual(stripUnsafeObjectKeys(['a']), {});
  assert.deepEqual(stripUnsafeObjectKeys(null), {});
});

test('sanitizeSuite100Settings clamps invalid numbers and rejects invalid currencies', () => {
  const base = createDefaultSuite100State().settings;
  const sanitized = sanitizeSuite100Settings(base, {
    usdRate: 0,
    jpyRate: Number.NaN,
    krwRate: -5,
    giftWrapFee: -10000,
    paymentIncentivePct: 999,
    goalMonthlyRevenue: -10,
    defaultCurrency: 'EUR',
    popupCode: '  hello20  ',
  });
  assert.equal(sanitized.usdRate, 1000);
  assert.equal(sanitized.jpyRate, base.jpyRate);
  assert.equal(sanitized.krwRate, 0.1);
  assert.equal(sanitized.giftWrapFee, 0);
  assert.equal(sanitized.paymentIncentivePct, 50);
  assert.equal(sanitized.goalMonthlyRevenue, 1_000_000);
  assert.equal(sanitized.defaultCurrency, base.defaultCurrency);
  assert.equal(sanitized.popupCode, 'HELLO20');
});

test('sanitizeSuite100RbacMatrix and sanitizeSuite100State repair corrupted inputs', () => {
  const base = createDefaultSuite100State();
  const rbac = sanitizeSuite100RbacMatrix(base.rbacMatrix, {
    orders: { manager: 'yes', staff: false },
    __proto__: { manager: true, staff: true },
  });
  assert.equal(rbac.orders.manager, base.rbacMatrix.orders.manager);
  assert.equal(rbac.orders.staff, false);

  const repaired = sanitizeSuite100State({
    polls: 'not-an-array',
    wallets: null,
    settings: { usdRate: 25000 },
  });
  for (const key of SUITE100_ARRAY_SECTION_KEYS) {
    assert.equal(Array.isArray(repaired[key]), true, `Expected ${String(key)} to be repaired into an array`);
  }
  assert.equal(repaired.settings.usdRate, 25000);
});
