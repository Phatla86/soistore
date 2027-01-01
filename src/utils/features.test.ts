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
  const { DEFAULT_PREORDER_DROPS, DEFAULT_JOURNAL_ARTICLES, getPreOrderSizeRemaining, computePreOrderDeposit } = await import('./features');
  assert.deepEqual(DEFAULT_PREORDER_DROPS, []);
  assert.deepEqual(DEFAULT_JOURNAL_ARTICLES, []);
  const drop = {
    id: 'test-drop-1',
    slug: 'test-drop-1',
    title: 'Test Drop',
    subtitle: '',
    imageUrl: '',
    material: 'Cotton 280GSM',
    fit: 'Boxy',
    retailPrice: 389000,
    depositAmount: 150000,
    releaseAt: '2026-12-30T00:00:00.000Z',
    estimatedShipDate: '2027-01-10',
    colors: ['Đen'],
    sizeQuotas: { S: 10, M: 20, L: 15, XL: 5, XXL: 0 },
    sizeReserved: { S: 1, M: 4, L: 0, XL: 0, XXL: 0 },
    active: true,
    createdAt: '2026-12-20T00:00:00.000Z',
  };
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

  // Holding status check: At 2026-12-24 (4 days after 2026-12-20 delivery), commission is still held (< 7 days)
  const availableWhileHolding = computeAffiliateAvailableCommission(recomputed, [], 'KOL-PHATLA', Date.parse('2026-12-24T01:00:00.000Z'));
  assert.equal(availableWhileHolding.earned, 50000);
  assert.equal(availableWhileHolding.holding, 50000);
  assert.equal(availableWhileHolding.unlocked, 0);
  assert.equal(availableWhileHolding.available, 0);

  // After 8 days (2026-12-28), 7-day holding period has elapsed -> unlocked for withdrawal (50,000 - 10,000 paid = 40,000 available)
  const availableAfterHolding = computeAffiliateAvailableCommission(recomputed, [], 'KOL-PHATLA', Date.parse('2026-12-28T01:00:00.000Z'));
  assert.equal(availableAfterHolding.earned, 50000);
  assert.equal(availableAfterHolding.holding, 0);
  assert.equal(availableAfterHolding.unlocked, 50000);
  assert.equal(availableAfterHolding.available, 40000);
});

test('computeChecklistProgress calculates done/remaining/percentage cleanly', async () => {
  const { computeChecklistProgress, DEFAULT_ADMIN_CHECKLIST } = await import('./features');
  assert.deepEqual(DEFAULT_ADMIN_CHECKLIST, []);
  assert.deepEqual(computeChecklistProgress([]), { total: 0, done: 0, remaining: 0, pct: 0 });
  const sample = [
    { id: 'c1', category: 'orders' as const, title: 'T1', recurring: false, completed: true, createdAt: '2026-12-29T00:00:00.000Z', updatedAt: '2026-12-29T00:00:00.000Z' },
    { id: 'c2', category: 'orders' as const, title: 'T2', recurring: false, completed: true, createdAt: '2026-12-29T00:00:00.000Z', updatedAt: '2026-12-29T00:00:00.000Z' },
    { id: 'c3', category: 'orders' as const, title: 'T3', recurring: false, completed: false, createdAt: '2026-12-29T00:00:00.000Z', updatedAt: '2026-12-29T00:00:00.000Z' },
    { id: 'c4', category: 'orders' as const, title: 'T4', recurring: false, completed: false, createdAt: '2026-12-29T00:00:00.000Z', updatedAt: '2026-12-29T00:00:00.000Z' },
  ];
  assert.deepEqual(computeChecklistProgress(sample), { total: 4, done: 2, remaining: 2, pct: 50 });
});

