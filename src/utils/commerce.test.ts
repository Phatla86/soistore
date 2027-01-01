import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderTotals,
  calculateSubtotal,
  canAccessAdminSection,
  canCustomerCancelOrder,
  computeComboDiscount,
  CUSTOMER_CANCEL_LOCKED_NOTE,
  shouldShowOrderConfirmedLockNote,
  computeLoyaltyStatus,
  computeRatingSummary,
  computeRevenueStats,
  evaluateVoucher,
  filterAndSortProducts,
  formatComboTierLabel,
  FREE_SHIPPING_THRESHOLD,
  generateReferralCode,
  getAllowedAdminSectionIds,
  localizeComboLabel,
  slugifyCartItemId,
  STANDARD_SHIPPING_FEE,
  validateCheckoutForm,
} from './commerce';
import type { Order, Product, Review, Voucher } from '../types';

const percentVoucher: Voucher = {
  id: 'v1',
  code: 'SOI10',
  title: 'Giảm 10%',
  description: 'Áp dụng cho đơn từ 300k',
  discountType: 'percent',
  discountValue: 10,
  minOrderAmount: 300000,
  maxDiscountAmount: 60000,
  usageLimit: 100,
  usedCount: 5,
  active: true,
  expiresAt: '2029-12-31T23:59:59Z',
};

const freeshipVoucher: Voucher = {
  id: 'v2',
  code: 'FREESHIP',
  title: 'Miễn phí vận chuyển',
  description: 'Tối đa 30k',
  discountType: 'freeship',
  discountValue: 30000,
  minOrderAmount: 250000,
  maxDiscountAmount: 30000,
  usageLimit: 50,
  usedCount: 2,
  active: true,
  expiresAt: '2029-12-31T23:59:59Z',
};

test('calculateSubtotal sums quantities and ignores negative numbers', () => {
  assert.equal(calculateSubtotal([{ price: 320000, quantity: 2 }, { price: 280000, quantity: 1 }]), 920000);
  assert.equal(calculateSubtotal([{ price: 100000, quantity: -2 }]), 0);
});

test('evaluateVoucher enforces min order, cap, expiry, and active flag', () => {
  const belowMin = evaluateVoucher(percentVoucher, 200000, Date.parse('2026-06-01'));
  assert.equal(belowMin.valid, false);

  const capped = evaluateVoucher(percentVoucher, 900000, Date.parse('2026-06-01'));
  assert.equal(capped.valid, true);
  assert.equal(capped.discount, 60000);

  const expired = evaluateVoucher(percentVoucher, 500000, Date.parse('2031-01-01'));
  assert.equal(expired.valid, false);

  const inactive = evaluateVoucher({ ...percentVoucher, active: false }, 500000);
  assert.equal(inactive.valid, false);
});

test('calculateOrderTotals computes free shipping threshold and freeship voucher', () => {
  const standard = calculateOrderTotals([{ price: 320000, quantity: 1 }], null, Date.parse('2026-06-01'));
  assert.equal(standard.shippingFee, STANDARD_SHIPPING_FEE);
  assert.equal(standard.total, 350000);

  const withFreeship = calculateOrderTotals([{ price: 320000, quantity: 1 }], freeshipVoucher, Date.parse('2026-06-01'));
  assert.equal(withFreeship.shippingFee, 0);
  assert.equal(withFreeship.total, 320000);

  const aboveThreshold = calculateOrderTotals([{ price: FREE_SHIPPING_THRESHOLD, quantity: 1 }], null, Date.parse('2026-06-01'));
  assert.equal(aboveThreshold.shippingFee, 0);

  const overrideWithFreeShip = calculateOrderTotals([{ price: 500000, quantity: 1 }], null, Date.parse('2026-06-01'), {
    shippingFee: 30000,
    shippingFeeOverride: 42000,
    freeShipThreshold: 499000,
  });
  assert.equal(overrideWithFreeShip.shippingFee, 0);

  const overrideBelowThreshold = calculateOrderTotals([{ price: 300000, quantity: 1 }], null, Date.parse('2026-06-01'), {
    shippingFee: 30000,
    shippingFeeOverride: 42000,
    freeShipThreshold: 499000,
  });
  assert.equal(overrideBelowThreshold.shippingFee, 42000);
});

test('validateCheckoutForm rejects invalid Vietnamese phone and short fields', () => {
  const errs = validateCheckoutForm({ customerName: 'A', customerPhone: '1234', shippingAddress: 'HCM' });
  assert.ok(errs.customerName);
  assert.ok(errs.customerPhone);
  assert.ok(errs.shippingAddress);

  const ok = validateCheckoutForm({
    customerName: 'Nguyễn Minh Anh',
    customerPhone: '0912345678',
    shippingAddress: '12 Lê Lợi, Quận 1, TP.HCM',
  });
  assert.equal(Object.keys(ok).length, 0);
});

test('slugifyCartItemId produces valid Firestore document IDs', () => {
  const id = slugifyCartItemId('tee-obsidian', 'L', 'Đen Khói');
  assert.match(id, /^[a-zA-Z0-9_-]+$/);
});

test('filterAndSortProducts handles category filter and price sorting', () => {
  const products: Product[] = [
    {
      id: 'p1', sku: 'S1', name: 'Áo Nam', category: 'men', price: 400000, description: '',
      material: 'Cotton', fit: 'Boxy', imageUrl: '/a.jpg', colors: [], sizes: ['M'], stock: 10,
      ratingAvg: 4.5, ratingCount: 2, featured: false, active: true,
    },
    {
      id: 'p2', sku: 'S2', name: 'Áo Nữ', category: 'women', price: 290000, description: '',
      material: 'Rib', fit: 'Baby', imageUrl: '/b.jpg', colors: [], sizes: ['S'], stock: 10,
      ratingAvg: 4.9, ratingCount: 5, featured: true, active: true,
    },
  ];
  assert.equal(filterAndSortProducts(products, { category: 'women', query: '', sort: 'featured' }).length, 1);
  assert.equal(filterAndSortProducts(products, { category: 'all', query: '', sort: 'price_asc' })[0].id, 'p2');
});

