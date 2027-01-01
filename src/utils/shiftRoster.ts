export type RosterShiftCode = 'morning' | 'afternoon' | 'full' | 'off';
export type RosterLeaveType = 'leave' | 'swap';
export type RosterLeaveStatus = 'pending' | 'approved' | 'rejected';

export interface RosterEmployee {
  id: string;
  name: string;
  email: string;
  roleTitle: string;
}

export interface WeeklyShiftRosterDoc {
  weekStart: string;
  assignments: Record<string, Record<string, RosterShiftCode>>;
  updatedBy?: string;
  updatedAt?: string;
}

export interface RosterLeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  type: RosterLeaveType;
  date: string;
  shift: RosterShiftCode;
  swapWithEmployeeId?: string;
  swapWithEmployeeName?: string;
  reason: string;
  status: RosterLeaveStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WeekDayInfo {
  dateIso: string;
  dayIndex: number;
  dayNumber: string;
  labelVi: string;
  labelEn: string;
}

export const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const VN_OFFSET_MS = 7 * 3_600_000;

export const ROSTER_SHIFT_OPTIONS: ReadonlyArray<RosterShiftCode> = [
  'morning',
  'afternoon',
  'full',
  'off',
];

const WEEKDAY_SHORT_VI: readonly string[] = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const WEEKDAY_SHORT_EN: readonly string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_LONG_VI: readonly string[] = [
  'Chủ nhật',
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
];
const WEEKDAY_SHORT_FROM_UTC_EN: readonly string[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
];
const MONTH_SHORT_EN: readonly string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Returns the current calendar date (`YYYY-MM-DD`) strictly anchored to
 * `Asia/Ho_Chi_Minh` (`UTC+7`) with zero dependence on device local timezone.
 */