test('computeAffiliateMonthlyTier computes tiered commission % across monthly revenue milestones', async () => {
  const { computeAffiliateMonthlyTier } = await import('./features');
  // < 10M: Base 10%
  const tier1 = computeAffiliateMonthlyTier(5_000_000, 10);
  assert.equal(tier1.tierName, 'Đồng');
  assert.equal(tier1.effectiveRatePct, 10);
  assert.equal(tier1.bonusRatePct, 0);
  assert.equal(tier1.revenueToNextTier, 5_000_000);

  // 10M - 30M: Base 10% + 2% = 12%
  const tier2 = computeAffiliateMonthlyTier(15_000_000, 10);
  assert.equal(tier2.tierName, 'Bạc');
  assert.equal(tier2.effectiveRatePct, 12);
  assert.equal(tier2.bonusRatePct, 2);

  // 30M - 50M: Base 10% + 3% = 13%
  const tier3 = computeAffiliateMonthlyTier(35_000_000, 10);
  assert.equal(tier3.tierName, 'Vàng');
  assert.equal(tier3.effectiveRatePct, 13);
  assert.equal(tier3.bonusRatePct, 3);

  // >= 50M: Base 10% + 5% = 15%
  const tier4 = computeAffiliateMonthlyTier(60_000_000, 10);
  assert.equal(tier4.tierName, 'Kim Cương');
  assert.equal(tier4.effectiveRatePct, 15);
  assert.equal(tier4.bonusRatePct, 5);
  assert.equal(tier4.nextTierRevenue, null);
});

test('isSelfReferralOrder detects matching phone or email and blocks self-referral commission', async () => {
  const { isSelfReferralOrder } = await import('./features');
  const aff = { contactPhone: '0901234567', email: 'kol@soistudio.vn' };

  // Matching phone with +84 prefix
  assert.equal(isSelfReferralOrder(aff, '+84 901 234 567', 'other@gmail.com').isSelfReferral, true);

  // Matching email case-insensitively
  assert.equal(isSelfReferralOrder(aff, '0988888888', ' KOL@soistudio.vn ').isSelfReferral, true);

  // Different customer contact
  assert.equal(isSelfReferralOrder(aff, '0977665544', 'customer@gmail.com').isSelfReferral, false);
});

test('buildKolLeaderboard and buildAffiliateSettlementCsv format rank, milestones, and settlement export', async () => {
  const { buildKolLeaderboard, buildAffiliateSettlementCsv } = await import('./features');
  const affList = [
    {
      code: 'KOL-B',
      displayName: 'KOL B',
      revenueTotal: 15_000_000,
      orders: 12,
      commissionTotal: 1_800_000,
      updatedAt: '2026-12-24T00:00:00Z',
      clicks: 100,
    },
    {
      code: 'KOL-A',
      displayName: 'KOL A',
      revenueTotal: 35_000_000,
      orders: 35,
      commissionTotal: 4_550_000,
      updatedAt: '2026-12-24T00:00:00Z',
      clicks: 300,
    },
  ];

  const board = buildKolLeaderboard(affList);
  assert.equal(board[0].code, 'KOL-A');
  assert.equal(board[0].rank, 1);
  assert.equal(board[0].tierName, 'Vàng');
  // 35 orders: reached 10 (200k) + 30 (500k) = 700k bonus
  assert.equal(board[0].unlockedBonuses, 700_000);
  assert.equal(board[0].nextMilestoneOrders, 15); // to 50

  const csv = buildAffiliateSettlementCsv({
    ...affList[0],
    orderLedger: [
      {
        orderCode: 'SOI-TEST',
        orderTotal: 500000,
        commission: 60000,
        commissionRatePct: 12,
        status: 'delivered',
        outcome: 'earned',
        deliveredAt: '2026-12-20T00:00:00Z',
        createdAt: '2026-12-20T00:00:00Z',
      },
    ],
  }, '2026-12', Date.parse('2026-12-24T00:00:00Z'));

  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('SAO KÊ ĐỐI SOÁT HOA HỒNG'));
  assert.ok(csv.includes('SOI-TEST'));
  assert.ok(csv.includes('Đang giữ'));
});

