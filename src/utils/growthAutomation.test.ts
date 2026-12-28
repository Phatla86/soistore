import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAbandonedCartEmailContent,
  buildAbandonedCartZaloMessage,
  buildBrandedOrderEmailHtml,
  buildLiveOrderCloseMessage,
  buildPosTelegramLines,
  buildProductTagPrintHtml,
  computeNextSimulatedCarrierCheckpoint,
  filterAbandonedCartsByAge,
  formatCountdownMmSs,
  formatSafeFromHeader,
  getLiveHoldRemainingMs,
  parseLiveOrderLine,
  resolveActiveEmailProvider,
  resolveResendFromEmail,
  type AbandonedCartRecord,
  type LiveOrderHold,
} from './growthAutomation';
import { DEFAULT_SHOP_INFO } from './shopInfo';
import type { Product } from '../types';

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'p1',
    sku: 'SOI-001',
    name: 'Áo Thun Heavyweight 280GSM',
    category: 'unisex',
    price: 299000,
    costPrice: 140000,
    stock: 25,
    sizes: ['S', 'M', 'L', 'XL'],
    colors: [
      { name: 'Đen Obsidian', hex: '#141413' },
      { name: 'Trắng Kem', hex: '#F5F2EB' },
    ],
    imageUrl: '/assets/tee.jpg',
    description: 'Cotton 280GSM',
    material: '100% Cotton 280GSM',
    fit: 'Boxy',
    featured: true,
    active: true,
    ratingAvg: 4.9,
    ratingCount: 12,
  },
];

test('parseLiveOrderLine parses 1-line SKU COLOR SIZE PHONE NAME with Vietnamese accent folding', () => {
  const res = parseLiveOrderLine('SOI-001 DEN M 0901234567 Nguyễn Minh Anh', SAMPLE_PRODUCTS);
  assert.equal(res.ok, true);
  assert.equal(res.sku, 'SOI-001');
  assert.equal(res.color, 'Đen Obsidian');
  assert.equal(res.size, 'M');
  assert.equal(res.customerPhone, '0901234567');
  assert.equal(res.customerName, 'Nguyễn Minh Anh');
});

test('parseLiveOrderLine rejects unknown SKU, missing phone, and unavailable size', () => {
  const badSku = parseLiveOrderLine('NOPE-99 DEN M 0901234567', SAMPLE_PRODUCTS);
  assert.equal(badSku.ok, false);

  const badPhone = parseLiveOrderLine('SOI-001 DEN M 123', SAMPLE_PRODUCTS);
  assert.equal(badPhone.ok, false);

  const badSize = parseLiveOrderLine('SOI-001 DEN XXL 0901234567', SAMPLE_PRODUCTS);
  assert.equal(badSize.ok, false);
});

test('getLiveHoldRemainingMs & formatCountdownMmSs format 15-minute timer safely', () => {
  const now = Date.parse('2026-12-27T10:00:00.000Z');
  const exp = '2026-12-27T10:15:00.000Z';
  assert.equal(formatCountdownMmSs(getLiveHoldRemainingMs(exp, now)), '15:00');
  assert.equal(formatCountdownMmSs(getLiveHoldRemainingMs(exp, now + 65 * 1000)), '13:55');
  assert.equal(formatCountdownMmSs(getLiveHoldRemainingMs(exp, now + 20 * 60 * 1000)), '00:00');
});

test('buildLiveOrderCloseMessage includes product, size, total, and VietQR bank details', () => {
  const hold: LiveOrderHold = {
    id: 'lh-1',
    holdCode: 'LIVE-8891',
    productId: 'p1',
    sku: 'SOI-001',
    productName: 'Áo Thun Heavyweight 280GSM',
    color: 'Đen Obsidian',
    size: 'M',
    quantity: 1,
    unitPrice: 299000,
    totalAmount: 299000,
    customerPhone: '0901234567',
    customerName: 'Minh',
    status: 'holding',
    createdAt: '2026-12-27T10:00:00.000Z',
    expiresAt: '2026-12-27T10:15:00.000Z',
    createdBy: 'Admin',
  };
  const msg = buildLiveOrderCloseMessage(hold, DEFAULT_SHOP_INFO);
  assert.ok(msg.includes('LIVE-8891'));
  assert.ok(msg.includes('SOI-001'));
  assert.ok(msg.includes('Size M'));
  assert.ok(msg.includes('15 phút'));
});

