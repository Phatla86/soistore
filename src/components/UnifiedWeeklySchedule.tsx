import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatHourlyRate } from '../utils/currency';
import {
  DEFAULT_OT_HOURLY_RATE,
  getShiftShortLabel,
  getStaffPositionLabel,
  type EmployeeCompProfile,
  type LeaveSwapRequest,
  type ShiftAssignment,
  type ShiftCoverageIssue,
  type ShiftSlot,
} from '../utils/hrWorkforce';
import {
  buildWeekDaysMonToSun,
  formatDateDdMmYyyy,
  formatSelectedDayHeading,
  formatWeekRangeDdMmYyyy,
  shiftWeekStart,
} from '../utils/shiftRoster';

export type ScheduleViewMode = 'day' | 'matrix';

interface ShiftSlotVisualConfig {
  slot: ShiftSlot;
  labelVi: string;
  labelEn: string;
  shortVi: string;
  shortEn: string;
  timeRange: string;
  badgeClass: string;
  pillClass: string;
}

const SHIFT_SLOT_CONFIGS: readonly ShiftSlotVisualConfig[] = [
  {
    slot: 'morning',
    labelVi: 'Sáng',
    labelEn: 'Morning',
    shortVi: 'Sáng',
    shortEn: 'AM',
    timeRange: '08:00–14:00',
    badgeClass:
      'border border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-200',
    pillClass:
      'border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/50 dark:text-amber-200',
  },
  {
    slot: 'afternoon',
    labelVi: 'Chiều',
    labelEn: 'Afternoon',
    shortVi: 'Chiều',
    shortEn: 'PM',
    timeRange: '14:00–20:00',
    badgeClass:
      'border border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/35 dark:bg-blue-950/60 dark:text-blue-200',
    pillClass:
      'border border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-500/35 dark:bg-blue-950/50 dark:text-blue-200',
  },
  {
    slot: 'evening',
    labelVi: 'Tối',
    labelEn: 'Evening',
    shortVi: 'Tối',
    shortEn: 'Eve',
    timeRange: '20:00–23:00',
    badgeClass:
      'border border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-950/60 dark:text-indigo-200',
    pillClass:
      'border border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/35 dark:bg-indigo-950/50 dark:text-indigo-200',
  },
];

function getInitialViewMode(): ScheduleViewMode {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'matrix';
  }
  return window.matchMedia('(min-width: 768px)').matches ? 'matrix' : 'day';
}

function formatCoverageIssueLine(issue: ShiftCoverageIssue, language: 'vi' | 'en'): string {
  const parts: string[] = [];
  if (issue.missingCashier) parts.push(language === 'en' ? 'Cashier' : 'Thu ngân');
  if (issue.missingPacker) parts.push(language === 'en' ? 'Packer' : 'Đóng gói');
  const dateDisplay = formatDateDdMmYyyy(issue.date);
  const shiftLabel = getShiftShortLabel(issue.shift, language);
  return language === 'en'
    ? `${dateDisplay} · ${shiftLabel}: Missing ${parts.join(' & ')}`
    : `${dateDisplay} · ${shiftLabel}: Thiếu ${parts.join(' & ')}`;
}

export interface UnifiedWeeklyScheduleProps {
  employees: EmployeeCompProfile[];
  shifts: ShiftAssignment[];
  shiftCoverageIssues: ShiftCoverageIssue[];
  vnTodayIso: string;
  selectedWeekStartIso: string;
  selectedDateIso: string;
  onSelectWeekStart: (weekStartIso: string) => void;
  onSelectDate: (dateIso: string) => void;
  onJumpToday: () => void;
  canManage: boolean;
  currentUserEmail: string;
  currentUserId?: string;
  otHourlyRate?: number;
  shiftAssignDate: string;
  shiftAssignSlot: ShiftSlot;
  shiftAssignEmpId: string;
  shiftAssignPos: 'cashier' | 'packer' | 'support' | 'manager';
  onShiftAssignDateChange: (val: string) => void;
  onShiftAssignSlotChange: (val: ShiftSlot) => void;
  onShiftAssignEmpIdChange: (val: string) => void;
  onShiftAssignPosChange: (val: 'cashier' | 'packer' | 'support' | 'manager') => void;
  onAddShift: (e: React.FormEvent) => void;
  onDeleteShift: (shiftId: string) => void;
  onSyncCalendar?: () => void;
  onQuickRequestForSlot?: (dateIso: string, slot: ShiftSlot) => void;
}