test('computeRatingSummary excludes hidden reviews', () => {
  const reviews: Review[] = [
    { id: 'r1', productId: 'p1', userId: 'u1', userName: 'A', rating: 5, comment: 'Rất đẹp', sizePurchased: 'M', visible: true },
    { id: 'r2', productId: 'p1', userId: 'u2', userName: 'B', rating: 3, comment: 'Ổn áp', sizePurchased: 'L', visible: true },
    { id: 'r3', productId: 'p1', userId: 'u3', userName: 'C', rating: 1, comment: 'Ẩn', sizePurchased: 'S', visible: false },
  ];
  const summary = computeRatingSummary(reviews);
  assert.equal(summary.count, 2);
  assert.equal(summary.avg, 4);
});

test('computeRevenueStats ignores cancelled orders', () => {
  const products: Product[] = [
    {
      id: 'p1', sku: 'S1', name: 'Tee', category: 'unisex', price: 300000, description: '',
      material: 'Cotton', fit: 'Boxy', imageUrl: '/a.jpg', colors: [], sizes: ['M'], stock: 5,
      ratingAvg: 5, ratingCount: 1, featured: true, active: true,
    },
  ];
  const orders: Order[] = [
    {
      id: 'o1', orderCode: 'SOI-1', userId: 'u1', customerName: 'An', customerEmail: 'a@b.c',
      customerPhone: '0912345678', shippingAddress: 'Hà Nội', note: '',
      items: [{ productId: 'p1', name: 'Tee', price: 300000, imageUrl: '/a.jpg', size: 'M', color: 'Đen', quantity: 2 }],
      subtotal: 600000, discount: 0, shippingFee: 0, total: 600000, voucherCode: '',
      paymentMethod: 'vietqr', paymentStatus: 'paid', paymentRef: 'SOI-PAY-1', status: 'delivered',
      trackingNote: '', createdAt: '2026-12-20T10:00:00Z',
    },
    {
      id: 'o2', orderCode: 'SOI-2', userId: 'u2', customerName: 'Bình', customerEmail: 'b@b.c',
      customerPhone: '0912345679', shippingAddress: 'Đà Nẵng', note: '',
      items: [{ productId: 'p1', name: 'Tee', price: 300000, imageUrl: '/a.jpg', size: 'L', color: 'Trắng', quantity: 1 }],
      subtotal: 300000, discount: 0, shippingFee: 30000, total: 330000, voucherCode: '',
      paymentMethod: 'cod', paymentStatus: 'unpaid', paymentRef: '', status: 'cancelled',
      trackingNote: '', createdAt: '2026-12-21T10:00:00Z',
    },
  ];
  const stats = computeRevenueStats(orders, products);
  assert.equal(stats.totalRevenue, 600000);
  assert.equal(stats.totalItemsSold, 2);
  assert.equal(stats.cancelledOrdersCount, 1);
  assert.equal(stats.avgOrderValue, 600000);
});

