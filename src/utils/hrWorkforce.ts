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

export const CAREER_SALARY_LADDER_EN: Record<number, { title: string; summary: string }> = {
  1: {
    title: 'Grade 1 · Trainee / Part-time',
    summary: 'Learn order picking, POS checkout, and 250–280GSM fabric standards.',
  },
  2: {
    title: 'Grade 2 · Regular Staff',
    summary: 'Meet SLA standards with packing error rate under 1% for 1 quarter.',
  },
  3: {
    title: 'Grade 3 · Specialist / Senior',
    summary: 'Master POS, exchanges/returns, and help onboard new team members.',
  },
  4: {
    title: 'Grade 4 · Shift Lead',
    summary: 'Coordinate shifts, keep shrinkage < 0.5%, and close shift revenue.',
  },
  5: {
    title: 'Grade 5 · Store Manager',
    summary: 'Own store-wide KPIs, team training, and inventory optimization.',
  },
};

export const SHIFT_LABELS: Record<ShiftSlot, string> = {
  morning: 'Ca sáng (08:00–14:00)',
  afternoon: 'Ca chiều (14:00–20:00)',
  evening: 'Ca tối (20:00–23:00)',
};

export const SHIFT_LABELS_EN: Record<ShiftSlot, string> = {
  morning: 'Morning (08:00–14:00)',
  afternoon: 'Afternoon (14:00–20:00)',
  evening: 'Evening (20:00–23:00)',
};

export const SHIFT_SHORT_LABELS: Record<ShiftSlot, string> = {
  morning: 'Sáng 08–14h',
  afternoon: 'Chiều 14–20h',
  evening: 'Tối 20–23h',
};

