import type { AttendanceRecord, OtRequestRecord, ShiftSlot } from './hrWorkforce';

export type AttendanceTabId = 'checkin' | 'ot' | 'history' | 'roster' | 'qr';

export type AttendanceSessionState = 'idle' | 'working' | 'completed';

export interface AttendanceStatusInfo {
  state: AttendanceSessionState;
  badgeText: string;
  action: 'checkin' | 'checkout';
  actionLabel: string;
  openRecord: AttendanceRecord | null;
  latestCompletedRecord: AttendanceRecord | null;
}

export interface VietnamNowInfo {
  dateStr: string;
  timeStr: string;
  displayDate: string;
  hour: number;
}

export interface AttendanceSummaryStats {
  todayCount: number;
  workingCount: number;
  approvedOtHours: number;
  approvedOtPay: number;
}

export const SHIFT_QUICK_OPTIONS: ReadonlyArray<{
  id: ShiftSlot;
  shortLabel: string;
  shortLabelEn: string;
  timeRange: string;
}> = [
  { id: 'morning', shortLabel: 'Sáng', shortLabelEn: 'Morning', timeRange: '08:00–14:00' },
  { id: 'afternoon', shortLabel: 'Chiều', shortLabelEn: 'Afternoon', timeRange: '14:00–20:00' },
  { id: 'evening', shortLabel: 'Tối', shortLabelEn: 'Evening', timeRange: '20:00–23:00' },
];

export function getVietnamNow(now: Date = new Date(), language: 'vi' | 'en' = 'vi'): VietnamNowInfo {
  const vnMs = now.getTime() + 7 * 3_600_000;
  const vnDate = new Date(vnMs);
  return {
    dateStr: vnDate.toISOString().slice(0, 10),
    timeStr: vnDate.toISOString().slice(11, 19),
    displayDate: vnDate.toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    hour: vnDate.getUTCHours(),
  };
}

export function formatAttendanceClock(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

export function formatOtHours(hours: number): string {
  const rounded = Math.round((Number(hours) || 0) * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}` : `${rounded}`.replace(/\.0+$/, '');
}

export function suggestCurrentShift(hour: number): ShiftSlot {
  if (hour < 14) return 'morning';
  if (hour < 20) return 'afternoon';
  return 'evening';
}

export function getAttendanceTabs(
  isManagerOrOwner: boolean,
  language: 'vi' | 'en' = 'vi',
): ReadonlyArray<{
  id: AttendanceTabId;
  label: string;
}> {
  if (language === 'en') {
    const baseEn: Array<{ id: AttendanceTabId; label: string }> = [
      { id: 'checkin', label: 'Check-In' },
      { id: 'ot', label: 'OT Report' },
      { id: 'history', label: 'History' },
      { id: 'roster', label: 'Roster' },
    ];
    if (isManagerOrOwner) {
      baseEn.push({ id: 'qr', label: 'QR Desk' });
    }
    return baseEn;
  }
  const base: Array<{ id: AttendanceTabId; label: string }> = [
    { id: 'checkin', label: 'Chấm công' },
    { id: 'ot', label: 'Báo OT' },
    { id: 'history', label: 'Lịch sử' },
    { id: 'roster', label: 'Lịch ca' },
  ];
  if (isManagerOrOwner) {
    base.push({ id: 'qr', label: 'QR quầy' });
  }
  return base;
}

export function extractQrAttendanceCode(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const url = new URL(trimmed);
      const fromQuery = url.searchParams.get('qr') || url.searchParams.get('token') || url.searchParams.get('code');
      if (fromQuery) return fromQuery.trim().toUpperCase();
    }
  } catch {
    // not a URL, treat as raw token
  }
  return trimmed.toUpperCase();
}

export function deriveAttendanceStatus(
  records: AttendanceRecord[],
  dateStr: string,
  employeeId?: string,
  employeeEmail?: string,
  language: 'vi' | 'en' = 'vi',
): AttendanceStatusInfo {
  const isEn = language === 'en';
  const normEmail = (employeeEmail || '').trim().toLowerCase();
  const todayMine = (records || []).filter((r) => {
    if (r.date !== dateStr) return false;
    if (employeeId && r.employeeId === employeeId) return true;
    if (!employeeId && normEmail && r.employeeEmail.trim().toLowerCase() === normEmail) return true;
    return false;
  });

  const openRecord = todayMine.find((r) => !r.checkOutAt) || null;
  if (openRecord) {
    const clock = formatAttendanceClock(openRecord.checkInAt);
    return {
      state: 'working',
      badgeText: isEn ? `On shift · In at ${clock}` : `Đang làm · Vào lúc ${clock}`,
      action: 'checkout',
      actionLabel: isEn ? 'CHECK OUT' : 'CHECK-OUT TAN CA',
      openRecord,
      latestCompletedRecord: null,
    };
  }

  const completed = todayMine
    .filter((r) => Boolean(r.checkOutAt))
    .sort((a, b) => (Date.parse(b.checkOutAt || '') || 0) - (Date.parse(a.checkOutAt || '') || 0));
  if (completed.length > 0) {
    return {
      state: 'completed',
      badgeText: isEn ? 'Shift completed' : 'Đã hoàn thành ca',
      action: 'checkin',
      actionLabel: isEn ? 'CHECK IN' : 'CHECK-IN VÀO CA',
      openRecord: null,
      latestCompletedRecord: completed[0],
    };
  }

  return {
    state: 'idle',
    badgeText: isEn ? 'Not checked in' : 'Chưa vào ca',
    action: 'checkin',
    actionLabel: isEn ? 'CHECK IN' : 'CHECK-IN VÀO CA',
    openRecord: null,
    latestCompletedRecord: null,
  };
}

export function computeAttendanceSummaryStats(
  attendance: AttendanceRecord[],
  otRequests: OtRequestRecord[],
  opts: {
    dateStr: string;
    isManagerOrOwner: boolean;
    myEmail: string;
    employeeId?: string;
  },
): AttendanceSummaryStats {
  const normEmail = (opts.myEmail || '').trim().toLowerCase();
  const todayAll = (attendance || []).filter((a) => a.date === opts.dateStr);
  const todayScoped = opts.isManagerOrOwner
    ? todayAll
    : todayAll.filter(
        (a) =>
          a.employeeEmail.trim().toLowerCase() === normEmail ||
          (Boolean(opts.employeeId) && a.employeeId === opts.employeeId),
      );

  const otScoped = (otRequests || []).filter((r) => {
    if (r.status !== 'approved') return false;
    if (opts.isManagerOrOwner) return true;
    return (
      r.employeeEmail.trim().toLowerCase() === normEmail ||
      (Boolean(opts.employeeId) && r.employeeId === opts.employeeId)
    );
  });

  const approvedOtHours =
    Math.round(otScoped.reduce((sum, r) => sum + (Number(r.hours) || 0), 0) * 100) / 100;
  const approvedOtPay = otScoped.reduce((sum, r) => sum + (Number(r.estimatedPay) || 0), 0);

  return {
    todayCount: todayScoped.length,
    workingCount: todayScoped.filter((a) => !a.checkOutAt).length,
    approvedOtHours,
    approvedOtPay,
  };
}
