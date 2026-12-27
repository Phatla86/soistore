export type StaffWorkRole = 'cashier' | 'packer' | 'cskh' | 'manager' | 'warehouse';
export type ShiftSlot = 'morning' | 'afternoon' | 'evening';
export type KpiRoleType = 'warehouse' | 'cskh' | 'manager';
export type LeaveSwapType = 'leave' | 'swap';
export type LeaveSwapStatus = 'pending' | 'approved' | 'rejected';
export type NoticeCategory = 'policy' | 'monthly_goal' | 'spot_bonus' | 'ops';

export interface SalaryGradeStep {
  level: number;
  title: string;
  baseMultiplier: number;
  minQuarterlyScore: number;
  spotBonusRatePct: number;
  summary: string;
}

export const CAREER_SALARY_LADDER: SalaryGradeStep[] = [
  {
    level: 1,
    title: 'Bậc 1 · Tập sự / Part-time',
    baseMultiplier: 1.0,
    minQuarterlyScore: 0,
    spotBonusRatePct: 0,
    summary: 'Làm quen quy trình soạn đơn, POS và chuẩn vải 250–280GSM.',
  },
  {
    level: 2,
    title: 'Bậc 2 · Nhân viên Chính thức',
    baseMultiplier: 1.15,
    minQuarterlyScore: 72,
    spotBonusRatePct: 3,
    summary: 'Đạt chuẩn SLA & sai sót đóng gói dưới 1% trong 1 quý.',
  },
  {
    level: 3,
    title: 'Bậc 3 · Chuyên viên / Senior',
    baseMultiplier: 1.32,
    minQuarterlyScore: 82,
    spotBonusRatePct: 6,
    summary: 'Xử lý thành thạo POS, đổi trả & hỗ trợ đào tạo nhân sự mới.',
  },
  {
    level: 4,
    title: 'Bậc 4 · Trưởng ca (Shift Lead)',
    baseMultiplier: 1.52,
    minQuarterlyScore: 88,
    spotBonusRatePct: 10,
    summary: 'Điều phối ca trực, kiểm soát hao hụt < 0.5% và chốt doanh số ca.',
  },
  {
    level: 5,
    title: 'Bậc 5 · Quản lý Cửa hàng',
    baseMultiplier: 1.8,
    minQuarterlyScore: 92,
    spotBonusRatePct: 15,
    summary: 'Chịu trách nhiệm KPI tổng cửa hàng, đào tạo & tối ưu tồn kho.',
  },
];

export const SHIFT_LABELS: Record<ShiftSlot, string> = {
  morning: 'Ca sáng (08:00–14:00)',
  afternoon: 'Ca chiều (14:00–20:00)',
  evening: 'Ca tối (20:00–23:00)',
};

export const SHIFT_SHORT_LABELS: Record<ShiftSlot, string> = {
  morning: 'Sáng 08–14h',
  afternoon: 'Chiều 14–20h',
  evening: 'Tối 20–23h',
};

export const SHIFT_START_MINUTES: Record<ShiftSlot, number> = {
  morning: 8 * 60,
  afternoon: 14 * 60,
  evening: 20 * 60,
};

export const SHIFT_STANDARD_HOURS: Record<ShiftSlot, number> = {
  morning: 6,
  afternoon: 6,
  evening: 3,
};

export const STAFF_POSITION_LABELS: Record<'cashier' | 'packer' | 'support' | 'manager', string> = {
  cashier: 'Thu ngân',
  packer: 'Đóng gói',
  support: 'CSKH',
  manager: 'Quản lý ca',
};

export interface HrShopConfig {
  shopLat: number;
  shopLng: number;
  geofenceRadiusMeters: number;
  qrSecret: string;
  defaultMealAllowancePerDay: number;
  defaultOvertimeMultiplier: number;
  defaultLatePenaltyPerMinute: number;
}

export interface EmployeeCompProfile {
  id: string;
  uid?: string;
  email: string;
  fullName: string;
  kpiRole: KpiRoleType;
  position: 'cashier' | 'packer' | 'support' | 'manager';
  /** Portal login role when authenticated via Google email */
  roleTitle?: 'owner' | 'manager' | 'staff';
  /** Granular admin portal section IDs this employee may access */
  allowedSections?: string[];
  lastLinkedAt?: string;
  baseMonthlySalary: number;
  hourlyRate: number;
  mealAllowancePerDay: number;
  overtimeMultiplier: number;
  latePenaltyPerMinute: number;
  salesCommissionPct: number;
  gradeLevel: number;
  active: boolean;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeEmail: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  shift: ShiftSlot;
  method: 'qr' | 'gps';
  checkInAt: string;
  checkOutAt?: string;
  distanceMeters?: number;
  lateMinutes: number;
  workedHours: number;
  overtimeHours: number;
  qrWindowUsed?: number;
  note?: string;
}

export interface ShiftAssignment {
  id: string;
  date: string; // YYYY-MM-DD
  shift: ShiftSlot;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  position: 'cashier' | 'packer' | 'support' | 'manager';
  status: 'scheduled' | 'on_leave';
  note?: string;
}

