import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AdminExpense, Order, Product, ReturnRequest, ShopInfo } from '../../src/types';
import type { PosReceiptRecord } from '../../src/utils/features';
import type { AttendanceRecord, OtRequestRecord } from '../../src/utils/hrWorkforce';
import {
  aggregateDailySummaryMetrics,
  createInMemoryScheduledCronLockStore,
  formatDailySummaryTelegram,
  getScheduledCronLockKey,
  getVietnamClock,
  getVietnamDateParts,
  isSameVietnamDate,
  resolveExpectedCronSecret,
  resolveReportTriggerType,
  runDailySummaryReport,
  shouldAutoSendDailySummary,
  shouldCatchUpDailySummary,
  verifyCronRequestSecret,
  verifyCronSecretHeader,
  type DailySummaryStateDoc,
} from './dailySummaryService';

describe('dailySummaryService pure logic', () => {
  it('converts UTC timestamps into Asia/Ho_Chi_Minh date and hour correctly', () => {
    // 2026-12-28T15:00:00Z === 2026-12-28 22:00 VN
    const at22Vn = getVietnamDateParts('2026-12-28T15:00:00.000Z');
    assert.equal(at22Vn.dateYmd, '2026-12-28');
    assert.equal(at22Vn.displayDate, '28/12/2026');
    assert.equal(at22Vn.hour, 22);
    assert.equal(at22Vn.hhmm, '22:00');

    // 2026-12-28T17:30:00Z === 2026-12-29 00:30 VN
    const nextDayVn = getVietnamDateParts('2026-12-28T17:30:00.000Z');
    assert.equal(nextDayVn.dateYmd, '2026-12-29');
    assert.equal(nextDayVn.hour, 0);
    assert.equal(isSameVietnamDate('2026-12-28T16:59:00.000Z', '2026-12-28'), true);
    assert.equal(isSameVietnamDate('2026-12-28T17:00:00.000Z', '2026-12-28'), false);
  });

  it('aggregates Online vs POS revenue, net profit, pending orders/returns, attendance, OT, and low stock <= 5', () => {
    const products = [
      {
        id: 'p1',
        sku: 'SOI-BOXY',
        active: true,
        name: 'Áo Thun Boxy 280GSM',
        price: 300_000,
        costPrice: 120_000,
        stock: 10,
        colors: [{ name: 'Đen', hex: '#111111' }],
        sizes: ['M', 'L'],
        variantStock: { 'Đen__M': 3, 'Đen__L': 7 },
      },
      {
        id: 'p2',
        sku: 'SOI-POLO',
        active: true,
        name: 'Áo Polo Pique',
        price: 400_000,
        costPrice: 200_000,
        stock: 5,
        colors: [{ name: 'Trắng', hex: '#ffffff' }],
        sizes: ['S'],
        variantStock: { 'Trắng__S': 5 },
      },
    ] as unknown as Product[];

    const orders = [
      {
        id: 'o1',
        code: 'SOI-1',
        status: 'confirmed',
        total: 600_000,
        createdAt: '2026-12-28T03:00:00.000Z', // 10:00 VN
        items: [{ productId: 'p1', name: 'Áo Thun Boxy 280GSM', quantity: 2, price: 300_000 }],
      },
      {
        id: 'o2',
        code: 'SOI-2',
        status: 'pending',
        total: 400_000,
        createdAt: '2026-12-28T14:00:00.000Z', // 21:00 VN
        items: [{ productId: 'p2', name: 'Áo Polo Pique', quantity: 1, price: 400_000 }],
      },
      {
        id: 'o3',
        code: 'SOI-CANCEL',
        status: 'cancelled',
        total: 900_000,
        createdAt: '2026-12-28T05:00:00.000Z',
        items: [{ productId: 'p1', name: 'Áo Thun Boxy 280GSM', quantity: 3, price: 300_000 }],
      },
      {
        id: 'o4',
        code: 'SOI-YDAY',
        status: 'pending',
        total: 300_000,
        createdAt: '2026-12-27T05:00:00.000Z',
        items: [{ productId: 'p1', name: 'Áo Thun Boxy 280GSM', quantity: 1, price: 300_000 }],
      },
    ] as unknown as Order[];

    const posReceipts = [
      {
        id: 'pos-1',
        code: 'POS-1',
        total: 300_000,
        createdAt: '2026-12-28T08:00:00.000Z', // 15:00 VN
        items: [{ productId: 'p1', quantity: 1, unitPrice: 300_000 }],
      },
    ] as unknown as PosReceiptRecord[];

    const returnRequests = [
      { id: 'r1', status: 'pending' },
      { id: 'r2', status: 'approved' },
    ] as unknown as ReturnRequest[];

    const expenses = [
      { id: 'ex1', date: '2026-12-28', amount: 100_000 },
      { id: 'ex2', date: '2026-12-27', amount: 500_000 },
    ] as unknown as AdminExpense[];

    const attendanceRecords = [
      { id: 'a1', date: '2026-12-28', employeeId: 'e1', employeeName: 'Minh Thư' },
      { id: 'a2', date: '2026-12-28', employeeId: 'e1', employeeName: 'Minh Thư' }, // duplicate shift same day
      { id: 'a3', date: '2026-12-28', employeeId: 'e2', employeeName: 'Quốc Bảo' },
      { id: 'a4', date: '2026-12-27', employeeId: 'e3', employeeName: 'Yesterday Staff' },
    ] as unknown as AttendanceRecord[];

    const otRequests = [
      { id: 'ot1', date: '2026-12-28', status: 'approved', hours: 1.5 },
      { id: 'ot2', date: '2026-12-28', status: 'approved', hours: 2 },
      { id: 'ot3', date: '2026-12-28', status: 'pending', hours: 3 },
      { id: 'ot4', date: '2026-12-27', status: 'approved', hours: 4 },
    ] as unknown as OtRequestRecord[];

    const metrics = aggregateDailySummaryMetrics({
      dateYmd: '2026-12-28',
      displayDate: '28/12/2026',
      orders,
      posReceipts,
      returnRequests,
      products,
      expenses,
      attendanceRecords,
      otRequests,
    });

    assert.equal(metrics.onlineOrdersCount, 2);
    assert.equal(metrics.onlineRevenue, 1_000_000);
    assert.equal(metrics.posOrdersCount, 1);
    assert.equal(metrics.posRevenue, 300_000);
    assert.equal(metrics.totalOrdersCount, 3);
    assert.equal(metrics.totalRevenue, 1_300_000);
    // COGS: (2 * 120k + 1 * 200k) + (1 * 120k) = 560k; Expenses today: 100k => Net: 640k
    assert.equal(metrics.estimatedCogs, 560_000);
    assert.equal(metrics.todayExpenses, 100_000);
    assert.equal(metrics.estimatedNetProfit, 640_000);
    assert.equal(metrics.pendingOrdersCount, 2); // o2 + o4
    assert.equal(metrics.processingOrdersCount, 1); // o1
    assert.equal(metrics.pendingReturnsCount, 1);
    assert.equal(metrics.staffCheckedInCount, 2);
    assert.equal(metrics.approvedOtHours, 3.5);
    assert.equal(metrics.approvedOtCount, 2);
    assert.equal(metrics.lowStockCount, 2); // Đen|M (3) and Trắng|S (5)

    const formatted = formatDailySummaryTelegram(metrics, 'SỢI STORE');
    assert.ok(formatted.fullText.includes('[SỢI STORE]'));
    assert.ok(formatted.fullText.includes('Online: 2 | POS: 1'));
    assert.ok(formatted.fullText.includes('Lãi ròng ước tính: 640.000₫'));
    assert.ok(formatted.fullText.includes('Đơn chờ duyệt: 2 đơn'));
    assert.ok(formatted.fullText.includes('Đơn đổi trả chờ duyệt: 1 yêu cầu'));
    assert.ok(formatted.fullText.includes('Nhân viên đi làm: 2 người'));
    assert.ok(formatted.fullText.includes('Giờ OT đã duyệt: 3.5 giờ'));
    assert.ok(formatted.fullText.includes('Đen / M): còn 3'));
    assert.ok(formatted.fullText.includes('Trắng / S): còn 5'));
    // Clean section separation: exactly 3 blank separator lines
    assert.equal(formatted.lines.filter((l) => l === '').length, 3);
  });

  it('prevents duplicate auto sends and only fires in 22:00-22:05 VN window when enabled', () => {
    const at2159 = new Date('2026-12-28T14:59:00.000Z'); // 21:59 VN
    const at2200 = new Date('2026-12-28T15:00:00.000Z'); // 22:00 VN
    const at2205 = new Date('2026-12-28T15:05:00.000Z'); // 22:05 VN
    const at2206 = new Date('2026-12-28T15:06:00.000Z'); // 22:06 VN
    const at23 = new Date('2026-12-28T16:05:00.000Z'); // 23:05 VN

    assert.equal(shouldAutoSendDailySummary({ enabled: true, now: at2159, lastDailyReportDate: '' }), false);
    assert.equal(shouldAutoSendDailySummary({ enabled: true, now: at2200, lastDailyReportDate: '2026-12-27' }), true);
    assert.equal(shouldAutoSendDailySummary({ enabled: true, now: at2205, lastDailyReportDate: '2026-12-27' }), true);
    assert.equal(shouldAutoSendDailySummary({ enabled: true, now: at2206, lastDailyReportDate: '2026-12-27' }), false);
    assert.equal(shouldAutoSendDailySummary({ enabled: true, now: at2205, lastDailyReportDate: '2026-12-28' }), false);
    assert.equal(shouldAutoSendDailySummary({ enabled: false, now: at2205, lastDailyReportDate: '' }), false);
    assert.equal(shouldAutoSendDailySummary({ enabled: true, now: at23, lastDailyReportDate: '' }), false);
  });

  it('verifies CRON_SECRET headers safely using constant-time equality', () => {
    assert.equal(verifyCronSecretHeader('Bearer top-secret', undefined, 'top-secret'), true);
    assert.equal(verifyCronSecretHeader(undefined, 'top-secret', 'top-secret'), true);
    assert.equal(verifyCronSecretHeader('Bearer wrong', undefined, 'top-secret'), false);
    assert.equal(verifyCronSecretHeader('Bearer top-secret', undefined, ''), false);
  });

  it('excludes demo/seed and orphan HR records when aggregating 22:00 VN daily summary', () => {
    const metrics = aggregateDailySummaryMetrics({
      dateYmd: '2026-12-29',
      displayDate: '29/12/2026',
      orders: [],
      posReceipts: [],
      returnRequests: [],
      products: [],
      activeEmployees: [
        { id: 'emp-phat', email: 'phatla1456@gmail.com', fullName: 'La Phát', active: true },
        { id: 'emp-shop', email: 'soistore@gmail.com', fullName: 'Sợi Store', active: true },
      ],
      attendanceRecords: [
        { id: 'att-real', date: '2026-12-29', employeeId: 'emp-phat', employeeEmail: 'phatla1456@gmail.com', employeeName: 'La Phát' },
        { id: 'att-demo', date: '2026-12-29', employeeId: 'emp-lananh', employeeEmail: 'lananh@soistudio.vn', employeeName: 'Trần Lan Anh' },
        { id: 'att-orphan', date: '2026-12-29', employeeId: 'emp-ghost', employeeEmail: 'ghost@gmail.com', employeeName: 'Ghost' },
      ] as unknown as AttendanceRecord[],
      otRequests: [
        { id: 'ot-real', date: '2026-12-29', status: 'approved', hours: 1.5, employeeId: 'emp-shop', employeeEmail: 'soistore@gmail.com', employeeName: 'Sợi Store' },
        { id: 'ot-demo', date: '2026-12-29', status: 'approved', hours: 3, employeeId: 'emp-minhkhoa', employeeEmail: 'minhkhoa@soistudio.vn', employeeName: 'Nguyễn Minh Khoa' },
        { id: 'ot-seed-9', date: '2026-12-29', status: 'approved', hours: 5, employeeId: 'emp-phat', employeeEmail: 'phatla1456@gmail.com', employeeName: 'La Phát' },
      ] as unknown as OtRequestRecord[],
    });

    assert.equal(metrics.staffCheckedInCount, 1);
    assert.deepEqual(metrics.staffCheckedInNames, ['La Phát']);
    assert.equal(metrics.approvedOtCount, 1);
    assert.equal(metrics.approvedOtHours, 1.5);
  });

  it('returns strict Asia/Ho_Chi_Minh clock parts via getVietnamClock', () => {
    const at2205Vn = getVietnamClock('2026-12-28T15:05:00.000Z');
    assert.equal(at2205Vn.todayVN, '2026-12-28');
    assert.equal(at2205Vn.hourVN, 22);
    assert.equal(at2205Vn.minuteVN, 5);
    assert.equal(at2205Vn.hhmm, '22:05');

    const at0001Vn = getVietnamClock('2026-12-28T17:01:00.000Z');
    assert.equal(at0001Vn.todayVN, '2026-12-29');
    assert.equal(at0001Vn.hourVN, 0);
    assert.equal(at0001Vn.minuteVN, 1);
  });

  it('supports idempotent catch-up after 22:00 VN for Cloud Run scale-to-zero safety', () => {
    const at2159 = new Date('2026-12-28T14:59:00.000Z');
    const at2200 = new Date('2026-12-28T15:00:00.000Z');
    const at2245 = new Date('2026-12-28T15:45:00.000Z');
    const at2359 = new Date('2026-12-28T16:59:00.000Z');

    assert.equal(shouldCatchUpDailySummary({ enabled: true, now: at2159, lastSentDate: null }), false);
    assert.equal(shouldCatchUpDailySummary({ enabled: true, now: at2200, lastSentDate: '2026-12-27' }), true);
    assert.equal(shouldCatchUpDailySummary({ enabled: true, now: at2245, lastSentDate: '2026-12-27' }), true);
    assert.equal(shouldCatchUpDailySummary({ enabled: true, now: at2359, lastSentDate: null }), true);
    assert.equal(shouldCatchUpDailySummary({ enabled: true, now: at2245, lastSentDate: '2026-12-28' }), false);
    assert.equal(shouldCatchUpDailySummary({ enabled: false, now: at2245, lastSentDate: null }), false);
  });

  it('enforces fail-closed constant-time auth on cron query key and x-cron-secret header', () => {
    assert.equal(
      verifyCronRequestSecret({ queryKey: 's3cr3t-value', configuredSecret: 's3cr3t-value' }),
      true,
    );
    assert.equal(
      verifyCronRequestSecret({ cronSecretHeader: 's3cr3t-value', configuredSecret: 's3cr3t-value' }),
      true,
    );
    assert.equal(
      verifyCronRequestSecret({ queryKey: 'short', configuredSecret: 's3cr3t-value' }),
      false,
    );
    assert.equal(
      verifyCronRequestSecret({ queryKey: 's3cr3t-valuX', configuredSecret: 's3cr3t-value' }),
      false,
    );
    assert.equal(
      verifyCronRequestSecret({ queryKey: 'anything', configuredSecret: '' }),
      false,
    );
    assert.equal(
      verifyCronRequestSecret({ queryKey: ['s3cr3t-value'], configuredSecret: 's3cr3t-value' }),
      false,
    );

    assert.equal(
      verifyCronRequestSecret({ authorizationHeader: 'Bearer s3cr3t-value', configuredSecret: 's3cr3t-value' }),
      true,
    );
    assert.equal(
      verifyCronRequestSecret({ authorizationHeader: 'Bearer wrong', configuredSecret: 's3cr3t-value' }),
      false,
    );

    assert.equal(
      verifyCronRequestSecret({ querySecret: 's3cr3t-value', configuredSecret: 's3cr3t-value' }),
      true,
    );
    assert.equal(
      verifyCronRequestSecret({ querySecret: 'short', configuredSecret: 's3cr3t-value' }),
      false,
    );
    assert.equal(
      verifyCronRequestSecret({ querySecret: ['s3cr3t-value'], configuredSecret: 's3cr3t-value' }),
      false,
    );

    const prevCron = process.env.CRON_SECRET;
    const prevPay = process.env.PAYMENT_SECRET;
    try {
      process.env.CRON_SECRET = '   ';
      process.env.PAYMENT_SECRET = 'fallback-pay-secret';
      assert.equal(resolveExpectedCronSecret(), 'fallback-pay-secret');
      assert.equal(verifyCronRequestSecret({ cronSecretHeader: 'fallback-pay-secret' }), true);
      delete process.env.CRON_SECRET;
      assert.equal(resolveExpectedCronSecret(), 'fallback-pay-secret');
      delete process.env.PAYMENT_SECRET;
      assert.equal(resolveExpectedCronSecret(), '');
      assert.equal(verifyCronRequestSecret({ cronSecretHeader: 'fallback-pay-secret' }), false);
    } finally {
      if (prevCron === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prevCron;
      if (prevPay === undefined) delete process.env.PAYMENT_SECRET;
      else process.env.PAYMENT_SECRET = prevPay;
    }
  });

  it('classifies manual/test/force flags as manual and default cron as scheduled', () => {
    assert.equal(resolveReportTriggerType({}), 'scheduled');
    assert.equal(resolveReportTriggerType({ trigger: 'cron' }), 'scheduled');
    assert.equal(resolveReportTriggerType({ trigger: 'auto_22h' }), 'scheduled');
    assert.equal(resolveReportTriggerType({ trigger: 'manual' }), 'manual');
    assert.equal(resolveReportTriggerType({ trigger: 'cron', queryTest: '1' }), 'manual');
    assert.equal(resolveReportTriggerType({ trigger: 'cron', queryManual: '1' }), 'manual');
    assert.equal(resolveReportTriggerType({ trigger: 'cron', queryForce: '1' }), 'manual');
    assert.equal(resolveReportTriggerType({ trigger: 'cron', bodyForce: true }), 'manual');
  });

  it('decouples manual/test runs from scheduledCronSent_${vnDate} so 22:00 VN cron always delivers', async () => {
    const lockStore = createInMemoryScheduledCronLockStore();
    let state: DailySummaryStateDoc = {
      enabled: true,
      dailyReportEnabled: true,
      dailyReportTime: '22:00',
      weeklyEnabled: true,
      monthlyEnabled: true,
      reportEmail: 'soistore39@gmail.com',
      hour: 22,
      minute: 0,
      lastDailyReportDate: '2026-12-27',
      lastSentDate: '2026-12-27',
      lastSentAt: null,
      lastStatus: 'idle',
      lastError: null,
      lastWeeklySentKey: null,
      lastWeeklySentAt: null,
      lastWeeklyStatus: 'idle',
      lastWeeklyError: null,
      lastMonthlySentKey: null,
      lastMonthlySentAt: null,
      lastMonthlyStatus: 'idle',
      lastMonthlyError: null,
    };

    const sampleMetrics = aggregateDailySummaryMetrics({
      dateYmd: '2026-12-28',
      displayDate: '28/12/2026',
      orders: [],
      posReceipts: [],
      returnRequests: [],
      products: [],
      attendanceRecords: [],
      otRequests: [],
    });
    const sampleFormatted = formatDailySummaryTelegram(sampleMetrics, 'SỢI STORE');
    const shopInfo = { brandName: 'SỢI STORE' } as ShopInfo;

    let tgCalls = 0;
    let emailCalls = 0;

    const baseDeps = {
      lockStore,
      getState: async () => state,
      persistPatch: async (patch: Partial<DailySummaryStateDoc>) => {
        state = { ...state, ...patch };
        return state;
      },
      computeSummary: async () => ({ metrics: sampleMetrics, formatted: sampleFormatted, shopInfo }),
      sendTelegram: async () => {
        tgCalls += 1;
        return { ok: true };
      },
      sendEmail: async () => {
        emailCalls += 1;
        return { ok: true, provider: 'resend', recipient: 'soistore39@gmail.com' };
      },
    };

    const morningManualTime = new Date('2026-12-28T03:38:00.000Z'); // 10:38 VN
    for (let i = 0; i < 3; i += 1) {
      const manualRes = await runDailySummaryReport({
        trigger: 'manual',
        triggerType: 'manual',
        actor: 'admin@soistore.id.vn',
        force: true,
        now: morningManualTime,
        deps: baseDeps,
      });
      assert.equal(manualRes.ok, true);
      assert.equal(manualRes.sent, true);
      assert.equal(manualRes.skipped, false);
      assert.equal(manualRes.triggerType, 'manual');
      assert.equal(manualRes.vnDate, '2026-12-28');
      assert.equal(manualRes.channels.telegram.ok, true);
      assert.equal(manualRes.channels.email.ok, true);
    }

    // Hard invariant: manual runs NEVER create or mutate scheduledCronSent_${vnDate} or lastSentDate
    assert.equal(await lockStore.get('2026-12-28'), null);
    assert.equal(state.lastSentDate, '2026-12-27');

    // Scheduled 22:00 VN cron MUST still execute and deliver
    const scheduled22Time = new Date('2026-12-28T15:00:29.000Z'); // 22:00:29 VN
    const scheduledRes = await runDailySummaryReport({
      trigger: 'cron',
      triggerType: 'scheduled',
      actor: 'cron-job.org',
      now: scheduled22Time,
      deps: baseDeps,
    });
    assert.equal(scheduledRes.ok, true);
    assert.equal(scheduledRes.sent, true);
    assert.equal(scheduledRes.skipped, false);
    assert.equal(scheduledRes.triggerType, 'scheduled');
    assert.equal(scheduledRes.vnDate, '2026-12-28');
    assert.equal(tgCalls, 4);
    assert.equal(emailCalls, 4);

    const lockRecord = await lockStore.get('2026-12-28');
    assert.equal(lockRecord?.lockKey, getScheduledCronLockKey('2026-12-28'));
    assert.equal(lockRecord?.status, 'completed');

    // Duplicate scheduled cron retry for same vnDate MUST be deduplicated cleanly
    const duplicateRes = await runDailySummaryReport({
      trigger: 'cron',
      triggerType: 'scheduled',
      actor: 'cron-job.org',
      now: scheduled22Time,
      deps: baseDeps,
    });
    assert.equal(duplicateRes.ok, true);
    assert.equal(duplicateRes.sent, false);
    assert.equal(duplicateRes.skipped, true);
    assert.equal(duplicateRes.skippedDuplicate, true);
    assert.equal(duplicateRes.reason, 'already_sent_scheduled');
    assert.equal(duplicateRes.triggerType, 'scheduled');
    assert.equal(duplicateRes.vnDate, '2026-12-28');
    assert.equal(tgCalls, 4);
    assert.equal(emailCalls, 4);
  });

  it('marks scheduled lock failed on all-channel failure so retry succeeds, and isolates single-channel failure', async () => {
    const lockStore = createInMemoryScheduledCronLockStore();
    let state: DailySummaryStateDoc = {
      enabled: true,
      dailyReportEnabled: true,
      dailyReportTime: '22:00',
      weeklyEnabled: true,
      monthlyEnabled: true,
      reportEmail: 'soistore39@gmail.com',
      hour: 22,
      minute: 0,
      lastDailyReportDate: '',
      lastSentDate: null,
      lastSentAt: null,
      lastStatus: 'idle',
      lastError: null,
      lastWeeklySentKey: null,
      lastWeeklySentAt: null,
      lastWeeklyStatus: 'idle',
      lastWeeklyError: null,
      lastMonthlySentKey: null,
      lastMonthlySentAt: null,
      lastMonthlyStatus: 'idle',
      lastMonthlyError: null,
    };

    const sampleMetrics = aggregateDailySummaryMetrics({
      dateYmd: '2026-12-29',
      displayDate: '29/12/2026',
      orders: [],
      posReceipts: [],
      returnRequests: [],
      products: [],
      attendanceRecords: [],
      otRequests: [],
    });
    const sampleFormatted = formatDailySummaryTelegram(sampleMetrics, 'SỢI STORE');
    const shopInfo = { brandName: 'SỢI STORE' } as ShopInfo;
    const at22Vn = new Date('2026-12-29T15:00:00.000Z');

    // Attempt 1: BOTH Telegram and Resend fail -> lock status MUST be 'failed' (retryable)
    const failedRes = await runDailySummaryReport({
      trigger: 'cron',
      triggerType: 'scheduled',
      now: at22Vn,
      deps: {
        lockStore,
        getState: async () => state,
        persistPatch: async (patch) => {
          state = { ...state, ...patch };
          return state;
        },
        computeSummary: async () => ({ metrics: sampleMetrics, formatted: sampleFormatted, shopInfo }),
        sendTelegram: async () => {
          throw new Error('Telegram 503 outage');
        },
        sendEmail: async () => ({ ok: false, provider: 'resend', error: 'Resend 503 outage' }),
      },
    });
    assert.equal(failedRes.ok, false);
    assert.equal(failedRes.sent, false);
    assert.equal(failedRes.skipped, false);
    assert.equal(failedRes.reason, 'all_channels_failed');
    assert.equal(failedRes.channels.telegram.ok, false);
    assert.equal(failedRes.channels.email.ok, false);
    assert.equal((await lockStore.get('2026-12-29'))?.status, 'failed');

    // Attempt 2 (retry): Telegram still throws, Email succeeds -> isolated delivery succeeds & lock completes
    const retryRes = await runDailySummaryReport({
      trigger: 'cron',
      triggerType: 'scheduled',
      now: new Date('2026-12-29T15:02:00.000Z'),
      deps: {
        lockStore,
        getState: async () => state,
        persistPatch: async (patch) => {
          state = { ...state, ...patch };
          return state;
        },
        computeSummary: async () => ({ metrics: sampleMetrics, formatted: sampleFormatted, shopInfo }),
        sendTelegram: async () => {
          throw new Error('Telegram timeout');
        },
        sendEmail: async () => ({ ok: true, provider: 'resend', recipient: 'soistore39@gmail.com' }),
      },
    });
    assert.equal(retryRes.ok, true);
    assert.equal(retryRes.sent, true);
    assert.equal(retryRes.skipped, false);
    assert.equal(retryRes.channels.telegram.ok, false);
    assert.equal(retryRes.channels.email.ok, true);
    assert.equal((await lockStore.get('2026-12-29'))?.status, 'completed');
  });
});
