import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGa4ItemFromOrderItem,
  buildGa4ItemFromProduct,
  calculateConversionRatePct,
  classifyTrafficSource,
  countTodayOnlineOrders,
  DEFAULT_GA4_MEASUREMENT_ID,
  getRecentVietnamDateYmds,
  getVietnamDateYmd,
  isBotUserAgent,
  isStorefrontAnalyticsPath,
  isValidGaMeasurementId,
  resolveGaMeasurementId,
  sanitizeGaMeasurementId,
} from './analytics';

test('GA4 Measurement ID sanitization, validation, and fallback resolution', () => {
  assert.equal(DEFAULT_GA4_MEASUREMENT_ID, 'G-G53DMTN538');
  assert.equal(sanitizeGaMeasurementId(' g-g53dmtn538 ! '), 'G-G53DMTN538');
  assert.equal(isValidGaMeasurementId('G-G53DMTN538'), true);
  assert.equal(isValidGaMeasurementId('G-ABC123456'), true);
  assert.equal(isValidGaMeasurementId('G-1234'), false);
  assert.equal(isValidGaMeasurementId('UA-12345-1'), false);
  assert.equal(isValidGaMeasurementId('javascript:alert(1)'), false);

  assert.equal(resolveGaMeasurementId('G-CUSTOM123', 'G-ENV999999'), 'G-CUSTOM123');
  assert.equal(resolveGaMeasurementId('', 'G-ENV999999'), 'G-ENV999999');
  assert.equal(resolveGaMeasurementId(undefined, ''), 'G-G53DMTN538');
  assert.equal(resolveGaMeasurementId('', ''), '');
});