export interface LeaveSwapRequest {
  id: string;
  type: LeaveSwapType;
  requesterId: string;
  requesterEmail: string;
  requesterName: string;
  date: string; // YYYY-MM-DD
  shift: ShiftSlot;
  targetEmployeeId?: string;
  targetEmployeeName?: string;
  targetDate?: string;
  targetShift?: ShiftSlot;
  reason: string;
  status: LeaveSwapStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface SalaryAdvanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  month: string; // YYYY-MM
  amount: number;
  reason: string;
  createdAt: string;
}

export interface RoleKpiEvaluation {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  month: string; // YYYY-MM
  role: KpiRoleType;
  ordersPacked?: number;
  packingErrorRatePct?: number;
  avgSlaMinutes?: number;
  csatScore?: number; // 0..10
  resolvedTickets?: number;
  monthlyRevenue?: number;
  revenueTarget?: number;
  shrinkagePct?: number;
  score: number; // 0..100
  grade: 'S' | 'A' | 'B' | 'C';
  bonusAmount: number;
  note?: string;
  evaluatedAt: string;
}

export interface QuarterlyReviewRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  quarter: string; // e.g. 2026-Q1
  kpiAvgScore: number;
  disciplineScore: number; // 0..100
  teamworkScore: number; // 0..100
  overallScore: number;
  currentGrade: number;
  recommendedGrade: number;
  promoted: boolean;
  strengths: string;
  nextGoals: string;
  reviewerName: string;
  createdAt: string;
}

export interface PayslipRecord {
  id: string;
  month: string; // YYYY-MM
  employeeId: string;
  employeeUid?: string;
  employeeEmail: string;
  employeeName: string;
  positionLabel: string;
  gradeLevel: number;
  workedDays: number;
  workedHours: number;
  overtimeHours: number;
  lateMinutes: number;
  basePay: number;
  overtimePay: number;
  mealAllowance: number;
  kpiBonus: number;
  salesCommission: number;
  latePenalty: number;
  advanceDeducted: number;
  grossPay: number;
  netPay: number;
  status: 'draft' | 'published';
  publishedAt?: string;
  sentToEmail?: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
}

export interface InternalNoticeRecord {
  id: string;
  title: string;
  content: string;
  category: NoticeCategory;
  pinned: boolean;
  monthlyTargetRevenue?: number;
  spotBonusRule?: string;
  authorName: string;
  createdAt: string;
  acknowledgedEmails: string[];
}

export interface AdminDeviceSession {
  deviceId: string;
  uid?: string;
  email: string;
  displayName: string;
  roleTitle: 'owner' | 'manager' | 'staff';
  browser: string;
  os: string;
  deviceType: 'desktop' | 'mobile';
  ip: string;
  createdAt: string;
  lastActiveAt: string;
  revoked: boolean;
  revokedAt?: string;
  revokedBy?: string;
}

export interface HrWorkforceState {
  config: HrShopConfig;
  employees: EmployeeCompProfile[];
  attendance: AttendanceRecord[];
  shifts: ShiftAssignment[];
  leaveSwapRequests: LeaveSwapRequest[];
  advances: SalaryAdvanceRecord[];
  roleKpis: RoleKpiEvaluation[];
  quarterlyReviews: QuarterlyReviewRecord[];
  payslips: PayslipRecord[];
  notices: InternalNoticeRecord[];
  sessions: AdminDeviceSession[];
  updatedAt: string;
}

export const DEFAULT_HR_CONFIG: HrShopConfig = {
  shopLat: 10.776889, // Q1 TP.HCM default
  shopLng: 106.700806,
  geofenceRadiusMeters: 200,
  qrSecret: 'soi-studio-hr-qr-secret-2026',
  defaultMealAllowancePerDay: 35000,
  defaultOvertimeMultiplier: 1.5,
  defaultLatePenaltyPerMinute: 2000,
};

export function sanitizeStr(v: unknown, max = 200): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

export function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function computeDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function verifyGpsGeofence(params: {
  staffLat: number;
  staffLng: number;
  shopLat: number;
  shopLng: number;
  radiusMeters: number;
}): { allowed: boolean; distanceMeters: number } {
  const distanceMeters = computeDistanceMeters(
    params.staffLat,
    params.staffLng,
    params.shopLat,
    params.shopLng,
  );
  return {
    allowed: distanceMeters <= Math.max(20, params.radiusMeters),
    distanceMeters,
  };
}

export function computeTotpWindow(nowMs: number, stepMs = 30_000): {
  windowIndex: number;
  secondsRemaining: number;
  expiresAtMs: number;
} {
  const safeStep = Math.max(5_000, stepMs);
  const windowIndex = Math.floor(nowMs / safeStep);
  const expiresAtMs = (windowIndex + 1) * safeStep;
  const secondsRemaining = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000));
  return { windowIndex, secondsRemaining, expiresAtMs };
}