export function getVnTodayIso(now: Date = new Date()): string {
  const vnShifted = new Date(now.getTime() + VN_OFFSET_MS);
  const y = vnShifted.getUTCFullYear();
  const m = String(vnShifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vnShifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDateUtc(dateStr: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return parseIsoDateUtc(getVnTodayIso());
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  const parsed = new Date(Date.UTC(year, month, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month ||
    parsed.getUTCDate() !== day
  ) {
    return parseIsoDateUtc(getVnTodayIso());
  }
  return parsed;
}

export function formatIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Computes the exact Monday (`T2`) ISO date (`YYYY-MM-DD`) of the ISO week
 * containing `dateIso` using pure UTC calendar arithmetic.
 */
export function getMondayOfWeekIso(dateIso?: string): string {
  const anchor = dateIso ? parseIsoDateUtc(dateIso) : parseIsoDateUtc(getVnTodayIso());
  const dayOfWeek = anchor.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  anchor.setUTCDate(anchor.getUTCDate() + diffToMonday);
  return formatIsoDateUtc(anchor);
}

/**
 * Builds strictly 7 chronological ascending days from Monday (`T2`) to
 * Sunday (`CN`) for the week containing `weekStartIso`.
 */
export function buildWeekDaysMonToSun(weekStartIso: string): WeekDayInfo[] {
  const monday = parseIsoDateUtc(getMondayOfWeekIso(weekStartIso));
  const days: WeekDayInfo[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(monday.getTime());
    d.setUTCDate(monday.getUTCDate() + i);
    const dateIso = formatIsoDateUtc(d);
    days.push({
      dateIso,
      dayIndex: i,
      dayNumber: dateIso.slice(8, 10),
      labelVi: WEEKDAY_SHORT_VI[i],
      labelEn: WEEKDAY_SHORT_EN[i],
    });
  }
  return days;
}

export function getIsoWeekStart(dateStr?: string): string {
  return getMondayOfWeekIso(dateStr);
}

export function getWeekDayDates(weekStart: string): string[] {
  return buildWeekDaysMonToSun(weekStart).map((d) => d.dateIso);
}

export function shiftWeekStart(weekStart: string, deltaWeeks: number): string {
  const start = parseIsoDateUtc(getMondayOfWeekIso(weekStart));
  start.setUTCDate(start.getUTCDate() + deltaWeeks * 7);
  return formatIsoDateUtc(start);
}

export function formatDateDdMmYyyy(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!match) return dateIso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatWeekRangeDdMmYyyy(weekStartIso: string): string {
  const days = buildWeekDaysMonToSun(weekStartIso);
  return `${formatDateDdMmYyyy(days[0].dateIso)} – ${formatDateDdMmYyyy(days[6].dateIso)}`;
}

export function formatSelectedDayHeading(dateIso: string, language: 'vi' | 'en'): string {
  const dt = parseIsoDateUtc(dateIso);
  const utcDay = dt.getUTCDay();
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = dt.getUTCFullYear();
  if (language === 'en') {
    return `${WEEKDAY_SHORT_FROM_UTC_EN[utcDay]}, ${MONTH_SHORT_EN[dt.getUTCMonth()]} ${dd}, ${yyyy}`;
  }
  return `${WEEKDAY_LONG_VI[utcDay]}, ${dd}/${mm}/${yyyy}`;
}

export function normalizeDisplayName(options: {
  employees: ReadonlyArray<Pick<RosterEmployee, 'id' | 'name' | 'email'>>;
  email?: string | null;
  uid?: string | null;
  fallbackName?: string | null;
}): string {
  const normEmail = (options.email || '').trim().toLowerCase();
  const normUid = (options.uid || '').trim();
  const matched = options.employees.find((emp) => {
    if (normEmail && emp.email.trim().toLowerCase() === normEmail) return true;
    if (normUid && emp.id === normUid) return true;
    return false;
  });
  if (matched && matched.name.trim()) {
    return matched.name.trim();
  }
  const fallback = (options.fallbackName || '').trim();
  if (fallback) return fallback;
  if (normEmail) return normEmail;
  return 'Nhân viên';
}

export function getWeekDayLabel(dayIndex: number, language: 'vi' | 'en'): string {
  const safeIndex = Math.max(0, Math.min(6, dayIndex));
  return language === 'vi' ? WEEKDAY_SHORT_VI[safeIndex] : WEEKDAY_SHORT_EN[safeIndex];
}

export function getRosterShiftLabel(code: RosterShiftCode, language: 'vi' | 'en'): string {
  if (language === 'vi') {
    switch (code) {
      case 'morning':
        return 'Sáng';
      case 'afternoon':
        return 'Chiều';
      case 'full':
        return 'Cả ngày';
      case 'off':
        return 'Nghỉ';
    }
  }
  switch (code) {
    case 'morning':
      return 'Morning';
    case 'afternoon':
      return 'Afternoon';
    case 'full':
      return 'Full Day';
    case 'off':
      return 'Off';
  }
}

export function getUnassignedShiftLabel(language: 'vi' | 'en'): string {
  return language === 'vi' ? 'Chưa phân ca' : 'Unassigned';
}

export function resolveRosterCellShift(
  roster: WeeklyShiftRosterDoc | null | undefined,
  employeeId: string,
  dateStr: string,
): RosterShiftCode | null {
  const value = roster?.assignments?.[employeeId]?.[dateStr];
  if (!value) return null;
  return ROSTER_SHIFT_OPTIONS.includes(value) ? value : null;
}

export function getRosterShiftTimeRange(code: RosterShiftCode): string {
  switch (code) {
    case 'morning':
      return '08:00–14:00';
    case 'afternoon':
      return '14:00–20:00';
    case 'full':
      return '08:00–20:00';
    case 'off':
      return '—';
  }
}

export function getLeaveTypeLabel(type: RosterLeaveType, language: 'vi' | 'en'): string {
  if (type === 'leave') {
    return language === 'vi' ? 'Nghỉ phép' : 'Leave';
  }
  return language === 'vi' ? 'Đổi ca' : 'Shift Swap';
}

export function getLeaveStatusLabel(status: RosterLeaveStatus, language: 'vi' | 'en'): string {
  if (language === 'vi') {
    switch (status) {
      case 'pending':
        return 'Chờ duyệt';
      case 'approved':
        return 'Đã duyệt';
      case 'rejected':
        return 'Từ chối';
    }
  }
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
  }
}

export function countApprovedLeaveDays(
  requests: ReadonlyArray<RosterLeaveRequest>,
  employeeIdOrEmail: string,
  monthPrefix?: string,
): number {
  const target = employeeIdOrEmail.trim().toLowerCase();
  if (!target) return 0;
  const uniqueDates = new Set<string>();
  for (const req of requests) {
    if (req.status !== 'approved' || req.type !== 'leave') continue;
    const matches =
      req.employeeId.trim().toLowerCase() === target ||
      req.employeeEmail.trim().toLowerCase() === target;
    if (!matches) continue;
    if (monthPrefix && !req.date.startsWith(monthPrefix)) continue;
    if (req.date) uniqueDates.add(req.date);
  }
  return uniqueDates.size;
}

export function validateLeaveRequestInput(
  input: {
    type: RosterLeaveType;
    date: string;
    shift: RosterShiftCode;
    reason: string;
  },
  language: 'vi' | 'en',
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())) {
    return language === 'vi'
      ? 'Vui lòng chọn ngày hợp lệ.'
      : 'Please select a valid date.';
  }
  if (!ROSTER_SHIFT_OPTIONS.includes(input.shift)) {
    return language === 'vi'
      ? 'Ca làm việc không hợp lệ.'
      : 'Invalid shift selection.';
  }
  if (input.reason.trim().length < 4) {
    return language === 'vi'
      ? 'Vui lòng nhập lý do tối thiểu 4 ký tự.'
      : 'Please enter a reason of at least 4 characters.';
  }
  if (input.reason.trim().length > 400) {
    return language === 'vi'
      ? 'Lý do quá dài (tối đa 400 ký tự).'
      : 'Reason is too long (maximum 400 characters).';
  }
  return null;
}

