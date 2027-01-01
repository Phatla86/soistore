import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Save,
  Send,
  X,
} from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { useDemoMode } from '../contexts/DemoContext';
import {
  createLeaveRequestDoc,
  decideLeaveRequestDoc,
  listLeaveRequests,
  loadWeeklyShiftRoster,
  saveWeeklyShiftRoster,
} from '../lib/shiftRosterFirestore';
import { formatHourlyRate } from '../utils/currency';
import {
  buildWeekDaysMonToSun,
  countApprovedLeaveDays,
  createDemoLeaveRequests,
  createDemoRosterData,
  formatDateDdMmYyyy,
  formatSelectedDayHeading,
  formatWeekRangeDdMmYyyy,
  getLeaveStatusLabel,
  getLeaveTypeLabel,
  getMondayOfWeekIso,
  getRosterShiftLabel,
  getRosterShiftTimeRange,
  getUnassignedShiftLabel,
  getVnTodayIso,
  isDemoRosterEmployee,
  localizeLeaveReason,
  localizeRosterRoleTitle,
  normalizeDisplayName,
  resolveRosterCellShift,
  resolveVisibleRosterEmployees,
  ROSTER_SHIFT_OPTIONS,
  shiftWeekStart,
  validateLeaveRequestInput,
  type RosterEmployee,
  type RosterLeaveRequest,
  type RosterLeaveType,
  type RosterShiftCode,
  type WeeklyShiftRosterDoc,
} from '../utils/shiftRoster';

export interface WeeklyShiftRosterPanelProps {
  employees?: RosterEmployee[];
  currentEmployee?: RosterEmployee;
  canManage?: boolean;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

type DayCardSlot = 'morning' | 'afternoon' | 'evening';

const DAY_CARD_META: ReadonlyArray<{
  slot: DayCardSlot;
  titleVi: string;
  titleEn: string;
  timeRange: string;
  badgeClass: string;
  requestShift: RosterShiftCode | null;
}> = [
  {
    slot: 'morning',
    titleVi: 'Sáng',
    titleEn: 'Morning',
    timeRange: '08:00–14:00',
    badgeClass:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-200',
    requestShift: 'morning',
  },
  {
    slot: 'afternoon',
    titleVi: 'Chiều',
    titleEn: 'Afternoon',
    timeRange: '14:00–20:00',
    badgeClass:
      'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/35 dark:bg-blue-950/60 dark:text-blue-200',
    requestShift: 'afternoon',
  },
  {
    slot: 'evening',
    titleVi: 'Tối',
    titleEn: 'Evening',
    timeRange: '20:00–23:00',
    badgeClass:
      'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-950/60 dark:text-indigo-200',
    requestShift: null,
  },
];

const SHIFT_CHIP_CLASSES: Record<RosterShiftCode, string> = {
  morning:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-200',
  afternoon:
    'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/35 dark:bg-blue-950/60 dark:text-blue-200',
  full: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/60 dark:text-emerald-200',
  off: 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
};

const LEAVE_STATUS_CLASSES = {
  pending:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200',
  approved:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200',
  rejected:
    'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200',
};

const INPUT_CLASS =
  'box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-semibold text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-100/15';

function getEmployeesForDaySlot(
  employees: ReadonlyArray<RosterEmployee>,
  roster: WeeklyShiftRosterDoc,
  dateIso: string,
  slot: DayCardSlot,
): RosterEmployee[] {
  if (slot === 'evening') return [];
  return employees.filter((emp) => {
    const code = resolveRosterCellShift(roster, emp.id, dateIso);
    if (slot === 'morning') return code === 'morning' || code === 'full';
    return code === 'afternoon' || code === 'full';
  });
}

export function WeeklyShiftRosterPanel({
  employees,
  currentEmployee,
  canManage = false,
  onNotify,
}: WeeklyShiftRosterPanelProps) {
  const { currency, exchangeRate } = useCurrency();
  const { language, tr } = useI18n();
  const { isDemoMode, notifyDemoSimulated } = useDemoMode();
  const formattedOtRate = formatHourlyRate(50000, currency, language, exchangeRate);

  const vnTodayIso = useMemo(() => getVnTodayIso(), []);

  const resolvedEmployees = useMemo(
    () => resolveVisibleRosterEmployees({ employees, isDemoMode }),
    [employees, isDemoMode],
  );

  const activeEmployee = useMemo<RosterEmployee | null>(() => {
    const candidate =
      currentEmployee && (isDemoMode || !isDemoRosterEmployee(currentEmployee))
        ? currentEmployee
        : (resolvedEmployees[0] ?? null);
    if (!candidate) return null;
    const canonicalName = normalizeDisplayName({
      employees: resolvedEmployees,
      uid: candidate.id,
      email: candidate.email,
      fallbackName: candidate.name,
    });
    return { ...candidate, name: canonicalName };
  }, [currentEmployee, isDemoMode, resolvedEmployees]);

  const [weekStart, setWeekStart] = useState<string>(() => getMondayOfWeekIso(getVnTodayIso()));
  const [selectedDateIso, setSelectedDateIso] = useState<string>(() => getVnTodayIso());
  const [viewMode, setViewMode] = useState<'day' | 'matrix'>(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return 'matrix';
    return 'day';
  });
  const [alertExpanded, setAlertExpanded] = useState(false);