test('buildProductTagPrintHtml escapes HTML, renders requested quantity, and embeds both SKU & Care QRs', () => {
  const html = buildProductTagPrintHtml({
    brandName: 'SỢI STORE',
    productName: 'Áo <script>alert(1)</script> 280GSM',
    sku: 'SOI-001',
    color: 'Đen',
    size: 'L',
    price: 299000,
    quantity: 3,
    format: 'thermal_50x30',
    skuQrDataUrl: 'data:image/png;base64,AAA',
    careQrDataUrl: 'data:image/png;base64,BBB',
    careUrl: 'https://soistore.vn/care/SOI-001',
  });
  assert.equal(html.includes('<script>'), false);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.equal((html.match(/<article class="tag">/g) || []).length, 3);
  assert.ok(html.includes('POS · SKU'));
  assert.ok(html.includes('GIẶT &amp; ĐỔI SIZE'));
  assert.ok(html.includes('50mm 30mm'));
});

test('filterAbandonedCartsByAge filters 30m, 2h, 24h and excludes recovered carts', () => {
  const now = Date.parse('2026-12-27T12:00:00.000Z');
  const carts: AbandonedCartRecord[] = [
    {
      id: 'c1',
      sessionKey: 's1',
      customerName: 'A',
      customerPhone: '0901111111',
      customerEmail: 'a@example.com',
      items: [],
      subtotal: 299000,
      total: 299000,
      status: 'abandoned',
      reminderCount: 0,
      createdAt: new Date(now - 10 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 10 * 60 * 1000).toISOString(),
    },
    {
      id: 'c2',
      sessionKey: 's2',
      customerName: 'B',
      customerPhone: '0902222222',
      customerEmail: 'b@example.com',
      items: [],
      subtotal: 500000,
      total: 500000,
      status: 'abandoned',
      reminderCount: 0,
      createdAt: new Date(now - 90 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 90 * 60 * 1000).toISOString(),
    },
    {
      id: 'c3',
      sessionKey: 's3',
      customerName: 'C',
      customerPhone: '0903333333',
      customerEmail: 'c@example.com',
      items: [],
      subtotal: 700000,
      total: 700000,
      status: 'reminded',
      reminderCount: 1,
      createdAt: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 26 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'c4',
      sessionKey: 's4',
      customerName: 'D',
      customerPhone: '0904444444',
      customerEmail: 'd@example.com',
      items: [],
      subtotal: 300000,
      total: 300000,
      status: 'recovered',
      reminderCount: 1,
      createdAt: new Date(now - 5 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 5 * 60 * 60 * 1000).toISOString(),
    },
  ];

  assert.deepEqual(filterAbandonedCartsByAge(carts, 'all', now).map((c) => c.id), ['c1', 'c2', 'c3']);
  assert.deepEqual(filterAbandonedCartsByAge(carts, '30m', now).map((c) => c.id), ['c2', 'c3']);
  assert.deepEqual(filterAbandonedCartsByAge(carts, '2h', now).map((c) => c.id), ['c3']);
  assert.deepEqual(filterAbandonedCartsByAge(carts, '24h', now).map((c) => c.id), ['c3']);

  const zaloMsg = buildAbandonedCartZaloMessage(carts[1], DEFAULT_SHOP_INFO, 'SOI5');
  assert.ok(zaloMsg.includes('SOI5'));
  const emailContent = buildAbandonedCartEmailContent(carts[1], DEFAULT_SHOP_INFO, 'FREESHIP', 'https://soistore.vn');
  assert.ok(emailContent.subject.includes('FREESHIP'));
  assert.ok(emailContent.text.includes('https://soistore.vn'));
});

test('computeNextSimulatedCarrierCheckpoint progresses carrier tracking states cleanly to delivered', () => {
  const s1 = computeNextSimulatedCarrierCheckpoint('ghn', 'GHN-1234', 'Đã đẩy vận đơn GHN: GHN-1234');
  assert.equal(s1.orderStatus, 'shipping');
  assert.ok(s1.label.includes('GHN-1234'));

  const sFinal = computeNextSimulatedCarrierCheckpoint('ghtk', 'GHTK-9999', '[GHTK GHTK-9999] Bưu tá đang đi phát hàng cho khách');
  assert.equal(sFinal.orderStatus, 'delivered');
  assert.equal(sFinal.carrierStatusCode, 'delivered');
});