const ROSTER_ROLE_EN_MAP: Readonly<Record<string, string>> = {
  'quản lý ca': 'Shift Manager',
  'thu ngân pos': 'POS Cashier',
  'nhân viên kho': 'Inventory Specialist',
  'tư vấn viên': 'Style Advisor',
  'quản lý': 'Manager',
  'nhân viên': 'Staff',
};

const DEMO_LEAVE_REASON_EN_MAP: Readonly<Record<string, string>> = {
  'có lịch học buổi chiều, đã trao đổi đổi ca với thảo.':
    'Afternoon class scheduled; shift swap confirmed with Thao.',
  'xin nghỉ phép việc gia đình.': 'Personal leave for a family matter.',
  'khám sức khỏe định kỳ.': 'Routine medical check-up.',
};

export function localizeRosterRoleTitle(roleTitle: string, language: 'vi' | 'en'): string {
  const trimmed = (roleTitle || '').trim();
  if (!trimmed || language === 'vi') return trimmed;
  return ROSTER_ROLE_EN_MAP[trimmed.toLowerCase()] ?? trimmed;
}

export function localizeLeaveReason(reason: string, language: 'vi' | 'en'): string {
  const trimmed = (reason || '').trim();
  if (!trimmed || language === 'vi') return trimmed;
  return DEMO_LEAVE_REASON_EN_MAP[trimmed.toLowerCase()] ?? trimmed;
}

const DEMO_ROSTER_IDS = new Set(['emp-minh', 'emp-linh', 'emp-hoang', 'emp-thao']);
const DEMO_ROSTER_EMAILS = new Set([
  'minh@soistore.id.vn',
  'linh@soistore.id.vn',
  'hoang@soistore.id.vn',
  'thao@soistore.id.vn',
  'lananh@soistudio.vn',
  'minhkhoa@soistudio.vn',
  'thuha@soistudio.vn',
]);

export function isDemoRosterEmployee(emp: Partial<RosterEmployee> | null | undefined): boolean {
  if (!emp) return false;
  const id = (emp.id || '').trim().toLowerCase();
  const email = (emp.email || '').trim().toLowerCase();
  if (id.startsWith('demo-') || id.startsWith('seed-') || id.includes('-seed-') || DEMO_ROSTER_IDS.has(id)) {
    return true;
  }
  if (email && (DEMO_ROSTER_EMAILS.has(email) || email.endsWith('@soistudio.vn'))) {
    return true;
  }
  return false;
}