test('isSafeImageUrl accepts relative paths and https URLs and blocks javascript/data', async () => {
  const { isSafeImageUrl } = await import('./commerce');
  assert.equal(isSafeImageUrl('/uploads/tee-123.png'), true);
  assert.equal(isSafeImageUrl('/src/assets/images/tee.jpg'), true);
  assert.equal(isSafeImageUrl('https://cdn.example.com/tee.webp'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:image/png;base64,AAAA'), false);
  assert.equal(isSafeImageUrl('//evil.com/x.png'), false);
});

test('recommendSize adapts to fit and respects available sizes', async () => {
  const { recommendSize } = await import('./commerce');
  const boxy = recommendSize(172, 68, 'Boxy Unisex', ['S', 'M', 'L', 'XL']);
  assert.ok(['M', 'L'].includes(boxy.size));
  const baby = recommendSize(156, 46, 'Fitted Baby Tee', ['S', 'M', 'L']);
  assert.equal(baby.size, 'S');
});

test('computeLoyaltyStatus computes points and tier progression', async () => {
  const { computeLoyaltyStatus } = await import('./commerce');
  const status = computeLoyaltyStatus([
    {
      id: 'o1', orderCode: 'SOI-1', userId: 'u1', customerName: 'An', customerEmail: 'a@b.c',
      customerPhone: '0912345678', shippingAddress: 'HCM', note: '', items: [],
      subtotal: 800000, discount: 0, shippingFee: 0, total: 800000, voucherCode: '',
      paymentMethod: 'vietqr', paymentStatus: 'paid', paymentRef: '', status: 'delivered', trackingNote: '',
    },
    {
      id: 'o2', orderCode: 'SOI-2', userId: 'u1', customerName: 'An', customerEmail: 'a@b.c',
      customerPhone: '0912345678', shippingAddress: 'HCM', note: '', items: [],
      subtotal: 500000, discount: 0, shippingFee: 0, total: 500000, voucherCode: '',
      paymentMethod: 'cod', paymentStatus: 'unpaid', paymentRef: '', status: 'cancelled', trackingNote: '',
    },
  ]);
  assert.equal(status.points, 80);
  assert.equal(status.tier, 'Bạc');
  assert.equal(status.nextTier, 'Vàng');
});

test('getVariantStock uses exact color x size stock when present', async () => {
  const { getVariantStock, variantStockKey } = await import('./commerce');
  const p: Product = {
    id: 'p1', sku: 'S1', name: 'Tee', category: 'unisex', price: 300000, description: '',
    material: 'Cotton', fit: 'Boxy', imageUrl: '/a.jpg', colors: [{ name: 'Đen', hex: '#000' }],
    sizes: ['M', 'L'], stock: 20, variantStock: { [variantStockKey('Đen', 'M')]: 0, [variantStockKey('Đen', 'L')]: 7 },
    ratingAvg: 5, ratingCount: 1, featured: true, active: true,
  };
  assert.equal(getVariantStock(p, 'Đen', 'M'), 0);
  assert.equal(getVariantStock(p, 'Đen', 'L'), 7);
  assert.equal(getVariantStock(p, 'Trắng', 'M'), 20);
});

test('buildOrdersCsv neutralizes formula injection and includes BOM', async () => {
  const { buildOrdersCsv } = await import('./commerce');
  const csv = buildOrdersCsv([
    {
      id: 'o1', orderCode: 'SOI-1', userId: 'u1', customerName: '=CMD()', customerEmail: 'a@b.c',
      customerPhone: '0912345678', shippingAddress: 'HCM', note: '',
      items: [{ productId: 'p1', name: 'Tee', price: 300000, imageUrl: '/a.jpg', size: 'M', color: 'Đen', quantity: 1 }],
      subtotal: 300000, discount: 0, shippingFee: 0, total: 300000, voucherCode: '',
      paymentMethod: 'vietqr', paymentStatus: 'paid', paymentRef: '', status: 'delivered', trackingNote: '',
    },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=CMD()"'));
});

test('computeComboDiscount gives 10% for 2 tees and 15% for 3+ tees', () => {
  assert.equal(computeComboDiscount([{ price: 300000, quantity: 1 }]).discount, 0);
  const two = computeComboDiscount([{ price: 300000, quantity: 2 }]);
  assert.equal(two.discount, 60000);
  assert.match(two.label, /10%/);
  const three = computeComboDiscount([{ price: 300000, quantity: 1 }, { price: 200000, quantity: 2 }]);
  assert.equal(three.discount, 105000);
  assert.match(three.label, /15%/);
});

test('computeComboDiscount falls back to 2-item tier at qty 3-4 when combo3 is 0 and chains nextTier properly', () => {
  const qty3NoTier3 = computeComboDiscount(
    [{ price: 300000, quantity: 3 }],
    { combo2DiscountPct: 10, combo3DiscountPct: 0, wholesale5DiscountPct: 20 },
  );
  assert.equal(qty3NoTier3.discountPct, 10);
  assert.equal(qty3NoTier3.discount, 90000);
  assert.equal(qty3NoTier3.nextTierQty, 5);
  assert.equal(qty3NoTier3.nextTierPct, 20);

  const qty1NoTier2 = computeComboDiscount(
    [{ price: 300000, quantity: 1 }],
    { combo2DiscountPct: 0, combo3DiscountPct: 15, wholesale5DiscountPct: 20 },
  );
  assert.equal(qty1NoTier2.discount, 0);
  assert.equal(qty1NoTier2.nextTierQty, 3);
  assert.equal(qty1NoTier2.nextTierPct, 15);
});

test('calculateOrderTotals stacks combo discount and voucher accurately', () => {
  const totals = calculateOrderTotals(
    [{ price: 300000, quantity: 2 }],
    percentVoucher,
    Date.parse('2026-06-01'),
  );
  assert.equal(totals.subtotal, 600000);
  assert.equal(totals.comboDiscount, 60000);
  assert.equal(totals.discount, 60000);
  assert.equal(totals.shippingFee, 0);
  assert.equal(totals.total, 480000);
});

test('computeLoyaltyStatus adds review and referral bonusPoints to order points', () => {
  const status = computeLoyaltyStatus([], 40);
  assert.equal(status.points, 40);
  assert.equal(status.tier, 'Thành viên');
});

test('generateReferralCode produces normalized SOI-REF code', () => {
  const code = generateReferralCode('abc-123_xyz');
  assert.equal(code, 'SOI-REF-ABC123');
  assert.equal(generateReferralCode('ab'), 'SOI-REF-ABXXXX');
});

test('canAccessAdminSection enforces owner, manager, and staff permissions', () => {
  assert.equal(canAccessAdminSection('owner', false, 'roles'), true);
  assert.equal(canAccessAdminSection('staff', true, 'roles'), true);
  assert.equal(canAccessAdminSection('manager', false, 'products'), true);
  assert.equal(canAccessAdminSection('manager', false, 'kol'), true);
  assert.equal(canAccessAdminSection('manager', false, 'pos'), true);
  assert.equal(canAccessAdminSection('manager', false, 'roles'), false);
  assert.equal(canAccessAdminSection('manager', false, 'audit'), false);
  assert.equal(canAccessAdminSection('manager', false, 'shop'), false);
  assert.equal(canAccessAdminSection('manager', false, 'extensions'), false);
  assert.equal(canAccessAdminSection('manager', false, 'suite100'), false);
  assert.equal(canAccessAdminSection('staff', false, 'orders'), true);
  assert.equal(canAccessAdminSection('staff', false, 'pos'), true);
  assert.equal(canAccessAdminSection('staff', false, 'returns'), true);
  assert.equal(canAccessAdminSection('staff', false, 'support'), true);
  assert.equal(canAccessAdminSection('staff', false, 'quick_replies'), true);
  assert.equal(canAccessAdminSection('staff', false, 'checklist'), true);
  assert.equal(canAccessAdminSection('staff', false, 'hr'), true);
  assert.equal(canAccessAdminSection('staff', false, 'kol'), false);
  assert.equal(canAccessAdminSection('staff', false, 'products'), false);
  assert.equal(canAccessAdminSection('staff', false, 'audit'), false);
  assert.equal(canAccessAdminSection('staff', false, 'extensions'), false);
  // Custom granular per-employee permissions
  assert.equal(canAccessAdminSection('staff', false, 'products', ['products', 'orders']), true);
  assert.equal(canAccessAdminSection('staff', false, 'inventory', ['products', 'orders']), true);
  assert.equal(canAccessAdminSection('staff', false, 'pos', ['products', 'orders']), false);
  assert.equal(canAccessAdminSection('staff', false, 'hr', ['products', 'orders']), true);
  assert.equal(canAccessAdminSection('staff', false, 'roles', ['products', 'roles']), false);
  assert.equal(canAccessAdminSection('owner', false, 'approvals'), true);
  assert.equal(canAccessAdminSection('manager', false, 'approvals'), true);
  assert.equal(canAccessAdminSection('staff', false, 'approvals'), false);
  assert.equal(canAccessAdminSection('staff', false, 'approvals', ['approvals']), false);
});

test('getAllowedAdminSectionIds returns exact granted sections for /staff portal', () => {
  // Custom granted employee (e.g. products, vouchers, analytics, kol, audit) with pos & returns revoked
  const granted = getAllowedAdminSectionIds('staff', false, [
    'analytics',
    'orders',
    'products',
    'vouchers',
    'kol',
    'audit',
  ]);
  assert.ok(granted.includes('analytics'));
  assert.ok(granted.includes('orders'));
  assert.ok(granted.includes('products'));
  assert.ok(granted.includes('vouchers'));
  assert.ok(granted.includes('kol'));
  assert.ok(granted.includes('audit'));
  assert.ok(granted.includes('hr')); // self-service always available
  assert.equal(granted.includes('pos'), false);
  assert.equal(granted.includes('returns'), false);
  assert.equal(granted.includes('shop'), false);
  assert.equal(granted.includes('roles'), false);

  // Legacy aliases map cleanly without losing access
  const aliased = getAllowedAdminSectionIds('staff', false, ['inventory', 'quick_replies', 'suite100']);
  assert.ok(aliased.includes('products'));
  assert.ok(aliased.includes('support'));
  assert.ok(aliased.includes('extensions'));
  assert.ok(aliased.includes('hr'));
  assert.equal(aliased.includes('orders'), false);

  // Default staff when no custom allowedSections are set
  const defaults = getAllowedAdminSectionIds('staff', false, null);
  assert.ok(defaults.includes('orders'));
  assert.ok(defaults.includes('pos'));
  assert.ok(defaults.includes('returns'));
  assert.ok(defaults.includes('support'));
  assert.ok(defaults.includes('checklist'));
  assert.equal(defaults.includes('products'), false);
  assert.equal(defaults.includes('analytics'), false);
});

test('computeOrderInventoryTransition handles deduct, paid, restore, and idempotent no-ops', async () => {
  const { computeOrderInventoryTransition } = await import('./commerce');
  const products: Product[] = [
    {
      id: 'p1',
      sku: 'TEE-01',
      name: 'Áo Boxy',
      category: 'unisex',
      price: 300000,
      description: '',
      material: 'Cotton',
      fit: 'Boxy',
      stock: 10,
      variantStock: { 'Đen__L': 4, 'Trắng__M': 6 },
      sizes: ['M', 'L'],
      colors: [{ name: 'Đen', hex: '#111111' }, { name: 'Trắng', hex: '#ffffff' }],
      imageUrl: 'https://example.com/a.jpg',
      ratingAvg: 5,
      ratingCount: 0,
      featured: false,
      active: true,
    },
  ];
  const baseOrder = {
    inventoryApplied: false,
    items: [
      { productId: 'p1', name: 'Áo Boxy', price: 300000, imageUrl: '', size: 'L' as const, color: 'Đen', quantity: 2 },
    ],
  };

  // Pending -> confirmed (deducts once)
  const t1 = computeOrderInventoryTransition(baseOrder, 'confirmed', 'unpaid', products);
  assert.equal(t1.action, 'deduct');
  assert.equal(t1.nextInventoryApplied, true);
  assert.equal(t1.totalUnits, 2);
  assert.equal(t1.updates[0].delta, -2);
  assert.equal(t1.updates[0].newStock, 8);
  assert.equal(t1.updates[0].nextVariantStock?.['Đen__L'], 2);

  // Pending -> paid online (also deducts immediately)
  const tPaid = computeOrderInventoryTransition(baseOrder, 'pending', 'paid', products);
  assert.equal(tPaid.action, 'deduct');
  assert.equal(tPaid.nextInventoryApplied, true);

  // Confirmed -> shipping (already applied -> no double deduct)
  const tNoop = computeOrderInventoryTransition({ ...baseOrder, inventoryApplied: true }, 'shipping', 'paid', products);
  assert.equal(tNoop.action, 'none');
  assert.equal(tNoop.updates.length, 0);

  // Pending -> cancelled (never deducted -> zero phantom stock)
  const tCancelPending = computeOrderInventoryTransition(baseOrder, 'cancelled', 'unpaid', products);
  assert.equal(tCancelPending.action, 'none');
  assert.equal(tCancelPending.nextInventoryApplied, false);

  // Delivered/confirmed -> cancelled (restores stock exactly once)
  const tRestore = computeOrderInventoryTransition({ ...baseOrder, inventoryApplied: true }, 'cancelled', 'refunded', products);
  assert.equal(tRestore.action, 'restore');
  assert.equal(tRestore.nextInventoryApplied, false);
  assert.equal(tRestore.totalUnits, 2);
  assert.equal(tRestore.updates[0].delta, 2);
  assert.equal(tRestore.updates[0].newStock, 12);
  assert.equal(tRestore.updates[0].nextVariantStock?.['Đen__L'], 6);
});

test('computeOrderRestockUpdates restores stock & variants only when inventoryApplied is true', async () => {
  const { computeOrderRestockUpdates } = await import('./commerce');
  const products: Product[] = [
    {
      id: 'p1',
      sku: 'TEE-01',
      name: 'Áo Boxy',
      category: 'unisex',
      price: 300000,
      description: '',
      material: 'Cotton',
      fit: 'Boxy',
      imageUrl: '/a.jpg',
      colors: [{ name: 'Đen', hex: '#000' }],
      sizes: ['M', 'L'],
      stock: 10,
      variantStock: { 'Đen__M': 4, 'Đen__L': 6 },
      ratingAvg: 5,
      ratingCount: 1,
      featured: false,
      active: true,
    },
  ];
  const orderItems = [
    { productId: 'p1', name: 'Áo Boxy', price: 300000, imageUrl: '/a.jpg', size: 'M' as const, color: 'Đen', quantity: 2 },
    { productId: 'p1', name: 'Áo Boxy', price: 300000, imageUrl: '/a.jpg', size: 'L' as const, color: 'Đen', quantity: 1 },
  ];

  // Not yet deducted -> must NOT phantom-restock
  assert.deepEqual(computeOrderRestockUpdates({ items: orderItems, inventoryApplied: false }, products), []);
  assert.deepEqual(computeOrderRestockUpdates({ items: orderItems }, products), []);

  // Previously deducted -> restores total & per-variant accurately
  const updates = computeOrderRestockUpdates({ items: orderItems, inventoryApplied: true }, products);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].productId, 'p1');
  assert.equal(updates[0].addedQty, 3);
  assert.equal(updates[0].newStock, 13);
  assert.deepEqual(updates[0].nextVariantStock, { 'Đen__M': 6, 'Đen__L': 7 });
});

test('normalizePhoneForLookup handles spaces, dashes, and +84 prefix', async () => {
  const { normalizePhoneForLookup } = await import('./commerce');
  assert.equal(normalizePhoneForLookup('0912 345-678'), '0912345678');
  assert.equal(normalizePhoneForLookup('+84 912 345 678'), '0912345678');
  assert.equal(normalizePhoneForLookup('84912345678'), '0912345678');
});

test('findOrdersForLookup supports lookup by phone alone when orderCode is omitted', async () => {
  const { findOrdersForLookup } = await import('./commerce');
  const orders: Order[] = [
    {
      id: 'o1', orderCode: 'SOI-AAA111', userId: 'u1', customerName: 'An', customerEmail: 'a@b.c',
      customerPhone: '0912345678', shippingAddress: 'HCM', note: '', items: [],
      subtotal: 300000, discount: 0, shippingFee: 0, total: 300000, voucherCode: '',
      paymentMethod: 'cod', paymentStatus: 'unpaid', paymentRef: '', status: 'shipping',
      trackingNote: 'Đang giao', createdAt: '2026-12-20T10:00:00Z',
    },
    {
      id: 'o2', orderCode: 'SOI-BBB222', userId: 'u1', customerName: 'An', customerEmail: 'a@b.c',
      customerPhone: '0912345678', shippingAddress: 'HCM', note: '', items: [],
      subtotal: 400000, discount: 0, shippingFee: 0, total: 400000, voucherCode: '',
      paymentMethod: 'vietqr', paymentStatus: 'paid', paymentRef: 'SOI-PAY-2', status: 'pending',
      trackingNote: '', createdAt: '2026-12-21T10:00:00Z',
    },
    {
      id: 'o3', orderCode: 'SOI-CCC333', userId: 'u2', customerName: 'Bình', customerEmail: 'b@b.c',
      customerPhone: '0988777666', shippingAddress: 'HN', note: '', items: [],
      subtotal: 350000, discount: 0, shippingFee: 0, total: 350000, voucherCode: '',
      paymentMethod: 'cod', paymentStatus: 'unpaid', paymentRef: '', status: 'delivered',
      trackingNote: '', createdAt: '2026-12-19T10:00:00Z',
    },
  ];

  // Lookup by phone only (no orderCode) returns matching orders newest first
  const byPhone = findOrdersForLookup(orders, { phone: '+84 912 345 678' });
  assert.equal(byPhone.length, 2);
  assert.equal(byPhone[0].orderCode, 'SOI-BBB222');
  assert.equal(byPhone[1].orderCode, 'SOI-AAA111');

  // Lookup by suffix or full code works too
  const byCode = findOrdersForLookup(orders, { orderCode: 'ccc333' });
  assert.equal(byCode.length, 1);
  assert.equal(byCode[0].id, 'o3');

  // Empty criteria returns empty array
  assert.equal(findOrdersForLookup(orders, { orderCode: '', phone: '' }).length, 0);
});

test('maskCustomerName, maskPhoneTail, and computePhoneLookupHash preserve privacy deterministically', async () => {
  const { maskCustomerName, maskPhoneTail, computePhoneLookupHash, summarizeOrderItems } = await import('./commerce');
  assert.equal(maskCustomerName('Nguyễn Minh Anh'), 'N*** M*** Anh');
  assert.equal(maskPhoneTail('0912345678'), '***5678');
  assert.equal(summarizeOrderItems([{ name: 'Áo Tee', size: 'L', quantity: 2 }]), 'Áo Tee (L×2)');

  const h1 = await computePhoneLookupHash('0912 345 678');
  const h2 = await computePhoneLookupHash('+84912345678');
  assert.match(h1, /^[a-f0-9]{64}$/);
  assert.equal(h1, h2);
  assert.equal(await computePhoneLookupHash('1234'), '');
});

test('formatPaymentMethodLabel returns Vietnamese labels for primary and secondary bank gateways', async () => {
  const { formatPaymentMethodLabel } = await import('./commerce');
  assert.equal(formatPaymentMethodLabel('vietqr'), 'VietQR (TK 1)');
  assert.equal(formatPaymentMethodLabel('bank2'), 'Chuyển khoản (TK 2)');
  assert.equal(formatPaymentMethodLabel('card'), 'Thẻ Online');
  assert.equal(formatPaymentMethodLabel('cod'), 'COD');
});

test('computeComboDiscount and calculateOrderTotals apply tiered wholesale discounts at 5+, 10+, and 20+ items', async () => {
  const { computeComboDiscount, calculateOrderTotals } = await import('./commerce');
  const five = computeComboDiscount([{ price: 300000, quantity: 5 }]);
  assert.equal(five.isWholesale, true);
  assert.equal(five.discountPct, 20);
  assert.equal(five.discount, 300000);
  assert.match(five.label, /Giá sỉ 5\+/);

  const ten = computeComboDiscount([{ price: 300000, quantity: 10 }]);
  assert.equal(ten.isWholesale, true);
  assert.equal(ten.discountPct, 25);
  assert.equal(ten.discount, 750000);

  const twenty = computeComboDiscount([{ price: 300000, quantity: 20 }]);
  assert.equal(twenty.isWholesale, true);
  assert.equal(twenty.discountPct, 30);
  assert.equal(twenty.discount, 1800000);

  const totals = calculateOrderTotals([{ price: 300000, quantity: 5 }], percentVoucher, Date.parse('2026-06-01'));
  assert.equal(totals.isWholesale, true);
  assert.equal(totals.comboDiscount, 0);
  assert.equal(totals.wholesaleDiscount, 300000);
  assert.equal(totals.discount, 60000);
  assert.equal(totals.shippingFee, 0);
  assert.equal(totals.total, 1500000 - 300000 - 60000);
});

test('findBestVoucher picks the voucher producing maximum savings taking effective shipping into account', async () => {
  const { findBestVoucher } = await import('./commerce');
  const fixedBig: Voucher = {
    id: 'v3',
    code: 'GIAM80K',
    title: 'Giảm 80K',
    description: 'Đơn từ 500k',
    discountType: 'fixed',
    discountValue: 80000,
    minOrderAmount: 500000,
    maxDiscountAmount: 80000,
    usageLimit: 50,
    usedCount: 0,
    active: true,
    expiresAt: '2029-12-31T23:59:59Z',
  };
  const all = [percentVoucher, freeshipVoucher, fixedBig];

  // Subtotal 300k: FREESHIP saves 30k, percentVoucher saves 30k (same -> first valid or higher), fixedBig ineligible
  const lowOrder = findBestVoucher(all, 320000, Date.parse('2026-06-01'), 30000);
  assert.equal(lowOrder.voucher?.code, 'SOI10');
  assert.equal(lowOrder.totalSavings, 32000);

  // Subtotal 600k with shipping already free (0): GIAM80K beats SOI10 (capped at 60k) and FREESHIP (0)
  const midOrder = findBestVoucher(all, 600000, Date.parse('2026-06-01'), 0);
  assert.equal(midOrder.voucher?.code, 'GIAM80K');
  assert.equal(midOrder.totalSavings, 80000);
});

test('computeProfitAnalytics calculates COGS, discounts, freeship subsidy, and net margin accurately', async () => {
  const { computeProfitAnalytics } = await import('./commerce');
  const products: Product[] = [
    {
      id: 'p1', sku: 'S1', name: 'Tee Heavy', category: 'unisex', price: 350000, costPrice: 140000,
      description: '', material: 'Cotton', fit: 'Boxy', imageUrl: '/a.jpg', colors: [], sizes: ['M'], stock: 10,
      ratingAvg: 5, ratingCount: 1, featured: true, active: true,
    },
  ];
  const orders: Order[] = [
    {
      id: 'o1', orderCode: 'SOI-P1', userId: 'u1', customerName: 'An', customerEmail: 'a@b.c',
      customerPhone: '0912345678', shippingAddress: 'HCM', note: '',
      items: [{ productId: 'p1', name: 'Tee Heavy', price: 350000, costPrice: 140000, imageUrl: '/a.jpg', size: 'M', color: 'Đen', quantity: 2 }],
      subtotal: 700000, comboDiscount: 70000, discount: 50000, shippingFee: 0, total: 580000, voucherCode: 'SOI50K',
      paymentMethod: 'vietqr', paymentStatus: 'paid', paymentRef: '', status: 'delivered', trackingNote: '',
    },
    {
      id: 'o2', orderCode: 'SOI-P2', userId: 'u2', customerName: 'Bình', customerEmail: '',
      customerPhone: '0988777666', shippingAddress: 'HN', note: '',
      items: [{ productId: 'p1', name: 'Tee Heavy', price: 350000, imageUrl: '/a.jpg', size: 'L', color: 'Trắng', quantity: 1 }],
      subtotal: 350000, discount: 0, shippingFee: 30000, total: 380000, voucherCode: '',
      paymentMethod: 'cod', paymentStatus: 'unpaid', paymentRef: '', status: 'cancelled', trackingNote: '',
    },
  ];
  const profit = computeProfitAnalytics(orders, products, 25000);
  assert.equal(profit.grossMerchandiseValue, 700000);
  assert.equal(profit.totalDiscounts, 120000);
  assert.equal(profit.netProductRevenue, 580000);
  assert.equal(profit.totalCogs, 280000);
  assert.equal(profit.freeShipSubsidyCost, 25000);
  assert.equal(profit.netProfit, 275000);
  assert.equal(profit.profitMarginPct, 47.4);
});

test('recommendCartCrossSell prioritizes complementary active products and recently viewed items', async () => {
  const { recommendCartCrossSell } = await import('./commerce');
  const p1: Product = {
    id: 'p1', sku: 'S1', name: 'Áo A', category: 'unisex', price: 300000, description: '',
    material: 'Cotton', fit: 'Boxy', imageUrl: '/a.jpg', colors: [], sizes: ['M'], stock: 5,
    ratingAvg: 4.8, ratingCount: 3, featured: true, active: true,
  };
  const p2: Product = {
    id: 'p2', sku: 'S2', name: 'Áo B', category: 'men', price: 250000, description: '',
    material: 'Cotton', fit: 'Regular', imageUrl: '/b.jpg', colors: [], sizes: ['L'], stock: 8,
    ratingAvg: 4.9, ratingCount: 5, featured: false, active: true,
  };
  const p3: Product = {
    id: 'p3', sku: 'S3', name: 'Áo C hết hàng', category: 'women', price: 220000, description: '',
    material: 'Cotton', fit: 'Baby', imageUrl: '/c.jpg', colors: [], sizes: ['S'], stock: 0,
    ratingAvg: 4.7, ratingCount: 2, featured: true, active: true,
  };
  const rec = recommendCartCrossSell(
    [{ id: 'p1_M_Den', productId: 'p1', name: 'Áo A', price: 300000, imageUrl: '/a.jpg', size: 'M', color: 'Đen', quantity: 1 }],
    [p1, p2, p3],
    ['p2', 'p1', 'p3'],
  );
  assert.equal(rec.crossSell.length, 1);
  assert.equal(rec.crossSell[0].id, 'p2');
  assert.deepEqual(rec.recentlyViewed.map((p) => p.id), ['p2', 'p1']);
});

test('calculateOrderTotals includes giftWrap fee when enabled and keeps 0 when disabled', async () => {
  const { calculateOrderTotals, GIFT_WRAP_FEE } = await import('./commerce');
  const base = calculateOrderTotals([{ price: 300000, quantity: 1 }], null, Date.parse('2026-06-01'), {
    giftWrap: false,
  });
  assert.equal(base.giftFee, 0);
  assert.equal(base.total, 330000);

  const gifted = calculateOrderTotals([{ price: 300000, quantity: 1 }], null, Date.parse('2026-06-01'), {
    giftWrap: true,
  });
  assert.equal(gifted.giftFee, GIFT_WRAP_FEE);
  assert.equal(gifted.total, 330000 + GIFT_WRAP_FEE);
});

test('resolveLookbookItems and calculateLookbookSetPricing pair products and compute combo discount', async () => {
  const { LOOKBOOK_SETS, resolveLookbookItems, calculateLookbookSetPricing } = await import('./lookbook');
  const sampleProducts: Product[] = [
    {
      id: 'p1', sku: 'S1', name: 'Boxy Đen', category: 'unisex', price: 300000, description: '',
      material: 'Cotton', fit: 'Boxy', imageUrl: '/1.jpg', colors: [{ name: 'Đen Obsidian', hex: '#111' }],
      sizes: ['M', 'L'], stock: 10, ratingAvg: 5, ratingCount: 2, featured: true, active: true,
    },
    {
      id: 'p2', sku: 'S2', name: 'Tee Xám', category: 'women', price: 280000, description: '',
      material: 'Cotton', fit: 'Regular', imageUrl: '/2.jpg', colors: [{ name: 'Xám Tro', hex: '#666' }],
      sizes: ['S', 'M'], stock: 8, ratingAvg: 4.9, ratingCount: 3, featured: false, active: true,
    },
  ];
  const resolved = resolveLookbookItems(LOOKBOOK_SETS[0], sampleProducts);
  assert.equal(resolved.length, 2);
  assert.equal(resolved[0].product.id, 'p1');
  assert.equal(resolved[1].product.id, 'p2');

  const pricing = calculateLookbookSetPricing(resolved);
  assert.equal(pricing.rawTotal, 580000);
  assert.equal(pricing.discount, 58000);
  assert.equal(pricing.finalTotal, 522000);
});

test('getTierBenefits and isBirthdayWindow enforce tier perks and birth-month eligibility', async () => {
  const { getTierBenefits, isBirthdayWindow, calculateOrderTotals } = await import('./commerce');
  const silverLow = getTierBenefits('Bạc', 150000);
  assert.equal(silverLow.discountPct, 3);
  assert.equal(silverLow.qualifiesForFreeship, false);

  const silverFree = getTierBenefits('Bạc', 250000);
  assert.equal(silverFree.qualifiesForFreeship, true);

  const diamond = getTierBenefits('Kim cương', 100000);
  assert.equal(diamond.discountPct, 8);
  assert.equal(diamond.qualifiesForFreeship, true);
  assert.equal(diamond.birthdayGiftAmount, 120000);

  assert.equal(isBirthdayWindow('1998-12-05', new Date('2026-12-24T00:00:00Z')), true);
  assert.equal(isBirthdayWindow('1998-06-05', new Date('2026-12-24T00:00:00Z')), false);
  assert.equal(isBirthdayWindow('', new Date('2026-12-24T00:00:00Z')), false);

  const memberTotals = calculateOrderTotals([{ price: 300000, quantity: 1 }], null, Date.parse('2026-12-24'), {
    memberTier: 'Kim cương',
    memberDiscountPct: 8,
    memberFreeship: true,
  });
  assert.equal(memberTotals.memberDiscount, 24000);
  assert.equal(memberTotals.shippingFee, 0);
  assert.equal(memberTotals.total, 276000);
});

test('evaluateVoucher enforces perUserLimit, scopeCategory, and scopeProductIds', () => {
  const scopedVoucher: Voucher = {
    ...percentVoucher,
    code: 'WOMEN10',
    perUserLimit: 1,
    scopeCategory: 'women',
    scopeProductIds: ['p-women-1'],
  };

  const overUserLimit = evaluateVoucher(scopedVoucher, 400000, Date.parse('2026-06-01'), 30000, {
    userUsageCount: 1,
    cartItems: [{ productId: 'p-women-1', category: 'women' }],
  });
  assert.equal(overUserLimit.valid, false);

  const wrongCat = evaluateVoucher(scopedVoucher, 400000, Date.parse('2026-06-01'), 30000, {
    userUsageCount: 0,
    cartItems: [{ productId: 'p-women-1', category: 'men' }],
  });
  assert.equal(wrongCat.valid, false);

  const wrongProd = evaluateVoucher(scopedVoucher, 400000, Date.parse('2026-06-01'), 30000, {
    userUsageCount: 0,
    cartItems: [{ productId: 'p-other', category: 'women' }],
  });
  assert.equal(wrongProd.valid, false);

  const ok = evaluateVoucher(scopedVoucher, 400000, Date.parse('2026-06-01'), 30000, {
    userUsageCount: 0,
    cartItems: [{ productId: 'p-women-1', category: 'women' }],
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.discount, 40000);
});

test('canCustomerCancelOrder allows pending only and locks confirmed onwards with exact shop note', () => {
  assert.equal(canCustomerCancelOrder('pending'), true);
  assert.equal(canCustomerCancelOrder('confirmed'), false);
  assert.equal(canCustomerCancelOrder('packing'), false);
  assert.equal(canCustomerCancelOrder('shipping'), false);
  assert.equal(canCustomerCancelOrder('delivered'), false);
  assert.equal(canCustomerCancelOrder('returned'), false);
  assert.equal(canCustomerCancelOrder('cancelled'), false);
  assert.equal(canCustomerCancelOrder(''), false);

  assert.equal(shouldShowOrderConfirmedLockNote('pending'), false);
  assert.equal(shouldShowOrderConfirmedLockNote('cancelled'), false);
  assert.equal(shouldShowOrderConfirmedLockNote('confirmed'), true);
  assert.equal(shouldShowOrderConfirmedLockNote('packing'), true);
  assert.equal(shouldShowOrderConfirmedLockNote('shipping'), true);
  assert.equal(shouldShowOrderConfirmedLockNote('delivered'), true);
  assert.equal(shouldShowOrderConfirmedLockNote('returned'), true);

  assert.equal(
    CUSTOMER_CANCEL_LOCKED_NOTE,
    'Đơn đã xác nhận — cần hỗ trợ đổi/hủy vui lòng liên hệ shop.'
  );
});

test('FREESHIP_THRESHOLD_VND, EN formatVND, formatColorLabel, and localizeComboLabel stay consistent', async () => {
  const {
    FREESHIP_THRESHOLD_VND,
    formatVND,
    formatColorLabel,
    localizeComboLabel,
  } = await import('./commerce');

  assert.equal(FREESHIP_THRESHOLD_VND, 499000);
  assert.equal(FREE_SHIPPING_THRESHOLD, 499000);
  assert.equal(FREESHIP_THRESHOLD_VND - 300000, 199000);

  assert.equal(formatVND(300000, 'en'), '300,000 VND');
  assert.equal(formatVND(199000, 'en'), '199,000 VND');
  assert.equal(formatVND(499000, 'en'), '499,000 VND');
  assert.match(formatVND(300000, 'vi'), /300\.000/);

  assert.equal(formatColorLabel('Mặc định', 'en'), 'Default');
  assert.equal(formatColorLabel('Mặc định', 'vi'), 'Mặc định');
  assert.equal(formatColorLabel('Đen', 'en'), 'Black');

  assert.equal(localizeComboLabel('Combo 2 áo (-5%)', 'en'), '2-Tee Combo (-5%)');
  assert.equal(localizeComboLabel('Combo 3 áo (-10%)', 'en'), '3-Tee Combo (-10%)');
  assert.equal(localizeComboLabel('Combo 3+ áo (-10%)', 'en'), '3+ Tee Combo (-10%)');
  assert.equal(localizeComboLabel('Combo 2 áo (-5%)', 'vi'), 'Combo 2 áo (-5%)');

  const combo4 = computeComboDiscount(
    [{ price: 250000, quantity: 4 }],
    { combo2DiscountPct: 5, combo3DiscountPct: 10, wholesale5DiscountPct: 20 },
  );
  assert.equal(formatComboTierLabel(combo4, 'en'), '3+ Tee Combo (-10%)');
  assert.equal(formatComboTierLabel(combo4, 'vi'), 'Combo từ 3 áo (-10%)');

  const combo2 = computeComboDiscount(
    [{ price: 250000, quantity: 2 }],
    { combo2DiscountPct: 5, combo3DiscountPct: 10, wholesale5DiscountPct: 20 },
  );
  assert.equal(formatComboTierLabel(combo2, 'en'), '2-Tee Combo (-5%)');
  assert.equal(formatComboTierLabel(combo2, 'vi'), 'Combo 2 áo (-5%)');
});


