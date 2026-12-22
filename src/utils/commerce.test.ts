import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderTotals,
  calculateSubtotal,
  canAccessAdminSection,
  computeComboDiscount,
  computeLoyaltyStatus,
  computeRatingSummary,
  computeRevenueStats,
  evaluateVoucher,
  filterAndSortProducts,
  FREE_SHIPPING_THRESHOLD,
  generateReferralCode,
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
  assert.equal(canAccessAdminSection('manager', false, 'roles'), false);
  assert.equal(canAccessAdminSection('staff', false, 'orders'), true);
  assert.equal(canAccessAdminSection('staff', false, 'returns'), true);
  assert.equal(canAccessAdminSection('staff', false, 'support'), true);
  assert.equal(canAccessAdminSection('staff', false, 'products'), false);
  assert.equal(canAccessAdminSection('staff', false, 'audit'), false);
});



