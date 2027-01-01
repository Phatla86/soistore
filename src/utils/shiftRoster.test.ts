import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWeekDaysMonToSun,
  countApprovedLeaveDays,
  createDemoLeaveRequests,
  createDemoRosterData,
  DEMO_ROSTER_EMPLOYEES,
  formatDateDdMmYyyy,
  formatSelectedDayHeading,
  formatWeekRangeDdMmYyyy,
  getIsoWeekStart,
  getMondayOfWeekIso,
  getRosterShiftTimeRange,
  getVnTodayIso,
  getWeekDayDates,
  localizeLeaveReason,
  localizeRosterRoleTitle,
  normalizeDisplayName,
  resolveRosterCellShift,
  resolveVisibleRosterEmployees,
  shiftWeekStart,
  validateLeaveRequestInput,
} from './shiftRoster';

test('getVnTodayIso anchors strictly to Asia/Ho_Chi_Minh (UTC+7)', () => {
  // 2026-12-31 18:00 UTC is 2027-01-01 01:00 ICT (UTC+7)
  assert.equal(getVnTodayIso(new Date('2026-12-31T18:00:00Z')), '2027-01-01');
  // 2026-12-31 16:59 UTC is 2026-12-31 23:59 ICT
  assert.equal(getVnTodayIso(new Date('2026-12-31T16:59:00Z')), '2026-12-31');
  // 2027-01-01 02:36 PST (10:36 UTC) is 2027-01-01 17:36 ICT
  assert.equal(getVnTodayIso(new Date('2027-01-01T10:36:10Z')), '2027-01-01');
});

test('getMondayOfWeekIso maps Sunday and Friday accurately to Monday across boundaries', () => {
  assert.equal(getMondayOfWeekIso('2027-01-03'), '2026-12-28');
  assert.equal(getMondayOfWeekIso('2027-01-01'), '2026-12-28');
  assert.equal(getMondayOfWeekIso('2026-12-28'), '2026-12-28');
  assert.equal(getMondayOfWeekIso('2026-12-31'), '2026-12-28');
  assert.equal(getMondayOfWeekIso('2027-01-31'), '2027-01-25');
  assert.equal(getIsoWeekStart('2027-01-03'), '2026-12-28');
});

test('buildWeekDaysMonToSun ALWAYS produces 7 strictly ascending days Mon->Sun', () => {
  // Cross-year boundary: 2026-12-28 -> 2027-01-03
  const crossYear = buildWeekDaysMonToSun('2026-12-28');
  assert.equal(crossYear.length, 7);
  assert.deepEqual(
    crossYear.map((d) => d.dateIso),
    [
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ],
  );
  assert.deepEqual(
    crossYear.map((d) => d.labelVi),
    ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'],
  );
  assert.deepEqual(
    crossYear.map((d) => d.labelEn),
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  );

  // Month-end boundary: 2027-01-25 -> 2027-01-31
  const monthEnd = buildWeekDaysMonToSun('2027-01-31');
  assert.equal(monthEnd.length, 7);
  assert.deepEqual(
    monthEnd.map((d) => d.dateIso),
    [
      '2027-01-25',
      '2027-01-26',
      '2027-01-27',
      '2027-01-28',
      '2027-01-29',
      '2027-01-30',
      '2027-01-31',
    ],
  );
  for (let i = 1; i < monthEnd.length; i += 1) {
    assert.ok(monthEnd[i].dateIso > monthEnd[i - 1].dateIso);
  }
  assert.equal(formatWeekRangeDdMmYyyy('2026-12-28'), '28/12/2026 – 03/01/2027');
  assert.equal(formatDateDdMmYyyy('2027-01-01'), '01/01/2027');
  assert.equal(formatSelectedDayHeading('2027-01-01', 'vi'), 'Thứ 6, 01/01/2027');
  assert.equal(formatSelectedDayHeading('2027-01-01', 'en'), 'Fri, Jan 01, 2027');
  assert.equal(getWeekDayDates('2026-12-28')[6], '2027-01-03');
  assert.equal(shiftWeekStart('2026-12-28', 1), '2027-01-04');
  assert.equal(shiftWeekStart('2026-12-28', -1), '2026-12-21');
});