export function computeAttendanceTiming(params: {
  shift: ShiftSlot;
  checkInIso: string;
  checkOutIso?: string;
}): { lateMinutes: number; workedHours: number; overtimeHours: number } {
  const inDate = new Date(params.checkInIso);
  if (Number.isNaN(inDate.getTime())) {
    return { lateMinutes: 0, workedHours: 0, overtimeHours: 0 };
  }
  // Use local VN hour/min when ISO contains offset or fallback to UTC+7 hours
  const vnTime = new Date(inDate.getTime() + 7 * 60 * 60 * 1000);
  const inMinutesOfDay = vnTime.getUTCHours() * 60 + vnTime.getUTCMinutes();
  const shiftStart = SHIFT_START_MINUTES[params.shift];
  const graceMinutes = 5;
  const lateMinutes = Math.max(0, inMinutesOfDay - (shiftStart + graceMinutes));

  if (!params.checkOutIso) {
    return { lateMinutes, workedHours: 0, overtimeHours: 0 };
  }
  const outDate = new Date(params.checkOutIso);
  if (Number.isNaN(outDate.getTime()) || outDate.getTime() <= inDate.getTime()) {
    return { lateMinutes, workedHours: 0, overtimeHours: 0 };
  }
  const totalHours = Math.round(((outDate.getTime() - inDate.getTime()) / 3_600_000) * 100) / 100;
  const standard = SHIFT_STANDARD_HOURS[params.shift];
  const overtimeHours = Math.max(0, Math.round((totalHours - standard) * 100) / 100);
  return {
    lateMinutes,
    workedHours: totalHours,
    overtimeHours,
  };
}

export interface ShiftCoverageIssue {
  date: string;
  shift: ShiftSlot;
  missingCashier: boolean;
  missingPacker: boolean;
  assignedCount: number;
  message: string;
}

export function analyzeShiftCoverage(
  assignments: ShiftAssignment[],
  dates: string[],
  shiftsToCheck: ShiftSlot[] = ['morning', 'afternoon'],
): ShiftCoverageIssue[] {
  const issues: ShiftCoverageIssue[] = [];
  for (const date of dates) {
    for (const shift of shiftsToCheck) {
      const slotItems = assignments.filter(
        (a) => a.date === date && a.shift === shift && a.status === 'scheduled',
      );
      const hasCashier = slotItems.some((a) => a.position === 'cashier');
      const hasPacker = slotItems.some((a) => a.position === 'packer');
      if (!hasCashier || !hasPacker) {
        const missingParts: string[] = [];
        if (!hasCashier) missingParts.push('Thu ngân');
        if (!hasPacker) missingParts.push('Đóng gói');
        issues.push({
          date,
          shift,
          missingCashier: !hasCashier,
          missingPacker: !hasPacker,
          assignedCount: slotItems.length,
          message: `${date} · ${SHIFT_SHORT_LABELS[shift]}: Thiếu ${missingParts.join(' & ')}`,
        });
      }
    }
  }
  return issues;
}

export function applyApprovedLeaveOrSwapToShifts(
  assignments: ShiftAssignment[],
  req: LeaveSwapRequest,
): ShiftAssignment[] {
  const next = assignments.map((item) => ({ ...item }));
  if (req.type === 'leave') {
    return next.map((item) => {
      const matchesPerson =
        item.employeeId === req.requesterId ||
        (req.requesterEmail &&
          item.employeeEmail.toLowerCase() === req.requesterEmail.toLowerCase());
      if (matchesPerson && item.date === req.date && item.shift === req.shift) {
        return {
          ...item,
          status: 'on_leave',
          note: `Nghỉ phép đã duyệt: ${req.reason}`,
        };
      }
      return item;
    });
  }

  // Swap shift
  const reqIdx = next.findIndex((item) => {
    const matchesPerson =
      item.employeeId === req.requesterId ||
      (req.requesterEmail &&
        item.employeeEmail.toLowerCase() === req.requesterEmail.toLowerCase());
    return matchesPerson && item.date === req.date && item.shift === req.shift && item.status === 'scheduled';
  });
  if (reqIdx === -1) return next;

  const targetDate = req.targetDate || req.date;
  const targetShift = req.targetShift || req.shift;
  const targetIdx = req.targetEmployeeId
    ? next.findIndex(
        (item) =>
          item.employeeId === req.targetEmployeeId &&
          item.date === targetDate &&
          item.shift === targetShift &&
          item.status === 'scheduled',
      )
    : -1;

  if (targetIdx !== -1 && targetIdx !== reqIdx) {
    // True two-way swap keeping each slot's required position intact
    const a = next[reqIdx];
    const b = next[targetIdx];
    next[reqIdx] = {
      ...a,
      employeeId: b.employeeId,
      employeeName: b.employeeName,
      employeeEmail: b.employeeEmail,
      note: `Đổi ca với ${a.employeeName}`,
    };
    next[targetIdx] = {
      ...b,
      employeeId: a.employeeId,
      employeeName: a.employeeName,
      employeeEmail: a.employeeEmail,
      note: `Đổi ca với ${b.employeeName}`,
    };
  } else if (req.targetEmployeeId && req.targetEmployeeName) {
    // Reassign slot to replacement staff
    next[reqIdx] = {
      ...next[reqIdx],
      employeeId: req.targetEmployeeId,
      employeeName: req.targetEmployeeName,
      note: `Nhận ca thay ${req.requesterName}`,
    };
  }
  return next;
}

