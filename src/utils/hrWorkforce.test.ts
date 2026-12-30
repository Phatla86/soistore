import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_OT_HOURLY_RATE,
  analyzeShiftCoverage,
  applyApprovedLeaveOrSwapToShifts,
  buildPrintablePayslipHtml,
  calculateMonthlyPayroll,
  computeDistanceMeters,
  computeOtHoursFromRange,
  computeRoleKpiScore,
  computeSalaryProgression,
  computeTotpWindow,
  numberToVietnameseWords,
  parseUserAgentDeviceInfo,
  verifyGpsGeofence,
  type EmployeeCompProfile,
  type LeaveSwapRequest,
  type OtRequestRecord,
  type ShiftAssignment,
} from './hrWorkforce';
import {
  generateDynamicQrCodeToken,
  verifyDynamicQrCodeToken,
} from '../../serverHrWorkforce';

test('GPS distance and geofence validation enforce radius accurately', () => {
  const sameSpot = computeDistanceMeters(10.776889, 106.700806, 10.776889, 106.700806);
  assert.equal(sameSpot, 0);

  const nearby = verifyGpsGeofence({
    staffLat: 10.7773,
    staffLng: 106.700806,
    shopLat: 10.776889,
    shopLng: 106.700806,
    radiusMeters: 200,
  });
  assert.equal(nearby.allowed, true);
  assert.ok(nearby.distanceMeters < 100);

  const farAway = verifyGpsGeofence({
    staffLat: 10.82,
    staffLng: 106.75,
    shopLat: 10.776889,
    shopLng: 106.700806,
    radiusMeters: 200,
  });
  assert.equal(farAway.allowed, false);
  assert.ok(farAway.distanceMeters > 1000);
});

test('Rotating 30s QR token validates current and immediate previous window, rejects expired', () => {
  const secret = 'test-secret-123';
  const now = 1_780_000_045_000; // window = 59333334
  const win = computeTotpWindow(now, 30_000);
  const currentToken = generateDynamicQrCodeToken(secret, win.windowIndex);
  const prevToken = generateDynamicQrCodeToken(secret, win.windowIndex - 1);
  const oldToken = generateDynamicQrCodeToken(secret, win.windowIndex - 2);

  assert.equal(verifyDynamicQrCodeToken(currentToken, secret, now, 30_000).valid, true);
  assert.equal(verifyDynamicQrCodeToken(prevToken, secret, now, 30_000).valid, true);
  assert.equal(verifyDynamicQrCodeToken(oldToken, secret, now, 30_000).valid, false);
  assert.equal(verifyDynamicQrCodeToken('SOI-ATT-1-DEADBEEF', secret, now, 30_000).valid, false);
});

test('analyzeShiftCoverage flags missing cashier or packer per shift', () => {
  const shifts: ShiftAssignment[] = [
    {
      id: 's1',
      date: '2026-12-26',
      shift: 'morning',
      employeeId: 'e1',
      employeeName: 'Lan Anh',
      employeeEmail: 'lan@soi.vn',
      position: 'cashier',
      status: 'scheduled',
    },
    {
      id: 's2',
      date: '2026-12-26',
      shift: 'afternoon',
      employeeId: 'e1',
      employeeName: 'Lan Anh',
      employeeEmail: 'lan@soi.vn',
      position: 'cashier',
      status: 'scheduled',
    },
    {
      id: 's3',
      date: '2026-12-26',
      shift: 'afternoon',
      employeeId: 'e2',
      employeeName: 'Khoa',
      employeeEmail: 'khoa@soi.vn',
      position: 'packer',
      status: 'scheduled',
    },
  ];
  const issues = analyzeShiftCoverage(shifts, ['2026-12-26'], ['morning', 'afternoon']);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].shift, 'morning');
  assert.equal(issues[0].missingCashier, false);
  assert.equal(issues[0].missingPacker, true);
  assert.match(issues[0].message, /Đóng gói/);
});