export function UnifiedWeeklySchedule({
  employees,
  shifts,
  shiftCoverageIssues,
  vnTodayIso,
  selectedWeekStartIso,
  selectedDateIso,
  onSelectWeekStart,
  onSelectDate,
  onJumpToday,
  canManage,
  currentUserEmail,
  currentUserId,
  otHourlyRate = DEFAULT_OT_HOURLY_RATE,
  shiftAssignDate,
  shiftAssignSlot,
  shiftAssignEmpId,
  shiftAssignPos,
  onShiftAssignDateChange,
  onShiftAssignSlotChange,
  onShiftAssignEmpIdChange,
  onShiftAssignPosChange,
  onAddShift,
  onDeleteShift,
  onSyncCalendar,
  onQuickRequestForSlot,
}: UnifiedWeeklyScheduleProps) {
  const { currency, exchangeRate } = useCurrency();
  const { language, tr } = useI18n();
  const [viewMode, setViewMode] = useState<ScheduleViewMode>(getInitialViewMode);
  const [alertExpanded, setAlertExpanded] = useState(false);

  const formattedOtRate = formatHourlyRate(otHourlyRate, currency, language, exchangeRate);
  const weekDays = useMemo(() => buildWeekDaysMonToSun(selectedWeekStartIso), [selectedWeekStartIso]);
  const weekRangeLabel = useMemo(
    () => formatWeekRangeDdMmYyyy(selectedWeekStartIso),
    [selectedWeekStartIso],
  );
  const activeDayHeading = useMemo(
    () => formatSelectedDayHeading(selectedDateIso, language),
    [selectedDateIso, language],
  );
  const normUserEmail = currentUserEmail.trim().toLowerCase();

  const weekShiftCount = useMemo(() => {
    const daySet = new Set(weekDays.map((d) => d.dateIso));
    return shifts.filter((s) => daySet.has(s.date)).length;
  }, [shifts, weekDays]);

  const isCurrentUser = (emp: { id: string; email: string }) => {
    if (normUserEmail && emp.email.trim().toLowerCase() === normUserEmail) return true;
    if (currentUserId && emp.id === currentUserId) return true;
    return false;
  };

  return (
    <section
      data-testid="unified-weekly-schedule"
      className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-xs dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100 sm:p-5"
    >
      {/* Header & Meta */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-zinc-900 dark:text-zinc-100" aria-hidden="true" />
            <h3 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {tr('Lịch ca trực tuần', 'Weekly Shift Schedule')}
            </h3>
            {canManage ? (
              <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-blue-800 dark:border-blue-500/35 dark:bg-blue-950/60 dark:text-blue-200">
                {tr('Quản lý', 'Admin')}
              </span>
            ) : (
              <span className="rounded-md border border-zinc-200 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {tr('Chỉ xem', 'View only')}
              </span>
            )}
          </div>
          <p className="flex items-start gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {tr(
                `OT chuẩn ${formattedOtRate} (chỉ tính giờ đã duyệt) · Phép duyệt hiển thị kèm bảng công.`,
                `Standard OT ${formattedOtRate} (approved-only) · Approved leave shown alongside attendance.`,
              )}
            </span>
          </p>
        </div>

        {/* Week Navigation */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex h-9 items-center rounded-xl border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-[#09090B]">
            <button
              type="button"
              onClick={() => onSelectWeekStart(shiftWeekStart(selectedWeekStartIso, -1))}
              aria-label={tr('Tuần trước', 'Previous week')}
              className="flex h-full w-9 items-center justify-center rounded-l-xl text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="px-2.5 text-xs font-bold whitespace-nowrap text-zinc-900 tabular-nums dark:text-zinc-100">
              {weekRangeLabel}
            </span>
            <button
              type="button"
              onClick={() => onSelectWeekStart(shiftWeekStart(selectedWeekStartIso, 1))}
              aria-label={tr('Tuần sau', 'Next week')}
              className="flex h-full w-9 items-center justify-center rounded-r-xl text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={onJumpToday}
            className="inline-flex h-9 items-center rounded-xl border border-zinc-300 bg-white px-3 text-xs font-semibold whitespace-nowrap text-zinc-800 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {tr('Hôm nay', 'Today')}
          </button>

          {canManage && onSyncCalendar ? (
            <button
              type="button"
              onClick={onSyncCalendar}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold whitespace-nowrap text-blue-800 transition-colors hover:bg-blue-600 hover:text-white dark:border-blue-500/35 dark:bg-blue-950/60 dark:text-blue-200 dark:hover:bg-blue-600 dark:hover:text-white"
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{tr('Đồng bộ Calendar', 'Sync Calendar')}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Collapsible Understaffed Alert */}
      {shiftCoverageIssues.length > 0 ? (
        <div
          data-testid="shift-missing-accordion"
          className="overflow-hidden rounded-xl border border-rose-200 bg-rose-50/80 text-xs text-rose-950 dark:border-rose-500/30 dark:bg-rose-950/35 dark:text-rose-200"
        >
          <button
            type="button"
            aria-expanded={alertExpanded}
            onClick={() => setAlertExpanded((prev) => !prev)}
            className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3.5 py-2 text-left font-semibold text-rose-700 transition-colors hover:bg-rose-100/70 dark:text-rose-300 dark:hover:bg-rose-950/60"
          >
            <span className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate tabular-nums">
                {tr(
                  `Có ${shiftCoverageIssues.length} ca thiếu người · ${alertExpanded ? 'Thu gọn' : 'Xem chi tiết'}`,
                  `${shiftCoverageIssues.length} shifts understaffed · ${alertExpanded ? 'Collapse' : 'View details'}`,
                )}
              </span>
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 transition-transform ${alertExpanded ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
          {alertExpanded ? (
            <div className="grid grid-cols-1 gap-1.5 border-t border-rose-200 px-3.5 py-3 sm:grid-cols-2 lg:grid-cols-3 dark:border-rose-500/25">
              {shiftCoverageIssues.map((issue) => (
                <div
                  key={`${issue.date}-${issue.shift}`}
                  className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 font-medium text-rose-900 tabular-nums dark:border-rose-500/30 dark:bg-[#09090B] dark:text-rose-200"
                >
                  {formatCoverageIssueLine(issue, language)}
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : weekShiftCount > 0 ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {tr(
              'Toàn bộ ca Sáng và Chiều trong tuần đã đủ Thu ngân & Đóng gói.',
              'All Morning and Afternoon shifts this week have Cashier and Packer coverage.',
            )}
          </span>
        </div>
      ) : null}

      {/* Admin Quick Shift Assignment Form */}
      {canManage ? (
        <form
          onSubmit={onAddShift}
          className="grid grid-cols-1 gap-3 rounded-xl border border-zinc-200 bg-zinc-50/80 p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-5 dark:border-zinc-800 dark:bg-[#09090B]"
        >
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('Ngày trực', 'Date')}
            </label>
            <input
              type="date"
              value={shiftAssignDate}
              onChange={(e) => onShiftAssignDateChange(e.target.value)}
              className="ot-ios-input box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 sm:h-10 sm:text-xs dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100 dark:focus:border-zinc-400"
            />
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('Ca trực', 'Shift')}
            </label>
            <select
              value={shiftAssignSlot}
              onChange={(e) => onShiftAssignSlotChange(e.target.value as ShiftSlot)}
              className="box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 sm:h-10 sm:text-xs dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100 dark:focus:border-zinc-400"
            >
              <option value="morning">{tr('Sáng · 08:00–14:00', 'Morning · 08:00–14:00')}</option>
              <option value="afternoon">{tr('Chiều · 14:00–20:00', 'Afternoon · 14:00–20:00')}</option>
              <option value="evening">{tr('Tối · 20:00–23:00', 'Evening · 20:00–23:00')}</option>
            </select>
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('Nhân sự', 'Employee')}
            </label>
            <select
              value={shiftAssignEmpId}
              onChange={(e) => onShiftAssignEmpIdChange(e.target.value)}
              className="box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 sm:h-10 sm:text-xs dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100 dark:focus:border-zinc-400"
            >
              {employees.length === 0 ? (
                <option value="">{tr('Chưa có nhân sự', 'No employees yet')}</option>
              ) : (
                employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('Vị trí', 'Position')}
            </label>
            <select
              value={shiftAssignPos}
              onChange={(e) =>
                onShiftAssignPosChange(
                  e.target.value as 'cashier' | 'packer' | 'support' | 'manager',
                )
              }
              className="box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 sm:h-10 sm:text-xs dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100 dark:focus:border-zinc-400"
            >
              <option value="cashier">{tr('Thu ngân', 'Cashier')}</option>
              <option value="packer">{tr('Đóng gói', 'Packer')}</option>
              <option value="support">{tr('CSKH', 'Support')}</option>
              <option value="manager">{tr('Quản lý ca', 'Shift Manager')}</option>
            </select>
          </div>
          <div className="flex items-end sm:col-span-2 lg:col-span-1">
            <button
              type="submit"
              disabled={employees.length === 0}
              className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-3 text-xs font-bold whitespace-nowrap text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{tr('Xếp ca', 'Assign')}</span>
            </button>
          </div>
        </form>
      ) : null}

      {/* Segmented View Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={tr('Chế độ xem lịch ca', 'Schedule view mode')}
          className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-[#09090B]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'day'}
            onClick={() => setViewMode('day')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              viewMode === 'day'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <List className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{tr('Theo ngày', 'By Day')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'matrix'}
            onClick={() => setViewMode('matrix')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              viewMode === 'matrix'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{tr('Bảng tuần', 'Week Matrix')}</span>
          </button>
        </div>

        <span className="text-[11px] font-medium text-zinc-500 tabular-nums dark:text-zinc-400">
          {tr(`${employees.length} nhân sự`, `${employees.length} staff`)}
        </span>
      </div>

      {/* VIEW 1: BY DAY */}
      {viewMode === 'day' ? (
        <div className="space-y-3" data-testid="schedule-day-view">
          {/* Strictly chronological Monday-to-Sunday 7-day strip */}
          <div className="grid grid-cols-7 gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-[#09090B]">
            {weekDays.map((day) => {
              const isSelected = day.dateIso === selectedDateIso;
              const isToday = day.dateIso === vnTodayIso;
              const dayShifts = shifts.filter((s) => s.date === day.dateIso && s.status !== 'on_leave');
              const hasIssue = shiftCoverageIssues.some((iss) => iss.date === day.dateIso);
              const dotClass = hasIssue
                ? isSelected
                  ? 'bg-rose-400 dark:bg-rose-600'
                  : 'bg-rose-500'
                : dayShifts.length > 0
                  ? isSelected
                    ? 'bg-emerald-400 dark:bg-emerald-600'
                    : 'bg-emerald-500'
                  : isSelected
                    ? 'bg-zinc-500'
                    : 'bg-zinc-300 dark:bg-zinc-700';

              return (
                <button
                  key={day.dateIso}
                  type="button"
                  onClick={() => onSelectDate(day.dateIso)}
                  aria-current={isSelected ? 'date' : undefined}
                  aria-label={`${language === 'en' ? day.labelEn : day.labelVi} ${formatDateDdMmYyyy(day.dateIso)}`}
                  className={`relative flex min-h-[52px] min-w-0 flex-col items-center justify-center rounded-lg px-0.5 py-1.5 text-center transition-colors ${
                    isSelected
                      ? 'bg-zinc-900 text-white shadow-xs dark:bg-zinc-100 dark:text-zinc-950'
                      : isToday
                        ? 'bg-white text-zinc-950 ring-1 ring-zinc-900/35 hover:bg-zinc-100 dark:bg-[#111113] dark:text-zinc-50 dark:ring-zinc-300/45 dark:hover:bg-zinc-800'
                        : 'bg-transparent text-zinc-700 hover:bg-white dark:text-zinc-300 dark:hover:bg-zinc-900'
                  }`}
                >
                  <span className="text-[10px] font-bold leading-none">
                    {language === 'en' ? day.labelEn : day.labelVi}
                  </span>
                  <span
                    className={`mt-1 text-xs font-bold leading-none tabular-nums ${
                      isSelected
                        ? 'text-white dark:text-zinc-950'
                        : 'text-zinc-900 dark:text-zinc-100'
                    }`}
                  >
                    {day.dayNumber}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`mt-1.5 h-1.5 w-1.5 rounded-full ${dotClass}`}
                  />
                </button>
              );
            })}
          </div>

          {/* Single formatted date heading above shift cards */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
              {activeDayHeading}
            </h4>
            {selectedDateIso === vnTodayIso ? (
              <span className="rounded-md bg-zinc-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white dark:bg-zinc-100 dark:text-zinc-950">
                {tr('Hôm nay', 'Today')}
              </span>
            ) : null}
          </div>

          {/* 3 crisp stacked shift cards */}
          <div className="space-y-2.5">
            {SHIFT_SLOT_CONFIGS.map((cfg) => {
              const slotItems = shifts.filter(
                (s) => s.date === selectedDateIso && s.shift === cfg.slot,
              );
              const activeItems = slotItems.filter((s) => s.status !== 'on_leave');
              const issue = shiftCoverageIssues.find(
                (iss) => iss.date === selectedDateIso && iss.shift === cfg.slot,
              );

              return (
                <article
                  key={cfg.slot}
                  className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-3.5 dark:border-zinc-800 dark:bg-[#09090B]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${cfg.badgeClass}`}
                    >
                      <span>{language === 'en' ? cfg.labelEn : cfg.labelVi}</span>
                      <span aria-hidden="true">·</span>
                      <span>{cfg.timeRange}</span>
                    </span>

                    {issue ? (
                      <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-500/35 dark:bg-rose-950/55 dark:text-rose-300">
                        {tr('Thiếu người', 'Understaffed')}
                      </span>
                    ) : activeItems.length > 0 ? (
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-950/55 dark:text-emerald-300">
                        {tr('Đủ người', 'Covered')}
                      </span>
                    ) : (
                      <span className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
                        {tr('Đang trống', 'Open')}
                      </span>
                    )}
                  </div>

                  {slotItems.length === 0 ? (
                    <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
                      {tr('Chưa có nhân sự trực ca này.', 'No staff scheduled for this shift.')}
                    </p>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {slotItems.map((item) => {
                        const isSelf = isCurrentUser({
                          id: item.employeeId,
                          email: item.employeeEmail,
                        });
                        return (
                          <div
                            key={item.id}
                            className={`inline-flex max-w-full items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                              item.status === 'on_leave'
                                ? 'border-amber-200 bg-amber-50 text-amber-800 line-through dark:border-amber-500/35 dark:bg-amber-950/45 dark:text-amber-200'
                                : 'border-zinc-200 bg-white text-zinc-900 dark:border-zinc-700 dark:bg-[#111113] dark:text-zinc-100'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-bold">{item.employeeName}</span>
                                {isSelf ? (
                                  <span className="shrink-0 rounded bg-zinc-900 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white dark:bg-zinc-100 dark:text-zinc-950">
                                    {tr('Bạn', 'You')}
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                {getStaffPositionLabel(item.position, language)}
                                {item.status === 'on_leave'
                                  ? tr(' · Đã xin nghỉ', ' · On leave')
                                  : ''}
                              </div>
                            </div>
                            {canManage ? (
                              <button
                                type="button"
                                onClick={() => onDeleteShift(item.id)}
                                aria-label={tr(
                                  `Xóa ca ${item.employeeName}`,
                                  `Remove shift for ${item.employeeName}`,
                                )}
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!canManage && onQuickRequestForSlot ? (
                    <div className="mt-3 flex justify-end border-t border-zinc-200/80 pt-2.5 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => onQuickRequestForSlot(selectedDateIso, cfg.slot)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
                      >
                        <span>{tr('Xin đổi / Nghỉ ca này', 'Request leave / swap')}</span>
                        <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </div>
      ) : (
        /* VIEW 2: STAFF × MON–SUN MATRIX */
        <div className="relative" data-testid="schedule-matrix-view">
          <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold text-zinc-600 dark:border-zinc-800 dark:bg-[#09090B] dark:text-zinc-400">
                  <th className="sticky left-0 z-20 w-40 min-w-[144px] bg-zinc-50 px-3 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:bg-[#09090B]">
                    {tr('Nhân sự', 'Staff')}
                  </th>
                  {weekDays.map((day) => {
                    const isToday = day.dateIso === vnTodayIso;
                    return (
                      <th
                        key={day.dateIso}
                        className={`min-w-[92px] px-2 py-2.5 text-center ${
                          isToday
                            ? 'bg-zinc-900/5 text-zinc-950 dark:bg-zinc-800/70 dark:text-zinc-50'
                            : ''
                        }`}
                      >
                        <div className="whitespace-nowrap">
                          {language === 'en' ? day.labelEn : day.labelVi}
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] font-medium opacity-80 tabular-nums">
                          {day.dayNumber}/{day.dateIso.slice(5, 7)}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 bg-white dark:divide-zinc-800 dark:bg-[#111113]">
                {employees.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      {tr(
                        'Chưa có nhân sự hoặc lịch ca trực trong tuần này.',
                        'No staff or shifts scheduled for this week.',
                      )}
                    </td>
                  </tr>
                ) : (
                  employees.map((emp) => {
                    const isSelf = isCurrentUser({ id: emp.id, email: emp.email });
                    return (
                      <tr
                        key={emp.id}
                        className={
                          isSelf
                            ? 'bg-zinc-50/70 dark:bg-zinc-900/60'
                            : 'hover:bg-zinc-50/50 dark:hover:bg-zinc-900/35'
                        }
                      >
                        <td
                          className={`sticky left-0 z-10 w-40 min-w-[144px] px-3 py-3 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] ${
                            isSelf
                              ? 'bg-zinc-50 dark:bg-zinc-900'
                              : 'bg-white dark:bg-[#111113]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-zinc-900 dark:text-zinc-100">
                              {emp.fullName}
                            </span>
                            {isSelf ? (
                              <span className="shrink-0 rounded bg-zinc-900 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white dark:bg-zinc-100 dark:text-zinc-950">
                                {tr('Bạn', 'You')}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {getStaffPositionLabel(emp.position, language)}
                          </div>
                        </td>

                        {weekDays.map((day) => {
                          const cellShifts = shifts.filter(
                            (s) => s.employeeId === emp.id && s.date === day.dateIso,
                          );
                          const isToday = day.dateIso === vnTodayIso;
                          return (
                            <td
                              key={day.dateIso}
                              className={`border-l border-zinc-100 px-1.5 py-2 align-top dark:border-zinc-800/80 ${
                                isToday ? 'bg-zinc-900/[0.025] dark:bg-zinc-800/35' : ''
                              }`}
                            >
                              {cellShifts.length === 0 ? (
                                <span className="block py-1.5 text-center text-[11px] text-zinc-300 dark:text-zinc-700">
                                  —
                                </span>
                              ) : (
                                <div className="flex flex-col gap-1">
                                  {cellShifts.map((item) => {
                                    const slotCfg =
                                      SHIFT_SLOT_CONFIGS.find((c) => c.slot === item.shift) ||
                                      SHIFT_SLOT_CONFIGS[0];
                                    return (
                                      <div
                                        key={item.id}
                                        className={`inline-flex items-center justify-between gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold whitespace-nowrap ${
                                          item.status === 'on_leave'
                                            ? 'border border-amber-200 bg-amber-50 text-amber-800 line-through dark:border-amber-500/35 dark:bg-amber-950/45 dark:text-amber-200'
                                            : slotCfg.pillClass
                                        }`}
                                      >
                                        <span>
                                          {language === 'en' ? slotCfg.shortEn : slotCfg.shortVi}
                                        </span>
                                        {canManage ? (
                                          <button
                                            type="button"
                                            onClick={() => onDeleteShift(item.id)}
                                            aria-label={tr(
                                              `Xóa ca ${item.employeeName}`,
                                              `Remove shift for ${item.employeeName}`,
                                            )}
                                            className="rounded p-0.5 text-rose-600 hover:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-950/80"
                                          >
                                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                                          </button>
                                        ) : null}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {/* Subtle right-edge scroll fade hint on mobile */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 rounded-r-xl bg-gradient-to-l from-white/90 to-transparent md:hidden dark:from-[#111113]/90"
          />
        </div>
      )}
    </section>
  );
}

export interface LeaveSwapSectionProps {
  formId?: string;
  employees: EmployeeCompProfile[];
  requests: LeaveSwapRequest[];
  canManage: boolean;
  requesterName: string;
  requesterEmployeeId: string;
  reqType: 'leave' | 'swap';
  reqDate: string;
  reqShift: ShiftSlot;
  reqTargetEmpId: string;
  reqReason: string;
  onReqTypeChange: (val: 'leave' | 'swap') => void;
  onReqRequesterChange: (id: string) => void;
  onReqDateChange: (val: string) => void;
  onReqShiftChange: (val: ShiftSlot) => void;
  onReqTargetEmpChange: (id: string) => void;
  onReqReasonChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onDecide: (id: string, decision: 'approved' | 'rejected') => void;
}

export function LeaveSwapSection({
  formId = 'leave-swap-request-form',
  employees,
  requests,
  canManage,
  requesterName,
  requesterEmployeeId,
  reqType,
  reqDate,
  reqShift,
  reqTargetEmpId,
  reqReason,
  onReqTypeChange,
  onReqRequesterChange,
  onReqDateChange,
  onReqShiftChange,
  onReqTargetEmpChange,
  onReqReasonChange,
  onSubmit,
  onDecide,
}: LeaveSwapSectionProps) {
  const { language, tr } = useI18n();
  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <form
        id={formId}
        onSubmit={onSubmit}
        className="space-y-3.5 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-xs sm:p-5 lg:col-span-5 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
      >
        <div>
          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            {tr('Gửi đơn Nghỉ phép / Đổi ca', 'Submit Leave / Shift-Swap Request')}
          </h4>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            {tr(`Người gửi: ${requesterName}`, `Submitting as: ${requesterName}`)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-[#09090B]">
          <button
            type="button"
            onClick={() => onReqTypeChange('leave')}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              reqType === 'leave'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            {tr('Nghỉ phép', 'Leave')}
          </button>
          <button
            type="button"
            onClick={() => onReqTypeChange('swap')}
            className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
              reqType === 'swap'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            {tr('Đổi ca', 'Shift Swap')}
          </button>
        </div>

        {canManage && employees.length > 0 ? (
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('Nhân viên gửi đơn', 'Requester')}
            </label>
            <select
              value={requesterEmployeeId}
              onChange={(e) => onReqRequesterChange(e.target.value)}
              className="box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-100 dark:focus:border-zinc-400"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* iOS Safari safe grid: stacks on mobile, 2 cols on sm+, min-w-0 prevents date overflow */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('NGÀY', 'DATE')}
            </label>
            <input
              type="date"
              value={reqDate}
              onChange={(e) => onReqDateChange(e.target.value)}
              className="ot-ios-input box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-100 dark:focus:border-zinc-400"
            />
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('CA', 'SHIFT')}
            </label>
            <select
              value={reqShift}
              onChange={(e) => onReqShiftChange(e.target.value as ShiftSlot)}
              className="box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-100 dark:focus:border-zinc-400"
            >
              <option value="morning">{tr('Sáng · 08:00–14:00', 'Morning · 08:00–14:00')}</option>
              <option value="afternoon">{tr('Chiều · 14:00–20:00', 'Afternoon · 14:00–20:00')}</option>
              <option value="evening">{tr('Tối · 20:00–23:00', 'Evening · 20:00–23:00')}</option>
            </select>
          </div>
        </div>

        {reqType === 'swap' ? (
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
              {tr('Đồng nghiệp đổi ca', 'Swap with colleague')}
            </label>
            <select
              value={reqTargetEmpId}
              onChange={(e) => onReqTargetEmpChange(e.target.value)}
              className="box-border h-11 w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white px-3 text-[16px] font-medium text-zinc-900 outline-none focus:border-zinc-900 dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-100 dark:focus:border-zinc-400"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.fullName}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="min-w-0">
          <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
            {tr('Lý do', 'Reason')}
          </label>
          <textarea
            rows={3}
            required
            value={reqReason}
            onChange={(e) => onReqReasonChange(e.target.value)}
            placeholder={tr(
              'Nêu ngắn gọn lý do xin nghỉ hoặc đổi ca...',
              'Briefly state your leave or shift-swap reason...',
            )}
            className="box-border w-full min-w-0 max-w-full rounded-xl border border-zinc-300 bg-white p-3 text-[16px] text-zinc-900 outline-none focus:border-zinc-900 sm:text-sm dark:border-zinc-700 dark:bg-[#09090B] dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-400"
          />
        </div>

        <button
          type="submit"
          disabled={employees.length === 0}
          className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-bold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
        >
          <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{tr('Gửi yêu cầu', 'Submit Request')}</span>
        </button>
      </form>

      <section
        data-testid="leave-approvals-section"
        className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 text-zinc-900 shadow-xs sm:p-5 lg:col-span-7 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-100"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            {tr('Danh sách đơn nghỉ phép & đổi ca', 'Leave & Shift-Swap Requests')}
          </h4>
          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${
              pendingCount > 0
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-200'
                : 'border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            {pendingCount} {tr('chờ duyệt', 'pending')}
          </span>
        </div>

        <div className="max-h-96 space-y-2.5 overflow-y-auto pr-0.5">
          {requests.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-200 py-8 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              {tr('Chưa có đơn nghỉ phép hoặc đổi ca nào.', 'No leave or shift-swap requests yet.')}
            </p>
          ) : (
            requests.map((r) => (
              <div
                key={r.id}
                data-testid="leave-approval-card"
                className="flex flex-col gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-[#09090B]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">
                      {r.requesterName}
                    </span>
                    <span className="rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                      {r.type === 'swap' ? tr('Đổi ca', 'Swap') : tr('Nghỉ phép', 'Leave')}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                        r.status === 'approved'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/35 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : r.status === 'rejected'
                            ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/35 dark:bg-rose-950/60 dark:text-rose-200'
                            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-950/60 dark:text-amber-200'
                      }`}
                    >
                      {r.status === 'approved'
                        ? tr('Đã duyệt', 'Approved')
                        : r.status === 'rejected'
                          ? tr('Từ chối', 'Rejected')
                          : tr('Chờ duyệt', 'Pending')}
                    </span>
                  </div>
                  <p className="font-medium text-zinc-700 tabular-nums dark:text-zinc-300">
                    {formatDateDdMmYyyy(r.date)} · {getShiftShortLabel(r.shift, language)}
                    {r.type === 'swap' && r.targetEmployeeName
                      ? ` · ${tr('Đổi với', 'Swap with')} ${r.targetEmployeeName}`
                      : ''}
                  </p>
                  <p className="text-zinc-600 dark:text-zinc-400">{r.reason}</p>
                </div>

                {canManage && r.status === 'pending' ? (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDecide(r.id, 'approved')}
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Duyệt', 'Approve')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDecide(r.id, 'rejected')}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-bold text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60 whitespace-nowrap"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{tr('Từ chối', 'Reject')}</span>
                    </button>
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