export function computeRoleKpiScore(
  role: KpiRoleType,
  input: {
    ordersPacked?: number;
    packingErrorRatePct?: number;
    avgSlaMinutes?: number;
    csatScore?: number;
    resolvedTickets?: number;
    monthlyRevenue?: number;
    revenueTarget?: number;
    shrinkagePct?: number;
    baseBonusPool?: number;
  },
): { score: number; grade: 'S' | 'A' | 'B' | 'C'; bonusAmount: number } {
  const pool = Math.max(0, input.baseBonusPool ?? 1_500_000);
  let score = 0;

  if (role === 'warehouse') {
    const packed = Math.max(0, input.ordersPacked ?? 0);
    const errRate = Math.max(0, Math.min(100, input.packingErrorRatePct ?? 0));
    // 55% volume (target 250 packs/month = 55pts) + 45% accuracy (0% err = 45pts, >=5% err = 0pts)
    const volPts = Math.min(55, (packed / 250) * 55);
    const accPts = Math.max(0, 45 * (1 - errRate / 5));
    score = Math.round(volPts + accPts);
  } else if (role === 'cskh') {
    const sla = Math.max(1, input.avgSlaMinutes ?? 15);
    const csat = Math.max(0, Math.min(10, input.csatScore ?? 8));
    const tickets = Math.max(0, input.resolvedTickets ?? 0);
    // 35% SLA (<=5m full 35pts, 30m+ -> 5pts) + 45% CSAT (10/10 -> 45pts) + 20% ticket volume (120 -> 20pts)
    const slaPts = sla <= 5 ? 35 : Math.max(5, 35 - ((sla - 5) / 25) * 30);
    const csatPts = (csat / 10) * 45;
    const ticketPts = Math.min(20, (tickets / 120) * 20);
    score = Math.round(slaPts + csatPts + ticketPts);
  } else {
    const rev = Math.max(0, input.monthlyRevenue ?? 0);
    const target = Math.max(1, input.revenueTarget ?? 120_000_000);
    const shrink = Math.max(0, Math.min(100, input.shrinkagePct ?? 0));
    // 65% revenue vs target (100% target = 65pts, capped 70) + 35% shrinkage control (<=0.3% -> 35pts, >=3% -> 0pts)
    const revPts = Math.min(70, (rev / target) * 65);
    const shrinkPts = shrink <= 0.3 ? 35 : Math.max(0, 35 * (1 - (shrink - 0.3) / 2.7));
    score = Math.round(Math.min(100, revPts + shrinkPts));
  }

  score = Math.max(0, Math.min(100, score));
  const grade: 'S' | 'A' | 'B' | 'C' =
    score >= 90 ? 'S' : score >= 78 ? 'A' : score >= 62 ? 'B' : 'C';
  const mult = grade === 'S' ? 1.25 : grade === 'A' ? 1.0 : grade === 'B' ? 0.6 : 0;
  const bonusAmount = Math.round((pool * mult) / 1000) * 1000;
  return { score, grade, bonusAmount };
}

export function calculateMonthlyPayroll(params: {
  month: string; // YYYY-MM
  employee: EmployeeCompProfile;
  attendance: AttendanceRecord[];
  kpis: RoleKpiEvaluation[];
  advances: SalaryAdvanceRecord[];
  attributedSalesRevenue?: number;
}): PayslipRecord {
  const { month, employee } = params;
  const empLogs = params.attendance.filter(
    (a) =>
      a.date.startsWith(month) &&
      (a.employeeId === employee.id ||
        a.employeeEmail.toLowerCase() === employee.email.toLowerCase()),
  );
  const distinctDays = new Set(empLogs.map((l) => l.date));
  const workedDays = distinctDays.size;
  const workedHours = Math.round(empLogs.reduce((s, l) => s + (l.workedHours || 0), 0) * 100) / 100;
  const overtimeHours = Math.round(empLogs.reduce((s, l) => s + (l.overtimeHours || 0), 0) * 100) / 100;
  const lateMinutes = Math.round(empLogs.reduce((s, l) => s + (l.lateMinutes || 0), 0));

  const ladder =
    CAREER_SALARY_LADDER.find((g) => g.level === employee.gradeLevel) || CAREER_SALARY_LADDER[0];

  // If employee has baseMonthlySalary > 0 and worked at least 1 shift (or full-time), prorate if hourlyRate is 0, else blend hourly + base
  const standardHours = 26 * 6; // 156h/month baseline
  const effectiveHourly =
    employee.hourlyRate > 0
      ? employee.hourlyRate * ladder.baseMultiplier
      : Math.round((employee.baseMonthlySalary * ladder.baseMultiplier) / standardHours);

  const regularHours = Math.max(0, workedHours - overtimeHours);
  const basePay =
    employee.hourlyRate > 0
      ? Math.round(regularHours * effectiveHourly)
      : workedDays > 0
        ? Math.round(
            Math.min(
              employee.baseMonthlySalary * ladder.baseMultiplier,
              regularHours * effectiveHourly,
            ),
          )
        : 0;

  const overtimePay = Math.round(overtimeHours * effectiveHourly * (employee.overtimeMultiplier || 1.5));
  const mealAllowance = workedDays * Math.max(0, employee.mealAllowancePerDay || 0);

  const empKpis = params.kpis.filter(
    (k) =>
      k.month === month &&
      (k.employeeId === employee.id ||
        k.employeeEmail.toLowerCase() === employee.email.toLowerCase()),
  );
  const kpiBonus = empKpis.reduce((s, k) => s + (k.bonusAmount || 0), 0);

  const salesCommission = Math.round(
    Math.max(0, params.attributedSalesRevenue || 0) * ((employee.salesCommissionPct || 0) / 100),
  );

  const latePenalty = lateMinutes * Math.max(0, employee.latePenaltyPerMinute || 0);
  const advanceDeducted = params.advances
    .filter(
      (a) =>
        a.month === month &&
        (a.employeeId === employee.id ||
          a.employeeName.toLowerCase() === employee.fullName.toLowerCase()),
    )
    .reduce((s, a) => s + (a.amount || 0), 0);

  const grossPay = basePay + overtimePay + mealAllowance + kpiBonus + salesCommission;
  const netPay = Math.max(0, grossPay - latePenalty - advanceDeducted);

  return {
    id: `pay-${month}-${employee.id}`,
    month,
    employeeId: employee.id,
    employeeUid: employee.uid,
    employeeEmail: employee.email,
    employeeName: employee.fullName,
    positionLabel: STAFF_POSITION_LABELS[employee.position] || employee.position,
    gradeLevel: employee.gradeLevel,
    workedDays,
    workedHours,
    overtimeHours,
    lateMinutes,
    basePay,
    overtimePay,
    mealAllowance,
    kpiBonus,
    salesCommission,
    latePenalty,
    advanceDeducted,
    grossPay,
    netPay,
    status: 'draft',
  };
}