test('applyApprovedLeaveOrSwapToShifts updates schedule automatically for leave and swap', () => {
  const shifts: ShiftAssignment[] = [
    {
      id: 's1',
      date: '2026-12-26',
      shift: 'morning',
      employeeId: 'e1',
      employeeName: 'Lan Anh',
      employeeEmail: 'lan@soi.vn',
      position: 'cashier',
      status: 'scheduled',
    },
    {
      id: 's2',
      date: '2026-12-26',
      shift: 'afternoon',
      employeeId: 'e2',
      employeeName: 'Khoa',
      employeeEmail: 'khoa@soi.vn',
      position: 'packer',
      status: 'scheduled',
    },
  ];

  const swapReq: LeaveSwapRequest = {
    id: 'r1',
    type: 'swap',
    requesterId: 'e1',
    requesterEmail: 'lan@soi.vn',
    requesterName: 'Lan Anh',
    date: '2026-12-26',
    shift: 'morning',
    targetEmployeeId: 'e2',
    targetEmployeeName: 'Khoa',
    targetDate: '2026-12-26',
    targetShift: 'afternoon',
    reason: 'Bận việc gia đình',
    status: 'approved',
    createdAt: '2026-12-25T00:00:00Z',
  };
  const swapped = applyApprovedLeaveOrSwapToShifts(shifts, swapReq);
  assert.equal(swapped[0].employeeId, 'e2');
  assert.equal(swapped[1].employeeId, 'e1');

  const leaveReq: LeaveSwapRequest = {
    id: 'r2',
    type: 'leave',
    requesterId: 'e2',
    requesterEmail: 'khoa@soi.vn',
    requesterName: 'Khoa',
    date: '2026-12-26',
    shift: 'morning',
    reason: 'Ốm',
    status: 'approved',
    createdAt: '2026-12-25T00:00:00Z',
  };
  const afterLeave = applyApprovedLeaveOrSwapToShifts(swapped, leaveReq);
  assert.equal(afterLeave[0].status, 'on_leave');
});

test('computeRoleKpiScore evaluates warehouse, cskh, and manager roles accurately', () => {
  const wh = computeRoleKpiScore('warehouse', { ordersPacked: 260, packingErrorRatePct: 0.2 });
  assert.equal(wh.grade, 'S');
  assert.ok(wh.score >= 95);

  const cs = computeRoleKpiScore('cskh', { avgSlaMinutes: 4, csatScore: 9.5, resolvedTickets: 130 });
  assert.equal(cs.grade, 'S');
  assert.ok(cs.bonusAmount > 0);

  const mgr = computeRoleKpiScore('manager', { monthlyRevenue: 60_000_000, revenueTarget: 150_000_000, shrinkagePct: 2.5 });
  assert.equal(mgr.grade, 'C');
  assert.equal(mgr.bonusAmount, 0);
});

test('computeOtHoursFromRange handles fractional and overnight ranges accurately', () => {
  assert.equal(DEFAULT_OT_HOURLY_RATE, 50_000);
  assert.equal(computeOtHoursFromRange('18:00', '18:30'), 0.5);
  assert.equal(computeOtHoursFromRange('18:00', '19:30'), 1.5);
  assert.equal(computeOtHoursFromRange('22:30', '00:00'), 1.5);
  assert.equal(computeOtHoursFromRange('18:00', '18:00'), 0);
  assert.equal(computeOtHoursFromRange('bad', '19:00'), 0);
});