test('recomputeAffiliateStatFromOrders does not compound tiered commission rate on repeated syncs', async () => {
  const { recomputeAffiliateStatFromOrders } = await import('./features');
  const nowIso = '2026-12-24T00:00:00.000Z';
  const baseStat = {
    code: 'KOL-NOCOMPOUND',
    displayName: 'Test KOL',
    baseCommissionRatePct: 10,
    commissionRatePct: 10,
    clicks: 10,
    orders: 0,
    commissionTotal: 0,
    updatedAt: nowIso,
  };
  const entries = [
    {
      orderCode: 'SOI-BIG1',
      orderTotal: 15_000_000,
      status: 'delivered',
      paymentStatus: 'paid',
      createdAt: '2026-12-20T00:00:00.000Z',
    },
  ];
  const firstRun = recomputeAffiliateStatFromOrders(baseStat, entries, nowIso);
  assert.equal(firstRun.baseCommissionRatePct, 10);
  assert.equal(firstRun.commissionRatePct, 12); // 10% + 2% silver tier
  assert.equal(firstRun.commissionTotal, 1_800_000);

  const secondRun = recomputeAffiliateStatFromOrders(firstRun, entries, nowIso);
  assert.equal(secondRun.baseCommissionRatePct, 10);
  assert.equal(secondRun.commissionRatePct, 12); // Stays 12%, must NOT compound to 14%
  assert.equal(secondRun.commissionTotal, 1_800_000);
});

test('KOL verifier hash matches byte-for-byte between Node pbkdf2Sync and WebCrypto subtle', async () => {
  const cryptoNode = await import('node:crypto');
  const {
    KOL_VERIFIER_ITERATIONS,
    buildKolCodeVerifierSalt,
    buildKolEmailVerifierSalt,
  } = await import('./features');

  const computeNode = (salt: string, password: string) => {
    const derived = cryptoNode.pbkdf2Sync(password, salt, KOL_VERIFIER_ITERATIONS, 32, 'sha256');
    return cryptoNode.createHash('sha256').update(derived).digest('hex');
  };

  const computeWeb = async (salt: string, password: string) => {
    const enc = new TextEncoder();
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits'],
    );
    const derivedBits = await globalThis.crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(salt),
        iterations: KOL_VERIFIER_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256,
    );
    const digest = await globalThis.crypto.subtle.digest('SHA-256', derivedBits);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  };

  const codeSalt = buildKolCodeVerifierSalt(' kol-minhanh ');
  const emailSalt = buildKolEmailVerifierSalt(' MinhAnh@Example.com ');
  const pw = 'MatKhauKol!2026';

  assert.equal(codeSalt, 'soi-kol-code:KOL-MINHANH');
  assert.equal(emailSalt, 'soi-kol-email:minhanh@example.com');

  const [nodeCodeHash, webCodeHash, nodeEmailHash, webEmailHash] = await Promise.all([
    Promise.resolve(computeNode(codeSalt, pw)),
    computeWeb(codeSalt, pw),
    Promise.resolve(computeNode(emailSalt, pw)),
    computeWeb(emailSalt, pw),
  ]);

  assert.match(nodeCodeHash, /^[a-f0-9]{64}$/);
  assert.equal(webCodeHash, nodeCodeHash);
  assert.equal(webEmailHash, nodeEmailHash);
  assert.notEqual(nodeCodeHash, nodeEmailHash);
});

test('mergeAffiliateRecordsForCloudSync recovers cloud KOLs post-rebuild and suppresses uncustomized demo', async () => {
  const { mergeAffiliateRecordsForCloudSync } = await import('./features');
  const demoLocal = {
    'KOL-LINHCHI': {
      code: 'KOL-LINHCHI',
      displayName: 'Linh Chi Minimal',
      commissionRatePct: 10,
      clicks: 128,
      orders: 3,
      revenueTotal: 1_970_000,
      commissionTotal: 197_000,
      commissionPaid: 40_000,
      hasPassword: false,
      updatedAt: '2026-12-26T05:00:00.000Z',
    },
  };
  const realCloud = {
    'KOL-HANNAH': {
      code: 'KOL-HANNAH',
      displayName: 'Hannah Studio',
      email: 'hannah@studio.vn',
      commissionRatePct: 12,
      clicks: 240,
      orders: 10,
      revenueTotal: 5_000_000,
      commissionTotal: 600_000,
      commissionPaid: 100_000,
      hasPassword: true,
      updatedAt: '2026-12-25T10:00:00.000Z',
    },
    'KOL-DELETED': {
      code: 'KOL-DELETED',
      displayName: 'Old KOL',
      commissionRatePct: 10,
      clicks: 1,
      orders: 0,
      revenueTotal: 0,
      commissionTotal: 0,
      commissionPaid: 0,
      updatedAt: '2026-12-20T00:00:00.000Z',
    },
  };

  const merged = mergeAffiliateRecordsForCloudSync(realCloud, demoLocal, ['KOL-DELETED']);
  assert.ok(merged['KOL-HANNAH']);
  assert.equal(merged['KOL-HANNAH'].hasPassword, true);
  assert.equal(merged['KOL-DELETED'], undefined);
  assert.equal(merged['KOL-LINHCHI'], undefined);

  // When a local record has newer updates / clicks, merge preserves local progress
  const localUpdated = {
    'KOL-HANNAH': {
      ...realCloud['KOL-HANNAH'],
      clicks: 265,
      updatedAt: '2026-12-26T06:00:00.000Z',
    },
  };
  const mergedWithNewerLocal = mergeAffiliateRecordsForCloudSync(realCloud, localUpdated, ['KOL-DELETED']);
  assert.equal(mergedWithNewerLocal['KOL-HANNAH'].clicks, 265);
});