export function resolveVisibleRosterEmployees(options: {
  employees?: ReadonlyArray<RosterEmployee>;
  isDemoMode: boolean;
}): RosterEmployee[] {
  const realProvided = (options.employees ?? []).filter(
    (emp) => Boolean(emp && emp.name?.trim() && !isDemoRosterEmployee(emp)),
  );
  if (options.isDemoMode) {
    return realProvided.length > 0 ? realProvided : DEMO_ROSTER_EMPLOYEES;
  }
  return realProvided;
}

export const DEMO_ROSTER_EMPLOYEES: RosterEmployee[] = [
  { id: 'emp-minh', name: 'Nguyễn Minh', email: 'minh@soistore.id.vn', roleTitle: 'Quản lý ca' },
  { id: 'emp-linh', name: 'Trần Linh', email: 'linh@soistore.id.vn', roleTitle: 'Thu ngân POS' },
  { id: 'emp-hoang', name: 'Lê Hoàng', email: 'hoang@soistore.id.vn', roleTitle: 'Nhân viên kho' },
  { id: 'emp-thao', name: 'Phạm Thảo', email: 'thao@soistore.id.vn', roleTitle: 'Tư vấn viên' },
];

export function createDemoRosterData(weekStart: string): WeeklyShiftRosterDoc {
  const days = getWeekDayDates(weekStart);
  const patternByEmployee: Record<string, RosterShiftCode[]> = {
    'emp-minh': ['full', 'full', 'full', 'full', 'full', 'morning', 'off'],
    'emp-linh': ['morning', 'morning', 'afternoon', 'morning', 'full', 'full', 'off'],
    'emp-hoang': ['afternoon', 'full', 'morning', 'afternoon', 'full', 'morning', 'off'],
    'emp-thao': ['morning', 'afternoon', 'off', 'full', 'afternoon', 'full', 'morning'],
  };
  const assignments: Record<string, Record<string, RosterShiftCode>> = {};
  for (const emp of DEMO_ROSTER_EMPLOYEES) {
    const pattern = patternByEmployee[emp.id] ?? ['morning', 'morning', 'morning', 'morning', 'morning', 'off', 'off'];
    const row: Record<string, RosterShiftCode> = {};
    days.forEach((day, idx) => {
      row[day] = pattern[idx] ?? 'off';
    });
    assignments[emp.id] = row;
  }
  return {
    weekStart: getMondayOfWeekIso(weekStart),
    assignments,
    updatedBy: 'Demo Manager',
    updatedAt: new Date().toISOString(),
  };
}

export function createDemoLeaveRequests(weekStart: string): RosterLeaveRequest[] {
  const days = getWeekDayDates(weekStart);
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'demo-leave-1',
      employeeId: 'emp-linh',
      employeeName: 'Trần Linh',
      employeeEmail: 'linh@soistore.id.vn',
      type: 'swap',
      date: days[2] ?? weekStart,
      shift: 'afternoon',
      swapWithEmployeeId: 'emp-thao',
      swapWithEmployeeName: 'Phạm Thảo',
      reason: 'Có lịch học buổi chiều, đã trao đổi đổi ca với Thảo.',
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-leave-2',
      employeeId: 'emp-hoang',
      employeeName: 'Lê Hoàng',
      employeeEmail: 'hoang@soistore.id.vn',
      type: 'leave',
      date: days[4] ?? weekStart,
      shift: 'full',
      reason: 'Xin nghỉ phép việc gia đình.',
      status: 'pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'demo-leave-3',
      employeeId: 'emp-thao',
      employeeName: 'Phạm Thảo',
      employeeEmail: 'thao@soistore.id.vn',
      type: 'leave',
      date: days[1] ?? weekStart,
      shift: 'morning',
      reason: 'Khám sức khỏe định kỳ.',
      status: 'approved',
      reviewedBy: 'Nguyễn Minh',
      reviewedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}