test('resolveResendFromEmail falls back to onboarding@resend.dev for unset, free, and unverified domains', () => {
  assert.equal(resolveResendFromEmail('').email, 'onboarding@resend.dev');
  assert.equal(resolveResendFromEmail('').usedFallback, true);
  assert.equal(resolveResendFromEmail('shop@gmail.com').email, 'onboarding@resend.dev');
  assert.equal(resolveResendFromEmail('shop@yahoo.com').email, 'onboarding@resend.dev');
  assert.equal(resolveResendFromEmail('shop@outlook.com').email, 'onboarding@resend.dev');
  assert.equal(resolveResendFromEmail('no-reply@soistudio.vn').email, 'onboarding@resend.dev');

  const verified = resolveResendFromEmail('orders@soistore.com');
  assert.equal(verified.email, 'orders@soistore.com');
  assert.equal(verified.usedFallback, false);
});

test('buildBrandedOrderEmailHtml escapes untrusted inputs and includes order items and totals', () => {
  const html = buildBrandedOrderEmailHtml({
    shopInfo: DEFAULT_SHOP_INFO,
    subject: '[SỢI STORE] Xác nhận đơn SOI-999',
    recipientName: '<script>x</script>Minh',
    orderCode: 'SOI-999',
    shippingAddress: '123 Lê Lợi, Q1',
    paymentMethodLabel: 'COD',
    total: 598000,
    items: [{ name: 'Áo Heavy 280GSM', color: 'Đen', size: 'L', quantity: 2, price: 299000 }],
    message: 'Cảm ơn bạn đã đặt hàng!',
  });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('SOI-999'));
  assert.ok(html.includes('Áo Heavy 280GSM'));
  assert.ok(html.includes('598.000'));
});

test('buildPosTelegramLines formats cashier, payment method, items, discount, total, and phone', () => {
  const lines = buildPosTelegramLines({
    receiptCode: 'POS-ABC12',
    cashierName: 'Thu ngân Lan',
    createdAt: '2026-12-27T10:00:00.000Z',
    paymentMethod: 'vietqr',
    items: [{ name: 'Áo Boxy', color: 'Trắng', size: 'M', quantity: 2, unitPrice: 250000 }],
    subtotal: 500000,
    discount: 50000,
    total: 450000,
    customerPhone: '0901234567',
    note: 'Voucher SOI10',
  });
  const joined = lines.join('\n');
  assert.ok(joined.includes('Thu ngân Lan'));
  assert.ok(joined.includes('VietQR'));
  assert.ok(joined.includes('Áo Boxy · Trắng · Size M × 2'));
  assert.ok(joined.includes('50.000'));
  assert.ok(joined.includes('450.000'));
  assert.ok(joined.includes('0901234567'));
});

test('resolveActiveEmailProvider prioritizes Gmail SMTP over Resend and falls back cleanly', () => {
  // Both configured -> Gmail SMTP wins
  const both = resolveActiveEmailProvider({
    gmailUser: 'shop.soistore@gmail.com',
    gmailAppPassword: 'abcd efgh ijkl mnop',
    resendApiKey: 're_test_123',
    notifyFromEmail: 'orders@soistore.com',
  });
  assert.equal(both.emailConfigured, true);
  assert.equal(both.emailProvider, 'gmail');
  assert.equal(both.providerLabel, 'Gmail SMTP');
  assert.equal(both.fromEmail, 'shop.soistore@gmail.com');
  assert.equal(both.gmailConfigured, true);
  assert.equal(both.resendConfigured, true);

  // Only Resend configured -> Resend fallback
  const resendOnly = resolveActiveEmailProvider({
    gmailUser: 'shop.soistore@gmail.com',
    gmailAppPassword: '',
    resendApiKey: 're_test_123',
    notifyFromEmail: '',
  });
  assert.equal(resendOnly.emailConfigured, true);
  assert.equal(resendOnly.emailProvider, 'resend');
  assert.equal(resendOnly.providerLabel, 'Resend');
  assert.equal(resendOnly.fromEmail, 'onboarding@resend.dev');

  // Neither configured -> none
  const none = resolveActiveEmailProvider({});
  assert.equal(none.emailConfigured, false);
  assert.equal(none.emailProvider, 'none');
  assert.equal(none.fromEmail, '');
});

test('formatSafeFromHeader strips CRLF and dangerous header characters', () => {
  const header = formatSafeFromHeader('SỢI STORE\r\nBcc: evil@attacker.com', 'shop@gmail.com\r\n');
  assert.equal(header, '"SỢI STORE Bcc: evil@attacker.com" <shop@gmail.com>');
  assert.ok(!header.includes('\r'));
  assert.ok(!header.includes('\n'));
});