export function computeSalaryProgression(
  reviews: QuarterlyReviewRecord[],
  currentGrade: number,
): {
  currentStep: SalaryGradeStep;
  nextStep: SalaryGradeStep | null;
  avgRecentScore: number;
  eligibleForPromotion: boolean;
  pointsNeeded: number;
} {
  const safeGrade = Math.max(1, Math.min(CAREER_SALARY_LADDER.length, currentGrade || 1));
  const currentStep = CAREER_SALARY_LADDER[safeGrade - 1];
  const nextStep = safeGrade < CAREER_SALARY_LADDER.length ? CAREER_SALARY_LADDER[safeGrade] : null;
  const avgRecentScore =
    reviews.length > 0
      ? Math.round(reviews.slice(0, 2).reduce((s, r) => s + r.overallScore, 0) / Math.min(2, reviews.length))
      : 0;
  const eligibleForPromotion = Boolean(nextStep && avgRecentScore >= nextStep.minQuarterlyScore && reviews.length > 0);
  const pointsNeeded = nextStep ? Math.max(0, nextStep.minQuarterlyScore - avgRecentScore) : 0;
  return {
    currentStep,
    nextStep,
    avgRecentScore,
    eligibleForPromotion,
    pointsNeeded,
  };
}

export function parseUserAgentDeviceInfo(ua: string): {
  browser: string;
  os: string;
  deviceType: 'desktop' | 'mobile';
} {
  const s = ua || '';
  const isMobile = /iPhone|Android|Mobile|iPad/i.test(s);
  let os = 'Windows / Linux';
  if (/iPhone|iPad|iOS/i.test(s)) os = 'iOS';
  else if (/Android/i.test(s)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(s)) os = 'macOS';
  else if (/Windows/i.test(s)) os = 'Windows';
  else if (/Linux/i.test(s)) os = 'Linux';

  let browser = 'Trình duyệt Web';
  if (/Edg\//i.test(s)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(s) && !/Chromium/i.test(s)) browser = 'Google Chrome';
  else if (/Safari\//i.test(s) && !/Chrome/i.test(s)) browser = 'Safari';
  else if (/Firefox\//i.test(s)) browser = 'Firefox';

  return {
    browser,
    os,
    deviceType: isMobile ? 'mobile' : 'desktop',
  };
}

function escHtml(v: string): string {
  return String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtVndPlain(n: number): string {
  return `${Math.round(n || 0).toLocaleString('vi-VN')}₫`;
}

export function buildPrintablePayslipHtml(p: PayslipRecord, brandName = 'SỢI STORE'): string {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Phiếu lương ${escHtml(p.month)} - ${escHtml(p.employeeName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    body { font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; color: #141413; margin: 24px; line-height: 1.5; }
    .box { max-width: 680px; margin: 0 auto; border: 2px solid #141413; padding: 24px; }
    .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #141413; padding-bottom: 14px; }
    h1 { margin: 0; font-size: 20px; line-height: 1.15; text-transform: uppercase; letter-spacing: 0.04em; }
    .mono { font-family: 'JetBrains Mono', ui-monospace, Menlo, monospace; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
    th, td { border-bottom: 1px solid #e4e4e0; padding: 8px 4px; text-align: left; }
    td.num, th.num { text-align: right; font-family: 'JetBrains Mono', ui-monospace, Menlo, monospace; }
    .net { margin-top: 18px; background: #141413; color: #D9FF00; padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 17px; }
    .meta { font-size: 12px; color: #52525b; margin-top: 14px; }
  </style>
</head>
<body>
  <div class="box">
    <div class="top">
      <div>
        <h1>${escHtml(brandName)} · PHIẾU LƯƠNG BẢO MẬT</h1>
        <p style="margin:4px 0 0;font-size:13px;">Kỳ lương: <strong class="mono">${escHtml(p.month)}</strong></p>
      </div>
      <div style="text-align:right;font-size:12px;">
        <div><strong>${escHtml(p.employeeName)}</strong></div>
        <div>${escHtml(p.positionLabel)} · Bậc ${p.gradeLevel}</div>
        <div>${escHtml(p.employeeEmail)}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr><th>Khoản mục</th><th class="num">Chi tiết</th><th class="num">Thành tiền</th></tr>
      </thead>
      <tbody>
        <tr><td>Lương giờ công chuẩn</td><td class="num">${p.workedDays} ngày · ${p.workedHours}h</td><td class="num">${fmtVndPlain(p.basePay)}</td></tr>
        <tr><td>Tăng ca (OT)</td><td class="num">${p.overtimeHours}h</td><td class="num">+${fmtVndPlain(p.overtimePay)}</td></tr>
        <tr><td>Phụ cấp ăn trưa</td><td class="num">${p.workedDays} ngày công</td><td class="num">+${fmtVndPlain(p.mealAllowance)}</td></tr>
        <tr><td>Thưởng KPI vai trò</td><td class="num">Theo kỳ</td><td class="num">+${fmtVndPlain(p.kpiBonus)}</td></tr>
        <tr><td>Hoa hồng doanh số</td><td class="num">Đơn chốt</td><td class="num">+${fmtVndPlain(p.salesCommission)}</td></tr>
        <tr><td>Khấu trừ đi muộn</td><td class="num">${p.lateMinutes} phút</td><td class="num">-${fmtVndPlain(p.latePenalty)}</td></tr>
        <tr><td>Đã tạm ứng trong kỳ</td><td class="num">Phiếu ứng</td><td class="num">-${fmtVndPlain(p.advanceDeducted)}</td></tr>
      </tbody>
    </table>

    <div class="net">
      <span>THỰC LĨNH CHUYỂN KHOẢN</span>
      <span class="mono">${fmtVndPlain(p.netPay)}</span>
    </div>

    <div class="meta">
      Trạng thái: ${p.acknowledgedAt ? `Nhân viên đã xác nhận xem lúc ${escHtml(new Date(p.acknowledgedAt).toLocaleString('vi-VN'))}` : 'Chờ nhân viên xác nhận đã xem'}.
    </div>
  </div>
</body>
</html>`;
}

export function createSeedHrWorkforceState(): HrWorkforceState {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const monthStr = `${y}-${m}`;
  const todayStr = today.toISOString().slice(0, 10);
  const tomorrow = new Date(today.getTime() + 86_400_000).toISOString().slice(0, 10);

  return {
    config: { ...DEFAULT_HR_CONFIG },
    employees: [
      {
        id: 'emp-lananh',
        email: 'lananh@soistudio.vn',
        fullName: 'Trần Lan Anh',
        kpiRole: 'cskh',
        position: 'cashier',
        roleTitle: 'staff',
        allowedSections: ['orders', 'pos', 'returns', 'vouchers', 'gift_cards', 'crm', 'checklist', 'hr'],
        baseMonthlySalary: 8_500_000,
        hourlyRate: 42_000,
        mealAllowancePerDay: 35_000,
        overtimeMultiplier: 1.5,
        latePenaltyPerMinute: 2_000,
        salesCommissionPct: 2,
        gradeLevel: 3,
        active: true,
      },
      {
        id: 'emp-minhkhoa',
        email: 'minhkhoa@soistudio.vn',
        fullName: 'Nguyễn Minh Khoa',
        kpiRole: 'warehouse',
        position: 'packer',
        roleTitle: 'staff',
        allowedSections: ['orders', 'products', 'returns', 'uniforms', 'checklist', 'hr'],
        baseMonthlySalary: 8_000_000,
        hourlyRate: 40_000,
        mealAllowancePerDay: 35_000,
        overtimeMultiplier: 1.5,
        latePenaltyPerMinute: 2_000,
        salesCommissionPct: 0,
        gradeLevel: 2,
        active: true,
      },
      {
        id: 'emp-thuha',
        email: 'thuha@soistudio.vn',
        fullName: 'Lê Thu Hà',
        kpiRole: 'manager',
        position: 'manager',
        roleTitle: 'manager',
        allowedSections: [
          'analytics',
          'orders',
          'pos',
          'returns',
          'uniforms',
          'vouchers',
          'gift_cards',
          'kol',
          'products',
          'articles',
          'crm',
          'notifications',
          'reviews',
          'support',
          'checklist',
          'hr',
        ],
        baseMonthlySalary: 12_000_000,
        hourlyRate: 60_000,
        mealAllowancePerDay: 40_000,
        overtimeMultiplier: 1.5,
        latePenaltyPerMinute: 2_000,
        salesCommissionPct: 1.5,
        gradeLevel: 4,
        active: true,
      },
    ],
    attendance: [
      {
        id: 'att-seed-1',
        employeeId: 'emp-lananh',
        employeeEmail: 'lananh@soistudio.vn',
        employeeName: 'Trần Lan Anh',
        date: todayStr,
        shift: 'morning',
        method: 'qr',
        checkInAt: `${todayStr}T01:02:00.000Z`,
        checkOutAt: `${todayStr}T07:30:00.000Z`,
        lateMinutes: 0,
        workedHours: 6.47,
        overtimeHours: 0.47,
      },
      {
        id: 'att-seed-2',
        employeeId: 'emp-minhkhoa',
        employeeEmail: 'minhkhoa@soistudio.vn',
        employeeName: 'Nguyễn Minh Khoa',
        date: todayStr,
        shift: 'morning',
        method: 'gps',
        distanceMeters: 42,
        checkInAt: `${todayStr}T01:12:00.000Z`,
        checkOutAt: `${todayStr}T07:00:00.000Z`,
        lateMinutes: 7,
        workedHours: 5.8,
        overtimeHours: 0,
      },
    ],
    shifts: [
      {
        id: 'sh-seed-1',
        date: todayStr,
        shift: 'morning',
        employeeId: 'emp-lananh',
        employeeName: 'Trần Lan Anh',
        employeeEmail: 'lananh@soistudio.vn',
        position: 'cashier',
        status: 'scheduled',
      },
      {
        id: 'sh-seed-2',
        date: todayStr,
        shift: 'morning',
        employeeId: 'emp-minhkhoa',
        employeeName: 'Nguyễn Minh Khoa',
        employeeEmail: 'minhkhoa@soistudio.vn',
        position: 'packer',
        status: 'scheduled',
      },
      {
        id: 'sh-seed-3',
        date: tomorrow,
        shift: 'afternoon',
        employeeId: 'emp-lananh',
        employeeName: 'Trần Lan Anh',
        employeeEmail: 'lananh@soistudio.vn',
        position: 'cashier',
        status: 'scheduled',
      },
    ],
    leaveSwapRequests: [
      {
        id: 'lreq-seed-1',
        type: 'swap',
        requesterId: 'emp-lananh',
        requesterEmail: 'lananh@soistudio.vn',
        requesterName: 'Trần Lan Anh',
        date: tomorrow,
        shift: 'afternoon',
        targetEmployeeId: 'emp-thuha',
        targetEmployeeName: 'Lê Thu Hà',
        reason: 'Bận lịch học buổi chiều, nhờ chị Hà đổi giúp.',
        status: 'pending',
        createdAt: new Date().toISOString(),
      },
    ],
    advances: [
      {
        id: 'adv-seed-1',
        employeeId: 'emp-minhkhoa',
        employeeName: 'Nguyễn Minh Khoa',
        month: monthStr,
        amount: 1_000_000,
        reason: 'Tạm ứng giữa tháng',
        createdAt: new Date().toISOString(),
      },
    ],
    roleKpis: [
      {
        id: 'kpi-seed-1',
        employeeId: 'emp-minhkhoa',
        employeeName: 'Nguyễn Minh Khoa',
        employeeEmail: 'minhkhoa@soistudio.vn',
        month: monthStr,
        role: 'warehouse',
        ordersPacked: 265,
        packingErrorRatePct: 0.4,
        score: 96,
        grade: 'S',
        bonusAmount: 1_875_000,
        evaluatedAt: new Date().toISOString(),
      },
    ],
    quarterlyReviews: [
      {
        id: 'qrev-seed-1',
        employeeId: 'emp-lananh',
        employeeName: 'Trần Lan Anh',
        quarter: `${y}-Q1`,
        kpiAvgScore: 89,
        disciplineScore: 95,
        teamworkScore: 92,
        overallScore: 91,
        currentGrade: 3,
        recommendedGrade: 4,
        promoted: false,
        strengths: 'Tư vấn size chuẩn xác, tỷ lệ hài lòng khách đạt 9.6/10.',
        nextGoals: 'Sẵn sàng lên Bậc 4 Trưởng ca khi hoàn thành đào tạo POS kiểm kê.',
        reviewerName: 'Chủ sở hữu SỢI',
        createdAt: new Date().toISOString(),
      },
    ],
    payslips: [],
    notices: [
      {
        id: 'not-seed-1',
        title: 'Chính sách thưởng nóng Drop Heavyweight 280GSM & Mục tiêu tháng',
        content:
          'Mỗi ca chốt đủ 25 áo Combo 2–3 áo được thưởng nóng 150.000₫/nhân viên. Toàn team lưu ý kiểm tra kỹ cổ bo và tem size trước khi dán vận đơn.',
        category: 'spot_bonus',
        pinned: true,
        monthlyTargetRevenue: 150_000_000,
        spotBonusRule: '+150.000₫/ca khi vượt 25 combo áo',
        authorName: 'Ban Quản Lý SỢI STORE',
        createdAt: new Date().toISOString(),
        acknowledgedEmails: [],
      },
    ],
    sessions: [],
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeHrWorkforceState(raw: unknown): HrWorkforceState {
  const seed = createSeedHrWorkforceState();
  if (!raw || typeof raw !== 'object') return seed;
  const r = raw as Record<string, unknown>;
  const cfgRaw = (r.config && typeof r.config === 'object' ? r.config : {}) as Record<string, unknown>;

  return {
    config: {
      shopLat: clampNum(cfgRaw.shopLat, seed.config.shopLat, -90, 90),
      shopLng: clampNum(cfgRaw.shopLng, seed.config.shopLng, -180, 180),
      geofenceRadiusMeters: Math.round(clampNum(cfgRaw.geofenceRadiusMeters, seed.config.geofenceRadiusMeters, 25, 5000)),
      qrSecret: sanitizeStr(cfgRaw.qrSecret, 120) || seed.config.qrSecret,
      defaultMealAllowancePerDay: Math.round(clampNum(cfgRaw.defaultMealAllowancePerDay, seed.config.defaultMealAllowancePerDay, 0, 500000)),
      defaultOvertimeMultiplier: clampNum(cfgRaw.defaultOvertimeMultiplier, seed.config.defaultOvertimeMultiplier, 1, 4),
      defaultLatePenaltyPerMinute: Math.round(clampNum(cfgRaw.defaultLatePenaltyPerMinute, seed.config.defaultLatePenaltyPerMinute, 0, 100000)),
    },
    employees: Array.isArray(r.employees)
      ? (r.employees as EmployeeCompProfile[]).slice(0, 200).map((emp) => {
          const rt = emp.roleTitle === 'owner' || emp.roleTitle === 'manager' || emp.roleTitle === 'staff'
            ? emp.roleTitle
            : emp.position === 'manager'
              ? 'manager'
              : 'staff';
          return {
            ...emp,
            roleTitle: rt,
            ...(Array.isArray(emp.allowedSections)
              ? {
                  allowedSections: emp.allowedSections
                    .filter((s): s is string => typeof s === 'string')
                    .map((s) => s.trim())
                    .slice(0, 40),
                }
              : {}),
            active: emp.active !== false,
          };
        })
      : seed.employees,
    attendance: Array.isArray(r.attendance) ? (r.attendance as AttendanceRecord[]).slice(0, 2000) : seed.attendance,
    shifts: Array.isArray(r.shifts) ? (r.shifts as ShiftAssignment[]).slice(0, 2000) : seed.shifts,
    leaveSwapRequests: Array.isArray(r.leaveSwapRequests) ? (r.leaveSwapRequests as LeaveSwapRequest[]).slice(0, 500) : seed.leaveSwapRequests,
    advances: Array.isArray(r.advances) ? (r.advances as SalaryAdvanceRecord[]).slice(0, 500) : seed.advances,
    roleKpis: Array.isArray(r.roleKpis) ? (r.roleKpis as RoleKpiEvaluation[]).slice(0, 500) : seed.roleKpis,
    quarterlyReviews: Array.isArray(r.quarterlyReviews) ? (r.quarterlyReviews as QuarterlyReviewRecord[]).slice(0, 500) : seed.quarterlyReviews,
    payslips: Array.isArray(r.payslips) ? (r.payslips as PayslipRecord[]).slice(0, 1000) : seed.payslips,
    notices: Array.isArray(r.notices) ? (r.notices as InternalNoticeRecord[]).slice(0, 200) : seed.notices,
    sessions: Array.isArray(r.sessions) ? (r.sessions as AdminDeviceSession[]).slice(0, 200) : seed.sessions,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : seed.updatedAt,
  };
}

export const HR_WORKFORCE_LIST_SECTIONS = [
  'shifts',
  'attendance',
  'advances',
  'roleKpis',
  'quarterlyReviews',
  'payslips',
  'notices',
  'leaveSwapRequests',
] as const;

export type HrWorkforceListSection = (typeof HR_WORKFORCE_LIST_SECTIONS)[number];
export type HrWorkforceCloudSectionId = 'config' | HrWorkforceListSection;

export const HR_WORKFORCE_CLOUD_SECTIONS: HrWorkforceCloudSectionId[] = [
  'config',
  ...HR_WORKFORCE_LIST_SECTIONS,
];

export function isHrSeedRecordId(id: unknown): boolean {
  if (typeof id !== 'string') return false;
  return id.includes('-seed-') || id.startsWith('seed-');
}

export function mergeHrWorkforceSectionItems<T extends { id: string }>(
  cloudItems: T[],
  localItems: T[],
  maxItems = 1000,
): T[] {
  const safeCloud = Array.isArray(cloudItems) ? cloudItems : [];
  const safeLocal = Array.isArray(localItems) ? localItems : [];
  const hasRealCloud = safeCloud.some((item) => item && !isHrSeedRecordId(item.id));
  const hasRealLocal = safeLocal.some((item) => item && !isHrSeedRecordId(item.id));
  const byId = new Map<string, T>();

  for (const item of safeCloud) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
    byId.set(item.id, item);
  }

  for (const item of safeLocal) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) continue;
    if ((hasRealCloud || hasRealLocal) && isHrSeedRecordId(item.id)) {
      continue;
    }
    if (!byId.has(item.id)) {
      byId.set(item.id, item);
    } else {
      const prev = byId.get(item.id) as Record<string, unknown>;
      const next = item as Record<string, unknown>;
      // Prefer richer / progressed state (e.g. checkOutAt, approved/rejected, published, acknowledgedAt)
      const prevTime = Math.max(
        Date.parse(String(prev.updatedAt || prev.evaluatedAt || prev.publishedAt || prev.acknowledgedAt || prev.reviewedAt || prev.checkOutAt || prev.createdAt || '')) || 0,
      );
      const nextTime = Math.max(
        Date.parse(String(next.updatedAt || next.evaluatedAt || next.publishedAt || next.acknowledgedAt || next.reviewedAt || next.checkOutAt || next.createdAt || '')) || 0,
      );
      const localCheckOutWins = Boolean(next.checkOutAt && !prev.checkOutAt);
      const localStatusWins =
        (next.status === 'published' && prev.status === 'draft') ||
        ((next.status === 'approved' || next.status === 'rejected') && prev.status === 'pending') ||
        Boolean(next.acknowledgedAt && !prev.acknowledgedAt);
      if (localCheckOutWins || localStatusWins || nextTime > prevTime) {
        byId.set(item.id, { ...prev, ...next } as T);
      }
    }
  }

  return Array.from(byId.values()).slice(0, maxItems);
}