test('isBotUserAgent filters crawlers while allowing regular mobile and desktop browsers', () => {
  assert.equal(isBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'), true);
  assert.equal(isBotUserAgent('facebookexternalhit/1.1'), true);
  assert.equal(isBotUserAgent('curl/8.4.0'), true);
  assert.equal(isBotUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'), false);
  assert.equal(isBotUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36'), false);
});

test('isStorefrontAnalyticsPath allows only storefront / and strictly blocks internal routes', () => {
  assert.equal(isStorefrontAnalyticsPath('/'), true);
  assert.equal(isStorefrontAnalyticsPath('/san-pham'), true);

  assert.equal(isStorefrontAnalyticsPath('/admin'), false);
  assert.equal(isStorefrontAnalyticsPath('/admin/orders'), false);
  assert.equal(isStorefrontAnalyticsPath('/staff'), false);
  assert.equal(isStorefrontAnalyticsPath('/staff/pos'), false);
  assert.equal(isStorefrontAnalyticsPath('/nhan-vien'), false);
  assert.equal(isStorefrontAnalyticsPath('/chamcong'), false);
  assert.equal(isStorefrontAnalyticsPath('/cham-cong'), false);
  assert.equal(isStorefrontAnalyticsPath('/attendance'), false);
  assert.equal(isStorefrontAnalyticsPath('/checkin'), false);
  assert.equal(isStorefrontAnalyticsPath('/kol'), false);
  assert.equal(isStorefrontAnalyticsPath('/affiliate'), false);
  assert.equal(isStorefrontAnalyticsPath('/care/SOI-001'), false);
});

test('classifyTrafficSource accurately categorizes tiktok, facebook, google, kol, and direct', () => {
  assert.equal(classifyTrafficSource({ search: '?utm_source=tiktok&utm_campaign=summer' }), 'tiktok');
  assert.equal(classifyTrafficSource({ search: '?ttclid=abc123' }), 'tiktok');
  assert.equal(classifyTrafficSource({ referrer: 'https://www.tiktok.com/@soistore' }), 'tiktok');

  assert.equal(classifyTrafficSource({ search: '?utm_source=facebook&utm_medium=cpc' }), 'facebook');
  assert.equal(classifyTrafficSource({ search: '?fbclid=IwAR12345' }), 'facebook');
  assert.equal(classifyTrafficSource({ referrer: 'https://m.facebook.com/' }), 'facebook');
  assert.equal(classifyTrafficSource({ referrer: 'https://l.instagram.com/' }), 'facebook');

  assert.equal(classifyTrafficSource({ search: '?utm_source=google' }), 'google');
  assert.equal(classifyTrafficSource({ search: '?gclid=CjwKCA' }), 'google');
  assert.equal(classifyTrafficSource({ referrer: 'https://www.google.com.vn/' }), 'google');

  assert.equal(classifyTrafficSource({ search: '?kol=MINH' }), 'kol');
  assert.equal(classifyTrafficSource({ search: '?ref=KOLMINH' }), 'kol');
  assert.equal(classifyTrafficSource({ search: '?aff=KOLANH' }), 'kol');
  assert.equal(classifyTrafficSource({ utmSource: 'kol' }), 'kol');
  assert.equal(classifyTrafficSource({ search: '?utm_source=zalo&utm_medium=social' }), 'kol');
  assert.equal(classifyTrafficSource({ referrer: 'https://blog.example.vn/review-ao' }), 'kol');

  assert.equal(classifyTrafficSource({ search: '', referrer: '' }), 'direct');
  assert.equal(
    classifyTrafficSource({ search: '', referrer: 'https://soistore.id.vn/', currentHost: 'soistore.id.vn' }),
    'direct',
  );
});

test('getVietnamDateYmd and getRecentVietnamDateYmds use Asia/Ho_Chi_Minh timezone', () => {
  assert.equal(getVietnamDateYmd('2026-12-28T18:30:00.000Z'), '2026-12-29');
  assert.equal(getVietnamDateYmd('2026-12-28T16:59:00.000Z'), '2026-12-28');
  assert.deepEqual(getRecentVietnamDateYmds(3, '2026-12-29'), [
    '2026-12-27',
    '2026-12-28',
    '2026-12-29',
  ]);
});

test('countTodayOnlineOrders excludes cancelled and POS orders and respects Vietnam date', () => {
  const targetYmd = '2026-12-29';
  const orders = [
    { status: 'pending' as const, source: 'web' as const, createdAt: '2026-12-28T18:00:00.000Z' },
    { status: 'confirmed' as const, source: 'guest_web' as const, createdAt: '2026-12-29T04:00:00.000Z' },
    { status: 'delivered' as const, source: undefined, createdAt: '2026-12-29T10:00:00.000Z' },
    { status: 'cancelled' as const, source: 'web' as const, createdAt: '2026-12-29T05:00:00.000Z' },
    { status: 'delivered' as const, source: 'pos' as const, createdAt: '2026-12-29T05:00:00.000Z' },
    { status: 'confirmed' as const, source: 'web' as const, createdAt: '2026-12-28T10:00:00.000Z' },
  ];
  assert.equal(countTodayOnlineOrders(orders, targetYmd), 3);
});

test('calculateConversionRatePct computes 1-decimal percentage and guards zero traffic', () => {
  assert.equal(calculateConversionRatePct(0, 0), 0);
  assert.equal(calculateConversionRatePct(5, 0), 0);
  assert.equal(calculateConversionRatePct(3, 100), 3);
  assert.equal(calculateConversionRatePct(7, 150), 4.7);
});

test('buildGa4Item helpers produce valid GA4 VND item payloads', () => {
  const fromProd = buildGa4ItemFromProduct(
    { id: 'p1', sku: 'SOI-280', name: 'Áo Thun Cotton 280GSM', category: 'unisex', price: 299000 },
    { color: 'Đen', size: 'L', quantity: 2 },
  );
  assert.deepEqual(fromProd, {
    item_id: 'SOI-280',
    item_name: 'Áo Thun Cotton 280GSM',
    item_category: 'unisex',
    item_variant: 'Đen / L',
    price: 299000,
    quantity: 2,
  });

  const fromOrder = buildGa4ItemFromOrderItem({
    productId: 'p1',
    name: 'Áo Thun Cotton 280GSM',
    price: 299000,
    color: 'Trắng',
    size: 'M',
    quantity: 1,
  });
  assert.deepEqual(fromOrder, {
    item_id: 'p1',
    item_name: 'Áo Thun Cotton 280GSM',
    item_variant: 'Trắng / M',
    price: 299000,
    quantity: 1,
  });
});
