import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AdminExpense, Order, Product, ReturnRequest } from '../../src/types';
import type { PosReceiptRecord } from '../../src/utils/features';
import type { OtRequestRecord } from '../../src/utils/hrWorkforce';
import { resolveDepartmentSender } from './emailService';
import {
  aggregatePeriodReportMetrics,
  buildPeriodReportEmailContent,
  buildPeriodReportEmailSubject,
  formatPeriodReportTelegram,
  getIsoWeekRangeInfo,
  getMonthRangeInfo,
  INTERNAL_REPORT_FROM_EMAIL,
  INTERNAL_REPORT_SENDER_NAME,
  isLastDayOfMonthInVietnam,
  isSundayInVietnam,
  REPORT_BRAND_LOGO_URL,
  resolveInternalReportEmailSender,
  shouldSendMonthlyReport,
  shouldSendWeeklyReport,
} from './periodReportService';

describe('periodReportService pure logic', () => {
  it('computes ISO week 2026-W53 across year boundary in Asia/Ho_Chi_Minh', () => {
    const onSunday22Vn = new Date('2027-01-03T15:00:00.000Z'); // 2027-01-03 22:00 VN (Sun)
    const info = getIsoWeekRangeInfo(onSunday22Vn);
    assert.equal(info.key, '2026-W53');
    assert.equal(info.startYmd, '2026-12-28');
    assert.equal(info.endYmd, '2027-01-03');
    assert.equal(info.displayRange, '28/12 - 03/01/2027');
    assert.equal(info.prevKey, '2026-W52');
    assert.equal(info.prevStartYmd, '2026-12-21');
    assert.equal(info.prevEndYmd, '2026-12-27');

    assert.equal(isSundayInVietnam(onSunday22Vn), true);
    // 2027-01-03T17:00:00Z is Monday 00:00 VN
    assert.equal(isSundayInVietnam('2027-01-03T17:00:00.000Z'), false);
  });

  it('detects month-end accurately for 28/29/30/31-day months in Asia/Ho_Chi_Minh', () => {
    assert.equal(isLastDayOfMonthInVietnam('2027-02-28T15:00:00.000Z'), true);
    assert.equal(isLastDayOfMonthInVietnam('2024-02-28T15:00:00.000Z'), false);
    assert.equal(isLastDayOfMonthInVietnam('2024-02-29T15:00:00.000Z'), true);
    assert.equal(isLastDayOfMonthInVietnam('2026-04-30T15:00:00.000Z'), true);
    assert.equal(isLastDayOfMonthInVietnam('2026-12-30T15:00:00.000Z'), false);
    assert.equal(isLastDayOfMonthInVietnam('2026-12-31T15:00:00.000Z'), true);
    // Rollover past midnight VN: 2026-12-31T17:00:00Z is 2027-01-01 00:00 VN
    assert.equal(isLastDayOfMonthInVietnam('2026-12-31T17:00:00.000Z'), false);

    const decInfo = getMonthRangeInfo('2026-12-31T15:00:00.000Z');
    assert.equal(decInfo.key, '2026-12');
    assert.equal(decInfo.startYmd, '2026-12-01');
    assert.equal(decInfo.endYmd, '2026-12-31');
    assert.equal(decInfo.prevKey, '2026-11');
    assert.equal(decInfo.prevStartYmd, '2026-11-01');
    assert.equal(decInfo.prevEndYmd, '2026-11-30');
    assert.equal(decInfo.subjectLabel, 'Tháng 12/2026');
  });

  it('enforces weekly and monthly auto-send schedule and idempotency keys', () => {
    const sun2159 = new Date('2027-01-03T14:59:00.000Z');
    const sun2200 = new Date('2027-01-03T15:00:00.000Z');
    const sat2200 = new Date('2027-01-02T15:00:00.000Z');

    assert.equal(shouldSendWeeklyReport({ enabled: true, now: sun2159, lastWeeklySentKey: null }), false);
    assert.equal(shouldSendWeeklyReport({ enabled: true, now: sat2200, lastWeeklySentKey: null }), false);
    assert.equal(shouldSendWeeklyReport({ enabled: true, now: sun2200, lastWeeklySentKey: '2026-W52' }), true);
    assert.equal(shouldSendWeeklyReport({ enabled: true, now: sun2200, lastWeeklySentKey: '2026-W53' }), false);
    assert.equal(shouldSendWeeklyReport({ enabled: false, now: sun2200, lastWeeklySentKey: null }), false);

    const monthEnd2159 = new Date('2026-12-31T14:59:00.000Z');
    const monthEnd2200 = new Date('2026-12-31T15:00:00.000Z');
    const dec30 = new Date('2026-12-30T15:00:00.000Z');

    assert.equal(shouldSendMonthlyReport({ enabled: true, now: monthEnd2159, lastMonthlySentKey: null }), false);
    assert.equal(shouldSendMonthlyReport({ enabled: true, now: dec30, lastMonthlySentKey: null }), false);
    assert.equal(shouldSendMonthlyReport({ enabled: true, now: monthEnd2200, lastMonthlySentKey: '2026-11' }), true);
    assert.equal(shouldSendMonthlyReport({ enabled: true, now: monthEnd2200, lastMonthlySentKey: '2026-12' }), false);
    assert.equal(shouldSendMonthlyReport({ enabled: false, now: monthEnd2200, lastMonthlySentKey: null }), false);
  });

  it('aggregates Online vs POS, AOV delta, OT cost at 50k/h, Top 5 products, and low stock', () => {
    const products = [
      {
        id: 'p1',
        sku: 'SOI-1',
        active: true,
        name: 'Áo Boxy <script>x</script>',
        price: 300_000,
        costPrice: 120_000,
        stock: 3,
        colors: [{ name: 'Đen', hex: '#111111' }],
        sizes: ['M'],
        variantStock: { 'Đen__M': 3 },
      },
      { id: 'p2', sku: 'SOI-2', active: true, name: 'Áo Polo', price: 400_000, costPrice: 180_000, stock: 20, colors: [{ name: 'Trắng', hex: '#fff' }], sizes: ['L'], variantStock: { 'Trắng__L': 20 } },
      { id: 'p3', sku: 'SOI-3', active: true, name: 'Áo Raglan', price: 250_000, costPrice: 100_000, stock: 20, colors: [], sizes: [], variantStock: {} },
      { id: 'p4', sku: 'SOI-4', active: true, name: 'Áo Tank', price: 200_000, costPrice: 90_000, stock: 20, colors: [], sizes: [], variantStock: {} },
      { id: 'p5', sku: 'SOI-5', active: true, name: 'Áo Hoodie', price: 500_000, costPrice: 220_000, stock: 20, colors: [], sizes: [], variantStock: {} },
      { id: 'p6', sku: 'SOI-6', active: true, name: 'Áo Sweater', price: 150_000, costPrice: 60_000, stock: 20, colors: [], sizes: [], variantStock: {} },
    ] as unknown as Product[];

    const orders = [
      {
        id: 'o-cur-1',
        status: 'delivered',
        total: 600_000,
        createdAt: '2026-12-29T04:00:00.000Z',
        items: [{ productId: 'p1', name: 'Áo Boxy <script>x</script>', quantity: 2, price: 300_000 }],
      },
      {
        id: 'o-cur-2',
        status: 'pending',
        total: 500_000,
        createdAt: '2026-12-30T04:00:00.000Z',
        items: [{ productId: 'p5', name: 'Áo Hoodie', quantity: 1, price: 500_000 }],
      },
      {
        id: 'o-cur-cancel',
        status: 'cancelled',
        total: 999_000,
        createdAt: '2026-12-31T04:00:00.000Z',
        items: [{ productId: 'p6', name: 'Áo Sweater', quantity: 5, price: 150_000 }],
      },
      // Previous week (2026-12-21..2026-12-27)
      {
        id: 'o-prev-1',
        status: 'delivered',
        total: 1_000_000,
        createdAt: '2026-12-23T04:00:00.000Z',
        items: [{ productId: 'p2', name: 'Áo Polo', quantity: 2, price: 500_000 }],
      },
    ] as unknown as Order[];

    const posReceipts = [
      {
        id: 'pos-1',
        total: 900_000,
        createdAt: '2027-01-01T06:00:00.000Z',
        items: [
          { productId: 'p2', name: 'Áo Polo', quantity: 1, unitPrice: 400_000 },
          { productId: 'p3', name: 'Áo Raglan', quantity: 1, unitPrice: 250_000 },
          { productId: 'p4', name: 'Áo Tank', quantity: 1, unitPrice: 200_000 },
          { productId: 'p6', name: 'Áo Sweater', quantity: 1, unitPrice: 50_000 },
        ],
      },
    ] as unknown as PosReceiptRecord[];

    const expenses = [
      { id: 'ex1', date: '2026-12-30', amount: 200_000 },
      { id: 'ex-prev', date: '2026-12-22', amount: 150_000 },
    ] as unknown as AdminExpense[];

    const otRequests = [
      { id: 'ot-1', date: '2026-12-29', status: 'approved', hours: 2 },
      { id: 'ot-2', date: '2026-12-31', status: 'approved', hours: 1.5 },
      { id: 'ot-pending', date: '2026-12-31', status: 'pending', hours: 4 },
    ] as unknown as OtRequestRecord[];

    const returnRequests = [{ id: 'r1', status: 'pending' }] as unknown as ReturnRequest[];

    const range = getIsoWeekRangeInfo('2027-01-03T15:00:00.000Z');
    const metrics = aggregatePeriodReportMetrics({
      range,
      orders,
      posReceipts,
      returnRequests,
      products,
      expenses,
      otRequests,
    });

    assert.equal(metrics.onlineCompletedOrders, 1);
    assert.equal(metrics.onlineTotalOrders, 3);
    assert.equal(metrics.onlineRevenue, 1_100_000);
    assert.equal(metrics.posCompletedOrders, 1);
    assert.equal(metrics.posRevenue, 900_000);
    assert.equal(metrics.totalRevenue, 2_000_000);
    assert.equal(metrics.completedOrdersCount, 2);
    assert.equal(metrics.totalOrdersCount, 4);
    // 3 valid orders (2 online non-cancelled + 1 POS) => AOV = 666,667
    assert.equal(metrics.aov, 666_667);
    assert.equal(metrics.hasPreviousData, true);
    assert.equal(metrics.revenueChangePct, 100);
    assert.equal(metrics.approvedOtHours, 3.5);
    assert.equal(metrics.approvedOtCost, 175_000);
    assert.equal(metrics.topProducts.length, 5);
    assert.equal(metrics.topProducts[0].productId, 'p1');
    assert.equal(metrics.lowStockCount, 1);

    const subject = buildPeriodReportEmailSubject(metrics, 'SỢI STORE');
    assert.equal(subject, '[SỢI STORE] Báo cáo doanh thu Tuần (28/12 - 03/01/2027)');

    const email = buildPeriodReportEmailContent(metrics, { brandName: 'SỢI STORE' });
    assert.equal(email.subject, subject);
    assert.ok(email.html.includes(REPORT_BRAND_LOGO_URL));
    assert.ok(email.html.includes('tabular-nums'));
    assert.ok(email.html.includes('&lt;script&gt;x&lt;/script&gt;'));
    assert.ok(!email.html.includes('<script>x</script>'));

    const tg = formatPeriodReportTelegram(metrics, 'SỢI STORE');
    assert.ok(tg.fullText.includes('BÁO CÁO DOANH THU TUẦN (28/12 - 03/01/2027)'));
    assert.ok(tg.fullText.includes('175.000₫'));
    assert.ok(tg.fullText.includes('TOP 5 SẢN PHẨM BÁN CHẠY'));
  });

  it('returns null comparison percentages when no previous period data exists', () => {
    const range = getMonthRangeInfo('2026-12-31T15:00:00.000Z');
    const metrics = aggregatePeriodReportMetrics({
      range,
      orders: [],
      posReceipts: [],
      returnRequests: [],
      products: [],
      otRequests: [],
    });
    assert.equal(metrics.hasPreviousData, false);
    assert.equal(metrics.revenueChangePct, null);
    assert.equal(metrics.ordersChangePct, null);
    assert.equal(metrics.aovChangePct, null);
    assert.equal(buildPeriodReportEmailSubject(metrics, 'SỢI STORE'), '[SỢI STORE] Báo cáo doanh thu Tháng 12/2026');
  });

  it('handles Jan->Dec previous-month boundary and Sunday-on-month-end strictly in Asia/Ho_Chi_Minh', () => {
    // 2027-01-31 is Sunday AND last day of January (31 days)
    const janEndVn = new Date('2027-01-31T15:00:00.000Z'); // 22:00 VN
    assert.equal(isSundayInVietnam(janEndVn), true);
    assert.equal(isLastDayOfMonthInVietnam(janEndVn), true);

    const janMonth = getMonthRangeInfo(janEndVn);
    assert.equal(janMonth.key, '2027-01');
    assert.equal(janMonth.startYmd, '2027-01-01');
    assert.equal(janMonth.endYmd, '2027-01-31');
    assert.equal(janMonth.prevKey, '2026-12');
    assert.equal(janMonth.prevStartYmd, '2026-12-01');
    assert.equal(janMonth.prevEndYmd, '2026-12-31');

    const janWeek = getIsoWeekRangeInfo(janEndVn);
    assert.equal(janWeek.startYmd, '2027-01-25');
    assert.equal(janWeek.endYmd, '2027-01-31');
    assert.equal(janWeek.key, '2027-W04');

    // Leap year 2028 February (29 days)
    assert.equal(isLastDayOfMonthInVietnam('2028-02-28T15:00:00.000Z'), false);
    assert.equal(isLastDayOfMonthInVietnam('2028-02-29T15:00:00.000Z'), true);
    const feb2028 = getMonthRangeInfo('2028-02-29T15:00:00.000Z');
    assert.equal(feb2028.startYmd, '2028-02-01');
    assert.equal(feb2028.endYmd, '2028-02-29');

    // 30-day month June 2026
    assert.equal(isLastDayOfMonthInVietnam('2026-06-30T16:59:59.000Z'), true); // 23:59:59 VN
    assert.equal(isLastDayOfMonthInVietnam('2026-06-30T17:00:00.000Z'), false); // 2026-07-01 00:00:00 VN
  });

  it('routes weekly and monthly report emails via SỢI STORE · Nội bộ <hr@soistore.id.vn> without altering customer or KOL senders', () => {
    const prevOrders = process.env.RESEND_FROM_EMAIL;
    const prevHr = process.env.RESEND_HR_FROM_EMAIL;
    const prevKol = process.env.RESEND_KOL_FROM_EMAIL;
    try {
      delete process.env.RESEND_FROM_EMAIL;
      delete process.env.RESEND_HR_FROM_EMAIL;
      delete process.env.RESEND_KOL_FROM_EMAIL;

      const internalSender = resolveInternalReportEmailSender();
      assert.equal(internalSender.department, 'hr');
      assert.equal(internalSender.fromName, INTERNAL_REPORT_SENDER_NAME);
      assert.equal(internalSender.fromEmail, INTERNAL_REPORT_FROM_EMAIL);
      assert.equal(internalSender.fromEmail, 'hr@soistore.id.vn');
      assert.equal(internalSender.fromHeader, 'SỢI STORE · Nội bộ <hr@soistore.id.vn>');
      assert.equal(internalSender.replyTo, 'hr@soistore.id.vn');

      const orderSender = resolveDepartmentSender('orders');
      assert.equal(orderSender.fromEmail, 'donhang@soistore.id.vn');
      assert.equal(orderSender.fromHeader, 'SỢI STORE <donhang@soistore.id.vn>');

      const kolSender = resolveDepartmentSender('kol');
      assert.equal(kolSender.fromEmail, 'kol@soistore.id.vn');
      assert.equal(kolSender.fromHeader, 'SỢI STORE — Đối tác <kol@soistore.id.vn>');
    } finally {
      if (prevOrders === undefined) delete process.env.RESEND_FROM_EMAIL;
      else process.env.RESEND_FROM_EMAIL = prevOrders;
      if (prevHr === undefined) delete process.env.RESEND_HR_FROM_EMAIL;
      else process.env.RESEND_HR_FROM_EMAIL = prevHr;
      if (prevKol === undefined) delete process.env.RESEND_KOL_FROM_EMAIL;
      else process.env.RESEND_KOL_FROM_EMAIL = prevKol;
    }
  });
});