  const [roster, setRoster] = useState<WeeklyShiftRosterDoc>(() => {
    const initialWeek = getMondayOfWeekIso(getVnTodayIso());
    return isDemoMode
      ? createDemoRosterData(initialWeek)
      : { weekStart: initialWeek, assignments: {}, updatedAt: new Date().toISOString() };
  });
  const [requests, setRequests] = useState<RosterLeaveRequest[]>(() =>
    isDemoMode ? createDemoLeaveRequests(getMondayOfWeekIso(getVnTodayIso())) : [],
  );
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [leaveType, setLeaveType] = useState<RosterLeaveType>('leave');
  const [leaveDate, setLeaveDate] = useState<string>(() => getVnTodayIso());
  const [leaveShift, setLeaveShift] = useState<RosterShiftCode>('morning');
  const [swapWithId, setSwapWithId] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const weekDays = useMemo(() => buildWeekDaysMonToSun(weekStart), [weekStart]);
  const weekRangeLabel = useMemo(() => formatWeekRangeDdMmYyyy(weekStart), [weekStart]);
  const monthPrefix = useMemo(() => weekStart.slice(0, 7), [weekStart]);
  const isCurrentWeek = weekStart === getMondayOfWeekIso(vnTodayIso);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests],
  );

  const dayCoverageSummary = useMemo(() => {
    const byDate: Record<string, 'covered' | 'understaffed' | 'empty'> = {};
    const understaffedItems: Array<{ dateIso: string; slotLabel: string }> = [];

    for (const day of weekDays) {
      const morningCount = getEmployeesForDaySlot(resolvedEmployees, roster, day.dateIso, 'morning').length;
      const afternoonCount = getEmployeesForDaySlot(resolvedEmployees, roster, day.dateIso, 'afternoon').length;
      if (morningCount === 0 && afternoonCount === 0) {
        byDate[day.dateIso] = 'empty';
      } else if (morningCount === 0 || afternoonCount === 0) {
        byDate[day.dateIso] = 'understaffed';
        if (morningCount === 0) {
          understaffedItems.push({
            dateIso: day.dateIso,
            slotLabel: tr('Sáng · 08:00–14:00', 'Morning · 08:00–14:00'),
          });
        }
        if (afternoonCount === 0) {
          understaffedItems.push({
            dateIso: day.dateIso,
            slotLabel: tr('Chiều · 14:00–20:00', 'Afternoon · 14:00–20:00'),
          });
        }
      } else {
        byDate[day.dateIso] = 'covered';
      }
    }

    return { byDate, understaffedItems };
  }, [resolvedEmployees, roster, tr, weekDays]);

  const notify = useCallback(
    (msg: string, tone: 'success' | 'error' | 'info' = 'info') => {
      if (onNotify) onNotify(msg, tone);
    },
    [onNotify],
  );

  useEffect(() => {
    let cancelled = false;
    if (isDemoMode) {
      setRoster(createDemoRosterData(weekStart));
      setRequests((prev) => (prev.length > 0 ? prev : createDemoLeaveRequests(weekStart)));
      setDirty(false);
      return;
    }

    setLoading(true);
    void Promise.all([
      loadWeeklyShiftRoster(weekStart).catch(() => null),
      listLeaveRequests(120).catch(() => []),
    ])
      .then(([loadedRoster, loadedRequests]) => {
        if (cancelled) return;
        if (loadedRoster) {
          setRoster(loadedRoster);
        } else {
          setRoster({
            weekStart,
            assignments: {},
            updatedAt: new Date().toISOString(),
          });
        }
        setRequests(loadedRequests);
        setDirty(false);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isDemoMode, weekStart]);

  const handleSelectWeekStart = useCallback(
    (nextMondayIso: string) => {
      const normalized = getMondayOfWeekIso(nextMondayIso);
      setWeekStart(normalized);
      const nextDays = buildWeekDaysMonToSun(normalized);
      if (nextDays.some((d) => d.dateIso === vnTodayIso)) {
        setSelectedDateIso(vnTodayIso);
      } else {
        setSelectedDateIso(nextDays[0].dateIso);
      }
    },
    [vnTodayIso],
  );

  const handleJumpToday = useCallback(() => {
    const today = getVnTodayIso();
    setWeekStart(getMondayOfWeekIso(today));
    setSelectedDateIso(today);
  }, []);

  const handleQuickRequestForSlot = useCallback((dateIso: string, shift: RosterShiftCode) => {
    setLeaveDate(dateIso);
    setLeaveShift(shift);
    setFormError('');
    if (typeof document !== 'undefined') {
      const el = document.getElementById('roster-leave-swap-form');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleAssignShift = (employeeId: string, date: string, code: RosterShiftCode | '') => {
    if (!canManage) return;
    setRoster((prev) => {
      const nextEmpRow = { ...(prev.assignments[employeeId] ?? {}) };
      if (code === '') {
        delete nextEmpRow[date];
      } else {
        nextEmpRow[date] = code;
      }
      return {
        ...prev,
        assignments: {
          ...prev.assignments,
          [employeeId]: nextEmpRow,
        },
      };
    });
    setDirty(true);
  };

  const handleSaveRoster = async () => {
    if (!canManage) return;
    if (isDemoMode) {
      setDirty(false);
      notifyDemoSimulated(
        tr(
          `Mô phỏng lưu lịch phân ca tuần ${weekRangeLabel} (không ghi Firestore).`,
          `Simulated saving weekly roster for ${weekRangeLabel} (no Firestore write).`,
        ),
      );
      notify(tr('Demo Mode: đã lưu lịch phân ca cục bộ.', 'Demo Mode: saved weekly roster locally.'), 'success');
      return;
    }
    setSaving(true);
    try {
      const actorName = activeEmployee?.name || activeEmployee?.email || 'Manager';
      await saveWeeklyShiftRoster(roster, actorName);
      setDirty(false);
      notify(tr('Đã lưu lịch phân ca tuần lên Firestore.', 'Saved weekly shift roster to Firestore.'), 'success');
    } catch {
      notify(tr('Không thể lưu lịch phân ca. Kiểm tra quyền quản lý.', 'Unable to save shift roster. Check manager permissions.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEmployee) {
      setFormError(
        tr(
          'Chưa có hồ sơ nhân sự hợp lệ để gửi đơn.',
          'No valid employee profile found to submit a request.',
        ),
      );
      return;
    }
    const validationErr = validateLeaveRequestInput(
      { type: leaveType, date: leaveDate, shift: leaveShift, reason },
      language,
    );
    if (validationErr) {
      setFormError(validationErr);
      return;
    }
    setFormError('');

    const swapTarget =
      leaveType === 'swap' ? resolvedEmployees.find((emp) => emp.id === swapWithId) : undefined;
    const newId = `lv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    if (isDemoMode) {
      const nowIso = new Date().toISOString();
      const localReq: RosterLeaveRequest = {
        id: newId,
        employeeId: activeEmployee.id,
        employeeName: activeEmployee.name,
        employeeEmail: activeEmployee.email,
        type: leaveType,
        date: leaveDate,
        shift: leaveShift,
        ...(swapTarget
          ? { swapWithEmployeeId: swapTarget.id, swapWithEmployeeName: swapTarget.name }
          : {}),
        reason: reason.trim(),
        status: 'pending',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setRequests((prev) => [localReq, ...prev]);
      setReason('');
      notifyDemoSimulated(
        tr(
          `Mô phỏng gửi đơn ${getLeaveTypeLabel(leaveType, 'vi')} ngày ${formatDateDdMmYyyy(leaveDate)}.`,
          `Simulated submitting ${getLeaveTypeLabel(leaveType, 'en')} request for ${formatDateDdMmYyyy(leaveDate)}.`,
        ),
      );
      notify(tr('Demo Mode: đã tạo yêu cầu cục bộ.', 'Demo Mode: created local request.'), 'success');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createLeaveRequestDoc({
        id: newId,
        employeeId: activeEmployee.id,
        employeeName: activeEmployee.name,
        employeeEmail: activeEmployee.email,
        type: leaveType,
        date: leaveDate,
        shift: leaveShift,
        ...(swapTarget
          ? { swapWithEmployeeId: swapTarget.id, swapWithEmployeeName: swapTarget.name }
          : {}),
        reason: reason.trim(),
      });
      setRequests((prev) => [created, ...prev]);
      setReason('');
      notify(tr('Đã gửi yêu cầu thành công.', 'Request submitted successfully.'), 'success');
    } catch {
      setFormError(
        tr('Không thể gửi yêu cầu lên Firestore.', 'Unable to submit request to Firestore.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecide = async (reqId: string, status: 'approved' | 'rejected') => {
    if (!canManage) return;
    const reviewerName = activeEmployee?.name || activeEmployee?.email || 'Manager';
    if (isDemoMode) {
      const nowIso = new Date().toISOString();
      setRequests((prev) =>
        prev.map((item) =>
          item.id === reqId
            ? { ...item, status, reviewedBy: reviewerName, reviewedAt: nowIso, updatedAt: nowIso }
            : item,
        ),
      );
      notifyDemoSimulated(
        tr(
          `Mô phỏng ${status === 'approved' ? 'duyệt' : 'từ chối'} đơn phép/đổi ca.`,
          `Simulated ${status === 'approved' ? 'approving' : 'rejecting'} leave/swap request.`,
        ),
      );
      notify(
        status === 'approved'
          ? tr('Demo Mode: đã duyệt đơn.', 'Demo Mode: request approved.')
          : tr('Demo Mode: đã từ chối đơn.', 'Demo Mode: request rejected.'),
        'success',
      );
      return;
    }

    try {
      await decideLeaveRequestDoc(reqId, status, reviewerName);
      const nowIso = new Date().toISOString();
      setRequests((prev) =>
        prev.map((item) =>
          item.id === reqId
            ? { ...item, status, reviewedBy: reviewerName, reviewedAt: nowIso, updatedAt: nowIso }
            : item,
        ),
      );
      notify(
        status === 'approved'
          ? tr('Đã duyệt yêu cầu.', 'Request approved.')
          : tr('Đã từ chối yêu cầu.', 'Request rejected.'),
        'success',
      );
    } catch {
      notify(tr('Không thể cập nhật trạng thái đơn.', 'Unable to update request status.'), 'error');
    }
  };

  const activeDayHeading = useMemo(
    () => formatSelectedDayHeading(selectedDateIso, language),
    [selectedDateIso, language],
  );

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-xs dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100 sm:p-5">
        {/* Header & Meta */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarDays className="h-4.5 w-4.5 shrink-0 text-zinc-900 dark:text-zinc-100" />
              <h3 className="text-base font-black tracking-tight text-zinc-900 dark:text-zinc-100">
                {tr('Lịch ca trực tuần', 'Weekly Shift Schedule')}
              </h3>
              {canManage ? (
                <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-800 dark:border-blue-500/40 dark:bg-blue-950/60 dark:text-blue-200">
                  {tr('Quản lý', 'Manager')}
                </span>
              ) : (
                <span className="rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {tr('Chỉ xem', 'View only')}
                </span>
              )}
            </div>
            <p className="mt-1 flex items-start gap-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums">
                {tr(
                  `OT chuẩn ${formattedOtRate} (chỉ tính giờ đã duyệt) · Phép duyệt hiển thị kèm bảng công.`,
                  `Standard OT ${formattedOtRate} (approved-only) · Approved leave shown alongside attendance.`,
                )}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-9 items-center rounded-xl border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-[#09090B]">
              <button
                type="button"
                onClick={() => handleSelectWeekStart(shiftWeekStart(weekStart, -1))}
                aria-label={tr('Tuần trước', 'Previous week')}
                className="flex h-full w-9 items-center justify-center rounded-l-xl text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="whitespace-nowrap px-2 text-xs font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                {weekRangeLabel}
              </span>
              <button
                type="button"
                onClick={() => handleSelectWeekStart(shiftWeekStart(weekStart, 1))}
                aria-label={tr('Tuần sau', 'Next week')}
                className="flex h-full w-9 items-center justify-center rounded-r-xl text-zinc-700 transition hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleJumpToday}
              disabled={isCurrentWeek && selectedDateIso === vnTodayIso}
              className="inline-flex h-9 items-center rounded-xl border border-zinc-300 bg-white px-3 text-xs font-bold text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-default disabled:opacity-50 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {tr('Hôm nay', 'Today')}
            </button>

            {canManage ? (
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={() => void handleSaveRoster()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-bold text-white transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? tr('Đang lưu...', 'Saving...') : tr('Lưu lịch tuần', 'Save Roster')}
              </button>
            ) : null}
          </div>
        </div>

        {/* Collapsible Understaffed Alert + View Switcher */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {dayCoverageSummary.understaffedItems.length > 0 ? (
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => setAlertExpanded((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-950"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span className="tabular-nums">
                  {tr(
                    `${dayCoverageSummary.understaffedItems.length} ca thiếu người trong tuần`,
                    `${dayCoverageSummary.understaffedItems.length} understaffed slots this week`,
                  )}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${alertExpanded ? 'rotate-180' : ''}`}
                />
              </button>
              {alertExpanded ? (
                <div className="mt-2 flex flex-wrap gap-1.5 rounded-xl border border-rose-200/80 bg-rose-50/60 p-2.5 text-[11px] dark:border-rose-500/30 dark:bg-rose-950/30">
                  {dayCoverageSummary.understaffedItems.map((item) => (
                    <button
                      key={`${item.dateIso}-${item.slotLabel}`}
                      type="button"
                      onClick={() => {
                        setSelectedDateIso(item.dateIso);
                        setViewMode('day');
                      }}
                      className="rounded-lg border border-rose-200 bg-white px-2 py-1 font-semibold text-rose-800 transition hover:bg-rose-100 dark:border-rose-500/30 dark:bg-[#09090B] dark:text-rose-200 dark:hover:bg-rose-950/70"
                    >
                      {formatDateDdMmYyyy(item.dateIso)} · {item.slotLabel}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              {resolvedEmployees.length === 0
                ? tr('Chưa có nhân sự trên lịch tuần này.', 'No staff scheduled for this week.')
                : tr('Tất cả ca đang hoạt động đều ổn định.', 'All active shifts are covered.')}
            </div>
          )}

          <div className="inline-flex shrink-0 self-start rounded-xl border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-[#09090B] sm:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`rounded-[10px] px-3 py-1.5 text-xs font-bold transition ${
                viewMode === 'day'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {tr('Theo ngày', 'By Day')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`rounded-[10px] px-3 py-1.5 text-xs font-bold transition ${
                viewMode === 'matrix'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {tr('Bảng tuần', 'Week Matrix')}
            </button>
          </div>
        </div>

        {/* By-Day View */}
        {viewMode === 'day' ? (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {weekDays.map((day) => {
                const isSelected = day.dateIso === selectedDateIso;
                const isToday = day.dateIso === vnTodayIso;
                const status = dayCoverageSummary.byDate[day.dateIso] ?? 'empty';
                const dotClass =
                  status === 'covered'
                    ? 'bg-emerald-500'
                    : status === 'understaffed'
                      ? 'bg-rose-500'
                      : 'bg-zinc-300 dark:bg-zinc-600';
                return (
                  <button
                    key={day.dateIso}
                    type="button"
                    onClick={() => setSelectedDateIso(day.dateIso)}
                    className={`flex min-h-[52px] flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition ${
                      isSelected
                        ? 'border-zinc-900 bg-zinc-900 text-white shadow-xs dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                        : isToday
                          ? 'border-blue-500 bg-blue-50/70 text-blue-900 hover:bg-blue-100/80 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-100'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wide opacity-80">
                      {language === 'vi' ? day.labelVi : day.labelEn}
                    </span>
                    <span className="mt-0.5 text-sm font-black tabular-nums leading-none">
                      {day.dayNumber}
                    </span>
                    <span
                      className={`mt-1 h-1.5 w-1.5 rounded-full ${isSelected ? (status === 'covered' ? 'bg-emerald-400' : status === 'understaffed' ? 'bg-rose-400' : 'bg-zinc-400') : dotClass}`}
                    />
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between pt-1">
              <h4 className="text-sm font-black tracking-tight text-zinc-900 dark:text-zinc-100">
                {activeDayHeading}
                {selectedDateIso === vnTodayIso ? (
                  <span className="ml-2 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold uppercase text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/60 dark:text-blue-200">
                    {tr('Hôm nay', 'Today')}
                  </span>
                ) : null}
              </h4>
            </div>

            <div className="space-y-2.5">
              {DAY_CARD_META.map((meta) => {
                const assigned = getEmployeesForDaySlot(
                  resolvedEmployees,
                  roster,
                  selectedDateIso,
                  meta.slot,
                );
                const statusLabel =
                  assigned.length > 0
                    ? tr('Đủ người', 'Covered')
                    : meta.slot === 'evening'
                      ? tr('Đang trống', 'Open')
                      : tr('Đang trống', 'Open');
                const statusClass =
                  assigned.length > 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/60 dark:text-emerald-200'
                    : 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';

                return (
                  <article
                    key={meta.slot}
                    className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-[#09090B]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-bold ${meta.badgeClass}`}
                        >
                          {language === 'vi' ? meta.titleVi : meta.titleEn} · {meta.timeRange}
                        </span>
                      </div>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${statusClass}`}
                      >
                        {statusLabel}
                      </span>
                    </div>

                    <div className="mt-2.5">
                      {assigned.length === 0 ? (
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {tr('Chưa có nhân sự được phân ca này.', 'No staff assigned to this shift yet.')}
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {assigned.map((emp) => {
                            const isSelf =
                              Boolean(activeEmployee) &&
                              (emp.id === activeEmployee?.id ||
                                emp.email.toLowerCase() === (activeEmployee?.email || '').toLowerCase());
                            const shiftCode = resolveRosterCellShift(roster, emp.id, selectedDateIso);
                            return (
                              <span
                                key={emp.id}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                                  isSelf
                                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                                    : 'border-zinc-200 bg-white text-zinc-800 dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100'
                                }`}
                              >
                                <span>{emp.name}</span>
                                {shiftCode === 'full' ? (
                                  <span className="text-[10px] font-semibold opacity-75">
                                    ({tr('Cả ngày', 'Full')})
                                  </span>
                                ) : null}
                                {isSelf ? (
                                  <span className="rounded bg-[#D9FF00] px-1 py-0.5 text-[9px] font-black uppercase leading-none text-zinc-950">
                                    {tr('Bạn', 'You')}
                                  </span>
                                ) : null}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {!canManage && meta.requestShift ? (
                      <div className="mt-3 border-t border-zinc-200/80 pt-2.5 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => handleQuickRequestForSlot(selectedDateIso, meta.requestShift!)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-700 transition hover:text-zinc-950 dark:text-zinc-300 dark:hover:text-white"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          {tr('Xin đổi / Nghỉ ca này', 'Request swap / leave for this shift')}
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </div>
        ) : (
          /* Week Matrix View */
          <div className="relative mt-4">
            <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
              <table className="w-full min-w-[740px] divide-y divide-zinc-200 text-left text-xs dark:divide-zinc-800">
                <thead className="bg-zinc-50 text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:bg-[#09090B] dark:text-zinc-400">
                  <tr>
                    <th className="sticky left-0 z-10 bg-zinc-50 px-3 py-2.5 dark:bg-[#09090B]">
                      {tr('Nhân sự', 'Employee')}
                    </th>
                    {weekDays.map((day) => {
                      const isToday = day.dateIso === vnTodayIso;
                      return (
                        <th
                          key={day.dateIso}
                          className={`px-2 py-2.5 text-center ${
                            isToday ? 'bg-blue-50/70 text-blue-900 dark:bg-blue-950/35 dark:text-blue-200' : ''
                          }`}
                        >
                          <div>{language === 'vi' ? day.labelVi : day.labelEn}</div>
                          <div className="mt-0.5 text-[11px] font-black tabular-nums opacity-85">
                            {day.dayNumber}
                          </div>
                        </th>
                      );
                    })}
                    <th className="px-3 py-2.5 text-center">{tr('Phép duyệt', 'Leave')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white dark:divide-zinc-800 dark:bg-[#111113]">
                  {resolvedEmployees.length === 0 ? (
                    <tr>
                      <td
                        colSpan={weekDays.length + 2}
                        className="px-4 py-8 text-center text-xs font-medium text-zinc-500 dark:text-zinc-400"
                      >
                        {tr(
                          'Chưa có nhân sự / lịch phân ca tuần này',
                          'No staff or shift roster scheduled for this week',
                        )}
                      </td>
                    </tr>
                  ) : (
                    resolvedEmployees.map((emp) => {
                      const isSelf =
                        Boolean(activeEmployee) &&
                        (emp.id === activeEmployee?.id ||
                          emp.email.toLowerCase() === (activeEmployee?.email || '').toLowerCase());
                      const approvedLeaveCount = countApprovedLeaveDays(requests, emp.id, monthPrefix);
                      const unassignedLabel = getUnassignedShiftLabel(language);
                      const stickyBg = isSelf
                        ? 'bg-amber-50 dark:bg-zinc-800'
                        : 'bg-white dark:bg-[#111113]';
                      return (
                        <tr
                          key={emp.id}
                          className={
                            isSelf
                              ? 'bg-amber-50/60 dark:bg-zinc-800/70'
                              : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                          }
                        >
                          <td className={`sticky left-0 z-10 px-3 py-2.5 ${stickyBg}`}>
                            <div className="flex items-center gap-1.5 font-bold text-zinc-900 dark:text-zinc-100">
                              <span className="whitespace-nowrap">{emp.name}</span>
                              {isSelf ? (
                                <span className="rounded bg-[#141413] px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#D9FF00] dark:bg-zinc-100 dark:text-zinc-950">
                                  {tr('Bạn', 'You')}
                                </span>
                              ) : null}
                            </div>
                            <div className="whitespace-nowrap text-[11px] text-zinc-600 dark:text-zinc-400">
                              {localizeRosterRoleTitle(emp.roleTitle, language)}
                            </div>
                          </td>
                          {weekDays.map((day) => {
                            const shiftCode = resolveRosterCellShift(roster, emp.id, day.dateIso);
                            return (
                              <td key={day.dateIso} className="px-1.5 py-2 text-center">
                                {canManage ? (
                                  <select
                                    aria-label={`${emp.name} ${formatDateDdMmYyyy(day.dateIso)}`}
                                    value={shiftCode ?? ''}
                                    onChange={(e) =>
                                      handleAssignShift(
                                        emp.id,
                                        day.dateIso,
                                        (e.target.value || '') as RosterShiftCode | '',
                                      )
                                    }
                                    className={`h-8 w-full rounded-lg border px-1.5 text-[11px] font-bold outline-none focus:ring-2 focus:ring-blue-500/25 ${
                                      shiftCode
                                        ? SHIFT_CHIP_CLASSES[shiftCode]
                                        : 'border-dashed border-zinc-300 bg-zinc-50 text-zinc-500 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-400'
                                    }`}
                                  >
                                    <option value="">{unassignedLabel}</option>
                                    {ROSTER_SHIFT_OPTIONS.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {getRosterShiftLabel(opt, language)}
                                      </option>
                                    ))}
                                  </select>
                                ) : shiftCode ? (
                                  <div
                                    className={`inline-flex w-full flex-col items-center rounded-lg border px-1.5 py-1 text-[11px] font-bold ${SHIFT_CHIP_CLASSES[shiftCode]}`}
                                  >
                                    <span className="whitespace-nowrap">
                                      {getRosterShiftLabel(shiftCode, language)}
                                    </span>
                                    <span className="whitespace-nowrap text-[9px] font-medium opacity-80">
                                      {getRosterShiftTimeRange(shiftCode)}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="inline-flex w-full flex-col items-center rounded-lg border border-dashed border-zinc-200 bg-zinc-50 px-1.5 py-1.5 text-[10px] font-medium text-zinc-500 dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-400">
                                    <span className="whitespace-nowrap">—</span>
                                  </div>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-3 py-2.5 text-center font-black tabular-nums text-zinc-900 dark:text-zinc-100">
                            {approvedLeaveCount} {tr('ngày', 'd')}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-6 rounded-r-xl bg-gradient-to-l from-white/95 to-transparent dark:from-[#111113]/95 md:hidden"
            />
          </div>
        )}

        {loading ? (
          <p className="mt-2.5 text-xs text-zinc-500 dark:text-zinc-400">
            {tr('Đang tải lịch ca từ Firestore...', 'Loading roster from Firestore...')}
          </p>
        ) : null}
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <form
          id="roster-leave-swap-form"
          onSubmit={(e) => void handleSubmitRequest(e)}
          className="min-w-0 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-xs dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100 sm:p-5 lg:col-span-2"
        >
          <div>
            <h4 className="text-sm font-black text-zinc-900 dark:text-zinc-100">
              {tr('Gửi đơn Nghỉ phép / Đổi ca', 'Leave / Shift-Swap Request')}
            </h4>
            <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
              {activeEmployee
                ? tr(`Người gửi: ${activeEmployee.name}`, `Submitting as: ${activeEmployee.name}`)
                : tr('Chưa có hồ sơ nhân sự để gửi đơn', 'No employee profile available to submit a request')}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(['leave', 'swap'] as const).map((typeOpt) => (
              <button
                key={typeOpt}
                type="button"
                onClick={() => setLeaveType(typeOpt)}
                className={`h-10 rounded-xl border text-xs font-bold transition ${
                  leaveType === typeOpt
                    ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-200 dark:hover:border-zinc-500'
                }`}
              >
                {getLeaveTypeLabel(typeOpt, language)}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="roster-leave-date"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
              >
                {tr('Ngày', 'Date')}
              </label>
              <input
                id="roster-leave-date"
                type="date"
                value={leaveDate}
                onChange={(e) => setLeaveDate(e.target.value)}
                className={`ot-ios-input ${INPUT_CLASS}`}
              />
            </div>
            <div className="min-w-0">
              <label
                htmlFor="roster-leave-shift"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
              >
                {tr('Ca', 'Shift')}
              </label>
              <select
                id="roster-leave-shift"
                value={leaveShift}
                onChange={(e) => setLeaveShift(e.target.value as RosterShiftCode)}
                className={INPUT_CLASS}
              >
                {ROSTER_SHIFT_OPTIONS.filter((opt) => opt !== 'off').map((opt) => (
                  <option key={opt} value={opt}>
                    {getRosterShiftLabel(opt, language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {leaveType === 'swap' ? (
            <div className="min-w-0">
              <label
                htmlFor="roster-swap-colleague"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
              >
                {tr('Đổi ca với', 'Swap with colleague')}
              </label>
              <select
                id="roster-swap-colleague"
                value={swapWithId}
                onChange={(e) => setSwapWithId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">
                  {tr('-- Chọn đồng nghiệp (tuỳ chọn) --', '-- Select colleague (optional) --')}
                </option>
                {resolvedEmployees
                  .filter((emp) => emp.id !== activeEmployee?.id)
                  .map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({localizeRosterRoleTitle(emp.roleTitle, language)})
                    </option>
                  ))}
              </select>
            </div>
          ) : null}

          <div className="min-w-0">
            <label
              htmlFor="roster-leave-reason"
              className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400"
            >
              {tr('Lý do', 'Reason')}
            </label>
            <textarea
              id="roster-leave-reason"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={tr(
                'Nêu ngắn gọn lý do xin nghỉ hoặc đổi ca...',
                'Briefly describe your leave or shift-swap reason...',
              )}
              className="box-border w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white p-3 text-[16px] text-zinc-900 outline-none transition focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-100 dark:focus:border-zinc-300"
            />
          </div>

          {formError ? (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{formError}</p>
          ) : null}

          <button
            type="submit"
            disabled={submitting || !activeEmployee}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#141413] text-xs font-bold text-white transition hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? tr('Đang gửi...', 'Submitting...') : tr('Gửi yêu cầu', 'Submit Request')}
          </button>
        </form>

        <section
          data-testid="leave-approvals-section"
          className="min-w-0 space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-xs dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100 sm:p-5 lg:col-span-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-black text-zinc-900 dark:text-zinc-100">
              {tr('Danh sách đơn nghỉ phép & đổi ca', 'Leave & Shift-Swap Requests')}
            </h4>
            <span
              className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                pendingCount > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
              }`}
            >
              {pendingCount} {tr('chờ duyệt', 'pending')}
            </span>
          </div>

          <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
            {requests.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
                {tr(
                  'Chưa có yêu cầu nghỉ phép hay đổi ca nào.',
                  'No leave or shift-swap requests yet.',
                )}
              </p>
            ) : (
              requests.map((req) => (
                <div
                  key={req.id}
                  data-testid="leave-approval-card"
                  className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-zinc-900 dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-100 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-black text-zinc-900 dark:text-zinc-100">
                        {req.employeeName}
                      </span>
                      <span className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {getLeaveTypeLabel(req.type, language)}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${LEAVE_STATUS_CLASSES[req.status]}`}
                      >
                        {getLeaveStatusLabel(req.status, language)}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">
                      {formatDateDdMmYyyy(req.date)} · {getRosterShiftLabel(req.shift, language)}
                      {req.swapWithEmployeeName
                        ? ` · ${tr('Đổi với', 'Swap with')} ${req.swapWithEmployeeName}`
                        : ''}
                    </p>
                    <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                      {localizeLeaveReason(req.reason, language)}
                    </p>
                  </div>

                  {canManage && req.status === 'pending' ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDecide(req.id, 'approved')}
                        aria-label={tr(
                          `Duyệt đơn của ${req.employeeName}`,
                          `Approve ${req.employeeName}'s request`,
                        )}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {tr('Duyệt', 'Approve')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDecide(req.id, 'rejected')}
                        aria-label={tr(
                          `Từ chối đơn của ${req.employeeName}`,
                          `Reject ${req.employeeName}'s request`,
                        )}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200 dark:hover:bg-rose-900/70"
                      >
                        <X className="h-3.5 w-3.5" />
                        {tr('Từ chối', 'Reject')}
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
