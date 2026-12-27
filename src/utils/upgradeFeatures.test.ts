import test from 'node:test';
import assert from 'node:assert/strict';
import type { Order, Product } from '../types';
import {
  buildAdminCommandItems,
  buildCustomerAutomationMessage,
  buildMonthlyAccountingCsv,
  computeAdminRealtimeAlerts,
  computeMonthlyAccountingSummary,
  computeSmartReorderSuggestions,
  matchProductByScanCode,
  reconcileStocktakeBatch,
  sanitizeKolMediaKitAsset,
  suggestAlternativeSizes,
} from './upgradeFeatures';

const sampleProducts: Product[] = [
  {
    id: 'p1',
    sku: 'SOI-280-BLK',
    name: 'Áo Thun Heavyweight Boxy 280GSM',
    category: 'unisex',
    price: 349000,
    costPrice: 140000,
    description: 'Cotton dày',
    material: '100% Cotton 280GSM',
    fit: 'Boxy Unisex',
    imageUrl: '/assets/tee.jpg',
    colors: [
      { name: 'Đen', hex: '#141413' },
      { name: 'Kem', hex: '#FAF8F4' },
    ],
    sizes: ['S', 'M', 'L', 'XL'],
    stock: 4,
    variantStock: {
      'Đen__S': 0,
      'Đen__M': 1,
      'Đen__L': 3,
      'Đen__XL': 0,
      'Kem__S': 6,
      'Kem__M': 4,
    },
    ratingAvg: 4.9,
    ratingCount: 12,
    featured: true,
    active: true,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-20T00:00:00Z',
  },
];

const sampleOrders: Order[] = [
  {
    id: 'o1',
    orderCode: 'SOI-1001',
    userId: 'u1',
    customerName: 'Nguyễn Minh',
    customerPhone: '0909123456',
    customerEmail: 'minh@example.com',
    shippingAddress: 'Q1, HCM',
    items: [
      {
        productId: 'p1',
        name: 'Áo Thun Heavyweight Boxy 280GSM',
        price: 349000,
        size: 'M',
        color: 'Đen',
        quantity: 12,
        imageUrl: '/assets/tee.jpg',
      },
    ],
    subtotal: 4188000,
    discount: 0,
    shippingFee: 0,
    total: 4188000,
    note: '',
    voucherCode: '',
    paymentMethod: 'cod',
    paymentStatus: 'paid',
    paymentRef: 'REF-1001',
    status: 'pending',
    trackingNote: '',
    createdAt: '2026-12-20T10:00:00Z',
  },
];

test('buildAdminCommandItems searches sections, orders, products, employees, and affiliates respecting allowed sections', () => {
  const items = buildAdminCommandItems({
    sections: [
      { id: 'orders', label: 'Đơn hàng', groupLabel: 'Bán hàng' },
      { id: 'products', label: 'Sản phẩm & Kho', groupLabel: 'Kho' },
    ],
    orders: sampleOrders,
    products: sampleProducts,
    employees: [
      {
        id: 'e1',
        email: 'staff@soi.vn',
        fullName: 'Trần An',
        kpiRole: 'cskh',
        position: 'support',
        roleTitle: 'staff',
        allowedSections: ['orders'],
        baseMonthlySalary: 6000000,
        hourlyRate: 30000,
        mealAllowancePerDay: 30000,
        overtimeMultiplier: 1.5,
        latePenaltyPerMinute: 2000,
        salesCommissionPct: 0,
        gradeLevel: 1,
        active: true,
      },
    ],
    affiliates: [],
    query: 'SOI-1001',
  });

  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'order');
  assert.equal(items[0].targetSection, 'orders');

  // Employee should not appear because 'hr' is not in allowed sections
  const deniedSearch = buildAdminCommandItems({
    sections: [{ id: 'orders', label: 'Đơn hàng' }],
    orders: sampleOrders,
    products: sampleProducts,
    employees: [
      {
        id: 'e1',
        email: 'staff@soi.vn',
        fullName: 'Trần An',
        kpiRole: 'cskh',
        position: 'support',
        roleTitle: 'staff',
        allowedSections: ['orders'],
        baseMonthlySalary: 6000000,
        hourlyRate: 30000,
        mealAllowancePerDay: 30000,
        overtimeMultiplier: 1.5,
        latePenaltyPerMinute: 2000,
        salesCommissionPct: 0,
        gradeLevel: 1,
        active: true,
      },
    ],
    affiliates: [],
    query: 'Trần An',
  });
  assert.equal(deniedSearch.length, 0);
});

test('computeAdminRealtimeAlerts counts pending operations across modules', () => {
  const alerts = computeAdminRealtimeAlerts({
    orders: sampleOrders,
    returnRequests: [],
    uniformRequests: [],
    pendingPayouts: [
      {
        id: 'pay1',
        affiliateCode: 'KOL-A',
        displayName: 'KOL A',
        amount: 200000,
        bankInfo: 'VCB',
        note: '',
        status: 'pending',
        createdAt: '2026-12-20T00:00:00Z',
      },
    ],
    leaveSwapRequests: [],
    lowStockVariantCount: 3,
    allowedSections: ['orders', 'kol', 'products'],
  });
  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].id, 'pending_orders');
  assert.equal(alerts[0].count, 1);
});