test('normalizeDisplayName resolves roster fullName before auth displayName fallback', () => {
  const name = normalizeDisplayName({
    employees: [{ id: 'emp-1', name: 'La Phát', email: 'phatla1456@gmail.com' }],
    email: 'PHATLA1456@gmail.com',
    uid: 'uid-999',
    fallbackName: 'Phát La',
  });
  assert.equal(name, 'La Phát');

  const fallback = normalizeDisplayName({
    employees: [],
    email: 'someone@gmail.com',
    fallbackName: 'Phát La',
  });
  assert.equal(fallback, 'Phát La');
});

test('shift time ranges match store schedule standard', () => {
  assert.equal(getRosterShiftTimeRange('morning'), '08:00–14:00');
  assert.equal(getRosterShiftTimeRange('afternoon'), '14:00–20:00');
  assert.equal(getRosterShiftTimeRange('full'), '08:00–20:00');
  assert.equal(getRosterShiftTimeRange('off'), '—');
});

test('countApprovedLeaveDays only counts approved leave requests (not swaps or pending)', () => {
  const requests = createDemoLeaveRequests('2026-12-28');
  assert.equal(countApprovedLeaveDays(requests, 'emp-thao', '2026-12'), 1);
  assert.equal(countApprovedLeaveDays(requests, 'thao@soistore.id.vn', '2026-12'), 1);
  assert.equal(countApprovedLeaveDays(requests, 'emp-hoang', '2026-12'), 0);
  assert.equal(countApprovedLeaveDays(requests, 'emp-linh', '2026-12'), 0);
});

test('validateLeaveRequestInput validates date and reason length in vi and en', () => {
  assert.ok(validateLeaveRequestInput({ type: 'leave', date: 'bad-date', shift: 'morning', reason: 'Valid reason' }, 'vi'));
  assert.ok(validateLeaveRequestInput({ type: 'leave', date: '2026-12-31', shift: 'morning', reason: 'no' }, 'en'));
  assert.equal(validateLeaveRequestInput({ type: 'swap', date: '2026-12-31', shift: 'afternoon', reason: 'Personal appointment' }, 'en'), null);
});

test('createDemoRosterData populates all 7 days per demo employee', () => {
  const roster = createDemoRosterData('2026-12-31');
  assert.equal(roster.weekStart, '2026-12-28');
  assert.equal(Object.keys(roster.assignments['emp-minh'] ?? {}).length, 7);
});

test('localizeRosterRoleTitle and localizeLeaveReason translate all demo roles and reasons in EN mode', () => {
  assert.equal(localizeRosterRoleTitle('Quản lý ca', 'en'), 'Shift Manager');
  assert.equal(localizeRosterRoleTitle('Thu ngân POS', 'en'), 'POS Cashier');
  assert.equal(localizeRosterRoleTitle('Nhân viên kho', 'en'), 'Inventory Specialist');
  assert.equal(localizeRosterRoleTitle('Tư vấn viên', 'en'), 'Style Advisor');
  assert.equal(localizeRosterRoleTitle('Quản lý ca', 'vi'), 'Quản lý ca');

  const demoReqs = createDemoLeaveRequests('2026-12-28');
  for (const req of demoReqs) {
    const enReason = localizeLeaveReason(req.reason, 'en');
    assert.ok(enReason.length > 5);
    assert.ok(!/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(enReason));
  }
});

test('resolveVisibleRosterEmployees strips fake demo staff on real portals and shows empty when unscheduled', () => {
  assert.deepEqual(resolveVisibleRosterEmployees({ employees: [], isDemoMode: false }), []);
  assert.deepEqual(resolveVisibleRosterEmployees({ employees: undefined, isDemoMode: false }), []);
  assert.deepEqual(
    resolveVisibleRosterEmployees({
      employees: [
        ...DEMO_ROSTER_EMPLOYEES,
        { id: 'emp-laphat', name: 'La Phát', email: 'laphat@soistore.id.vn', roleTitle: 'Owner' },
      ],
      isDemoMode: false,
    }),
    [{ id: 'emp-laphat', name: 'La Phát', email: 'laphat@soistore.id.vn', roleTitle: 'Owner' }],
  );
  assert.equal(resolveVisibleRosterEmployees({ employees: [], isDemoMode: true }).length, 4);

  const emptyRoster = { weekStart: '2026-12-28', assignments: {} };
  assert.equal(resolveRosterCellShift(emptyRoster, 'emp-laphat', '2026-12-28'), null);
});
