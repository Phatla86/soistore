import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { AdminExpense, Order, Product, ReturnRequest } from '../../src/types';
import type { PosReceiptRecord } from '../../src/utils/features';
import type { AttendanceRecord, OtRequestRecord } from '../../src/utils/hrWorkforce';
import {
  aggregateDailySummaryMetrics,
  formatDailySummaryTelegram,
  getVietnamDateParts,
  isSameVietnamDate,
  shouldAutoSendDailySummary,
  verifyCronSecretHeader,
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
});
