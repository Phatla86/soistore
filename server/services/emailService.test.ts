import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHOP_INFO } from '../../src/utils/shopInfo';
import { resolvePublicStoreUrl as resolveGrowthPublicStoreUrl } from '../../src/utils/growthAutomation';
import { resolvePublicStoreUrl } from '../config/env';
import {
  buildCarrierTrackingUrl,
  buildGiftCardEmailContent,
  buildOrderLifecycleEmailContent,
  buildPayslipEmailHtml,
  buildSoiStoreEmailHtml,
  getEmailBrandLogoUrl,
  resolveDepartmentSender,
  resolveEmailDepartment,
  sanitizeEmailLinkUrl,
  selectMatchingRestockAlertIds,
} from './emailService';

describe('emailService templates and helpers', () => {
  it('always resolves official domain https://soistore.id.vn instead of *.run.app or localhost', () => {
    const prevAppUrl = process.env.APP_URL;
    try {
      process.env.APP_URL = 'https://ais-dev-couhjtqdwwtyryobq46okw-528474036042.asia-northeast1.run.app';
      assert.equal(resolvePublicStoreUrl(), 'https://soistore.id.vn');
      assert.equal(resolvePublicStoreUrl('https://ais-pre-abc.asia-northeast1.run.app/'), 'https://soistore.id.vn');
      assert.equal(resolvePublicStoreUrl('http://localhost:3000'), 'https://soistore.id.vn');
      assert.equal(
        resolveGrowthPublicStoreUrl('https://ais-pre-abc.asia-northeast1.run.app/'),
        'https://soistore.id.vn',
      );
      assert.equal(resolveGrowthPublicStoreUrl('http://localhost:3000'), 'https://soistore.id.vn');
      assert.equal(resolveGrowthPublicStoreUrl('https://soistore.id.vn/'), 'https://soistore.id.vn');

      assert.equal(
        sanitizeEmailLinkUrl('https://ais-dev-abc.run.app/?track=SOI-123'),
        'https://soistore.id.vn/?track=SOI-123',
      );
      assert.equal(
        sanitizeEmailLinkUrl('https://ais-pre-abc.run.app/invoice/SOI-123'),
        'https://soistore.id.vn/invoice/SOI-123',
      );
      assert.equal(
        sanitizeEmailLinkUrl('https://ais-dev-abc.run.app/?ref=KOL-LINHCHI'),
        'https://soistore.id.vn/?ref=KOL-LINHCHI',
      );
      assert.equal(
        sanitizeEmailLinkUrl('https://donhang.ghn.vn/?order_code=GHN123'),
        'https://donhang.ghn.vn/?order_code=GHN123',
      );

      process.env.APP_URL = 'https://shop.soistore.id.vn/';
      assert.equal(resolvePublicStoreUrl(), 'https://shop.soistore.id.vn');
    } finally {
      if (prevAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = prevAppUrl;
      }
    }
  });

  it('builds carrier tracking URLs for GHN, GHTK, VTP, and official domain fallback', () => {
    const prevAppUrl = process.env.APP_URL;
    try {
      process.env.APP_URL = 'https://ais-dev-test.asia-northeast1.run.app';
      assert.ok(buildCarrierTrackingUrl('ghn', 'GHN12345').includes('donhang.ghn.vn'));
      assert.ok(buildCarrierTrackingUrl('ghtk', 'GHTK999').includes('i.ghtk.vn'));
      assert.ok(buildCarrierTrackingUrl('vtp', 'VTP777').includes('viettelpost.com.vn'));
      assert.equal(buildCarrierTrackingUrl('standard', 'STD-123'), 'https://soistore.id.vn/?track=STD-123');
      assert.equal(buildCarrierTrackingUrl('standard', ''), 'https://soistore.id.vn/?track=1');
    } finally {
      if (prevAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = prevAppUrl;
      }
    }
  });

  it('renders order total dark bar as a 2-column table with align="left" and align="right"', () => {
    const prevAppUrl = process.env.APP_URL;
    try {
      process.env.APP_URL = 'https://ais-dev-demo.asia-northeast1.run.app';
      const out = buildOrderLifecycleEmailContent({
        orderId: 'ord-total',
        orderCode: 'SOI-4925',
        type: 'order_confirmed',
        customerName: 'Lê Hoàng',
        customerEmail: 'hoang@example.com',
        shippingAddress: '45 Nguyễn Huệ, Q1, TP.HCM',
        paymentMethod: 'vietqr',
        paymentStatus: 'paid',
        total: 492_500,
        items: [{ name: 'Áo Thun Boxy 280GSM', color: 'Đen', size: 'L', quantity: 1, price: 492_500 }],
        shopInfo: DEFAULT_SHOP_INFO,
      });

      assert.equal(out.html.includes('.run.app'), false);
      assert.ok(out.html.includes('href="https://soistore.id.vn/?track=SOI-4925"'));
      assert.ok(out.html.includes('href="https://soistore.id.vn"'));
      assert.equal(out.html.includes('display:flex'), false);
      assert.match(out.html, /<table[^>]*background:#141413[^>]*>/);
      assert.match(out.html, /<td[^>]*align="left"[^>]*>Tổng giá trị đơn hàng<\/td>/);
      assert.match(out.html, /<td[^>]*align="right"[^>]*>492\.500₫<\/td>/);
    } finally {
      if (prevAppUrl === undefined) {
        delete process.env.APP_URL;
      } else {
        process.env.APP_URL = prevAppUrl;
      }
    }
  });

  it('includes waybill, carrier name, and unboxing video reminder on shipping_waybill email', () => {
    const out = buildOrderLifecycleEmailContent({
      orderId: 'ord-1',
      orderCode: 'SOI-TEST1',
      type: 'shipping_waybill',
      customerName: 'Nguyễn Minh',
      customerEmail: 'minh@example.com',
      shippingAddress: '123 Lê Lợi, Q1, TP.HCM',
      paymentMethod: 'cod',
      paymentStatus: 'unpaid',
      total: 350_000,
      items: [{ name: 'Áo Thun Boxy 280GSM', color: 'Đen', size: 'L', quantity: 1, price: 350_000 }],
      shippingCarrier: 'ghn',
      waybillCode: 'GHN-889911',
      shopInfo: DEFAULT_SHOP_INFO,
    });

    assert.ok(out.html.includes('GHN-889911'));
    assert.ok(out.html.includes('Giao Hàng Nhanh'));
    assert.ok(out.html.includes('quay video'));
    assert.ok(out.html.includes('soistore.id.vn'));
  });

  it('includes 250-300GSM cotton care guide and 10% 30-day voucher on order_completed email', () => {
    const out = buildOrderLifecycleEmailContent({
      orderId: 'ord-2',
      orderCode: 'SOI-DONE9',
      type: 'order_completed',
      customerName: 'Trần Lan',
      customerEmail: 'lan@example.com',
      total: 620_000,
      items: [{ name: 'Áo Heavyweight 300GSM', color: 'Trắng', size: 'M', quantity: 2, price: 310_000 }],
      shopInfo: DEFAULT_SHOP_INFO,
    });

    assert.ok(out.html.includes('250–300GSM'));
    assert.ok(out.html.includes('nước lạnh'));
    assert.ok(out.html.includes('Lộn trái'));
    assert.ok(out.html.includes('CAMON10-ONE9'));
    assert.ok(out.html.includes('30 ngày'));
  });

  it('renders responsive HTML payslip email with #0f172a header, I/II earnings & deductions, NET PAY table, and official /staff CTA', () => {
    const html = buildPayslipEmailHtml(
      {
        id: 'pay-2026-12-e1',
        month: '2026-12',
        employeeId: 'e1',
        employeeEmail: 'lan@soistore.id.vn',
        employeeName: 'Nguyễn <Lan> Anh',
        positionLabel: 'Thu ngân',
        gradeLevel: 2,
        workedDays: 24,
        workedHours: 144,
        overtimeHours: 1.5,
        overtimeRatePerHour: 50_000,
        approvedOtCount: 1,
        lateMinutes: 10,
        basePay: 6_500_000,
        overtimePay: 75_000,
        mealAllowance: 840_000,
        kpiBonus: 1_000_000,
        salesCommission: 250_000,
        latePenalty: 20_000,
        advanceDeducted: 500_000,
        grossPay: 8_665_000,
        netPay: 8_145_000,
        status: 'published',
      },
      DEFAULT_SHOP_INFO,
      'https://ais-dev-demo.asia-northeast1.run.app',
    );

    assert.equal(html.includes('.run.app'), false);
    assert.equal(html.includes('<Lan>'), false);
    assert.ok(html.includes('Nguyễn &lt;Lan&gt; Anh'));
    assert.ok(html.includes('background:#0f172a'));
    assert.ok(html.includes('PHIẾU LƯƠNG KỲ 2026-12'));
    assert.ok(html.includes('BẢO MẬT'));
    assert.ok(html.includes('I. Khoản thu nhập (+)'));
    assert.ok(html.includes('#047857'));
    assert.ok(html.includes('1.5 giờ OT đã duyệt × 50.000đ'));
    assert.ok(html.includes('II. Khoản khấu trừ (-)'));
    assert.ok(html.includes('#dc2626'));
    assert.ok(html.includes('THỰC LĨNH (NET PAY)'));
    assert.ok(html.includes('font-size:22px'));
    assert.ok(html.includes('tabular-nums'));
    assert.ok(html.includes('href="https://soistore.id.vn/staff"'));
    assert.ok(html.includes('Xem bản PDF &amp; Xác nhận phiếu lương'));
  });

  it('escapes HTML injection payloads and rewrites *.run.app links passed into buildSoiStoreEmailHtml', () => {
    const html = buildSoiStoreEmailHtml({
      shopInfo: DEFAULT_SHOP_INFO,
      badgeText: 'Test',
      headline: 'Hello',
      recipientName: '<script>alert(1)</script>',
      introText: 'Normal text',
      ctaLabel: 'Open',
      ctaUrl: 'https://ais-dev-demo.run.app/?ref=KOL-TEST',
      secondaryCtaLabel: 'Invoice',
      secondaryCtaUrl: 'https://ais-pre-demo.run.app/invoice/SOI-9',
      appUrl: 'https://ais-dev-demo.run.app',
    });
    assert.equal(html.includes('<script>alert(1)</script>'), false);
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.equal(html.includes('.run.app'), false);
    assert.ok(html.includes('href="https://soistore.id.vn/?ref=KOL-TEST"'));
    assert.ok(html.includes('href="https://soistore.id.vn/invoice/SOI-9"'));
    assert.ok(html.includes('href="https://soistore.id.vn"'));
  });

  it('resolves all 3 departmental senders and reply-to headers with env overrides and free-domain guard', () => {
    const prevOrders = process.env.RESEND_FROM_EMAIL;
    const prevHr = process.env.RESEND_HR_FROM_EMAIL;
    const prevKol = process.env.RESEND_KOL_FROM_EMAIL;
    try {
      delete process.env.RESEND_FROM_EMAIL;
      delete process.env.RESEND_HR_FROM_EMAIL;
      delete process.env.RESEND_KOL_FROM_EMAIL;

      assert.equal(resolveEmailDepartment('hr@soistore.id.vn'), 'hr');
      assert.equal(resolveEmailDepartment('hr'), 'hr');
      assert.equal(resolveEmailDepartment('kol@soistore.id.vn'), 'kol');
      assert.equal(resolveEmailDepartment('kol'), 'kol');
      assert.equal(resolveEmailDepartment('donhang@soistore.id.vn'), 'orders');
      assert.equal(resolveEmailDepartment('attacker@evil.com'), 'orders');

      const orders = resolveDepartmentSender('orders');
      assert.equal(orders.fromHeader, 'SỢI STORE <donhang@soistore.id.vn>');
      assert.equal(orders.replyTo, 'donhang@soistore.id.vn');

      const hr = resolveDepartmentSender('hr');
      assert.equal(hr.fromHeader, 'SỢI STORE — Nhân sự <hr@soistore.id.vn>');
      assert.equal(hr.replyTo, 'hr@soistore.id.vn');

      const kol = resolveDepartmentSender('kol');
      assert.equal(kol.fromHeader, 'SỢI STORE — Đối tác <kol@soistore.id.vn>');
      assert.equal(kol.replyTo, 'kol@soistore.id.vn');

      process.env.RESEND_HR_FROM_EMAIL = 'SỢI HR <people@soistore.id.vn>';
      process.env.RESEND_KOL_FROM_EMAIL = 'bad@gmail.com';
      const customHr = resolveDepartmentSender('hr');
      assert.equal(customHr.fromHeader, 'SỢI HR <people@soistore.id.vn>');
      assert.equal(customHr.replyTo, 'hr@soistore.id.vn');

      const guardedKol = resolveDepartmentSender('kol');
      assert.equal(guardedKol.fromEmail, 'onboarding@resend.dev');
      assert.equal(guardedKol.replyTo, 'kol@soistore.id.vn');
      assert.ok(guardedKol.fromFallbackReason.includes('gmail.com'));
    } finally {
      if (prevOrders === undefined) delete process.env.RESEND_FROM_EMAIL;
      else process.env.RESEND_FROM_EMAIL = prevOrders;
      if (prevHr === undefined) delete process.env.RESEND_HR_FROM_EMAIL;
      else process.env.RESEND_HR_FROM_EMAIL = prevHr;
      if (prevKol === undefined) delete process.env.RESEND_KOL_FROM_EMAIL;
      else process.env.RESEND_KOL_FROM_EMAIL = prevKol;
    }
  });

  it('embeds Vintage logo in horizontal dark #0f172a table header across order, KOL, and payslip emails', () => {
    const logoUrl = getEmailBrandLogoUrl('https://ais-dev-test.asia-northeast1.run.app');
    assert.equal(logoUrl, 'https://soistore.id.vn/assets/branding/icon-vintage.png');

    const orderHtml = buildOrderLifecycleEmailContent({
      orderId: 'ord-logo',
      orderCode: 'SOI-LOGO',
      type: 'order_confirmed',
      customerName: 'Minh Anh',
      customerEmail: 'minh@example.com',
      total: 320_000,
      items: [{ name: 'Áo Cotton', color: 'Trắng', size: 'M', quantity: 1, price: 320_000 }],
      shopInfo: DEFAULT_SHOP_INFO,
    }).html;

    const kolHtml = buildSoiStoreEmailHtml({
      shopInfo: DEFAULT_SHOP_INFO,
      badgeText: 'Đối soát KOL',
      headerSubtitle: 'Đối tác KOL / Affiliate · soistore.id.vn',
      headline: 'Hoa hồng tháng 12',
      recipientName: 'Linh Chi',
      introText: 'Đối soát đã duyệt.',
      ctaLabel: 'Xem cổng KOL',
      ctaUrl: 'https://soistore.id.vn/kol',
    });

    const payslipHtml = buildPayslipEmailHtml(
      {
        id: 'pay-logo',
        month: '2026-12',
        employeeId: 'e1',
        employeeEmail: 'hr@soistore.id.vn',
        employeeName: 'Trần Bảo',
        positionLabel: 'Bán hàng',
        gradeLevel: 1,
        workedDays: 20,
        workedHours: 120,
        overtimeHours: 0,
        overtimeRatePerHour: 50_000,
        approvedOtCount: 0,
        lateMinutes: 0,
        basePay: 5_000_000,
        overtimePay: 0,
        mealAllowance: 500_000,
        kpiBonus: 0,
        salesCommission: 0,
        latePenalty: 0,
        advanceDeducted: 0,
        grossPay: 5_500_000,
        netPay: 5_500_000,
        status: 'published',
      },
      DEFAULT_SHOP_INFO,
      'https://ais-dev-test.asia-northeast1.run.app',
    );

    for (const html of [orderHtml, kolHtml, payslipHtml]) {
      assert.ok(html.includes('background:#0f172a'));
      assert.ok(html.includes('src="https://soistore.id.vn/assets/branding/icon-vintage.png"'));
      assert.ok(html.includes('width="38" height="38"'));
      assert.ok(html.includes('border-radius:8px'));
      assert.equal(html.includes('display:flex'), false);
      assert.equal(html.includes('.run.app'), false);
    }
    assert.ok(kolHtml.includes('Đối tác KOL / Affiliate · soistore.id.vn'));
  });

  it('builds branded gift card email with dark table header, Vintage logo, XSS escaping, and safe store URL', () => {
    const result = buildGiftCardEmailContent({
      code: 'GIFT-2026-AB12',
      initialAmount: 500_000,
      balance: 350_000,
      recipientName: 'Lan <script>alert(1)</script>',
      recipientEmail: 'lan@example.com',
      senderName: 'Minh & Bạn',
      message: 'Chúc mừng sinh nhật! <b>Vui vẻ</b>',
      expiresAt: '2027-06-30T23:59:59.999Z',
      shopInfo: DEFAULT_SHOP_INFO,
      appUrl: 'https://ais-dev-demo.asia-northeast1.run.app',
    });

    assert.equal(result.storeUrl, 'https://soistore.id.vn');
    assert.ok(result.subject.includes('500.000₫'));
    assert.ok(result.html.includes('background:#0f172a'));
    assert.ok(result.html.includes('src="https://soistore.id.vn/assets/branding/icon-vintage.png"'));
    assert.ok(result.html.includes('GIFT-2026-AB12'));
    assert.ok(result.html.includes('500.000₫'));
    assert.ok(result.html.includes('350.000₫'));
    assert.ok(result.html.includes('Số dư hiện còn'));
    assert.ok(result.html.includes('30/06/2027'));
    assert.ok(result.html.includes('Hướng dẫn dùng khi thanh toán'));
    assert.ok(result.html.includes('Dùng thẻ quà tặng ngay'));
    assert.ok(result.html.includes('href="https://soistore.id.vn"'));
    assert.ok(result.html.includes('mailto:donhang@soistore.id.vn'));
    assert.equal(result.html.includes('<script>'), false);
    assert.ok(result.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.equal(result.html.includes('<b>Vui vẻ</b>'), false);
    assert.ok(result.html.includes('Minh &amp; Bạn'));
    assert.equal(result.html.includes('display:flex'), false);
    assert.equal(result.html.includes('.run.app'), false);

    const noNoteOrExpiry = buildGiftCardEmailContent({
      code: 'GIFT-FREE-9999',
      initialAmount: 200_000,
      recipientEmail: 'khach@example.com',
      senderName: 'SỢI STORE',
      message: '',
      shopInfo: DEFAULT_SHOP_INFO,
    });
    assert.ok(noNoteOrExpiry.html.includes('Không giới hạn thời gian'));
    assert.equal(noNoteOrExpiry.html.includes('Lời chúc từ'), false);
    assert.equal(noNoteOrExpiry.html.includes('Số dư hiện còn'), false);
    assert.equal(noNoteOrExpiry.html.includes('từ <strong>SỢI STORE</strong> tại <strong>SỢI STORE</strong>'), false);
    assert.equal(noNoteOrExpiry.html.includes('.run.app'), false);
  });

  it('matches only waiting alerts for the exact restocked variants when variants[] is supplied', () => {
    const alerts = [
      { id: 'a1', productId: 'p1', color: 'Đen', size: 'M', status: 'waiting' },
      { id: 'a2', productId: 'p1', color: 'Đen', size: 'L', status: 'waiting' },
      { id: 'a3', productId: 'p1', color: 'Trắng', size: 'M', status: 'waiting' },
      { id: 'a4', productId: 'p1', color: 'Đen', size: 'M', status: 'notified' },
      { id: 'a5', productId: 'p2', color: 'Đen', size: 'M', status: 'waiting' },
    ];

    const matched = selectMatchingRestockAlertIds(alerts, {
      productId: 'p1',
      variants: [{ color: 'đen ', size: ' m' }],
    });
    assert.deepEqual([...matched], ['a1']);

    const allWaiting = selectMatchingRestockAlertIds(alerts, { allWaiting: true });
    assert.deepEqual([...allWaiting].sort(), ['a1', 'a2', 'a3', 'a5']);

    const single = selectMatchingRestockAlertIds(alerts, { alertId: 'a2' });
    assert.deepEqual([...single], ['a2']);
  });
});