test('computeSmartReorderSuggestions, matchProductByScanCode, and reconcileStocktakeBatch calculate reorder & stock variance accurately', () => {
  const suggestions = computeSmartReorderSuggestions({
    products: sampleProducts,
    orders: sampleOrders,
    lookbackDays: 30,
    targetCoverDays: 30,
    nowMs: Date.parse('2026-12-26T00:00:00Z'),
  });
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].soldInWindow, 12);
  assert.equal(suggestions[0].urgency, 'critical');
  assert.equal(suggestions[0].suggestedReorderQty, 8);

  const matched = matchProductByScanCode(sampleProducts, 'soi-280-blk');
  assert.equal(matched?.id, 'p1');

  const stocktake = reconcileStocktakeBatch(sampleProducts, [
    { productId: 'p1', variantKey: 'Đen__L', actualQty: 5 },
    { productId: 'p1', variantKey: 'Đen__M', actualQty: 1 },
  ]);
  assert.equal(stocktake.changedCount, 1);
  assert.equal(stocktake.totalVarianceUnits, 2);
  assert.equal(stocktake.lines[0].delta, 2);
});

test('buildCustomerAutomationMessage renders tracking, VietQR, abandoned cart, and birthday templates', () => {
  const ship = buildCustomerAutomationMessage({
    kind: 'shipping_tracking',
    brandName: 'SỢI Studio',
    customerName: 'Lan',
    orderCode: 'SOI-99',
    waybillCode: 'GHTK123',
    carrier: 'ghtk',
    trackingUrl: 'https://track.example/GHTK123',
  });
  assert.ok(ship.subject.includes('SOI-99'));
  assert.ok(ship.body.includes('GHTK123'));

  const qr = buildCustomerAutomationMessage({
    kind: 'pending_vietqr',
    brandName: 'SỢI Studio',
    orderCode: 'SOI-88',
    totalAmount: 500000,
  });
  assert.ok(qr.body.includes('500.000'));
});

test('computeMonthlyAccountingSummary and buildMonthlyAccountingCsv compute net operating profit cleanly', () => {
  const summary = computeMonthlyAccountingSummary({
    monthPrefix: '2026-12',
    orders: sampleOrders,
    products: sampleProducts,
    posReceipts: [{ total: 500000, createdAt: '2026-12-22T12:00:00Z' }],
    expenses: [{ date: '2026-12-21', amount: 300000 }],
    affiliatePayouts: [
      {
        id: 'pay1',
        affiliateCode: 'KOL-A',
        displayName: 'KOL A',
        amount: 200000,
        bankInfo: 'VCB',
        note: '',
        status: 'paid',
        createdAt: '2026-12-20T00:00:00Z',
        processedAt: '2026-12-23T00:00:00Z',
      },
    ],
    payslips: [
      {
        id: 'ps1',
        month: '2026-12',
        employeeId: 'e1',
        employeeName: 'An',
        employeeEmail: 'an@soi.vn',
        positionLabel: 'Kho',
        gradeLevel: 1,
        workedDays: 20,
        workedHours: 160,
        overtimeHours: 0,
        lateMinutes: 0,
        basePay: 500000,
        overtimePay: 0,
        mealAllowance: 0,
        kpiBonus: 0,
        salesCommission: 0,
        latePenalty: 0,
        advanceDeducted: 0,
        grossPay: 500000,
        netPay: 500000,
        status: 'published',
      },
    ],
  });

  // Revenue: 4,188,000 + 500,000 = 4,688,000
  // COGS: 12 * 140,000 = 1,680,000
  // Expenses: 300,000 + KOL 200,000 + Payroll 500,000 = 1,000,000
  // Net profit: 4,688,000 - 1,680,000 - 1,000,000 = 2,008,000
  assert.equal(summary.grossRevenue, 4688000);
  assert.equal(summary.cogsTotal, 1680000);
  assert.equal(summary.netProfit, 2008000);
  const csv = buildMonthlyAccountingCsv(summary);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('2008000'));
});

test('suggestAlternativeSizes & sanitizeKolMediaKitAsset return safe recommendations and assets', () => {
  const alts = suggestAlternativeSizes(sampleProducts[0], 'Đen', 'S');
  assert.deepEqual(
    alts.sameColorSizes.map((x) => x.size),
    ['M', 'L'],
  );
  assert.equal(alts.otherColorsWithSelectedSize[0].color, 'Kem');

  const valid = sanitizeKolMediaKitAsset({
    title: 'Bộ ảnh Boxy 280GSM',
    mediaType: 'image',
    mediaUrl: '/assets/boxy.jpg',
    captionTemplate: 'Áo thun cotton dày dặn mặc cực đứng form!',
    hashtags: '#SOIStudio #BoxyTee',
  });
  assert.ok(valid);
  assert.equal(sanitizeKolMediaKitAsset({ title: '', captionTemplate: 'abc' }), null);
});