export const SHIFT_SHORT_LABELS_EN: Record<ShiftSlot, string> = {
  morning: 'AM 08–14h',
  afternoon: 'PM 14–20h',
  evening: 'Eve 20–23h',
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

export const STAFF_POSITION_LABELS_EN: Record<'cashier' | 'packer' | 'support' | 'manager', string> = {
  cashier: 'Cashier',
  packer: 'Packer',
  support: 'Support',
  manager: 'Shift Manager',
};

export function getShiftLabel(slot: ShiftSlot, language: 'vi' | 'en' = 'vi'): string {
  return language === 'en' ? SHIFT_LABELS_EN[slot] || slot : SHIFT_LABELS[slot] || slot;
}

export function getShiftShortLabel(slot: ShiftSlot, language: 'vi' | 'en' = 'vi'): string {
  return language === 'en' ? SHIFT_SHORT_LABELS_EN[slot] || slot : SHIFT_SHORT_LABELS[slot] || slot;
}

export function getStaffPositionLabel(
  position: 'cashier' | 'packer' | 'support' | 'manager' | string,
  language: 'vi' | 'en' = 'vi',
): string {
  if (language === 'en') {
    if (position in STAFF_POSITION_LABELS_EN) {
      return STAFF_POSITION_LABELS_EN[position as keyof typeof STAFF_POSITION_LABELS_EN];
    }
    const lower = String(position || '').trim().toLowerCase();
    if (lower === 'thu ngân') return 'Cashier';
    if (lower === 'đóng gói') return 'Packer';
    if (lower === 'cskh') return 'Support';
    if (lower === 'quản lý ca' || lower === 'quản lý') return 'Shift Manager';
    return position;
  }
  return STAFF_POSITION_LABELS[position as keyof typeof STAFF_POSITION_LABELS] || position;
}

export function getSalaryGradeMeta(level: number, language: 'vi' | 'en' = 'vi'): { title: string; summary: string } {
  const step = CAREER_SALARY_LADDER.find((s) => s.level === level) || CAREER_SALARY_LADDER[0];
  if (language === 'en' && CAREER_SALARY_LADDER_EN[step.level]) {
    return CAREER_SALARY_LADDER_EN[step.level];
  }
  return { title: step.title, summary: step.summary };
}

export type OtRequestStatus = 'pending' | 'approved' | 'rejected';

export interface HrShopConfig {
  shopLat: number;
  shopLng: number;
  geofenceRadiusMeters: number;
  qrSecret: string;
  defaultMealAllowancePerDay: number;
  defaultOvertimeMultiplier: number;
  defaultOtHourlyRate: number;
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
  birthday?: string;
  lastBirthdaySentYear?: number;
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
  telegramChatId?: string;
  telegramMessageId?: number;
  createdAt: string;
}

export interface SalaryAdvanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail?: string;
  month: string; // YYYY-MM
  amount: number;
  reason: string;
  status?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedAt?: string;
  rejectedReason?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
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
  status?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedAt?: string;
  rejectedReason?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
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

export interface OtRequestRecord {
  id: string;
  employeeId: string;
  employeeEmail: string;
  employeeName: string;
  positionLabel: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  hours: number;
  ratePerHour: number;
  estimatedPay: number;
  workDescription: string;
  status: OtRequestStatus;
  approvedBy?: string;
  approvedAt?: string;
  rejectedReason?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  createdAt: string;
  updatedAt?: string;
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
  overtimeRatePerHour?: number;
  approvedOtCount?: number;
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
  otRequests: OtRequestRecord[];
  advances: SalaryAdvanceRecord[];
  roleKpis: RoleKpiEvaluation[];
  quarterlyReviews: QuarterlyReviewRecord[];
  payslips: PayslipRecord[];
  notices: InternalNoticeRecord[];
  sessions: AdminDeviceSession[];
  updatedAt: string;
}

export const DEFAULT_OT_HOURLY_RATE = 50_000;

export const DEFAULT_HR_CONFIG: HrShopConfig = {
  shopLat: 10.776889, // Q1 TP.HCM default
  shopLng: 106.700806,
  geofenceRadiusMeters: 200,
  qrSecret: 'soi-studio-hr-qr-secret-2026',
  defaultMealAllowancePerDay: 35000,
  defaultOvertimeMultiplier: 1.5,
  defaultOtHourlyRate: DEFAULT_OT_HOURLY_RATE,
  defaultLatePenaltyPerMinute: 2000,
};

export function computeOtHoursFromRange(startTime: string, endTime: string): number {
  const parseHm = (raw: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(raw || '').trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (!Number.isInteger(h) || !Number.isInteger(min) || h < 0 || h > 23 || min < 0 || min > 59) {
      return null;
    }
    return h * 60 + min;
  };
  const startMin = parseHm(startTime);
  const endMin = parseHm(endTime);
  if (startMin === null || endMin === null || startMin === endMin) return 0;
  let diffMin = endMin - startMin;
  if (diffMin < 0) {
    // Support overnight OT (e.g. 22:30 -> 00:30)
    diffMin += 24 * 60;
  }
  if (diffMin <= 0 || diffMin > 16 * 60) return 0;
  return Math.round((diffMin / 60) * 100) / 100;
}

export function numberToVietnameseWords(amount: number): string {
  const rounded = Math.round(Math.abs(Number(amount) || 0));
  if (rounded === 0) return 'Không đồng';

  const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

  const readThreeDigits = (num: number, showFullHundred: boolean): string => {
    const h = Math.floor(num / 100);
    const t = Math.floor((num % 100) / 10);
    const o = num % 10;
    const parts: string[] = [];

    if (h > 0 || showFullHundred) {
      parts.push(`${digits[h]} trăm`);
    }
    if (t > 1) {
      parts.push(`${digits[t]} mươi`);
      if (o === 1) parts.push('mốt');
      else if (o === 4) parts.push('tư');
      else if (o === 5) parts.push('lăm');
      else if (o > 0) parts.push(digits[o]);
    } else if (t === 1) {
      parts.push('mười');
      if (o === 5) parts.push('lăm');
      else if (o > 0) parts.push(digits[o]);
    } else if (t === 0 && o > 0) {
      if (h > 0 || showFullHundred) parts.push('linh');
      parts.push(digits[o]);
    }

    return parts.join(' ').trim();
  };

  const groups: number[] = [];
  let remaining = rounded;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const phrases: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i];
    if (g === 0) continue;
    const isMostSignificant = i === groups.length - 1;
    const text = readThreeDigits(g, !isMostSignificant);
    if (text) {
      const unit = units[i] || '';
      phrases.push(unit ? `${text} ${unit}` : text);
    }
  }

  const joined = phrases.join(' ').replace(/\s+/g, ' ').trim();
  if (!joined) return 'Không đồng';
  const prefix = amount < 0 ? 'Âm ' : '';
  const capitalized = joined.charAt(0).toUpperCase() + joined.slice(1);
  return `${prefix}${capitalized} đồng`;
}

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
  language: 'vi' | 'en' = 'vi',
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
        if (!hasCashier) missingParts.push(language === 'en' ? 'Cashier' : 'Thu ngân');
        if (!hasPacker) missingParts.push(language === 'en' ? 'Packer' : 'Đóng gói');
        issues.push({
          date,
          shift,
          missingCashier: !hasCashier,
          missingPacker: !hasPacker,
          assignedCount: slotItems.length,
          message:
            language === 'en'
              ? `${date} · ${SHIFT_SHORT_LABELS_EN[shift]}: Missing ${missingParts.join(' & ')}`
              : `${date} · ${SHIFT_SHORT_LABELS[shift]}: Thiếu ${missingParts.join(' & ')}`,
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
  otRequests?: OtRequestRecord[];
  otHourlyRate?: number;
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
  const lateMinutes = Math.round(empLogs.reduce((s, l) => s + (l.lateMinutes || 0), 0));

  const ladder =
    CAREER_SALARY_LADDER.find((g) => g.level === employee.gradeLevel) || CAREER_SALARY_LADDER[0];

  // Standard shift hours pay only — NEVER auto-add OT pay from late check-out logs
  const standardHours = 26 * 6; // 156h/month baseline
  const effectiveHourly =
    employee.hourlyRate > 0
      ? employee.hourlyRate * ladder.baseMultiplier
      : Math.round((employee.baseMonthlySalary * ladder.baseMultiplier) / standardHours);

  const regularHours = Math.max(0, workedHours);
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

  // OT pay is computed EXCLUSIVELY from approved OT reports (rate default 50,000 VND/hour)
  const effectiveOtRate = Math.max(
    0,
    Math.round(
      typeof params.otHourlyRate === 'number' && Number.isFinite(params.otHourlyRate)
        ? params.otHourlyRate
        : DEFAULT_OT_HOURLY_RATE,
    ),
  );
  const approvedOtRequests = (params.otRequests || []).filter(
    (r) =>
      r.status === 'approved' &&
      r.date.startsWith(month) &&
      (r.employeeId === employee.id ||
        r.employeeEmail.toLowerCase() === employee.email.toLowerCase()),
  );
  const overtimeHours =
    Math.round(approvedOtRequests.reduce((s, r) => s + Math.max(0, Number(r.hours) || 0), 0) * 100) / 100;
  const overtimePay = approvedOtRequests.reduce((s, r) => {
    const hrs = Math.max(0, Number(r.hours) || 0);
    const rate = r.ratePerHour > 0 ? r.ratePerHour : effectiveOtRate;
    return s + Math.round(hrs * rate);
  }, 0);
  const overtimeRatePerHour =
    overtimeHours > 0 ? Math.round(overtimePay / overtimeHours) : effectiveOtRate;

  const mealAllowance = workedDays * Math.max(0, employee.mealAllowancePerDay || 0);

  const empKpis = params.kpis.filter(
    (k) =>
      k.month === month &&
      (k.status === 'approved' || k.status === undefined) &&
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
        (a.status === 'approved' || a.status === undefined) &&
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
    overtimeRatePerHour,
    approvedOtCount: approvedOtRequests.length,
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

export type PayslipPaperSize = 'A5' | 'A6';

export interface PrintablePayslipOptions {
  brandName?: string;
  hotline?: string;
  address?: string;
  website?: string;
  issuedAt?: string;
  paperSize?: PayslipPaperSize;
  language?: 'vi' | 'en';
}

function fmtHoursVn(hours: number): string {
  const rounded = Math.round((Number(hours) || 0) * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`.replace(/\.0+$/, '');
}

export function buildPrintablePayslipHtml(
  p: PayslipRecord,
  brandOrOptions: string | PrintablePayslipOptions = 'SỢI STORE',
): string {
  const opts: PrintablePayslipOptions =
    typeof brandOrOptions === 'string' ? { brandName: brandOrOptions } : brandOrOptions || {};
  const isEn = opts.language === 'en';
  const locale = isEn ? 'en-US' : 'vi-VN';
  const brandName = (opts.brandName || 'SỢI STORE').trim() || 'SỢI STORE';
  const hotline = (opts.hotline || '0901 234 567').trim();
  const address = (opts.address || (isEn ? 'Ho Chi Minh City · Vietnam' : 'TP. Hồ Chí Minh · Việt Nam')).trim();
  const website = (opts.website || 'https://soistore.id.vn').trim();
  const issuedDate = opts.issuedAt
    ? new Date(opts.issuedAt)
    : new Date();
  const issuedStr = Number.isFinite(issuedDate.getTime())
    ? issuedDate.toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
    : new Date().toLocaleDateString(locale);

  const otRate = p.overtimeRatePerHour && p.overtimeRatePerHour > 0 ? p.overtimeRatePerHour : DEFAULT_OT_HOURLY_RATE;
  const totalDeductions = Math.max(0, Math.round((p.latePenalty || 0) + (p.advanceDeducted || 0)));
  const totalGross = Math.max(
    0,
    Math.round(
      p.grossPay ||
        (p.basePay || 0) + (p.overtimePay || 0) + (p.mealAllowance || 0) + (p.kpiBonus || 0) + (p.salesCommission || 0),
    ),
  );
  const netWords = isEn
    ? `${Math.round(p.netPay || 0).toLocaleString('en-US')} VND`
    : numberToVietnameseWords(p.netPay || 0);
  const slipCode = `PL-${p.month.replace(/[^0-9]/g, '')}-${p.employeeId.slice(-6).toUpperCase()}`;
  const ackDateText = p.acknowledgedAt
    ? new Date(p.acknowledgedAt).toLocaleString(locale, {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '';
  const localizedPos = getStaffPositionLabel(p.positionLabel, isEn ? 'en' : 'vi');

  const paperSize: PayslipPaperSize = opts.paperSize === 'A6' ? 'A6' : 'A5';
  const isA6 = paperSize === 'A6';
  const pageMargin = isA6 ? '4.5mm' : '7mm';
  const sheetMaxWidth = isA6 ? '96mm' : '134mm';
  const baseFontPx = isA6 ? '8.5px' : '10.5px';
  const tableFontPx = isA6 ? '8px' : '10px';
  const headerBrandPx = isA6 ? '12.5px' : '15px';
  const docTitlePx = isA6 ? '11.5px' : '14px';
  const netAmountPx = isA6 ? '15px' : '18.5px';
  const cellPad = isA6 ? '3.5px 5px' : '5px 7px';
  const empPad = isA6 ? '4px 6px' : '5px 8px';
  const sigHeight = isA6 ? '38px' : '48px';

  return `<!doctype html>
<html lang="${isEn ? 'en' : 'vi'}">
<head>
  <meta charset="utf-8" />
  <title>${isEn ? 'Payslip' : 'Phiếu lương'} ${paperSize} ${escHtml(p.month)} - ${escHtml(p.employeeName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: ${paperSize} portrait;
      margin: ${pageMargin};
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Be Vietnam Pro', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: ${baseFontPx};
      line-height: 1.35;
    }
    .sheet {
      width: 100%;
      max-width: ${sheetMaxWidth};
      margin: 0 auto;
      padding: 0;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .header {
      display: table;
      width: 100%;
      border-bottom: 1.5px solid #0f172a;
      padding-bottom: ${isA6 ? '6px' : '8px'};
      margin-bottom: ${isA6 ? '7px' : '10px'};
    }
    .header-left, .header-right {
      display: table-cell;
      vertical-align: top;
    }
    .header-left {
      width: 56%;
      padding-right: 8px;
    }
    .header-right {
      width: 44%;
      text-align: right;
    }
    .brand-row {
      display: flex;
      align-items: center;
      gap: ${isA6 ? '5px' : '7px'};
      margin-bottom: 4px;
    }
    .brand-mark {
      width: ${isA6 ? '22px' : '28px'};
      height: ${isA6 ? '22px' : '28px'};
      background: #0f172a;
      color: #ffffff;
      border-radius: 5px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: ${isA6 ? '11px' : '13px'};
      letter-spacing: 0.04em;
    }
    .brand-name {
      font-size: ${headerBrandPx};
      font-weight: 800;
      letter-spacing: 0.06em;
      color: #0f172a;
      line-height: 1.1;
    }
    .brand-sub {
      font-size: ${isA6 ? '7.5px' : '8.5px'};
      color: #475569;
      letter-spacing: 0.02em;
      font-weight: 600;
      margin-top: 1px;
    }
    .brand-info {
      font-size: ${isA6 ? '7.5px' : '9px'};
      color: #475569;
      line-height: 1.35;
    }
    .doc-badge {
      display: inline-block;
      background: #0f172a;
      color: #ffffff;
      font-size: ${isA6 ? '7px' : '8px'};
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      padding: 2px 6px;
      border-radius: 3px;
      margin-bottom: 3px;
    }
    .doc-title {
      margin: 0;
      font-size: ${docTitlePx};
      font-weight: 800;
      letter-spacing: 0.02em;
      color: #0f172a;
      line-height: 1.22;
    }
    .doc-meta {
      margin-top: 3px;
      font-size: ${isA6 ? '7.5px' : '9.5px'};
      color: #334155;
      line-height: 1.4;
    }
    .mono {
      font-family: 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace;
      font-variant-numeric: tabular-nums;
    }
    .emp-grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: ${isA6 ? '7px' : '10px'};
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
    }
    .emp-grid td {
      padding: ${empPad};
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
      font-size: ${tableFontPx};
    }
    .emp-grid tr:last-child td {
      border-bottom: none;
    }
    .emp-label {
      display: block;
      font-size: ${isA6 ? '7px' : '8.5px'};
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #64748b;
      margin-bottom: 1px;
    }
    .emp-val {
      font-weight: 700;
      color: #0f172a;
    }
    .pay-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cbd5e1;
      font-size: ${tableFontPx};
      margin-bottom: ${isA6 ? '6px' : '9px'};
    }
    .pay-table thead th {
      background: #0f172a;
      color: #ffffff;
      padding: ${cellPad};
      text-align: left;
      font-size: ${isA6 ? '7.5px' : '9px'};
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .pay-table th.num, .pay-table td.num {
      text-align: right;
      font-family: 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .pay-table td {
      padding: ${cellPad};
      border-bottom: 1px solid #e2e8f0;
      color: #1e293b;
    }
    .section-row td {
      background: #f1f5f9;
      font-weight: 800;
      font-size: ${isA6 ? '7.5px' : '9px'};
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #0f172a;
      padding: ${cellPad};
      border-top: 1px solid #cbd5e1;
      border-bottom: 1px solid #cbd5e1;
    }
    .earn-amt {
      color: #047857;
      font-weight: 700;
    }
    .deduct-amt {
      color: #dc2626;
      font-weight: 700;
    }
    .subtotal-row td {
      background: #f8fafc;
      font-weight: 700;
      border-top: 1px solid #cbd5e1;
      color: #0f172a;
    }
    .detail-muted {
      color: #64748b;
      font-size: ${isA6 ? '7.5px' : '9.5px'};
      font-variant-numeric: tabular-nums;
    }
    .net-card {
      background: #0f172a;
      color: #ffffff;
      border-radius: 6px;
      padding: ${isA6 ? '7px 9px' : '10px 12px'};
      margin-bottom: ${isA6 ? '8px' : '10px'};
      page-break-inside: avoid;
    }
    .net-top {
      width: 100%;
      border-collapse: collapse;
    }
    .net-top td {
      padding: 0;
      vertical-align: middle;
    }
    .net-label {
      font-size: ${isA6 ? '8px' : '9.5px'};
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #cbd5e1;
    }
    .net-sub {
      font-size: ${isA6 ? '7.5px' : '9px'};
      color: #94a3b8;
      margin-top: 1px;
    }
    .net-amount {
      text-align: right;
      font-family: 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace;
      font-variant-numeric: tabular-nums;
      font-size: ${netAmountPx};
      font-weight: 800;
      color: #ffffff;
      white-space: nowrap;
    }
    .net-words {
      margin-top: 5px;
      padding-top: 5px;
      border-top: 1px solid rgba(255, 255, 255, 0.16);
      font-size: ${isA6 ? '7.5px' : '9.5px'};
      color: #e2e8f0;
    }
    .net-words strong {
      color: #ffffff;
    }
    .sig-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 4px;
      page-break-inside: avoid;
    }
    .sig-table td {
      width: 50%;
      vertical-align: top;
      text-align: center;
      padding: 3px 8px;
    }
    .sig-title {
      font-size: ${isA6 ? '8px' : '9.5px'};
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #0f172a;
    }
    .sig-sub {
      font-size: ${isA6 ? '7px' : '8.5px'};
      color: #64748b;
      font-style: italic;
      margin-top: 1px;
    }
    .sig-space {
      height: ${sigHeight};
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 4px 0 3px;
    }
    .digital-stamp {
      display: inline-block;
      border: 1.5px solid #047857;
      background: #ecfdf5;
      color: #047857;
      border-radius: 5px;
      padding: ${isA6 ? '3px 6px' : '5px 9px'};
      text-align: center;
      transform: rotate(-2deg);
    }
    .digital-stamp-title {
      font-size: ${isA6 ? '7px' : '8.5px'};
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .digital-stamp-name {
      font-size: ${isA6 ? '7.5px' : '9.5px'};
      font-weight: 700;
      color: #065f46;
      margin-top: 1px;
    }
    .digital-stamp-time {
      font-size: ${isA6 ? '7px' : '8px'};
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      color: #047857;
      margin-top: 1px;
    }
    .sig-line {
      width: ${isA6 ? '95px' : '125px'};
      border-bottom: 1px dashed #94a3b8;
      margin: 0 auto 3px;
    }
    .sig-name {
      font-size: ${isA6 ? '8px' : '9.5px'};
      font-weight: 700;
      color: #0f172a;
    }
    .footer-note {
      margin-top: 6px;
      padding-top: 5px;
      border-top: 1px solid #e2e8f0;
      font-size: ${isA6 ? '7px' : '8.5px'};
      color: #64748b;
      text-align: center;
    }
    @media screen {
      body {
        background: #f1f5f9;
        padding: 20px;
      }
      .sheet {
        background: #ffffff;
        padding: 14mm;
        box-shadow: 0 8px 30px rgba(15, 23, 42, 0.1);
        border-radius: 8px;
      }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="header-left">
        <div class="brand-row">
          <div class="brand-mark">S</div>
          <div>
            <div class="brand-name">${escHtml(brandName)}</div>
            <div class="brand-sub">${isEn ? 'Human Resources &amp; Payroll Department' : 'Bộ phận Nhân sự &amp; Kế toán Tiền lương'}</div>
          </div>
        </div>
        <div class="brand-info">
          ${isEn ? 'Address' : 'Địa chỉ'}: ${escHtml(address)}<br />
          Hotline: ${escHtml(hotline)} &nbsp;·&nbsp; Website: ${escHtml(website)}
        </div>
      </div>
      <div class="header-right">
        <span class="doc-badge">${isEn ? 'CONFIDENTIAL' : 'BẢO MẬT · CONFIDENTIAL'}</span>
        <h1 class="doc-title">${isEn ? 'EMPLOYEE PAYSLIP' : 'PHIẾU LƯƠNG NHÂN VIÊN'}</h1>
        <div class="doc-meta">
          ${isEn ? 'Pay period' : 'Kỳ lương'}: <strong class="mono">${escHtml(p.month)}</strong><br />
          ${isEn ? 'Slip code' : 'Mã phiếu'}: <strong class="mono">${escHtml(slipCode)}</strong><br />
          ${isEn ? 'Issued' : 'Ngày xuất'}: <span class="mono">${escHtml(issuedStr)}</span>
        </div>
      </div>
    </div>

    <table class="emp-grid">
      <tr>
        <td style="width:50%;border-right:1px solid #e2e8f0;">
          <span class="emp-label">${isEn ? 'Employee full name' : 'Họ và tên nhân viên'}</span>
          <span class="emp-val">${escHtml(p.employeeName)}</span>
        </td>
        <td style="width:50%;">
          <span class="emp-label">${isEn ? 'Role &amp; Salary Grade' : 'Chức vụ &amp; Bậc lương'}</span>
          <span class="emp-val">${escHtml(localizedPos)} · ${isEn ? `Grade ${p.gradeLevel}` : `Bậc ${p.gradeLevel}`}</span>
        </td>
      </tr>
      <tr>
        <td style="border-right:1px solid #e2e8f0;">
          <span class="emp-label">${isEn ? 'Payslip email' : 'Email nhận phiếu lương'}</span>
          <span class="emp-val">${escHtml(p.employeeEmail)}</span>
        </td>
        <td>
          <span class="emp-label">${isEn ? 'Standard days &amp; Approved OT' : 'Ngày công chuẩn &amp; OT đã duyệt'}</span>
          <span class="emp-val mono">${p.workedDays} ${isEn ? 'days' : 'ngày'} (${fmtHoursVn(p.workedHours)}h) · OT ${fmtHoursVn(p.overtimeHours)}h</span>
        </td>
      </tr>
    </table>

    <table class="pay-table">
      <thead>
        <tr>
          <th style="width:38%;">${isEn ? 'Earnings / Deductions Item' : 'Khoản mục thu nhập / khấu trừ'}</th>
          <th style="width:38%;">${isEn ? 'Details' : 'Diễn giải chi tiết'}</th>
          <th class="num" style="width:24%;">${isEn ? 'Amount (VND)' : 'Thành tiền (VNĐ)'}</th>
        </tr>
      </thead>
      <tbody>
        <tr class="section-row">
          <td colspan="3">${isEn ? 'I. Earnings (+)' : 'I. Khoản thu nhập (+)'}</td>
        </tr>
        <tr>
          <td>${isEn ? 'Standard hours pay' : 'Lương giờ công chuẩn'}</td>
          <td class="detail-muted">${p.workedDays} ${isEn ? 'work days' : 'ngày công'} · ${fmtHoursVn(p.workedHours)} ${isEn ? 'standard hrs' : 'giờ chuẩn'}</td>
          <td class="num earn-amt">${fmtVndPlain(p.basePay)}</td>
        </tr>
        <tr>
          <td>${isEn ? 'Overtime (Approved OT)' : 'Tăng ca (OT đã duyệt)'}</td>
          <td class="detail-muted">${fmtHoursVn(p.overtimeHours)} ${isEn ? 'approved OT hrs' : 'giờ OT đã duyệt'} × ${Math.round(otRate).toLocaleString(locale)}${isEn ? ' VND/h' : 'đ/h'}</td>
          <td class="num earn-amt">+${fmtVndPlain(p.overtimePay)}</td>
        </tr>
        <tr>
          <td>${isEn ? 'Meal allowance' : 'Phụ cấp ăn trưa'}</td>
          <td class="detail-muted">${p.workedDays} ${isEn ? 'actual work days' : 'ngày công thực tế'}</td>
          <td class="num earn-amt">+${fmtVndPlain(p.mealAllowance)}</td>
        </tr>
        <tr>
          <td>${isEn ? 'Role KPI bonus' : 'Thưởng KPI vai trò'}</td>
          <td class="detail-muted">${isEn ? `Performance review ${escHtml(p.month)}` : `Đánh giá hiệu suất kỳ ${escHtml(p.month)}`}</td>
          <td class="num earn-amt">+${fmtVndPlain(p.kpiBonus)}</td>
        </tr>
        <tr>
          <td>${isEn ? 'Sales commission' : 'Hoa hồng doanh số'}</td>
          <td class="detail-muted">${isEn ? 'Attributed revenue in period' : 'Doanh thu ghi nhận trong kỳ'}</td>
          <td class="num earn-amt">+${fmtVndPlain(p.salesCommission)}</td>
        </tr>
        <tr class="subtotal-row">
          <td colspan="2">${isEn ? 'Total Gross Pay' : 'Tổng thu nhập (Gross Pay)'}</td>
          <td class="num earn-amt">${fmtVndPlain(totalGross)}</td>
        </tr>

        <tr class="section-row">
          <td colspan="3">${isEn ? 'II. Deductions (-)' : 'II. Khoản khấu trừ (-)'}</td>
        </tr>
        <tr>
          <td>${isEn ? 'Late penalty' : 'Khấu trừ đi muộn'}</td>
          <td class="detail-muted">${p.lateMinutes} ${isEn ? 'late minutes in period' : 'phút đi muộn trong kỳ'}</td>
          <td class="num deduct-amt">-${fmtVndPlain(p.latePenalty)}</td>
        </tr>
        <tr>
          <td>${isEn ? 'Salary advances' : 'Đã tạm ứng trong kỳ'}</td>
          <td class="detail-muted">${isEn ? 'Total approved advances paid' : 'Tổng các phiếu tạm ứng đã chi'}</td>
          <td class="num deduct-amt">-${fmtVndPlain(p.advanceDeducted)}</td>
        </tr>
        <tr class="subtotal-row">
          <td colspan="2">${isEn ? 'Total Deductions' : 'Tổng khấu trừ'}</td>
          <td class="num deduct-amt">-${fmtVndPlain(totalDeductions)}</td>
        </tr>
      </tbody>
    </table>

    <div class="net-card">
      <table class="net-top">
        <tr>
          <td>
            <div class="net-label">${isEn ? 'NET PAY' : 'THỰC LĨNH (NET PAY)'}</div>
            <div class="net-sub">${isEn ? `Gross earnings minus deductions for ${escHtml(p.month)}` : `Tổng thu nhập trừ các khoản khấu trừ trong kỳ ${escHtml(p.month)}`}</div>
          </td>
          <td class="net-amount">${fmtVndPlain(p.netPay)}</td>
        </tr>
      </table>
      <div class="net-words">
        ${isEn ? 'Amount:' : 'Bằng chữ:'} <strong>${escHtml(netWords)}</strong>
      </div>
    </div>

    <table class="sig-table">
      <tr>
        <td>
          <div class="sig-title">${isEn ? `${escHtml(brandName)} Representative` : `Đại diện ${escHtml(brandName)}`}</div>
          <div class="sig-sub">${isEn ? '(Signature, full name &amp; confirmation)' : '(Ký, ghi rõ họ tên &amp; xác nhận)'}</div>
          <div class="sig-space"></div>
          <div class="sig-line"></div>
          <div class="sig-name">${isEn ? 'Management / Accounting' : 'Ban Quản Lý / Kế toán'}</div>
        </td>
        <td>
          <div class="sig-title">${isEn ? 'Employee Confirmation' : 'Nhân viên xác nhận'}</div>
          <div class="sig-sub">${isEn ? '(Reviewed and agreed to payroll figures)' : '(Đã kiểm tra và đồng ý số liệu lương)'}</div>
          <div class="sig-space">
            ${
              p.acknowledgedAt
                ? `<div class="digital-stamp">
                    <div class="digital-stamp-title">${isEn ? 'DIGITALLY CONFIRMED' : 'ĐÃ XÁC NHẬN ĐIỆN TỬ'}</div>
                    <div class="digital-stamp-name">${escHtml(p.employeeName)}</div>
                    <div class="digital-stamp-time">${escHtml(ackDateText)}</div>
                  </div>`
                : `<span style="font-size:10px;color:#94a3b8;font-style:italic;">${isEn ? 'Not yet confirmed in system' : 'Chưa xác nhận trên hệ thống'}</span>`
            }
          </div>
          <div class="sig-line"></div>
          <div class="sig-name">${escHtml(p.employeeName)}</div>
        </td>
      </tr>
    </table>

    <div class="footer-note">
      ${
        isEn
          ? `Confidential payslip generated from ${escHtml(brandName)} HR System (${escHtml(website)}). Please report any discrepancies within 48 hours of receipt.`
          : `Phiếu lương bảo mật được xuất từ hệ thống Nhân sự ${escHtml(brandName)} (${escHtml(website)}). Mọi thắc mắc vui lòng phản hồi trong vòng 48 giờ kể từ khi nhận phiếu.`
      }
    </div>
  </div>
</body>
</html>`;
}

export function createSeedHrWorkforceState(): HrWorkforceState {
  return {
    config: { ...DEFAULT_HR_CONFIG },
    employees: [],
    attendance: [],
    shifts: [],
    leaveSwapRequests: [],
    advances: [],
    roleKpis: [],
    quarterlyReviews: [],
    payslips: [],
    otRequests: [],
    notices: [],
    sessions: [],
    updatedAt: new Date().toISOString(),
  };
}

export function sanitizeHrWorkforceState(raw: unknown): HrWorkforceState {
  const empty = createSeedHrWorkforceState();
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Record<string, unknown>;
  const cfgRaw = (r.config && typeof r.config === 'object' ? r.config : {}) as Record<string, unknown>;

  return {
    config: {
      shopLat: clampNum(cfgRaw.shopLat, empty.config.shopLat, -90, 90),
      shopLng: clampNum(cfgRaw.shopLng, empty.config.shopLng, -180, 180),
      geofenceRadiusMeters: Math.round(clampNum(cfgRaw.geofenceRadiusMeters, empty.config.geofenceRadiusMeters, 25, 5000)),
      qrSecret: sanitizeStr(cfgRaw.qrSecret, 120) || empty.config.qrSecret,
      defaultMealAllowancePerDay: Math.round(clampNum(cfgRaw.defaultMealAllowancePerDay, empty.config.defaultMealAllowancePerDay, 0, 500000)),
      defaultOvertimeMultiplier: clampNum(cfgRaw.defaultOvertimeMultiplier, empty.config.defaultOvertimeMultiplier, 1, 4),
      defaultOtHourlyRate: Math.round(clampNum(cfgRaw.defaultOtHourlyRate, empty.config.defaultOtHourlyRate, 0, 1000000)),
      defaultLatePenaltyPerMinute: Math.round(clampNum(cfgRaw.defaultLatePenaltyPerMinute, empty.config.defaultLatePenaltyPerMinute, 0, 100000)),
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
      : [],
    attendance: Array.isArray(r.attendance) ? (r.attendance as AttendanceRecord[]).slice(0, 2000) : [],
    shifts: Array.isArray(r.shifts) ? (r.shifts as ShiftAssignment[]).slice(0, 2000) : [],
    leaveSwapRequests: Array.isArray(r.leaveSwapRequests) ? (r.leaveSwapRequests as LeaveSwapRequest[]).slice(0, 500) : [],
    otRequests: Array.isArray(r.otRequests) ? (r.otRequests as OtRequestRecord[]).slice(0, 1000) : [],
    advances: Array.isArray(r.advances) ? (r.advances as SalaryAdvanceRecord[]).slice(0, 500) : [],
    roleKpis: Array.isArray(r.roleKpis) ? (r.roleKpis as RoleKpiEvaluation[]).slice(0, 500) : [],
    quarterlyReviews: Array.isArray(r.quarterlyReviews) ? (r.quarterlyReviews as QuarterlyReviewRecord[]).slice(0, 500) : [],
    payslips: Array.isArray(r.payslips) ? (r.payslips as PayslipRecord[]).slice(0, 1000) : [],
    notices: Array.isArray(r.notices) ? (r.notices as InternalNoticeRecord[]).slice(0, 200) : [],
    sessions: Array.isArray(r.sessions) ? (r.sessions as AdminDeviceSession[]).slice(0, 200) : [],
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : empty.updatedAt,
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
  'otRequests',
] as const;

export type HrWorkforceListSection = (typeof HR_WORKFORCE_LIST_SECTIONS)[number];
export type HrWorkforceCloudSectionId = 'config' | HrWorkforceListSection;

export const HR_WORKFORCE_CLOUD_SECTIONS: HrWorkforceCloudSectionId[] = [
  'config',
  ...HR_WORKFORCE_LIST_SECTIONS,
];

const DEMO_HR_EMAILS = new Set([
  'lananh@soistudio.vn',
  'minhkhoa@soistudio.vn',
  'thuha@soistudio.vn',
]);

const DEMO_HR_EMPLOYEE_IDS = new Set([
  'emp-lananh',
  'emp-minhkhoa',
  'emp-thuha',
]);

const DEMO_HR_NAMES = new Set([
  'trần lan anh',
  'nguyễn minh khoa',
  'lê thu hà',
]);

export function isHrSeedRecordId(id: unknown): boolean {
  if (typeof id !== 'string') return false;
  const clean = id.trim().toLowerCase();
  return clean.includes('-seed-') || clean.startsWith('seed-') || clean.startsWith('demo-');
}

export function isDemoHrEmail(email: unknown): boolean {
  if (typeof email !== 'string') return false;
  const clean = email.trim().toLowerCase();
  return DEMO_HR_EMAILS.has(clean) || clean.endsWith('@soistudio.vn');
}

export function isDemoHrEmployee(emp: {
  id?: string;
  email?: string;
  fullName?: string;
} | null | undefined): boolean {
  if (!emp) return false;
  const id = (emp.id || '').trim().toLowerCase();
  const email = (emp.email || '').trim().toLowerCase();
  const fullName = (emp.fullName || '').trim().toLowerCase();
  if (isHrSeedRecordId(id) || DEMO_HR_EMPLOYEE_IDS.has(id)) return true;
  if (email && isDemoHrEmail(email)) return true;
  if (DEMO_HR_NAMES.has(fullName) && (!email || isDemoHrEmail(email))) return true;
  return false;
}

export interface RealEmployeeIndex {
  ids: Set<string>;
  emails: Set<string>;
  names: Set<string>;
}

export function buildRealEmployeeIndex(
  employees: Array<{ id?: string; email?: string; fullName?: string; active?: boolean }> | null | undefined,
): RealEmployeeIndex {
  const ids = new Set<string>();
  const emails = new Set<string>();
  const names = new Set<string>();
  for (const emp of Array.isArray(employees) ? employees : []) {
    if (!emp || emp.active === false || isDemoHrEmployee(emp)) continue;
    const id = (emp.id || '').trim().toLowerCase();
    const email = (emp.email || '').trim().toLowerCase();
    const fullName = (emp.fullName || '').trim().toLowerCase();
    if (id) ids.add(id);
    if (email) emails.add(email);
    if (fullName) names.add(fullName);
  }
  return { ids, emails, names };
}

export function isRecordMatchingRealEmployee(
  record: {
    id?: string;
    employeeId?: string;
    employeeEmail?: string;
    employeeName?: string;
    requesterId?: string;
    requesterEmail?: string;
    requesterName?: string;
  } | null | undefined,
  index: RealEmployeeIndex,
): boolean {
  if (!record) return false;
  if (isHrSeedRecordId(record.id)) return false;
  const empId = (record.employeeId ?? record.requesterId ?? '').trim().toLowerCase();
  const empEmail = (record.employeeEmail ?? record.requesterEmail ?? '').trim().toLowerCase();
  const empName = (record.employeeName ?? record.requesterName ?? '').trim().toLowerCase();
  if (DEMO_HR_EMPLOYEE_IDS.has(empId)) return false;
  if (empEmail && isDemoHrEmail(empEmail)) return false;
  if (DEMO_HR_NAMES.has(empName) && (!empEmail || isDemoHrEmail(empEmail))) return false;
  if (empId && index.ids.has(empId)) return true;
  if (empEmail && index.emails.has(empEmail)) return true;
  if (!empId && !empEmail && empName && index.names.has(empName)) return true;
  return false;
}

export function filterHrStateToRealEmployees(state: HrWorkforceState): HrWorkforceState {
  const realEmployees = (Array.isArray(state.employees) ? state.employees : []).filter(
    (emp) => !isDemoHrEmployee(emp),
  );
  const index = buildRealEmployeeIndex(realEmployees);
  return {
    ...state,
    employees: realEmployees,
    attendance: (Array.isArray(state.attendance) ? state.attendance : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    shifts: (Array.isArray(state.shifts) ? state.shifts : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    leaveSwapRequests: (Array.isArray(state.leaveSwapRequests) ? state.leaveSwapRequests : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    otRequests: (Array.isArray(state.otRequests) ? state.otRequests : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    advances: (Array.isArray(state.advances) ? state.advances : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    roleKpis: (Array.isArray(state.roleKpis) ? state.roleKpis : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    quarterlyReviews: (Array.isArray(state.quarterlyReviews) ? state.quarterlyReviews : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    payslips: (Array.isArray(state.payslips) ? state.payslips : []).filter((r) =>
      isRecordMatchingRealEmployee(r, index),
    ),
    notices: (Array.isArray(state.notices) ? state.notices : []).filter((n) => !isHrSeedRecordId(n?.id)),
  };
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
        Date.parse(String(prev.updatedAt || prev.approvedAt || prev.evaluatedAt || prev.publishedAt || prev.acknowledgedAt || prev.reviewedAt || prev.checkOutAt || prev.createdAt || '')) || 0,
      );
      const nextTime = Math.max(
        Date.parse(String(next.updatedAt || next.approvedAt || next.evaluatedAt || next.publishedAt || next.acknowledgedAt || next.reviewedAt || next.checkOutAt || next.createdAt || '')) || 0,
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

