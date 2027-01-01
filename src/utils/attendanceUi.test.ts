import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAttendanceSummaryStats,
  deriveAttendanceStatus,
  extractQrAttendanceCode,
  formatOtHours,
  getAttendanceTabs,
  getVietnamNow,
  suggestCurrentShift,
} from './attendanceUi';
import type { AttendanceRecord, OtRequestRecord } from './hrWorkforce';

test('suggestCurrentShift picks nearest shift based on Vietnam hour', () => {
  assert.equal(suggestCurrentShift(7), 'morning');
  assert.equal(suggestCurrentShift(13), 'morning');
  assert.equal(suggestCurrentShift(14), 'afternoon');
  assert.equal(suggestCurrentShift(19), 'afternoon');
  assert.equal(suggestCurrentShift(20), 'evening');
  assert.equal(suggestCurrentShift(23), 'evening');
});

test('getVietnamNow converts UTC timestamp to UTC+7 Vietnam time', () => {
  const sample = new Date('2026-12-29T01:02:03.000Z');
  const vn = getVietnamNow(sample);
  assert.equal(vn.dateStr, '2026-12-29');
  assert.equal(vn.timeStr, '08:02:03');
  assert.equal(vn.hour, 8);
});

test('getAttendanceTabs hides QR kiosk tab for regular staff', () => {
  const staffTabs = getAttendanceTabs(false).map((t) => t.id);
  const managerTabs = getAttendanceTabs(true).map((t) => t.id);
  assert.deepEqual(staffTabs, ['checkin', 'ot', 'history', 'roster']);
  assert.deepEqual(managerTabs, ['checkin', 'ot', 'history', 'roster', 'qr']);

  const managerTabsEn = getAttendanceTabs(true, 'en').map((t) => t.label);
  assert.deepEqual(managerTabsEn, ['Check-In', 'OT Report', 'History', 'Roster', 'QR Desk']);
});

test('extractQrAttendanceCode handles raw tokens and URL query params', () => {
  assert.equal(extractQrAttendanceCode('  soi-att-123-abcd  '), 'SOI-ATT-123-ABCD');
  assert.equal(
    extractQrAttendanceCode('https://soistore.id.vn/cham-cong?token=soi-att-999'),
    'SOI-ATT-999',
  );
  assert.equal(extractQrAttendanceCode(''), '');
});

test('deriveAttendanceStatus handles idle, working, and completed states', () => {
  const idle = deriveAttendanceStatus([], '2026-12-29', 'emp-1', 'a@soi.vn');
  assert.equal(idle.state, 'idle');
  assert.equal(idle.badgeText, 'Chưa vào ca');
  assert.equal(idle.action, 'checkin');
  assert.equal(idle.actionLabel, 'CHECK-IN VÀO CA');

  const openRec: AttendanceRecord = {
    id: 'att-1',
    employeeId: 'emp-1',
    employeeEmail: 'a@soi.vn',
    employeeName: 'An',
    date: '2026-12-29',
    shift: 'morning',
    method: 'qr',
    checkInAt: '2026-12-29T01:02:00.000Z',
    lateMinutes: 2,
    workedHours: 0,
    overtimeHours: 0,
  };
  const working = deriveAttendanceStatus([openRec], '2026-12-29', 'emp-1', 'a@soi.vn');
  assert.equal(working.state, 'working');
  assert.equal(working.badgeText, 'Đang làm · Vào lúc 08:02');
  assert.equal(working.action, 'checkout');
  assert.equal(working.actionLabel, 'CHECK-OUT TAN CA');

  const doneRec: AttendanceRecord = {
    ...openRec,
    checkOutAt: '2026-12-29T07:05:00.000Z',
    workedHours: 6.05,
  };
  const completed = deriveAttendanceStatus([doneRec], '2026-12-29', 'emp-1', 'a@soi.vn');
  assert.equal(completed.state, 'completed');
  assert.equal(completed.badgeText, 'Đã hoàn thành ca');
  assert.equal(completed.action, 'checkin');
  assert.equal(completed.actionLabel, 'CHECK-IN VÀO CA');
});

test('computeAttendanceSummaryStats scopes counts for staff vs manager', () => {
  const attendance: AttendanceRecord[] = [
    {
      id: 'a1',
      employeeId: 'emp-1',
      employeeEmail: 'a@soi.vn',
      employeeName: 'An',
      date: '2026-12-29',
      shift: 'morning',
      method: 'qr',
      checkInAt: '2026-12-29T01:00:00.000Z',
      lateMinutes: 0,
      workedHours: 0,
      overtimeHours: 0,
    },
    {
      id: 'a2',
      employeeId: 'emp-2',
      employeeEmail: 'b@soi.vn',
      employeeName: 'Binh',
      date: '2026-12-29',
      shift: 'morning',
      method: 'gps',
      checkInAt: '2026-12-29T01:00:00.000Z',
      checkOutAt: '2026-12-29T07:00:00.000Z',
      lateMinutes: 0,
      workedHours: 6,
      overtimeHours: 0,
    },
  ];
  const otRequests: OtRequestRecord[] = [
    {
      id: 'ot1',
      employeeId: 'emp-1',
      employeeEmail: 'a@soi.vn',
      employeeName: 'An',
      positionLabel: 'Thu ngân',
      date: '2026-12-28',
      startTime: '18:00',
      endTime: '19:30',
      hours: 1.5,
      ratePerHour: 50000,
      estimatedPay: 75000,
      workDescription: 'Đóng hàng livestream',
      status: 'approved',
      createdAt: '2026-12-28T13:00:00.000Z',
    },
    {
      id: 'ot2',
      employeeId: 'emp-2',
      employeeEmail: 'b@soi.vn',
      employeeName: 'Binh',
      positionLabel: 'Đóng gói',
      date: '2026-12-28',
      startTime: '20:00',
      endTime: '21:00',
      hours: 1,
      ratePerHour: 50000,
      estimatedPay: 50000,
      workDescription: 'Kiểm kho',
      status: 'pending',
      createdAt: '2026-12-28T14:00:00.000Z',
    },
  ];

  const staffStats = computeAttendanceSummaryStats(attendance, otRequests, {
    dateStr: '2026-12-29',
    isManagerOrOwner: false,
    myEmail: 'a@soi.vn',
    employeeId: 'emp-1',
  });
  assert.deepEqual(staffStats, {
    todayCount: 1,
    workingCount: 1,
    approvedOtHours: 1.5,
    approvedOtPay: 75000,
  });

  const mgrStats = computeAttendanceSummaryStats(attendance, otRequests, {
    dateStr: '2026-12-29',
    isManagerOrOwner: true,
    myEmail: 'owner@soi.vn',
  });
  assert.deepEqual(mgrStats, {
    todayCount: 2,
    workingCount: 1,
    approvedOtHours: 1.5,
    approvedOtPay: 75000,
  });
  assert.equal(formatOtHours(1.5), '1.5');
  assert.equal(formatOtHours(2.0), '2');
});