test('calculateMonthlyPayroll ignores attendance late check-out OT and pays ONLY approved OT reports at 50,000 VND/h', () => {
  const emp: EmployeeCompProfile = {
    id: 'e1',
    email: 'lan@soi.vn',
    fullName: 'Lan Anh',
    kpiRole: 'cskh',
    position: 'cashier',
    baseMonthlySalary: 8_000_000,
    hourlyRate: 40_000,
    mealAllowancePerDay: 35_000,
    overtimeMultiplier: 1.5,
    latePenaltyPerMinute: 2_000,
    salesCommissionPct: 2,
    gradeLevel: 1, // 1.0 multiplier
    active: true,
  };

  const baseAttendance = [
    {
      id: 'a1',
      employeeId: 'e1',
      employeeEmail: 'lan@soi.vn',
      employeeName: 'Lan Anh',
      date: '2026-12-01',
      shift: 'morning' as const,
      method: 'qr' as const,
      checkInAt: '2026-12-01T01:00:00Z',
      lateMinutes: 10,
      workedHours: 8,
      overtimeHours: 2, // Late checkout MUST NOT generate automatic OT pay
    },
  ];

  // 1) Without approved OT reports, overtimePay MUST be 0 even if attendance has overtimeHours: 2
  const slipNoOt = calculateMonthlyPayroll({
    month: '2026-12',
    employee: emp,
    attendance: baseAttendance,
    kpis: [],
    advances: [],
    otRequests: [
      {
        id: 'ot-pending',
        employeeId: 'e1',
        employeeEmail: 'lan@soi.vn',
        employeeName: 'Lan Anh',
        positionLabel: 'Thu ngân',
        date: '2026-12-02',
        startTime: '18:00',
        endTime: '20:00',
        hours: 2,
        ratePerHour: 50_000,
        estimatedPay: 100_000,
        workDescription: 'Kiểm kho',
        status: 'pending',
        createdAt: '2026-12-02T13:00:00Z',
      },
      {
        id: 'ot-rejected',
        employeeId: 'e1',
        employeeEmail: 'lan@soi.vn',
        employeeName: 'Lan Anh',
        positionLabel: 'Thu ngân',
        date: '2026-12-03',
        startTime: '18:00',
        endTime: '19:00',
        hours: 1,
        ratePerHour: 50_000,
        estimatedPay: 50_000,
        workDescription: 'Không hợp lệ',
        status: 'rejected',
        rejectedReason: 'Chưa xác nhận quản lý',
        createdAt: '2026-12-03T13:00:00Z',
      },
    ],
  });
  assert.equal(slipNoOt.overtimeHours, 0);
  assert.equal(slipNoOt.overtimePay, 0);
  assert.equal(slipNoOt.basePay, 320_000); // 8h * 40k

  // 2) Approved fractional OT reports (0.5h = 25k + 1.5h = 75k => 2h = 100k)
  const approvedOtList: OtRequestRecord[] = [
    {
      id: 'ot-half',
      employeeId: 'e1',
      employeeEmail: 'lan@soi.vn',
      employeeName: 'Lan Anh',
      positionLabel: 'Thu ngân',
      date: '2026-12-05',
      startTime: '18:00',
      endTime: '18:30',
      hours: 0.5,
      ratePerHour: 50_000,
      estimatedPay: 25_000,
      workDescription: 'Đóng gói đơn gấp cuối ngày',
      status: 'approved',
      approvedBy: 'Chủ shop (Telegram)',
      approvedAt: '2026-12-05T12:00:00Z',
      createdAt: '2026-12-05T11:40:00Z',
    },
    {
      id: 'ot-one-half',
      employeeId: 'e1',
      employeeEmail: 'lan@soi.vn',
      employeeName: 'Lan Anh',
      positionLabel: 'Thu ngân',
      date: '2026-12-06',
      startTime: '18:00',
      endTime: '19:30',
      hours: 1.5,
      ratePerHour: 50_000,
      estimatedPay: 75_000,
      workDescription: 'Soạn hàng livestream flash sale',
      status: 'approved',
      approvedBy: 'Chủ shop (Telegram)',
      approvedAt: '2026-12-06T13:00:00Z',
      createdAt: '2026-12-06T12:40:00Z',
    },
  ];

  const slip = calculateMonthlyPayroll({
    month: '2026-12',
    employee: emp,
    attendance: baseAttendance,
    kpis: [
      {
        id: 'k1',
        employeeId: 'e1',
        employeeName: 'Lan Anh',
        employeeEmail: 'lan@soi.vn',
        month: '2026-12',
        role: 'cskh',
        score: 85,
        grade: 'A',
        bonusAmount: 1_500_000,
        evaluatedAt: '2026-12-20T00:00:00Z',
      },
    ],
    advances: [
      {
        id: 'adv1',
        employeeId: 'e1',
        employeeName: 'Lan Anh',
        month: '2026-12',
        amount: 500_000,
        reason: 'Ứng lương',
        createdAt: '2026-12-10T00:00:00Z',
      },
    ],
    otRequests: approvedOtList,
    otHourlyRate: 50_000,
    attributedSalesRevenue: 10_000_000,
  });

  // base = 8 * 40k = 320k; OT = (0.5 + 1.5) * 50k = 100k; meal = 35k; kpi = 1.5M; comm = 200k => gross = 2,155,000
  // deductions: late = 10 * 2k = 20k; advance = 500k => net = 1,635,000
  assert.equal(slip.basePay, 320_000);
  assert.equal(slip.overtimeHours, 2);
  assert.equal(slip.overtimeRatePerHour, 50_000);
  assert.equal(slip.overtimePay, 100_000);
  assert.equal(slip.approvedOtCount, 2);
  assert.equal(slip.mealAllowance, 35_000);
  assert.equal(slip.kpiBonus, 1_500_000);
  assert.equal(slip.salesCommission, 200_000);
  assert.equal(slip.latePenalty, 20_000);
  assert.equal(slip.advanceDeducted, 500_000);
  assert.equal(slip.netPay, 1_635_000);

  const html = buildPrintablePayslipHtml(
    { ...slip, status: 'published', acknowledgedAt: '2026-12-28T08:30:00Z' },
    { brandName: 'SỢI STORE', website: 'https://soistore.id.vn' },
  );
  assert.match(html, /@page\s*\{[\s\S]*size:\s*A5 portrait;/);
  assert.match(html, /print-color-adjust:\s*exact/);
  assert.match(html, /Lan Anh/);
  assert.match(html, /1\.635\.000₫/);
  assert.match(html, /Một triệu sáu trăm ba mươi lăm nghìn đồng/);
  assert.match(html, /ĐÃ XÁC NHẬN ĐIỆN TỬ/);

  const htmlA6 = buildPrintablePayslipHtml(
    { ...slip, status: 'published', acknowledgedAt: '2026-12-28T08:30:00Z' },
    { brandName: 'SỢI STORE', website: 'https://soistore.id.vn', paperSize: 'A6' },
  );
  assert.match(htmlA6, /@page\s*\{[\s\S]*size:\s*A6 portrait;/);
  assert.match(htmlA6, /Lan Anh/);
});

test('numberToVietnameseWords formats VND amounts accurately in Vietnamese', () => {
  assert.equal(numberToVietnameseWords(0), 'Không đồng');
  assert.equal(numberToVietnameseWords(25_000), 'Hai mươi lăm nghìn đồng');
  assert.equal(numberToVietnameseWords(105_000), 'Một trăm linh năm nghìn đồng');
  assert.equal(numberToVietnameseWords(8_550_000), 'Tám triệu năm trăm năm mươi nghìn đồng');
});

test('computeSalaryProgression and parseUserAgentDeviceInfo behave deterministically', () => {
  const prog = computeSalaryProgression(
    [{ overallScore: 86 } as never],
    2,
  );
  assert.equal(prog.currentStep.level, 2);
  assert.equal(prog.nextStep?.level, 3);
  assert.equal(prog.eligibleForPromotion, true);

  const iphone = parseUserAgentDeviceInfo('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1');
  assert.equal(iphone.os, 'iOS');
  assert.equal(iphone.browser, 'Safari');
  assert.equal(iphone.deviceType, 'mobile');
});

test('mergeHrWorkforceSectionItems preserves status progression and suppresses seed records', async () => {
  const { mergeHrWorkforceSectionItems } = await import('./hrWorkforce');
  const merged = mergeHrWorkforceSectionItems(
    [
      {
        id: 'att-1',
        status: 'pending',
        checkInAt: '2026-12-25T08:00:00Z',
      },
      {
        id: 'req-1',
        status: 'approved',
        createdAt: '2026-12-25T09:00:00Z',
      },
    ],
    [
      {
        id: 'att-seed-1',
        status: 'pending',
        createdAt: '2026-12-26T00:00:00Z',
      },
      {
        id: 'att-1',
        status: 'pending',
        checkInAt: '2026-12-25T08:00:00Z',
        checkOutAt: '2026-12-25T14:00:00Z',
      },
      {
        id: 'req-1',
        status: 'pending',
        createdAt: '2026-12-25T09:00:00Z',
      },
      {
        id: 'att-2',
        status: 'pending',
        checkInAt: '2026-12-26T08:00:00Z',
      },
    ],
  );

  assert.equal(merged.length, 3);
  assert.equal(merged.some((item) => item.id === 'att-seed-1'), false);
  assert.equal(
    (merged.find((item) => item.id === 'att-1') as { checkOutAt?: string })?.checkOutAt,
    '2026-12-25T14:00:00Z',
  );
  assert.equal(
    (merged.find((item) => item.id === 'req-1') as { status?: string })?.status,
    'approved',
  );
});

test('calculateMonthlyPayroll ignores pending and rejected KPIs and salary advances', () => {
  const emp: EmployeeCompProfile = {
    id: 'e2',
    email: 'minh@soi.vn',
    fullName: 'Minh',
    kpiRole: 'warehouse',
    position: 'packer',
    baseMonthlySalary: 7_000_000,
    hourlyRate: 35_000,
    mealAllowancePerDay: 30_000,
    overtimeMultiplier: 1.5,
    latePenaltyPerMinute: 1_000,
    salesCommissionPct: 0,
    gradeLevel: 1,
    active: true,
  };
  const slip = calculateMonthlyPayroll({
    month: '2026-12',
    employee: emp,
    attendance: [
      {
        id: 'att-m1',
        employeeId: 'e2',
        employeeEmail: 'minh@soi.vn',
        employeeName: 'Minh',
        date: '2026-12-01',
        shift: 'morning',
        method: 'qr',
        checkInAt: '2026-12-01T01:00:00Z',
        lateMinutes: 0,
        workedHours: 8,
        overtimeHours: 0,
      },
    ],
    kpis: [
      {
        id: 'k-pending', employeeId: 'e2', employeeName: 'Minh', employeeEmail: 'minh@soi.vn',
        month: '2026-12', role: 'warehouse', score: 95, grade: 'S', bonusAmount: 2_000_000,
        status: 'pending', evaluatedAt: '2026-12-10T00:00:00Z',
      },
      {
        id: 'k-rejected', employeeId: 'e2', employeeName: 'Minh', employeeEmail: 'minh@soi.vn',
        month: '2026-12', role: 'warehouse', score: 90, grade: 'A', bonusAmount: 1_000_000,
        status: 'rejected', evaluatedAt: '2026-12-11T00:00:00Z',
      },
      {
        id: 'k-approved', employeeId: 'e2', employeeName: 'Minh', employeeEmail: 'minh@soi.vn',
        month: '2026-12', role: 'warehouse', score: 82, grade: 'A', bonusAmount: 600_000,
        status: 'approved', evaluatedAt: '2026-12-12T00:00:00Z',
      },
    ],
    advances: [
      {
        id: 'adv-pending', employeeId: 'e2', employeeName: 'Minh', month: '2026-12',
        amount: 1_000_000, reason: 'Chưa duyệt', status: 'pending', createdAt: '2026-12-05T00:00:00Z',
      },
      {
        id: 'adv-rejected', employeeId: 'e2', employeeName: 'Minh', month: '2026-12',
        amount: 500_000, reason: 'Từ chối', status: 'rejected', createdAt: '2026-12-06T00:00:00Z',
      },
      {
        id: 'adv-approved', employeeId: 'e2', employeeName: 'Minh', month: '2026-12',
        amount: 200_000, reason: 'Đã duyệt', status: 'approved', createdAt: '2026-12-07T00:00:00Z',
      },
    ],
  });
  assert.equal(slip.kpiBonus, 600_000);
  assert.equal(slip.advanceDeducted, 200_000);
  // base = 8*35k = 280k; meal = 30k; kpi = 600k => gross 910k; advance = 200k => net 710k
  assert.equal(slip.netPay, 710_000);
});

test('createSeedHrWorkforceState returns empty lists and filterHrStateToRealEmployees drops demo/orphan records', async () => {
  const { createSeedHrWorkforceState, filterHrStateToRealEmployees } = await import('./hrWorkforce');
  const seeded = createSeedHrWorkforceState();
  assert.equal(seeded.employees.length, 0);
  assert.equal(seeded.attendance.length, 0);
  assert.equal(seeded.shifts.length, 0);
  assert.equal(seeded.otRequests.length, 0);
  assert.equal(seeded.advances.length, 0);
  assert.equal(seeded.payslips.length, 0);
  assert.equal(seeded.notices.length, 0);

  const dirty = {
    ...seeded,
    employees: [
      {
        id: 'emp-real-1',
        email: 'phatla1456@gmail.com',
        fullName: 'La Phát',
        kpiRole: 'manager' as const,
        position: 'manager' as const,
        roleTitle: 'owner' as const,
        allowedSections: ['hr'],
        baseMonthlySalary: 10000000,
        hourlyRate: 50000,
        mealAllowancePerDay: 30000,
        overtimeMultiplier: 1.5,
        latePenaltyPerMinute: 2000,
        salesCommissionPct: 0,
        gradeLevel: 5,
        active: true,
      },
      {
        id: 'emp-lananh',
        email: 'lananh@soistudio.vn',
        fullName: 'Trần Lan Anh',
        kpiRole: 'cskh' as const,
        position: 'support' as const,
        roleTitle: 'staff' as const,
        allowedSections: ['hr'],
        baseMonthlySalary: 7000000,
        hourlyRate: 30000,
        mealAllowancePerDay: 30000,
        overtimeMultiplier: 1.5,
        latePenaltyPerMinute: 2000,
        salesCommissionPct: 0,
        gradeLevel: 1,
        active: true,
      },
    ],
    attendance: [
      {
        id: 'att-real-1',
        employeeId: 'emp-real-1',
        employeeName: 'La Phát',
        employeeEmail: 'phatla1456@gmail.com',
        date: '2026-12-29',
        shift: 'morning' as const,
        checkInAt: '2026-12-29T01:00:00Z',
        method: 'qr' as const,
        lateMinutes: 0,
        workedHours: 6,
        overtimeHours: 0,
      },
      {
        id: 'att-demo-1',
        employeeId: 'emp-lananh',
        employeeName: 'Trần Lan Anh',
        employeeEmail: 'lananh@soistudio.vn',
        date: '2026-12-29',
        shift: 'morning' as const,
        checkInAt: '2026-12-29T01:00:00Z',
        method: 'qr' as const,
        lateMinutes: 0,
        workedHours: 6,
        overtimeHours: 0,
      },
      {
        id: 'att-orphan-1',
        employeeId: 'emp-deleted-99',
        employeeName: 'Nhân viên cũ',
        employeeEmail: 'deleted@gmail.com',
        date: '2026-12-29',
        shift: 'morning' as const,
        checkInAt: '2026-12-29T01:00:00Z',
        method: 'qr' as const,
        lateMinutes: 0,
        workedHours: 6,
        overtimeHours: 0,
      },
    ],
    otRequests: [
      {
        id: 'ot-real-1',
        employeeId: 'emp-real-1',
        employeeName: 'La Phát',
        employeeEmail: 'phatla1456@gmail.com',
        positionLabel: 'Quản lý',
        date: '2026-12-29',
        startTime: '18:00',
        endTime: '20:00',
        hours: 2,
        ratePerHour: 50000,
        estimatedPay: 100000,
        workDescription: 'Kiểm kho',
        status: 'approved' as const,
        createdAt: '2026-12-29T01:00:00Z',
      },
      {
        id: 'ot-seed-1',
        employeeId: 'emp-minhkhoa',
        employeeName: 'Nguyễn Minh Khoa',
        employeeEmail: 'minhkhoa@soistudio.vn',
        positionLabel: 'Đóng gói',
        date: '2026-12-29',
        startTime: '18:00',
        endTime: '20:00',
        hours: 2,
        ratePerHour: 50000,
        estimatedPay: 100000,
        workDescription: 'Demo',
        status: 'approved' as const,
        createdAt: '2026-12-29T01:00:00Z',
      },
    ],
    notices: [
      { id: 'notice-seed-1', title: 'Seed', content: 'Demo', category: 'policy' as const, pinned: false, authorName: 'sys', createdAt: '2026-12-01T00:00:00Z', acknowledgedEmails: [] },
      { id: 'notice-real-1', title: 'Real', content: 'Thông báo thật', category: 'ops' as const, pinned: true, authorName: 'La Phát', createdAt: '2026-12-29T00:00:00Z', acknowledgedEmails: [] },
    ],
  };

  const cleaned = filterHrStateToRealEmployees(dirty);
  assert.deepEqual(cleaned.employees.map((e) => e.fullName), ['La Phát']);
  assert.deepEqual(cleaned.attendance.map((a) => a.id), ['att-real-1']);
  assert.deepEqual(cleaned.otRequests.map((o) => o.id), ['ot-real-1']);
  assert.deepEqual(cleaned.notices.map((n) => n.id), ['notice-real-1']);
});