test('mergeAffiliatePayoutsForCloudSync deduplicates by id and keeps terminal status', async () => {
  const { mergeAffiliatePayoutsForCloudSync } = await import('./features');
  const merged = mergeAffiliatePayoutsForCloudSync(
    [
      {
        id: 'pay-1',
        affiliateCode: 'KOL-A',
        displayName: 'KOL A',
        amount: 200_000,
        bankInfo: 'VCB',
        note: '',
        status: 'pending',
        createdAt: '2026-12-25T00:00:00Z',
      },
      {
        id: 'pay-2',
        affiliateCode: 'KOL-B',
        displayName: 'KOL B',
        amount: 300_000,
        bankInfo: 'TCB',
        note: '',
        status: 'paid',
        createdAt: '2026-12-24T00:00:00Z',
        processedAt: '2026-12-24T05:00:00Z',
      },
    ],
    [
      {
        id: 'pay-1',
        affiliateCode: 'KOL-A',
        displayName: 'KOL A',
        amount: 200_000,
        bankInfo: 'VCB',
        note: '',
        status: 'paid',
        createdAt: '2026-12-25T00:00:00Z',
        processedAt: '2026-12-26T01:00:00Z',
      },
      {
        id: 'pay-2',
        affiliateCode: 'KOL-B',
        displayName: 'KOL B',
        amount: 300_000,
        bankInfo: 'TCB',
        note: '',
        status: 'pending',
        createdAt: '2026-12-24T00:00:00Z',
      },
    ],
  );

  assert.equal(merged.length, 2);
  assert.equal(merged.find((p) => p.id === 'pay-1')?.status, 'paid');
  assert.equal(merged.find((p) => p.id === 'pay-2')?.status, 'paid');
});

test('buildKolLeaderboard excludes demo KOL records in live mode and preserves them when includeDemo is true', async () => {
  const { buildKolLeaderboard } = await import('./features');
  const sampleList = [
    {
      code: 'KOL-LINHCHI',
      displayName: 'Linh Chi',
      email: 'linhchi.kol@soistudio.vn',
      revenueTotal: 90_000_000,
      orders: 80,
      commissionTotal: 9_000_000,
      updatedAt: '2026-12-24T00:00:00Z',
      clicks: 900,
    },
    {
      code: 'DEMO10',
      displayName: 'Demo Creator',
      revenueTotal: 50_000_000,
      orders: 40,
      commissionTotal: 5_000_000,
      updatedAt: '2026-12-24T00:00:00Z',
      clicks: 500,
    },
    {
      code: 'KOL-REAL01',
      displayName: 'Real Partner',
      email: 'partner@realshop.vn',
      revenueTotal: 12_000_000,
      orders: 11,
      commissionTotal: 1_200_000,
      updatedAt: '2026-12-24T00:00:00Z',
      clicks: 120,
    },
  ];

  const liveBoard = buildKolLeaderboard(sampleList);
  assert.equal(liveBoard.length, 1);
  assert.equal(liveBoard[0].code, 'KOL-REAL01');

  const demoBoard = buildKolLeaderboard(sampleList, { includeDemo: true });
  assert.equal(demoBoard.length, 3);
  assert.equal(demoBoard[0].code, 'KOL-LINHCHI');
});
