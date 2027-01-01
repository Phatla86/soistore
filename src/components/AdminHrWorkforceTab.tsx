import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Award,
  Bell,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  Download,
  FileText,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Pencil,
  Pin,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Send,
  Shield,
  Smartphone,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import { buildPayrollExportCsv, triggerCsvDownload } from '../utils/csvExport';
import {
  ADMIN_PERMISSION_SECTIONS,
  ROLE_PERMISSION_PRESETS,
  formatVND,
  getOrderTimestampValue,
} from '../utils/commerce';
import {
  CAREER_SALARY_LADDER,
  DEFAULT_OT_HOURLY_RATE,
  analyzeShiftCoverage,
  buildPrintablePayslipHtml,
  computeRoleKpiScore,
  computeSalaryProgression,
  filterHrStateToRealEmployees,
  getSalaryGradeMeta,
  getShiftLabel,
  getShiftShortLabel,
  getStaffPositionLabel,
  numberToVietnameseWords,
  type EmployeeCompProfile,
  type HrWorkforceState,
  type KpiRoleType,
  type NoticeCategory,
  type PayslipRecord,
  type ShiftSlot,
} from '../utils/hrWorkforce';
import { BOOTSTRAP_ADMIN_EMAIL } from '../lib/firebase';
import {
  deleteHrEmployeeFromFirestore,
  syncHrEmployeesCloudBridge,
  syncHrWorkforceDataCloudBridge,
  upsertHrEmployeeToFirestore,
} from '../lib/hrFirestore';
import {
  WorkspaceAuthError,
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  createCalendarEvent,
  getWorkspaceSession,
} from '../lib/googleWorkspace';
import { AdminKpiTab } from './AdminKpiTab';
import { MobileSheet } from './MobileSheet';
import { OtRequestPanel } from './OtRequestPanel';
import { QrAttendanceScannerModal } from './QrAttendanceScannerModal';
import {
  deriveAttendanceStatus,
  formatAttendanceClock,
  getVietnamNow,
  SHIFT_QUICK_OPTIONS,
  suggestCurrentShift,
} from '../utils/attendanceUi';
import {
  buildWeekDaysMonToSun,
  formatWeekRangeDdMmYyyy,
  getMondayOfWeekIso,
  getVnTodayIso,
  normalizeDisplayName,
} from '../utils/shiftRoster';
import { LeaveSwapSection, UnifiedWeeklySchedule } from './UnifiedWeeklySchedule';
import type { AdminMember, RoleTitle } from '../types';

export type HrSubTab =
  | 'employees'
  | 'attendance'
  | 'ot'
  | 'shifts'
  | 'requests'
  | 'payroll'
  | 'kpi'
  | 'notices'
  | 'devices';

interface AdminHrWorkforceTabProps {
  adminRoleTitle: RoleTitle;
  isBootstrapAdmin: boolean;
  initialSubTab?: HrSubTab;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  adminMembers?: AdminMember[];
  onSyncFirestoreAdmin?: (member: {
    uid: string;
    email: string;
    displayName: string;
    roleTitle: RoleTitle;
    allowedSections?: string[];
  }) => Promise<void>;
  onRevokeFirestoreAdmin?: (uid: string, meta?: { email?: string; displayName?: string }) => Promise<void>;
  gateSource?: string;
  newPasscode?: string;
  confirmPasscode?: string;
  passcodeSaving?: boolean;
  passcodeError?: string;
  onNewPasscodeChange?: (v: string) => void;
  onConfirmPasscodeChange?: (v: string) => void;
  onSavePasscode?: (e: React.FormEvent) => void;
}

function printHtmlHidden(html: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      // ignore print errors in headless environments
    } finally {
      window.setTimeout(() => iframe.remove(), 1500);
    }
  };
}

export function AdminHrWorkforceTab({
  adminRoleTitle,
  isBootstrapAdmin,
  initialSubTab,
  notify,
  adminMembers = [],
  onSyncFirestoreAdmin,
  onRevokeFirestoreAdmin,
  gateSource,
  newPasscode = '',
  confirmPasscode = '',
  passcodeSaving = false,
  passcodeError = '',
  onNewPasscodeChange,
  onConfirmPasscodeChange,
  onSavePasscode,
}: AdminHrWorkforceTabProps) {
  const {
    user,
    adminOrders,
    returnRequests,
    shopInfo,
    getAdminAuthHeaders,
    adminDeviceId,
  } = useApp();
  const { language, tr } = useI18n();
  const dateLocale = language === 'en' ? 'en-US' : 'vi-VN';

  const isManagerOrOwner = isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager';
  const isOwner = isBootstrapAdmin || adminRoleTitle === 'owner';

  const [subTab, setSubTab] = useState<HrSubTab>(
    initialSubTab || (isManagerOrOwner ? 'employees' : 'attendance'),
  );
  const [mobileSubTabSheetOpen, setMobileSubTabSheetOpen] = useState(false);
  const [sendingPayslipId, setSendingPayslipId] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  const [kpiViewMode, setKpiViewMode] = useState<'role' | 'quick'>('role');
  const [hr, setHr] = useState<HrWorkforceState | null>(null);
  const [loading, setLoading] = useState(true);

  // Rotating 30s QR state
  const [qrToken, setQrToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(30);
  const [qrExpiresAtMs, setQrExpiresAtMs] = useState(0);

  // Attendance form state
  const [attEmployeeId, setAttEmployeeId] = useState('');
  const [attShift, setAttShift] = useState<ShiftSlot>(() => suggestCurrentShift(getVietnamNow().hour));
  const [attMethod, setAttMethod] = useState<'qr' | 'gps'>('qr');
  const [attQrInput, setAttQrInput] = useState('');
  const [attScannerOpen, setAttScannerOpen] = useState(false);
  const [attLat, setAttLat] = useState('');
  const [attLng, setAttLng] = useState('');
  const [attNoteOpen, setAttNoteOpen] = useState(false);
  const [attNote, setAttNote] = useState('');
  const [attBusy, setAttBusy] = useState(false);

  // Config GPS state
  const [cfgLat, setCfgLat] = useState('10.776889');
  const [cfgLng, setCfgLng] = useState('106.700806');
  const [cfgRadius, setCfgRadius] = useState('200');
  const [savingCfg, setSavingCfg] = useState(false);

  // Unified Shift Scheduler state (anchored strictly to Asia/Ho_Chi_Minh UTC+7)
  const vnTodayIso = useMemo(() => getVnTodayIso(), []);
  const [selectedWeekStartIso, setSelectedWeekStartIso] = useState(() =>
    getMondayOfWeekIso(getVnTodayIso()),
  );
  const [selectedDateIso, setSelectedDateIso] = useState(() => getVnTodayIso());
  const [shiftAssignDate, setShiftAssignDate] = useState(() => getVnTodayIso());
  const [shiftAssignSlot, setShiftAssignSlot] = useState<ShiftSlot>('morning');
  const [shiftAssignEmpId, setShiftAssignEmpId] = useState('');
  const [shiftAssignPos, setShiftAssignPos] = useState<'cashier' | 'packer' | 'support' | 'manager'>('cashier');

  // Leave / Swap request state
  const [reqType, setReqType] = useState<'leave' | 'swap'>('leave');
  const [reqDate, setReqDate] = useState(() => getVnTodayIso());
  const [reqShift, setReqShift] = useState<ShiftSlot>('morning');
  const [reqTargetEmpId, setReqTargetEmpId] = useState('');
  const [reqReason, setReqReason] = useState('');

  // Payroll & Payslip state
  const [payMonth, setPayMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [advEmpId, setAdvEmpId] = useState('');
  const [advAmount, setAdvAmount] = useState('500000');
  const [advReason, setAdvReason] = useState('');
  const [previewPayslip, setPreviewPayslip] = useState<PayslipRecord | null>(null);
  const [wsPendingAction, setWsPendingAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    run: () => Promise<void>;
  } | null>(null);
  const [wsBusy, setWsBusy] = useState(false);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpEmail, setNewEmpEmail] = useState('');
  const [newEmpBirthday, setNewEmpBirthday] = useState('');
  const [newEmpPos, setNewEmpPos] = useState<'cashier' | 'packer' | 'support' | 'manager'>('cashier');
  const [newEmpRoleTitle, setNewEmpRoleTitle] = useState<'staff' | 'manager' | 'owner'>('staff');
  const [newEmpAllowedSections, setNewEmpAllowedSections] = useState<string[]>([
    ...ROLE_PERMISSION_PRESETS.cashier.sections,
  ]);
  const [newEmpHourly, setNewEmpHourly] = useState('42000');
  const [newEmpMeal, setNewEmpMeal] = useState('35000');
  const [newEmpBaseSalary, setNewEmpBaseSalary] = useState('8000000');
  const [newEmpCommPct, setNewEmpCommPct] = useState('1');
  const [newEmpGrade, setNewEmpGrade] = useState('1');
  const [newEmpActive, setNewEmpActive] = useState(true);
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [confirmDeleteEmpId, setConfirmDeleteEmpId] = useState<string | null>(null);
  const [savingEmp, setSavingEmp] = useState(false);
  const [employeeModalOpen, setEmployeeModalOpen] = useState(false);
  const [salaryAccordionOpen, setSalaryAccordionOpen] = useState(false);
  const [syncingEmpId, setSyncingEmpId] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [payslipPaperSize, setPayslipPaperSize] = useState<'A5' | 'A6'>('A5');

  // Role KPI & Quarterly review state
  const [kpiEmpId, setKpiEmpId] = useState('');
  const [kpiMonth, setKpiMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [kpiRole, setKpiRole] = useState<KpiRoleType>('warehouse');
  const [ordersPacked, setOrdersPacked] = useState('220');
  const [packingErrPct, setPackingErrPct] = useState('0.5');
  const [avgSlaMin, setAvgSlaMin] = useState('6');
  const [csatScore, setCsatScore] = useState('9.2');
  const [resolvedTickets, setResolvedTickets] = useState('110');
  const [mgrRev, setMgrRev] = useState('135000000');
  const [mgrTarget, setMgrTarget] = useState('150000000');
  const [mgrShrinkPct, setMgrShrinkPct] = useState('0.3');

  const [qRevEmpId, setQRevEmpId] = useState('');
  const [qRevQuarter, setQRevQuarter] = useState(() => `${new Date().getFullYear()}-Q1`);
  const [qRevDiscipline, setQRevDiscipline] = useState('92');
  const [qRevTeamwork, setQRevTeamwork] = useState('90');
  const [qRevStrengths, setQRevStrengths] = useState('');
  const [qRevGoals, setQRevGoals] = useState('');
  const [qRevPromote, setQRevPromote] = useState(false);

  // Notice Board state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeContent, setNoticeContent] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<NoticeCategory>('policy');
  const [noticePinned, setNoticePinned] = useState(true);
  const [noticeTargetRev, setNoticeTargetRev] = useState('150000000');
  const [noticeSpotRule, setNoticeSpotRule] = useState('');
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [editNoticeTitle, setEditNoticeTitle] = useState('');
  const [editNoticeContent, setEditNoticeContent] = useState('');
  const [editNoticeCategory, setEditNoticeCategory] = useState<NoticeCategory>('policy');
  const [editNoticePinned, setEditNoticePinned] = useState(false);
  const [editNoticeTargetRev, setEditNoticeTargetRev] = useState('150000000');
  const [editNoticeSpotRule, setEditNoticeSpotRule] = useState('');
  const [savingNoticeEdit, setSavingNoticeEdit] = useState(false);
  const [deletingNotice, setDeletingNotice] = useState<{ id: string; title: string } | null>(null);
  const [deletingNoticeBusy, setDeletingNoticeBusy] = useState(false);

  const loadHrState = useCallback(async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/hr/state', { headers });
      if (!resp.ok) return;
      const rawData = (await resp.json()) as HrWorkforceState;
      const data = filterHrStateToRealEmployees(rawData);
      setHr(data);
      if (data.config) {
        setCfgLat(String(data.config.shopLat));
        setCfgLng(String(data.config.shopLng));
        setCfgRadius(String(data.config.geofenceRadiusMeters));
      }
      if (Array.isArray(data.employees) && data.employees.length > 0) {
        const list = data.employees;
        const firstId = list[0].id;
        const secondId = list[1]?.id || firstId;
        const keepValid = (prev: string, fallback: string) =>
          prev && list.some((e) => e.id === prev) ? prev : fallback;
        setAttEmployeeId((p) => keepValid(p, firstId));
        setShiftAssignEmpId((p) => keepValid(p, firstId));
        setAdvEmpId((p) => keepValid(p, firstId));
        setKpiEmpId((p) => keepValid(p, firstId));
        setQRevEmpId((p) => keepValid(p, firstId));
        setReqTargetEmpId((p) => keepValid(p, secondId));
      } else {
        setAttEmployeeId('');
        setShiftAssignEmpId('');
        setAdvEmpId('');
        setKpiEmpId('');
        setQRevEmpId('');
        setReqTargetEmpId('');
      }
    } catch {
      notify(tr('Không thể tải dữ liệu nhân sự & chấm công.', 'Could not load HR & attendance data.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify, tr]);

  const fetchQrToken = useCallback(async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/hr/qr-token', { headers });
      if (!resp.ok) return;
      const d = (await resp.json()) as {
        token: string;
        secondsRemaining: number;
        expiresAtMs: number;
      };
      setQrToken(d.token);
      setQrSecondsLeft(d.secondsRemaining);
      setQrExpiresAtMs(d.expiresAtMs);
      const url = await QRCode.toDataURL(d.token, { width: 220, margin: 1 });
      setQrDataUrl(url);
    } catch {
      // ignore transient poll error
    }
  }, [getAdminAuthHeaders]);

  const syncWorkforceCloudBestEffort = useCallback(async () => {
    if (!isManagerOrOwner || !user?.emailVerified) return;
    try {
      const headers = await getAdminAuthHeaders();
      await syncHrWorkforceDataCloudBridge({ headers, isManagerOrOwner: true });
    } catch {
      // non-fatal best-effort cloud backup
    }
  }, [isManagerOrOwner, user, getAdminAuthHeaders]);

  useEffect(() => {
    void (async () => {
      if (isManagerOrOwner && user?.emailVerified) {
        try {
          const headers = await getAdminAuthHeaders();
          const callerRole = isOwner ? 'owner' : 'manager';
          await Promise.allSettled([
            syncHrEmployeesCloudBridge({
              headers,
              isOwner,
              isManagerOrOwner: true,
              callerRole,
            }),
            syncHrWorkforceDataCloudBridge({
              headers,
              isManagerOrOwner: true,
            }),
          ]);
        } catch {
          // non-fatal: fall back to current server state
        }
      }
      await loadHrState();
    })();
    void fetchQrToken();
  }, [isManagerOrOwner, isOwner, user, getAdminAuthHeaders, loadHrState, fetchQrToken]);

  const handleManualCloudSync = async () => {
    if (!isManagerOrOwner) return;
    setCloudSyncing(true);
    try {
      const headers = await getAdminAuthHeaders();
      const callerRole = isOwner ? 'owner' : 'manager';
      const [empRes, wfRes] = await Promise.all([
        syncHrEmployeesCloudBridge({
          headers,
          isOwner,
          isManagerOrOwner: true,
          callerRole,
          localEmployees: hr?.employees,
          pushAllLocal: true,
        }),
        syncHrWorkforceDataCloudBridge({
          headers,
          isManagerOrOwner: true,
          localState: hr || undefined,
          pushAllLocal: true,
        }),
      ]);
      notify(
        tr(
          `Đã sao lưu ${empRes.synced} nhân sự & ${wfRes.syncedSections} phân hệ chấm công/ca/KPI/lương lên cloud bền vững.`,
          `Backed up ${empRes.synced} staff & ${wfRes.syncedSections} attendance/shift/KPI/payroll modules to cloud.`,
        ),
        'success',
      );
      await loadHrState();
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Không thể đồng bộ cloud.', 'Could not sync to cloud.'), 'error');
    } finally {
      setCloudSyncing(false);
    }
  };

  // Live 1s countdown & auto-rotate every 30s
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!qrExpiresAtMs) return;
      const left = Math.ceil((qrExpiresAtMs - Date.now()) / 1000);
      if (left <= 0) {
        setQrSecondsLeft(30);
        void fetchQrToken();
      } else {
        setQrSecondsLeft(left);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [qrExpiresAtMs, fetchQrToken]);

  const weekDaysMonToSun = useMemo(
    () => buildWeekDaysMonToSun(selectedWeekStartIso),
    [selectedWeekStartIso],
  );
  const weekDates = useMemo(
    () => weekDaysMonToSun.map((d) => d.dateIso),
    [weekDaysMonToSun],
  );
  const weekRangeDisplay = useMemo(
    () => formatWeekRangeDdMmYyyy(selectedWeekStartIso),
    [selectedWeekStartIso],
  );

  const handleSelectWeekStart = useCallback(
    (nextWeekStart: string) => {
      const normalized = getMondayOfWeekIso(nextWeekStart);
      setSelectedWeekStartIso(normalized);
      const nextDays = buildWeekDaysMonToSun(normalized).map((d) => d.dateIso);
      setSelectedDateIso((prev) => {
        if (nextDays.includes(prev)) return prev;
        return nextDays.includes(vnTodayIso) ? vnTodayIso : nextDays[0];
      });
    },
    [vnTodayIso],
  );

  const handleJumpToday = useCallback(() => {
    const today = getVnTodayIso();
    setSelectedWeekStartIso(getMondayOfWeekIso(today));
    setSelectedDateIso(today);
  }, []);

  const handleQuickRequestForSlot = useCallback((dateIso: string, slot: ShiftSlot) => {
    setReqDate(dateIso);
    setReqShift(slot);
    if (typeof document !== 'undefined') {
      window.setTimeout(() => {
        const el = document.getElementById('leave-swap-request-form');
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    }
  }, []);

  const ensureWorkspaceSession = useCallback(async () => {
    const existing = getWorkspaceSession();
    if (existing) return existing;
    const connected = await connectGoogleWorkspace();
    notify(
      tr(
        `Đã kết nối Google Workspace (${connected.email || 'Google'}).`,
        `Connected Google Workspace (${connected.email || 'Google'}).`,
      ),
      'success',
    );
    return connected;
  }, [notify, tr]);

  const executeWsPending = async () => {
    if (!wsPendingAction) return;
    setWsBusy(true);
    try {
      await wsPendingAction.run();
      setWsPendingAction(null);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        clearWorkspaceAccessToken();
        notify(err.message, 'error');
      } else {
        notify(
          err instanceof Error
            ? err.message
            : tr('Không thể hoàn tất thao tác Google Workspace.', 'Could not complete Google Workspace action.'),
          'error',
        );
      }
    } finally {
      setWsBusy(false);
    }
  };

  const requestSyncWeekToCalendar = async () => {
    if (!hr) return;
    const weekSet = new Set(weekDates);
    const activeShifts = hr.shifts.filter((s) => weekSet.has(s.date) && s.status !== 'on_leave');
    if (activeShifts.length === 0) {
      notify(
        tr(
          `Tuần ${weekRangeDisplay} chưa có ca trực nào đang hoạt động để đồng bộ.`,
          `No active shifts in week ${weekRangeDisplay} to sync.`,
        ),
        'info',
      );
      return;
    }
    try {
      await ensureWorkspaceSession();
    } catch (err) {
      notify(
        err instanceof Error ? err.message : tr('Không thể kết nối Google Workspace.', 'Could not connect Google Workspace.'),
        'error',
      );
      return;
    }
    const slotHours: Record<ShiftSlot, { start: string; end: string }> = {
      morning: { start: '08:00', end: '14:00' },
      afternoon: { start: '14:00', end: '20:00' },
      evening: { start: '20:00', end: '23:00' },
    };
    setWsPendingAction({
      title: tr('Xác nhận đồng bộ ca trực sang Google Calendar', 'Confirm Google Calendar Shift Sync'),
      description: tr(
        `Tạo ${activeShifts.length} sự kiện ca trực trong tuần (${weekRangeDisplay}) trên Google Calendar chính, kèm thông báo nhắc trước 30 phút.`,
        `Create ${activeShifts.length} shift events for week (${weekRangeDisplay}) on your primary Google Calendar with a 30-minute reminder.`,
      ),
      confirmLabel: tr(`Đồng bộ ${activeShifts.length} ca`, `Sync ${activeShifts.length} shifts`),
      run: async () => {
        let okCount = 0;
        let failCount = 0;
        for (const shift of activeShifts) {
          const hours = slotHours[shift.shift] || slotHours.morning;
          const posLabel = getStaffPositionLabel(shift.position, language);
          try {
            await createCalendarEvent({
              summary: `[${shopInfo.brandName || 'SỢI'}] ${getShiftShortLabel(shift.shift, language)} · ${shift.employeeName} (${posLabel})`,
              description: tr(
                `Ca trực ${getShiftLabel(shift.shift, 'vi')}\nNhân viên: ${shift.employeeName}\nVị trí: ${posLabel}${shift.note ? `\nGhi chú: ${shift.note}` : ''}`,
                `Shift ${getShiftLabel(shift.shift, 'en')}\nEmployee: ${shift.employeeName}\nPosition: ${posLabel}${shift.note ? `\nNote: ${shift.note}` : ''}`,
              ),
              location: shopInfo.address || undefined,
              startIso: `${shift.date}T${hours.start}:00+07:00`,
              endIso: `${shift.date}T${hours.end}:00+07:00`,
              reminderMinutes: 30,
            });
            okCount += 1;
          } catch (err) {
            if (err instanceof WorkspaceAuthError) throw err;
            failCount += 1;
          }
        }
        notify(
          failCount === 0
            ? tr(
                `Đã đồng bộ thành công ${okCount} ca trực lên Google Calendar (nhắc trước 30 phút).`,
                `Synced ${okCount} shifts to Google Calendar (30-min reminder).`,
              )
            : tr(
                `Đã đồng bộ ${okCount}/${activeShifts.length} ca (${failCount} ca lỗi).`,
                `Synced ${okCount}/${activeShifts.length} shifts (${failCount} failed).`,
              ),
          failCount === 0 ? 'success' : 'error',
        );
      },
    });
  };

  const requestSendPayslipEmail = async (p: PayslipRecord) => {
    if (!p.employeeEmail) {
      notify(
        tr(
          `Nhân viên ${p.employeeName} chưa có địa chỉ email để gửi phiếu lương.`,
          `${p.employeeName} has no email address to receive the payslip.`,
        ),
        'error',
      );
      return;
    }
    setSendingPayslipId(p.id);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/hr/payslips/${encodeURIComponent(p.id)}/send-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        notify(data.error || tr('Không thể gửi email phiếu lương qua Resend.', 'Could not send payslip email via Resend.'), 'error');
        return;
      }
      notify(
        tr(
          `Đã gửi Email HTML phiếu lương kỳ ${p.month} tới ${p.employeeEmail}.`,
          `Sent HTML payslip email for ${p.month} to ${p.employeeEmail}.`,
        ),
        'success',
      );
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } finally {
      setSendingPayslipId(null);
    }
  };

  const buildPayslipPrintOptions = (sizeOverride?: 'A5' | 'A6') => ({
    brandName: shopInfo.brandName || 'SỢI STORE',
    hotline: shopInfo.hotline || '0901 234 567',
    address: shopInfo.address || tr('TP. Hồ Chí Minh · Việt Nam', 'Ho Chi Minh City · Vietnam'),
    website: 'https://soistore.id.vn',
    paperSize: sizeOverride || payslipPaperSize,
    language,
  });

  const shiftCoverageIssues = useMemo(() => {
    if (!hr) return [];
    return analyzeShiftCoverage(hr.shifts, weekDates, ['morning', 'afternoon'], language);
  }, [hr, weekDates, language]);

  const liveMonthRevenue = useMemo(() => {
    const curMonth = new Date().toISOString().slice(0, 7);
    return adminOrders
      .filter((o) => {
        if (o.status === 'cancelled') return false;
        const ts = getOrderTimestampValue(o);
        if (!ts) return true;
        return new Date(ts).toISOString().slice(0, 7) === curMonth;
      })
      .reduce((s, o) => s + o.total, 0);
  }, [adminOrders]);

  const liveKpiPreview = useMemo(
    () =>
      computeRoleKpiScore(kpiRole, {
        ordersPacked: Number(ordersPacked) || 0,
        packingErrorRatePct: Number(packingErrPct) || 0,
        avgSlaMinutes: Number(avgSlaMin) || 10,
        csatScore: Number(csatScore) || 8,
        resolvedTickets: Number(resolvedTickets) || 0,
        monthlyRevenue: Number(mgrRev) || 0,
        revenueTarget: Number(mgrTarget) || 120_000_000,
        shrinkagePct: Number(mgrShrinkPct) || 0,
      }),
    [kpiRole, ordersPacked, packingErrPct, avgSlaMin, csatScore, resolvedTickets, mgrRev, mgrTarget, mgrShrinkPct],
  );

  const handleAttendanceAction = async (
    action: 'checkin' | 'checkout',
    opts?: { employeeId?: string; shift?: ShiftSlot },
  ) => {
    if (attMethod === 'qr' && !attQrInput.trim()) {
      notify(tr('Vui lòng nhập hoặc quét mã QR 30 giây đang hiển thị.', 'Please enter or scan the current 30-second QR code.'), 'error');
      return;
    }
    if (attMethod === 'gps' && (!attLat.trim() || !attLng.trim())) {
      notify(tr('Vui lòng lấy vị trí GPS trước khi chấm công.', 'Please get your GPS location before clocking in/out.'), 'error');
      return;
    }
    setAttBusy(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/hr/attendance/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          employeeId: opts?.employeeId || attEmployeeId,
          shift: opts?.shift || attShift,
          method: attMethod,
          action,
          qrToken: attMethod === 'qr' ? attQrInput.trim() : undefined,
          lat: attMethod === 'gps' ? Number(attLat) : undefined,
          lng: attMethod === 'gps' ? Number(attLng) : undefined,
          note: attNote.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(data.error || tr('Chấm công thất bại.', 'Attendance check failed.'), 'error');
        return;
      }
      notify(
        action === 'checkin'
          ? tr(
              `Đã Check-in (${attMethod === 'qr' ? 'QR động 30s' : `GPS ${data.record?.distanceMeters ?? 0}m`}).`,
              `Checked in (${attMethod === 'qr' ? '30s dynamic QR' : `GPS ${data.record?.distanceMeters ?? 0}m`}).`,
            )
          : tr(
              `Đã Check-out: ${data.record?.workedHours ?? 0}h. Nếu có tăng ca, vui lòng gửi báo cáo OT tại tab Tăng ca (OT).`,
              `Checked out: ${data.record?.workedHours ?? 0}h. If you worked overtime, submit an OT report in the Overtime (OT) tab.`,
            ),
        'success',
      );
      setAttQrInput('');
      setAttNote('');
      setAttNoteOpen(false);
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } finally {
      setAttBusy(false);
    }
  };

  const detectBrowserGps = (target: 'staff' | 'shop_cfg') => {
    if (!navigator.geolocation) {
      if (hr?.config && target === 'staff') {
        setAttLat(String(hr.config.shopLat));
        setAttLng(String(hr.config.shopLng));
        notify(tr('Trình duyệt không hỗ trợ GPS, đã điền tọa độ mẫu của shop để kiểm tra.', 'Browser does not support GPS; filled sample store coordinates for testing.'), 'info');
      } else {
        notify(tr('Trình duyệt không hỗ trợ định vị GPS.', 'Browser does not support GPS geolocation.'), 'error');
      }
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const latStr = pos.coords.latitude.toFixed(6);
        const lngStr = pos.coords.longitude.toFixed(6);
        if (target === 'staff') {
          setAttLat(latStr);
          setAttLng(lngStr);
        } else {
          setCfgLat(latStr);
          setCfgLng(lngStr);
        }
        notify(tr(`Đã lấy tọa độ GPS (${latStr}, ${lngStr}).`, `GPS coordinates acquired (${latStr}, ${lngStr}).`), 'success');
      },
      () => {
        if (target === 'staff' && hr?.config) {
          setAttLat(String(hr.config.shopLat));
          setAttLng(String(hr.config.shopLng));
          notify(tr('Không đọc được GPS thiết bị (hoặc bị chặn); có thể chỉnh tọa độ kiểm thử.', 'Could not read device GPS (or blocked); you can edit test coordinates.'), 'info');
        } else {
          notify(tr('Không lấy được quyền truy cập vị trí GPS.', 'Could not obtain GPS location permission.'), 'error');
        }
      },
      { timeout: 6000 },
    );
  };

  const handleSaveGpsConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCfg(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/hr/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          shopLat: Number(cfgLat),
          shopLng: Number(cfgLng),
          geofenceRadiusMeters: Number(cfgRadius),
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || tr('Không lưu được cấu hình GPS.', 'Could not save GPS settings.'), 'error');
        return;
      }
      notify(tr('Đã cập nhật tọa độ & bán kính GPS cửa hàng.', 'Updated store GPS coordinates & geofence radius.'), 'success');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } finally {
      setSavingCfg(false);
    }
  };

  const resolveEmpSelection = (currentId: string) => {
    const list = hr?.employees || [];
    if (list.length === 0) return null;
    return list.find((e) => e.id === currentId) || list[0];
  };

  const handleAddShift = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = resolveEmpSelection(shiftAssignEmpId);
    if (!targetEmp) {
      notify(tr('Chưa có nhân viên nào để xếp ca. Hãy thêm nhân viên trước.', 'No staff available to schedule. Add an employee first.'), 'error');
      return;
    }
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/shifts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        date: shiftAssignDate,
        shift: shiftAssignSlot,
        employeeId: targetEmp.id,
        employeeEmail: targetEmp.email,
        position: shiftAssignPos,
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể xếp ca.', 'Could not assign shift.'), 'error');
      return;
    }
    notify(tr(`Đã xếp ca cho ${targetEmp.fullName}.`, `Assigned shift for ${targetEmp.fullName}.`), 'success');
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleDeleteShift = async (shiftId: string) => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/shifts/${encodeURIComponent(shiftId)}`, {
      method: 'DELETE',
      headers,
    });
    if (resp.ok) {
      notify(tr('Đã xóa ca khỏi lịch.', 'Removed shift from schedule.'), 'info');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    }
  };

  const handleSubmitLeaveSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    const selfEmp = hr?.employees.find(
      (emp) => emp.email.trim().toLowerCase() === (user?.email || '').trim().toLowerCase(),
    );
    const effectiveRequesterId = isManagerOrOwner ? attEmployeeId : selfEmp?.id || attEmployeeId;
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        type: reqType,
        requesterId: effectiveRequesterId,
        date: reqDate,
        shift: reqShift,
        targetEmployeeId: reqType === 'swap' ? reqTargetEmpId : undefined,
        reason: reqReason.trim(),
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể gửi đơn.', 'Could not submit request.'), 'error');
      return;
    }
    setReqReason('');
    notify(tr('Đã gửi đơn xin nghỉ phép / đổi ca.', 'Submitted leave / shift-swap request.'), 'success');
    await loadHrState();
  };

  const handleDecideRequest = async (id: string, decision: 'approved' | 'rejected') => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/requests/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ decision }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể duyệt đơn.', 'Could not process request.'), 'error');
      return;
    }
    notify(
      decision === 'approved'
        ? tr('Đã duyệt và cập nhật vào lịch ca.', 'Approved and updated shift schedule.')
        : tr('Đã từ chối yêu cầu.', 'Request rejected.'),
      decision === 'approved' ? 'success' : 'info',
    );
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleGeneratePayroll = async (publish: boolean) => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/payroll/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ month: payMonth, publish }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể tính lương.', 'Could not calculate payroll.'), 'error');
      return;
    }
    notify(
      publish
        ? tr(
            `Đã phát hành & gửi phiếu lương tháng ${payMonth} tới tài khoản từng nhân viên.`,
            `Published & sent ${payMonth} payslips to staff accounts.`,
          )
        : tr(`Đã tính nháp bảng lương tháng ${payMonth}.`, `Generated draft payroll for ${payMonth}.`),
      'success',
    );
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handlePublishSinglePayslip = async (id: string) => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/payslips/${encodeURIComponent(id)}/publish`, {
      method: 'POST',
      headers,
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể phát hành phiếu lương.', 'Could not publish payslip.'), 'error');
      return;
    }
    notify(tr('Đã phát hành phiếu lương riêng cho nhân viên.', 'Published individual payslip for employee.'), 'success');
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleAckPayslip = async (id: string) => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/payslips/${encodeURIComponent(id)}/ack`, {
      method: 'POST',
      headers,
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể xác nhận phiếu lương.', 'Could not confirm payslip.'), 'error');
      return;
    }
    notify(tr('Đã xác nhận đã xem phiếu lương.', 'Confirmed payslip receipt.'), 'success');
    await loadHrState();
  };

  const resetEmployeeForm = () => {
    setEditingEmpId(null);
    setNewEmpName('');
    setNewEmpEmail('');
    setNewEmpBirthday('');
    setNewEmpPos('cashier');
    setNewEmpRoleTitle('staff');
    setNewEmpAllowedSections([...ROLE_PERMISSION_PRESETS.cashier.sections]);
    setNewEmpHourly('42000');
    setNewEmpMeal('35000');
    setNewEmpBaseSalary('8000000');
    setNewEmpCommPct('1');
    setNewEmpGrade('1');
    setNewEmpActive(true);
    setSalaryAccordionOpen(false);
    setEmployeeModalOpen(false);
  };

  const openNewEmployeeModal = () => {
    resetEmployeeForm();
    setEmployeeModalOpen(true);
  };

  const applyPermissionPreset = (presetKey: keyof typeof ROLE_PERMISSION_PRESETS) => {
    const preset = ROLE_PERMISSION_PRESETS[presetKey];
    setNewEmpPos(presetKey === 'manager' ? 'manager' : presetKey);
    if (isOwner || preset.roleTitle === 'staff') {
      setNewEmpRoleTitle(preset.roleTitle);
    }
    setNewEmpAllowedSections([...preset.sections]);
  };

  const togglePermissionSection = (sectionId: string) => {
    if (sectionId === 'hr') return;
    setNewEmpAllowedSections((prev) =>
      prev.includes(sectionId) ? prev.filter((id) => id !== sectionId) : [...prev, sectionId],
    );
  };

  const startEditEmployee = (emp: EmployeeCompProfile) => {
    setEditingEmpId(emp.id);
    setNewEmpName(emp.fullName);
    setNewEmpEmail(emp.email);
    setNewEmpBirthday(emp.birthday || '');
    setNewEmpPos(emp.position);
    setNewEmpRoleTitle(emp.roleTitle || (emp.position === 'manager' ? 'manager' : 'staff'));
    setNewEmpAllowedSections(
      emp.allowedSections && emp.allowedSections.length > 0
        ? Array.from(new Set([...emp.allowedSections, 'hr']))
        : [...ROLE_PERMISSION_PRESETS.cashier.sections],
    );
    setNewEmpHourly(String(emp.hourlyRate ?? 40000));
    setNewEmpMeal(String(emp.mealAllowancePerDay ?? 35000));
    setNewEmpBaseSalary(String(emp.baseMonthlySalary ?? 8000000));
    setNewEmpCommPct(String(emp.salesCommissionPct ?? 1));
    setNewEmpGrade(String(emp.gradeLevel ?? 1));
    setNewEmpActive(emp.active !== false);
    setSalaryAccordionOpen(false);
    setSubTab('employees');
    setEmployeeModalOpen(true);
  };

  useEffect(() => {
    if (!employeeModalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setEmployeeModalOpen(false);
        setSalaryAccordionOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [employeeModalOpen]);

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmpName.trim() || !newEmpEmail.trim()) {
      notify(tr('Vui lòng nhập họ tên và email Google của nhân viên.', 'Please enter the employee full name and Google email.'), 'error');
      return;
    }
    setSavingEmp(true);
    try {
      const headers = await getAdminAuthHeaders();
      const payload = {
        fullName: newEmpName.trim(),
        email: newEmpEmail.trim().toLowerCase(),
        ...(newEmpBirthday.trim() ? { birthday: newEmpBirthday.trim() } : { birthday: '' }),
        position: newEmpPos,
        roleTitle: newEmpRoleTitle,
        allowedSections: Array.from(new Set([...newEmpAllowedSections, 'hr'])),
        hourlyRate: Number(newEmpHourly) || 40000,
        mealAllowancePerDay: Number(newEmpMeal) || 35000,
        baseMonthlySalary: Number(newEmpBaseSalary) || 0,
        salesCommissionPct: Number(newEmpCommPct) || 0,
        gradeLevel: Number(newEmpGrade) || 1,
        active: newEmpActive,
      };
      const url = editingEmpId
        ? `/api/hr/employees/${encodeURIComponent(editingEmpId)}`
        : '/api/hr/employees';
      const resp = await fetch(url, {
        method: editingEmpId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(d.error || tr('Không thể lưu thông tin nhân viên.', 'Could not save employee profile.'), 'error');
        return;
      }
      const previousEmail = editingEmpId
        ? hr?.employees.find((empItem) => empItem.id === editingEmpId)?.email
        : undefined;
      const savedEmp = (d as { employee?: EmployeeCompProfile }).employee;
      const syncUid = savedEmp?.uid;
      if (savedEmp && payload.email !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
        const sanitizedForFirestore: EmployeeCompProfile = isOwner
          ? savedEmp
          : {
              ...savedEmp,
              roleTitle: 'staff',
              allowedSections: (savedEmp.allowedSections || ['hr']).filter(
                (s) => s !== 'audit' && s !== 'shop' && s !== 'extensions',
              ),
            };
        try {
          await upsertHrEmployeeToFirestore(sanitizedForFirestore, previousEmail);
        } catch {
          notify(
            tr(
              'Đã lưu tạm trên máy chủ nhưng chưa đồng bộ được lên cloud — hãy bấm "Sao lưu Cloud".',
              'Saved on server but cloud sync failed — click "Cloud Backup" to retry.',
            ),
            'error',
          );
        }
      }
      if (isOwner && syncUid && payload.email !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
        if (payload.active === false) {
          if (onRevokeFirestoreAdmin && adminMembers.some((m) => m.uid === syncUid)) {
            try {
              await onRevokeFirestoreAdmin(syncUid, {
                email: payload.email,
                displayName: payload.fullName,
              });
            } catch {
              // non-fatal: server lock already blocks access immediately
            }
          }
        } else if (onSyncFirestoreAdmin) {
          try {
            await onSyncFirestoreAdmin({
              uid: syncUid,
              email: payload.email,
              displayName: payload.fullName,
              roleTitle: payload.roleTitle as RoleTitle,
              allowedSections: payload.allowedSections,
            });
          } catch {
            // non-fatal: user can click sync button to retry
          }
        }
      }
      resetEmployeeForm();
      notify(
        payload.active === false
          ? tr('Đã lưu hồ sơ & tạm khóa quyền đăng nhập cổng quản trị (đã lưu cloud).', 'Profile saved & portal login locked (synced to cloud).')
          : editingEmpId
            ? tr('Đã cập nhật hồ sơ & phân quyền nhân viên (đã đồng bộ cloud).', 'Updated employee profile & permissions (synced to cloud).')
            : tr('Đã thêm nhân viên mới và lưu bền vững trên cloud.', 'Added new employee and saved to cloud.'),
        'success',
      );
      await loadHrState();
    } finally {
      setSavingEmp(false);
    }
  };

  const handleToggleEmployeeActive = async (emp: EmployeeCompProfile) => {
    const nextActive = emp.active === false;
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/employees/${encodeURIComponent(emp.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ active: nextActive }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể thay đổi trạng thái nhân viên.', 'Could not update employee status.'), 'error');
      return;
    }
    const updatedEmp = (d as { employee?: EmployeeCompProfile }).employee;
    if (updatedEmp && emp.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      try {
        await upsertHrEmployeeToFirestore(updatedEmp);
      } catch {
        notify(tr('Đã cập nhật trạng thái nhưng chưa đồng bộ được lên cloud.', 'Updated status, but cloud sync failed.'), 'error');
      }
    }
    const targetUid = updatedEmp?.uid || emp.uid;
    if (isOwner && targetUid && emp.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      if (!nextActive) {
        if (onRevokeFirestoreAdmin && adminMembers.some((m) => m.uid === targetUid)) {
          try {
            await onRevokeFirestoreAdmin(targetUid, {
              email: emp.email,
              displayName: emp.fullName,
            });
          } catch {
            // non-fatal
          }
        }
      } else if (onSyncFirestoreAdmin) {
        const nextSections = updatedEmp?.allowedSections ?? emp.allowedSections;
        try {
          await onSyncFirestoreAdmin({
            uid: targetUid,
            email: updatedEmp?.email || emp.email,
            displayName: updatedEmp?.fullName || emp.fullName,
            roleTitle: ((updatedEmp?.roleTitle || emp.roleTitle || 'staff') as RoleTitle),
            allowedSections: Array.isArray(nextSections)
              ? Array.from(new Set([...nextSections, 'hr']))
              : undefined,
          });
        } catch {
          // non-fatal
        }
      }
    }
    notify(
      nextActive
        ? tr('Đã mở khóa & khôi phục quyền đăng nhập cổng quản trị cho nhân viên (đã lưu cloud).', 'Unlocked account & restored portal login access (saved to cloud).')
        : tr('Đã tạm khóa tài khoản & thu hồi quyền đăng nhập cổng quản trị (đã lưu cloud).', 'Locked account & revoked portal login access (saved to cloud).'),
      'info',
    );
    await loadHrState();
  };

  const handleDeleteEmployee = async (empId: string) => {
    const targetEmp = hr?.employees.find((e) => e.id === empId);
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/employees/${encodeURIComponent(empId)}`, {
      method: 'DELETE',
      headers,
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể xóa nhân viên.', 'Could not delete employee.'), 'error');
      return;
    }
    if (targetEmp?.email && targetEmp.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      try {
        await deleteHrEmployeeFromFirestore(targetEmp.email);
      } catch {
        // non-fatal
      }
    }
    if (
      isOwner &&
      targetEmp?.uid &&
      onRevokeFirestoreAdmin &&
      targetEmp.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
      adminMembers.some((m) => m.uid === targetEmp.uid)
    ) {
      try {
        await onRevokeFirestoreAdmin(targetEmp.uid, {
          email: targetEmp.email,
          displayName: targetEmp.fullName,
        });
      } catch {
        // non-fatal
      }
    }
    setConfirmDeleteEmpId(null);
    if (editingEmpId === empId) resetEmployeeForm();
    notify(tr('Đã xóa hồ sơ & thu hồi quyền truy cập nhân viên trên cloud.', 'Deleted employee profile & revoked cloud access.'), 'success');
    await loadHrState();
  };

  const handleSyncEmployeeToFirestore = async (emp: EmployeeCompProfile) => {
    if (!onSyncFirestoreAdmin || !emp.uid) return;
    setSyncingEmpId(emp.id);
    try {
      await onSyncFirestoreAdmin({
        uid: emp.uid,
        email: emp.email,
        displayName: emp.fullName,
        roleTitle: (emp.roleTitle || 'staff') as RoleTitle,
        allowedSections: Array.isArray(emp.allowedSections)
          ? Array.from(new Set([...emp.allowedSections, 'hr']))
          : undefined,
      });
    } finally {
      setSyncingEmpId(null);
    }
  };

  const handleAddAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    const selfEmp = hr?.employees.find((emp) => emp.email.toLowerCase() === (user?.email || '').toLowerCase());
    const targetEmp = isManagerOrOwner ? resolveEmpSelection(advEmpId) : selfEmp || resolveEmpSelection(advEmpId);
    if (!targetEmp) {
      notify(tr('Chưa có nhân viên nào để ghi nhận tạm ứng.', 'No employee available for salary advance.'), 'error');
      return;
    }
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/advances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        employeeId: targetEmp.id,
        employeeEmail: targetEmp.email,
        month: payMonth,
        amount: Number(advAmount) || 0,
        reason: advReason.trim() || tr('Tạm ứng giữa tháng', 'Mid-month advance'),
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể gửi yêu cầu tạm ứng lương.', 'Could not submit salary advance request.'), 'error');
      return;
    }
    setAdvReason('');
    const advStatus = d?.advance?.status;
    notify(
      advStatus === 'pending'
        ? tr(
            `Đã gửi đề nghị tạm ứng lương cho ${targetEmp.fullName} (Chờ Chủ shop/Quản lý duyệt).`,
            `Submitted salary advance request for ${targetEmp.fullName} (Pending approval).`,
          )
        : tr(`Đã ghi nhận tạm ứng cho ${targetEmp.fullName}.`, `Recorded salary advance for ${targetEmp.fullName}.`),
      'success',
    );
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleDecideAdvance = async (id: string, decision: 'approved' | 'rejected') => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/advances/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ decision }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể xử lý đơn tạm ứng.', 'Could not process advance request.'), 'error');
      return;
    }
    notify(
      decision === 'approved'
        ? tr('Đã duyệt tạm ứng & tự động trừ vào kỳ lương.', 'Approved advance & deducted from payroll.')
        : tr('Đã từ chối yêu cầu tạm ứng.', 'Rejected salary advance request.'),
      decision === 'approved' ? 'success' : 'info',
    );
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleDecideRoleKpi = async (id: string, decision: 'approved' | 'rejected') => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/kpi/${encodeURIComponent(id)}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ decision }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể xử lý KPI.', 'Could not process KPI evaluation.'), 'error');
      return;
    }
    notify(
      decision === 'approved'
        ? tr('Đã duyệt KPI vai trò & ghi nhận vào thưởng kỳ.', 'Approved role KPI & added to period bonus.')
        : tr('Đã từ chối KPI vai trò.', 'Rejected role KPI.'),
      decision === 'approved' ? 'success' : 'info',
    );
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handlePullLiveMetricsForKpi = () => {
    const delivered = adminOrders.filter((o) => o.status === 'delivered').length;
    const wrongReturns = returnRequests.filter((r) => r.reason.toLowerCase().includes('nhầm') || r.reason.toLowerCase().includes('sai')).length;
    const errRate = delivered > 0 ? Math.min(20, Math.round((wrongReturns / delivered) * 1000) / 10) : 0.4;
    if (kpiRole === 'warehouse') {
      setOrdersPacked(String(Math.max(delivered, 25)));
      setPackingErrPct(String(errRate));
    } else if (kpiRole === 'manager') {
      setMgrRev(String(liveMonthRevenue));
    }
    notify(tr('Đã đồng bộ số liệu thực tế từ hệ thống đơn hàng.', 'Synced live metrics from order system.'), 'info');
  };

  const handleEvaluateKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = resolveEmpSelection(kpiEmpId);
    if (!targetEmp) {
      notify(tr('Chưa có nhân viên nào để chấm điểm KPI.', 'No employee available for KPI evaluation.'), 'error');
      return;
    }
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/kpi/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        employeeId: targetEmp.id,
        employeeEmail: targetEmp.email,
        month: kpiMonth,
        role: kpiRole,
        ordersPacked: Number(ordersPacked) || 0,
        packingErrorRatePct: Number(packingErrPct) || 0,
        avgSlaMinutes: Number(avgSlaMin) || 10,
        csatScore: Number(csatScore) || 8.5,
        resolvedTickets: Number(resolvedTickets) || 0,
        monthlyRevenue: Number(mgrRev) || 0,
        revenueTarget: Number(mgrTarget) || 120_000_000,
        shrinkagePct: Number(mgrShrinkPct) || 0,
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể lưu điểm KPI vai trò.', 'Could not save role KPI score.'), 'error');
      return;
    }
    notify(tr(`Đã chấm & lưu điểm KPI cho ${targetEmp.fullName}.`, `Saved KPI score for ${targetEmp.fullName}.`), 'success');
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleSaveQuarterlyReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = resolveEmpSelection(qRevEmpId);
    if (!targetEmp) {
      notify(tr('Chưa có nhân viên nào để đánh giá quý.', 'No employee available for quarterly review.'), 'error');
      return;
    }
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        employeeId: targetEmp.id,
        employeeEmail: targetEmp.email,
        quarter: qRevQuarter,
        disciplineScore: Number(qRevDiscipline) || 90,
        teamworkScore: Number(qRevTeamwork) || 90,
        strengths: qRevStrengths.trim(),
        nextGoals: qRevGoals.trim(),
        promoteNow: qRevPromote,
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể lưu đánh giá năng lực quý.', 'Could not save quarterly review.'), 'error');
      return;
    }
    setQRevStrengths('');
    setQRevGoals('');
    setQRevPromote(false);
    notify(tr(`Đã lưu đánh giá quý cho ${targetEmp.fullName}.`, `Saved quarterly review for ${targetEmp.fullName}.`), 'success');
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleCreateNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/notices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        title: noticeTitle.trim(),
        content: noticeContent.trim(),
        category: noticeCategory,
        pinned: noticePinned,
        monthlyTargetRevenue: noticeCategory === 'monthly_goal' ? Number(noticeTargetRev) || 0 : undefined,
        spotBonusRule: noticeSpotRule.trim() || undefined,
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || tr('Không thể đăng thông báo.', 'Could not publish notice.'), 'error');
      return;
    }
    setNoticeTitle('');
    setNoticeContent('');
    setNoticeSpotRule('');
    notify(tr('Đã đăng thông báo nội bộ.', 'Published internal notice.'), 'success');
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleOpenEditNotice = (n: HrWorkforceState['notices'][number]) => {
    setEditingNoticeId(n.id);
    setEditNoticeTitle(n.title);
    setEditNoticeContent(n.content);
    setEditNoticeCategory(n.category);
    setEditNoticePinned(Boolean(n.pinned));
    setEditNoticeTargetRev(String(n.monthlyTargetRevenue || 150000000));
    setEditNoticeSpotRule(n.spotBonusRule || '');
  };

  const handleSaveEditedNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNoticeId) return;
    if (!editNoticeTitle.trim() || !editNoticeContent.trim()) {
      notify(tr('Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.', 'Please enter both notice title and content.'), 'error');
      return;
    }
    setSavingNoticeEdit(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/admin/announcements/${encodeURIComponent(editingNoticeId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          title: editNoticeTitle.trim(),
          content: editNoticeContent.trim(),
          category: editNoticeCategory,
          pinned: editNoticePinned,
          monthlyTargetRevenue: editNoticeCategory === 'monthly_goal' ? Number(editNoticeTargetRev) || 0 : undefined,
          spotBonusRule: editNoticeSpotRule.trim(),
        }),
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(d.error || tr('Không thể cập nhật thông báo nội bộ.', 'Could not update internal notice.'), 'error');
        return;
      }
      if (d.notice) {
        setHr((prev) =>
          prev
            ? {
                ...prev,
                notices: prev.notices.map((item) => (item.id === editingNoticeId ? d.notice : item)),
              }
            : prev,
        );
      }
      setEditingNoticeId(null);
      notify(tr('Đã lưu thay đổi thông báo lên Cloud Firestore.', 'Saved notice changes to Cloud Firestore.'), 'success');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } catch {
      notify(tr('Lỗi kết nối khi cập nhật thông báo.', 'Connection error while updating notice.'), 'error');
    } finally {
      setSavingNoticeEdit(false);
    }
  };

  const handleConfirmDeleteNotice = async () => {
    if (!deletingNotice) return;
    setDeletingNoticeBusy(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/admin/announcements/${encodeURIComponent(deletingNotice.id)}`, {
        method: 'DELETE',
        headers,
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(d.error || tr('Không thể xóa thông báo nội bộ.', 'Could not delete internal notice.'), 'error');
        return;
      }
      setHr((prev) =>
        prev
          ? {
              ...prev,
              notices: prev.notices.filter((item) => item.id !== deletingNotice.id),
            }
          : prev,
      );
      setDeletingNotice(null);
      notify(tr('Đã xóa thông báo nội bộ khỏi Cloud Firestore.', 'Deleted internal notice from Cloud Firestore.'), 'success');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } catch {
      notify(tr('Lỗi kết nối khi xóa thông báo.', 'Connection error while deleting notice.'), 'error');
    } finally {
      setDeletingNoticeBusy(false);
    }
  };

  const handleRevokeSession = async (deviceId: string) => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch(`/api/hr/sessions/${encodeURIComponent(deviceId)}/revoke`, {
      method: 'POST',
      headers,
    });
    if (resp.ok) {
      notify(tr('Đã gửi lệnh đăng xuất từ xa tới thiết bị.', 'Sent remote sign-out command to device.'), 'success');
      await loadHrState();
    }
  };

  const handleRevokeOthers = async () => {
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/sessions/revoke-others', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ currentDeviceId: adminDeviceId }),
    });
    if (resp.ok) {
      notify(tr('Đã đăng xuất toàn bộ các thiết bị khác.', 'Signed out all other devices.'), 'success');
      await loadHrState();
    }
  };

  if (loading || !hr) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        {tr('Đang tải phân hệ Nhân sự, Chấm công & Thiết bị...', 'Loading HR, Attendance & Devices...')}
      </div>
    );
  }

  const pendingReqCount = hr.leaveSwapRequests.filter((r) => r.status === 'pending').length;
  const pendingOtCount = (hr.otRequests || []).filter((r) => r.status === 'pending').length;
  const subTabs: Array<{ id: HrSubTab; label: string; icon: typeof QrCode; badge?: number }> = [
    ...(isManagerOrOwner
      ? [{ id: 'employees' as const, label: tr('Nhân viên & Phân quyền', 'Staff & Permissions'), icon: Shield, badge: hr.employees.length }]
      : []),
    { id: 'attendance', label: tr('Chấm công QR/GPS', 'QR/GPS Attendance'), icon: QrCode },
    { id: 'ot', label: tr('Tăng ca (OT)', 'Overtime (OT)'), icon: Clock, badge: pendingOtCount },
    { id: 'shifts', label: tr('Lịch ca trực', 'Shift Schedule'), icon: CalendarDays, badge: shiftCoverageIssues.length },
    { id: 'requests', label: tr('Nghỉ phép / Đổi ca', 'Leave / Shift Swap'), icon: UserCheck, badge: pendingReqCount },
    { id: 'payroll', label: tr('Lương & Phiếu PDF', 'Payroll & PDF Slips'), icon: DollarSign },
    { id: 'kpi', label: tr('KPI & Bậc lương', 'KPI & Salary Grades'), icon: Award },
    { id: 'notices', label: tr('Thông báo nội bộ', 'Internal Notices'), icon: Bell },
    { id: 'devices', label: tr('Phiên thiết bị', 'Device Sessions'), icon: Laptop, badge: hr.sessions.length },
  ];

  const activeSubTabMeta = subTabs.find((t) => t.id === subTab) || subTabs[0];
  const ActiveSubTabIcon = activeSubTabMeta.icon;
  const sortedNotices = [...hr.notices].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const monthPayslips = hr.payslips.filter((p) => p.month === payMonth);

  return (
    <div className="space-y-5">
      {/* Sticky Sub-navigation bar */}
      <div className="sticky -top-3 z-20 -mx-3 -mt-3 border-b border-slate-200 bg-[#F4F5F7] px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 lg:top-[var(--app-header-offset)] lg:mx-0 lg:mt-0 lg:border-b-0 lg:px-0 lg:py-1.5">
        {/* Mobile (< md): Compact 1-line selector opening a 2-column Bottom Sheet */}
        <button
          type="button"
          onClick={() => setMobileSubTabSheetOpen(true)}
          aria-expanded={mobileSubTabSheetOpen}
          aria-haspopup="dialog"
          className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left shadow-xs transition-colors active:bg-slate-50 md:hidden dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
        >
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#141413] text-[#D9FF00]">
              <ActiveSubTabIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-[13px] font-bold text-slate-900 dark:text-zinc-100">
              {activeSubTabMeta.label}
            </span>
            {activeSubTabMeta.badge !== undefined && activeSubTabMeta.badge > 0 && (
              <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-md bg-rose-100 px-1.5 font-mono text-[10px] font-bold text-rose-700 tabular-nums dark:bg-rose-500/20 dark:text-rose-300">
                {activeSubTabMeta.badge}
              </span>
            )}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 whitespace-nowrap dark:bg-zinc-800 dark:text-zinc-200">
            <span>{tr('Đổi mục', 'Switch')}</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
          </span>
        </button>

        {/* Desktop & Tablet (md:+): Original horizontal sub-tabs */}
        <div className="hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm md:flex md:flex-wrap md:items-center md:gap-1.5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          {subTabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#141413] text-[#D9FF00] dark:bg-[#D9FF00] dark:text-zinc-950'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.label}</span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                      active ? 'bg-[#D9FF00] text-[#141413] dark:bg-zinc-950 dark:text-[#D9FF00]' : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile HR Sub-Tab 2-Column Picker Bottom Sheet (< md) */}
      <MobileSheet
        open={mobileSubTabSheetOpen}
        onClose={() => setMobileSubTabSheetOpen(false)}
        title={tr('Chọn mục Nhân sự', 'Select HR Section')}
        subtitle={tr('Chạm để chuyển nhanh phân hệ nhân sự', 'Tap to switch HR modules quickly')}
      >
        <div className="grid grid-cols-2 gap-2.5">
          {subTabs.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setSubTab(t.id);
                  setMobileSubTabSheetOpen(false);
                }}
                className={`flex min-h-[72px] flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition-colors ${
                  active
                    ? 'border-[#141413] bg-[#141413] text-white shadow-sm dark:border-[#D9FF00]/60 dark:bg-zinc-800'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      active
                        ? 'bg-[#D9FF00] text-[#141413]'
                        : 'bg-white text-slate-700 shadow-2xs ring-1 ring-slate-200/80 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700'
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </span>
                  {t.badge !== undefined && t.badge > 0 ? (
                    <span
                      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold tabular-nums ${
                        active ? 'bg-[#D9FF00] text-[#141413]' : 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300'
                      }`}
                    >
                      {t.badge}
                    </span>
                  ) : active ? (
                    <Check className="h-4 w-4 text-[#D9FF00]" aria-hidden="true" />
                  ) : null}
                </div>
                <span className={`text-xs leading-snug ${active ? 'font-bold text-white' : 'font-semibold text-slate-900 dark:text-zinc-100'}`}>
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </MobileSheet>

      {/* 0. EMPLOYEES & GRANULAR RBAC */}
      {subTab === 'employees' && isManagerOrOwner && (
        <div className="min-w-0 space-y-4 overflow-x-hidden">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="space-y-3 border-b border-slate-100 p-4 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <h4 className="min-w-0 truncate font-display text-sm font-bold text-slate-900 sm:text-base dark:text-zinc-100">
                    {tr(`Danh sách nhân viên (${hr.employees.length})`, `Staff Directory (${hr.employees.length})`)}
                  </h4>
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {tr('Lưu Cloud', 'Cloud Synced')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openNewEmployeeModal}
                  className="hidden min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white sm:inline-flex dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {tr('Thêm nhân viên', 'Add Employee')}
                </button>
              </div>

              <p className="text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'Tài khoản đồng bộ bền vững trên Cloud, không bị mất khi cập nhật hệ thống.',
                  'Accounts stay synced in the cloud and persist across system updates.',
                )}
              </p>

              <button
                type="button"
                onClick={openNewEmployeeModal}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-4 text-sm font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white sm:hidden dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                {tr('Thêm nhân viên', 'Add Employee')}
              </button>

              {isManagerOrOwner && (
                <div className={`grid gap-2 ${isOwner ? 'grid-cols-2' : 'grid-cols-1'} sm:flex sm:flex-wrap sm:items-center`}>
                  {isOwner && (
                    <button
                      type="button"
                      disabled={cleanupBusy}
                      onClick={() => setCleanupModalOpen(true)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:border-rose-400 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                    >
                      {cleanupBusy ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      {tr('Dọn dữ liệu mẫu', 'Clean Demo Data')}
                    </button>
                  )}
                  {isManagerOrOwner && (
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={() => void handleManualCloudSync()}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-900 disabled:opacity-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${cloudSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                      {cloudSyncing ? tr('Đang đồng bộ...', 'Syncing...') : tr('Sao lưu Cloud', 'Cloud Backup')}
                    </button>
                  )}
                </div>
              )}
            </div>

            {hr.employees.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-zinc-800 dark:text-zinc-400">
                  <Users className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-800 dark:text-zinc-100">{tr('Chưa có nhân viên nào', 'No employees yet')}</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {tr('Thêm email Google của nhân viên để tự động cấp quyền truy cập.', 'Add an employee Google email to grant portal access automatically.')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewEmployeeModal}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-5 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {tr('Thêm nhân viên', 'Add Employee')}
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-3 overflow-x-hidden p-3 md:hidden">
                  {hr.employees.map((emp) => {
                    const isBootstrapRow = emp.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
                    const effectiveRole = emp.roleTitle || (emp.position === 'manager' ? 'manager' : 'staff');
                    const expectedSorted = Array.isArray(emp.allowedSections)
                      ? [...new Set([...emp.allowedSections, 'hr'])].sort().join(',')
                      : '';
                    const syncedMember = emp.uid ? adminMembers.find((m) => m.uid === emp.uid) : undefined;
                    const memberSorted = Array.isArray(syncedMember?.allowedSections)
                      ? [...new Set([...syncedMember.allowedSections, 'hr'])].sort().join(',')
                      : '';
                    const syncedInFirestore =
                      Boolean(syncedMember) &&
                      syncedMember?.roleTitle === effectiveRole &&
                      (effectiveRole === 'owner' || !expectedSorted || memberSorted === expectedSorted);
                    const canManageRow =
                      isOwner || (effectiveRole !== 'owner' && effectiveRole !== 'manager');
                    const isConfirmDel = confirmDeleteEmpId === emp.id;
                    const initialLetter =
                      emp.fullName.trim().split(/\s+/).slice(-1)[0]?.charAt(0).toUpperCase() || 'N';
                    const roleLabel =
                      effectiveRole === 'owner'
                        ? tr('Chủ sở hữu', 'Owner')
                        : effectiveRole === 'manager'
                          ? tr('Quản lý', 'Manager')
                          : getStaffPositionLabel(emp.position, language);
                    const roleMetaText =
                      effectiveRole === 'owner' ? roleLabel : `${roleLabel} · ${tr(`Bậc ${emp.gradeLevel}`, `Grade ${emp.gradeLevel}`)}`;
                    const permissionLabel =
                      effectiveRole === 'owner'
                        ? tr('Toàn quyền', 'Full Access')
                        : tr(
                            `${emp.allowedSections?.length ?? 0}/${ADMIN_PERMISSION_SECTIONS.length} mục`,
                            `${emp.allowedSections?.length ?? 0}/${ADMIN_PERMISSION_SECTIONS.length} sections`,
                          );

                    return (
                      <article
                        key={emp.id}
                        className={`min-w-0 space-y-2.5 overflow-hidden rounded-xl border p-3.5 ${
                          emp.active === false
                            ? 'border-slate-200 bg-slate-50/80 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100'
                            : 'border-slate-200 bg-white dark:bg-zinc-950/40 dark:border-zinc-800 dark:text-zinc-100'
                        }`}
                      >
                        <div className="flex min-w-0 items-start justify-between gap-2.5">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <div
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                                effectiveRole === 'owner'
                                  ? 'bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                                  : effectiveRole === 'manager'
                                    ? 'bg-blue-100 text-[#1D4ED8] dark:bg-blue-500/20 dark:text-blue-300'
                                    : 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-200'
                              }`}
                              aria-hidden="true"
                            >
                              {initialLetter}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">
                                {emp.fullName}
                              </p>
                              <p className="truncate text-xs text-slate-500 dark:text-zinc-400">{emp.email}</p>
                            </div>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                emp.active === false ? 'bg-rose-500' : 'bg-emerald-600'
                              }`}
                              aria-hidden="true"
                            />
                            {emp.active === false ? tr('Tạm khóa', 'Locked') : tr('Hoạt động', 'Active')}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                              effectiveRole === 'owner'
                                ? 'border-slate-300 bg-slate-900 text-white dark:border-zinc-600 dark:bg-zinc-100 dark:text-zinc-950'
                                : effectiveRole === 'manager'
                                  ? 'border-blue-200 bg-white text-[#1D4ED8] dark:bg-blue-500/15 dark:border-blue-500/30 dark:text-blue-300'
                                  : 'border-slate-200 bg-white text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200'
                            }`}
                          >
                            {roleMetaText}
                          </span>
                          <span className="inline-flex items-center whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200">
                            {permissionLabel}
                          </span>
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                emp.uid ? 'bg-emerald-600' : 'bg-amber-500'
                              }`}
                              aria-hidden="true"
                            />
                            {emp.uid ? tr('Đã liên kết', 'Linked') : tr('Chờ liên kết', 'Pending Link')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-zinc-800">
                          {isBootstrapRow ? (
                            <span className="text-xs font-medium text-slate-400 dark:text-zinc-500">{tr('Chủ hệ thống', 'System Owner')}</span>
                          ) : (
                            <>
                              {canManageRow && (
                                <button
                                  type="button"
                                  onClick={() => startEditEmployee(emp)}
                                  className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
                                >
                                  <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  {tr('Phân quyền', 'Permissions')}
                                </button>
                              )}
                              {canManageRow && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleEmployeeActive(emp)}
                                  className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold ${
                                    emp.active === false
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                                      : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                  }`}
                                >
                                  {emp.active === false ? (
                                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  )}
                                  {emp.active === false ? tr('Mở khóa', 'Unlock') : tr('Khóa', 'Lock')}
                                </button>
                              )}
                              {isOwner && emp.active !== false && emp.uid && !syncedInFirestore && onSyncFirestoreAdmin && (
                                <button
                                  type="button"
                                  disabled={syncingEmpId === emp.id}
                                  onClick={() => void handleSyncEmployeeToFirestore(emp)}
                                  className="inline-flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#1D4ED8]/30 bg-blue-50 px-3 text-xs font-semibold text-[#1D4ED8] disabled:opacity-50 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300"
                                >
                                  <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncingEmpId === emp.id ? 'animate-spin' : ''}`} aria-hidden="true" />
                                  {syncingEmpId === emp.id ? tr('Đang sync...', 'Syncing...') : tr('Đồng bộ', 'Sync')}
                                </button>
                              )}
                              {canManageRow && (
                                isConfirmDel ? (
                                  <div className="flex w-full items-center gap-2 pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteEmployee(emp.id)}
                                      className="inline-flex min-h-[36px] flex-1 items-center justify-center whitespace-nowrap rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
                                    >
                                      {tr('Xác nhận xóa', 'Confirm Delete')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEmpId(null)}
                                      className="inline-flex min-h-[36px] items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                                    >
                                      {tr('Hủy', 'Cancel')}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteEmpId(emp.id)}
                                    aria-label={tr(`Xóa nhân viên ${emp.fullName}`, `Delete employee ${emp.fullName}`)}
                                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-rose-200 bg-white px-2.5 text-rose-600 hover:bg-rose-50 dark:bg-zinc-800 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                                  >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                  </button>
                                )
                              )}
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                      <tr>
                        <th className="sticky left-0 z-20 min-w-[160px] bg-slate-50 px-4 py-3 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-200">
                          {tr('Nhân viên', 'Employee')}
                        </th>
                        <th className="min-w-[140px] px-4 py-3">{tr('Vai trò & Vị trí', 'Role & Position')}</th>
                        <th className="min-w-[110px] px-4 py-3">{tr('Quyền mục', 'Permissions')}</th>
                        <th className="min-w-[130px] px-4 py-3">{tr('Liên kết Google UID', 'Google UID Link')}</th>
                        <th className="min-w-[110px] px-4 py-3">{tr('Trạng thái', 'Status')}</th>
                        <th className="min-w-[120px] px-4 py-3 text-right">{tr('Thao tác', 'Actions')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                      {hr.employees.map((emp) => {
                        const isBootstrapRow = emp.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
                        const effectiveRole = emp.roleTitle || (emp.position === 'manager' ? 'manager' : 'staff');
                        const expectedSorted = Array.isArray(emp.allowedSections)
                          ? [...new Set([...emp.allowedSections, 'hr'])].sort().join(',')
                          : '';
                        const syncedMember = emp.uid ? adminMembers.find((m) => m.uid === emp.uid) : undefined;
                        const memberSorted = Array.isArray(syncedMember?.allowedSections)
                          ? [...new Set([...syncedMember.allowedSections, 'hr'])].sort().join(',')
                          : '';
                        const syncedInFirestore =
                          Boolean(syncedMember) &&
                          syncedMember?.roleTitle === effectiveRole &&
                          (effectiveRole === 'owner' || !expectedSorted || memberSorted === expectedSorted);
                        const canManageRow =
                          isOwner || (effectiveRole !== 'owner' && effectiveRole !== 'manager');
                        const isConfirmDel = confirmDeleteEmpId === emp.id;

                        return (
                          <tr
                            key={emp.id}
                            className={`group hover:bg-slate-50 dark:hover:bg-zinc-800/60 ${emp.active === false ? 'bg-slate-50/70 opacity-75 dark:bg-zinc-950/60 dark:text-zinc-100' : ''}`}
                          >
                            <td className="sticky left-0 z-10 min-w-[160px] bg-white px-4 py-3 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 dark:bg-zinc-900 dark:text-zinc-100 dark:group-hover:bg-zinc-800">
                              <p className="font-semibold text-slate-900 dark:text-zinc-100">{emp.fullName}</p>
                              <p className="text-[11px] text-slate-500 dark:text-zinc-400">{emp.email}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                  effectiveRole === 'owner'
                                    ? 'border-slate-300 bg-slate-900 text-white dark:border-zinc-600 dark:bg-zinc-100 dark:text-zinc-950'
                                    : effectiveRole === 'manager'
                                      ? 'border-blue-200 bg-blue-50 text-[#1D4ED8] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300'
                                      : 'border-slate-200 bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200'
                                }`}
                              >
                                {effectiveRole === 'owner'
                                  ? tr('Chủ sở hữu', 'Owner')
                                  : effectiveRole === 'manager'
                                    ? tr('Quản lý', 'Manager')
                                    : tr('Nhân viên', 'Staff')}
                              </span>
                              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                                {getStaffPositionLabel(emp.position, language)} · {tr(`Bậc ${emp.gradeLevel}`, `Grade ${emp.gradeLevel}`)}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-slate-700 dark:text-zinc-300">
                              {effectiveRole === 'owner'
                                ? tr('Toàn quyền', 'Full Access')
                                : tr(
                                    `${emp.allowedSections?.length ?? 0}/${ADMIN_PERMISSION_SECTIONS.length} mục`,
                                    `${emp.allowedSections?.length ?? 0}/${ADMIN_PERMISSION_SECTIONS.length} sections`,
                                  )}
                            </td>
                            <td className="px-4 py-3">
                              {emp.uid ? (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200">
                                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
                                  {tr('Đã liên kết UID', 'UID Linked')}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200">
                                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
                                  {tr('Chờ đăng nhập Google', 'Awaiting Google Sign-in')}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                disabled={isBootstrapRow || !canManageRow}
                                onClick={() => void handleToggleEmployeeActive(emp)}
                                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-slate-400 disabled:opacity-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                              >
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                    emp.active === false ? 'bg-rose-500' : 'bg-emerald-600'
                                  }`}
                                  aria-hidden="true"
                                />
                                {emp.active === false ? tr('Đã khóa', 'Locked') : tr('Hoạt động', 'Active')}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {isOwner && emp.active !== false && emp.uid && !isBootstrapRow && !syncedInFirestore && onSyncFirestoreAdmin && (
                                  <button
                                    type="button"
                                    disabled={syncingEmpId === emp.id}
                                    onClick={() => void handleSyncEmployeeToFirestore(emp)}
                                    className="inline-flex h-7 items-center gap-1 rounded border border-[#1D4ED8]/30 bg-blue-50 px-2 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-100 disabled:opacity-50 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
                                  >
                                    {syncingEmpId === emp.id ? tr('Đang đồng bộ...', 'Syncing...') : tr('Đồng bộ Firestore', 'Sync Firestore')}
                                  </button>
                                )}
                                {canManageRow && !isBootstrapRow && (
                                  <button
                                    type="button"
                                    onClick={() => startEditEmployee(emp)}
                                    className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                                  >
                                    <Pencil className="h-3 w-3" aria-hidden="true" />
                                    {tr('Sửa', 'Edit')}
                                  </button>
                                )}
                                {canManageRow && !isBootstrapRow && (
                                  isConfirmDel ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteEmployee(emp.id)}
                                        className="inline-flex h-7 items-center rounded bg-rose-600 px-2 text-[11px] font-semibold text-white hover:bg-rose-700"
                                      >
                                        {tr('Xác nhận xóa', 'Confirm')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteEmpId(null)}
                                        className="inline-flex h-7 items-center rounded border border-slate-200 px-2 text-[11px] text-slate-600 dark:border-zinc-700 dark:text-zinc-300"
                                      >
                                        {tr('Hủy', 'Cancel')}
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEmpId(emp.id)}
                                      className="inline-flex h-7 items-center gap-1 rounded border border-rose-200 bg-white px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 dark:bg-zinc-800 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/15"
                                    >
                                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                                      {tr('Xóa', 'Delete')}
                                    </button>
                                  )
                                )}
                                {isBootstrapRow && (
                                  <span className="text-[11px] font-medium text-slate-400 dark:text-zinc-500">{tr('Chủ hệ thống', 'System Owner')}</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {employeeModalOpen && (
            <BodyPortal>
              <div
                role="dialog"
                aria-modal="true"
                aria-label={editingEmpId ? tr('Chỉnh sửa nhân viên', 'Edit Employee') : tr('Thêm nhân viên', 'Add Employee')}
                className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
                onClick={() => {
                  setEmployeeModalOpen(false);
                  setSalaryAccordionOpen(false);
                }}
              >
                <div
                  className="soi-sheet-in flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-2xl dark:bg-zinc-900 dark:text-zinc-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5 dark:border-zinc-800">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                        {editingEmpId ? tr('Chỉnh sửa nhân viên', 'Edit Employee') : tr('Thêm nhân viên', 'Add Employee')}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                        {tr('Đăng nhập đúng email Google để tự động liên kết quyền.', 'Sign in with this Google email to auto-link permissions.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEmployeeModalOpen(false);
                        setSalaryAccordionOpen(false);
                      }}
                      aria-label={tr('Đóng biểu mẫu nhân viên', 'Close employee form')}
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    >
                      <X className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>

                  <form
                    id="hr-employee-form"
                    onSubmit={handleSaveEmployee}
                    className="flex min-h-0 flex-1 flex-col"
                  >
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-4 text-xs sm:px-5">
                      <div className="space-y-3">
                        <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                          {tr('Họ và tên *', 'Full name *')}
                          <input
                            required
                            value={newEmpName}
                            onChange={(e) => setNewEmpName(e.target.value)}
                            placeholder={tr('Nhập họ và tên nhân viên', 'Enter employee full name')}
                            className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-normal text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                          />
                        </label>
                        <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                          {tr('Email Google *', 'Google Email *')}
                          <input
                            required
                            type="email"
                            autoCapitalize="none"
                            autoCorrect="off"
                            value={newEmpEmail}
                            onChange={(e) => setNewEmpEmail(e.target.value)}
                            placeholder={tr('nhanvien@gmail.com', 'staff@gmail.com')}
                            className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-normal text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                            {tr('Vị trí', 'Position')}
                            <select
                              value={newEmpPos}
                              onChange={(e) => setNewEmpPos(e.target.value as 'cashier' | 'packer' | 'support' | 'manager')}
                              className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 text-base font-medium text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                            >
                              <option value="cashier">{tr('Thu ngân / Bán hàng', 'Cashier / Sales')}</option>
                              <option value="packer">{tr('Đóng gói / Kho', 'Packing / Warehouse')}</option>
                              <option value="support">{tr('CSKH', 'Customer Support')}</option>
                              <option value="manager">{tr('Quản lý vận hành', 'Operations Manager')}</option>
                            </select>
                          </label>
                          <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                            {tr('Vai trò', 'Role')}
                            <select
                              value={newEmpRoleTitle}
                              onChange={(e) => setNewEmpRoleTitle(e.target.value as 'staff' | 'manager' | 'owner')}
                              className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 text-base font-medium text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                            >
                              <option value="staff">{tr('Nhân viên', 'Staff')}</option>
                              {isOwner && <option value="manager">{tr('Quản lý', 'Manager')}</option>}
                              {isOwner && <option value="owner">{tr('Chủ sở hữu', 'Owner')}</option>}
                            </select>
                          </label>
                        </div>
                      </div>

                      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                        <button
                          type="button"
                          aria-expanded={salaryAccordionOpen}
                          onClick={() => setSalaryAccordionOpen((prev) => !prev)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold text-slate-800 hover:bg-slate-100/70 dark:text-zinc-200 dark:hover:bg-zinc-800/60"
                        >
                          <span>{tr('Cài đặt lương & ngày sinh', 'Compensation & Birthday Settings')}</span>
                          {salaryAccordionOpen ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden="true" />
                          )}
                        </button>
                        {salaryAccordionOpen && (
                          <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-white p-3.5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                            <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                              {tr('Lương/giờ (đ)', 'Hourly rate (VND)')}
                              <input
                                type="number"
                                min={0}
                                value={newEmpHourly}
                                onChange={(e) => setNewEmpHourly(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                              {tr('Ăn trưa/ngày (đ)', 'Meal allowance/day (VND)')}
                              <input
                                type="number"
                                min={0}
                                value={newEmpMeal}
                                onChange={(e) => setNewEmpMeal(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                              {tr('Lương cơ bản (đ)', 'Base salary (VND)')}
                              <input
                                type="number"
                                min={0}
                                value={newEmpBaseSalary}
                                onChange={(e) => setNewEmpBaseSalary(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                              {tr('Hoa hồng (%)', 'Commission (%)')}
                              <input
                                type="number"
                                min={0}
                                max={30}
                                step="0.5"
                                value={newEmpCommPct}
                                onChange={(e) => setNewEmpCommPct(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                              {tr('Bậc lương', 'Salary grade')}
                              <select
                                value={newEmpGrade}
                                onChange={(e) => setNewEmpGrade(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-medium text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                              >
                                {[1, 2, 3, 4, 5].map((lv) => (
                                  <option key={lv} value={lv}>{tr(`Bậc ${lv}`, `Grade ${lv}`)}</option>
                                ))}
                              </select>
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700 dark:text-zinc-300">
                              {tr('Ngày sinh', 'Birthday')}
                              <input
                                type="date"
                                value={newEmpBirthday}
                                onChange={(e) => setNewEmpBirthday(e.target.value)}
                                className="ot-ios-input mt-1 box-border block min-h-[44px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal text-slate-900 sm:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                              />
                            </label>
                          </div>
                        )}
                      </div>

                      {newEmpRoleTitle !== 'owner' && (() => {
                        const currentSorted = [...new Set([...newEmpAllowedSections, 'hr'])].sort().join(',');
                        const presetKeys = Object.keys(ROLE_PERMISSION_PRESETS) as Array<keyof typeof ROLE_PERMISSION_PRESETS>;
                        const visiblePresetKeys = presetKeys.filter(
                          (key) => isOwner || ROLE_PERMISSION_PRESETS[key].roleTitle === 'staff',
                        );
                        const activePresetKey = visiblePresetKeys.find((key) => {
                          const preset = ROLE_PERMISSION_PRESETS[key];
                          const presetSorted = [...new Set([...preset.sections, 'hr'])].sort().join(',');
                          return preset.roleTitle === newEmpRoleTitle && presetSorted === currentSorted;
                        });
                        const permissionGroups: Array<{
                          key: 'Bán hàng' | 'Kho & Sản phẩm' | 'Nội dung & Đánh giá' | 'Nhân sự & Hệ thống';
                          title: string;
                        }> = [
                          { key: 'Bán hàng', title: tr('Bán hàng', 'Sales') },
                          { key: 'Kho & Sản phẩm', title: tr('Kho & Sản phẩm', 'Inventory & Products') },
                          { key: 'Nội dung & Đánh giá', title: tr('Nội dung & CSKH', 'Content & Support') },
                          { key: 'Nhân sự & Hệ thống', title: tr('Nhân sự & Hệ thống', 'HR & System') },
                        ];

                        return (
                          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                                  {tr('Mẫu quyền nhanh', 'Quick Permission Presets')}
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-zinc-400">
                                  {tr(
                                    `${new Set([...newEmpAllowedSections, 'hr']).size}/${ADMIN_PERMISSION_SECTIONS.length} quyền`,
                                    `${new Set([...newEmpAllowedSections, 'hr']).size}/${ADMIN_PERMISSION_SECTIONS.length} permissions`,
                                  )}
                                </span>
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {visiblePresetKeys.map((key) => {
                                  const preset = ROLE_PERMISSION_PRESETS[key];
                                  const isActive = activePresetKey === key;
                                  return (
                                    <button
                                      key={key}
                                      type="button"
                                      onClick={() => applyPermissionPreset(key)}
                                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                                        isActive
                                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-xs'
                                          : 'border-slate-300 bg-white text-slate-800 hover:border-[#1D4ED8] hover:text-[#1D4ED8] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-blue-500'
                                      }`}
                                    >
                                      <span className="min-w-0 flex-1 break-words">
                                        {language === 'en' ? preset.labelEn : preset.label}
                                      </span>
                                      {isActive && (
                                        <span className="shrink-0 whitespace-nowrap rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                          {tr('Đang chọn', 'Selected')}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                              {permissionGroups.map((group) => {
                                const items = ADMIN_PERMISSION_SECTIONS.filter((s) => s.group === group.key);
                                const editableIds = items
                                  .filter((opt) => {
                                    const lockedForManager =
                                      !isOwner && (opt.id === 'audit' || opt.id === 'shop' || opt.id === 'extensions');
                                    return !lockedForManager && opt.id !== 'hr';
                                  })
                                  .map((opt) => opt.id);
                                const enabledCount = items.filter(
                                  (opt) => opt.id === 'hr' || newEmpAllowedSections.includes(opt.id),
                                ).length;
                                const allEditableSelected =
                                  editableIds.length > 0 && editableIds.every((id) => newEmpAllowedSections.includes(id));

                                const handleSelectGroup = () => {
                                  setNewEmpAllowedSections((prev) => Array.from(new Set([...prev, 'hr', ...editableIds])));
                                };
                                const handleClearGroup = () => {
                                  const removeSet = new Set(editableIds);
                                  setNewEmpAllowedSections((prev) =>
                                    Array.from(new Set(['hr', ...prev.filter((id) => !removeSet.has(id))])),
                                  );
                                };

                                return (
                                  <section
                                    key={group.key}
                                    className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 bg-slate-50/80 px-2.5 py-2 dark:bg-zinc-800/70 dark:border-zinc-800 dark:text-zinc-100">
                                      <div className="flex min-w-0 items-center gap-1.5">
                                        <h4 className="truncate text-xs font-bold text-slate-900 dark:text-zinc-100">{group.title}</h4>
                                        <span className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1D4ED8] dark:bg-zinc-900 dark:border-zinc-700 dark:text-blue-400">
                                          {enabledCount}/{items.length}
                                        </span>
                                      </div>
                                      {editableIds.length > 0 && (
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            disabled={allEditableSelected}
                                            onClick={handleSelectGroup}
                                            className="min-h-[28px] whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-40 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                                          >
                                            {tr('Chọn hết', 'Select all')}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={enabledCount === (items.some((opt) => opt.id === 'hr') ? 1 : 0)}
                                            onClick={handleClearGroup}
                                            className="min-h-[28px] whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:border-rose-400 hover:text-rose-700 disabled:opacity-40 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200"
                                          >
                                            {tr('Bỏ hết', 'Clear')}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                    <div className="grid grid-cols-1 gap-1.5 p-2">
                                      {items.map((opt) => {
                                        const lockedForManager =
                                          !isOwner && (opt.id === 'audit' || opt.id === 'shop' || opt.id === 'extensions');
                                        const forced = opt.id === 'hr';
                                        const checked = forced || newEmpAllowedSections.includes(opt.id);
                                        const disabled = forced || lockedForManager;
                                        return (
                                          <button
                                            key={opt.id}
                                            type="button"
                                            role="switch"
                                            aria-checked={checked}
                                            disabled={disabled}
                                            onClick={() => togglePermissionSection(opt.id)}
                                            className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                                              lockedForManager
                                                ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-600'
                                                : checked
                                                  ? 'border-[#1D4ED8]/45 bg-blue-50/80 font-semibold text-[#1E3A8A] dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-200'
                                                  : 'border-slate-200 bg-white font-medium text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800'
                                            }`}
                                          >
                                            <span className="min-w-0 flex-1 break-words leading-snug">
                                              {language === 'en' ? opt.labelEn : opt.label}
                                            </span>
                                            <span
                                              className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                                lockedForManager
                                                  ? 'bg-slate-100 text-slate-400 dark:bg-zinc-800 dark:text-zinc-600'
                                                  : checked
                                                    ? 'bg-[#1D4ED8] text-white'
                                                    : 'bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-400'
                                              }`}
                                            >
                                              {lockedForManager
                                                ? tr('Khóa', 'Locked')
                                                : forced
                                                  ? tr('Mặc định', 'Default')
                                                  : checked
                                                    ? tr('Bật', 'On')
                                                    : tr('Tắt', 'Off')}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </section>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-800 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-200">
                        <input
                          type="checkbox"
                          checked={newEmpActive}
                          onChange={(e) => setNewEmpActive(e.target.checked)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#1D4ED8] dark:border-zinc-700 dark:bg-zinc-950"
                        />
                        <span>{tr('Cho phép đăng nhập cổng quản trị', 'Allow Admin Portal sign-in')}</span>
                      </label>
                    </div>

                    <div className="grid shrink-0 grid-cols-2 gap-2.5 border-t border-slate-100 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 sm:flex sm:items-center sm:justify-end sm:px-5">
                      <button
                        type="button"
                        onClick={() => {
                          setEmployeeModalOpen(false);
                          setSalaryAccordionOpen(false);
                        }}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                      >
                        {tr('Hủy', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={savingEmp}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#141413] px-5 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-60 sm:w-auto dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
                      >
                        {savingEmp ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                        ) : (
                          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {savingEmp
                          ? tr('Đang lưu...', 'Saving...')
                          : editingEmpId
                            ? tr('Lưu thay đổi', 'Save Changes')
                            : tr('Thêm nhân viên', 'Add Employee')}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </BodyPortal>
          )}

          {/* Owner Admin Portal Passcode settings (consolidated from former roles tab) */}
          {isBootstrapAdmin && onSavePasscode && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" aria-hidden="true" />
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {tr('Mật khẩu riêng Cổng quản lý', 'Admin Portal Passcode')}
                </h4>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-400">
                {gateSource === 'env'
                  ? tr(
                      'Mật khẩu hiện đang được quản lý qua biến môi trường ADMIN_PORTAL_PASSCODE.',
                      'Passcode is currently managed via the ADMIN_PORTAL_PASSCODE environment variable.',
                    )
                  : tr(
                      'Lớp khóa bảo mật hiển thị trước bước đăng nhập Google. Khi đổi mật khẩu mới, toàn bộ phiên đang mở trên thiết bị khác sẽ bị khóa lại.',
                      'Security gate shown before Google Sign-in. Changing it locks out all active sessions on other devices.',
                    )}
              </p>
              {gateSource !== 'env' && (
                <form onSubmit={onSavePasscode} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="password"
                    value={newPasscode}
                    onChange={(e) => onNewPasscodeChange?.(e.target.value)}
                    placeholder={tr('Mật khẩu mới (≥6 ký tự)', 'New passcode (≥6 chars)')}
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <input
                    type="password"
                    value={confirmPasscode}
                    onChange={(e) => onConfirmPasscodeChange?.(e.target.value)}
                    placeholder={tr('Xác nhận mật khẩu mới', 'Confirm new passcode')}
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <button
                    type="submit"
                    disabled={passcodeSaving}
                    className="h-10 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                  >
                    {passcodeSaving ? tr('Đang cập nhật...', 'Updating...') : tr('Cập nhật mật khẩu cổng', 'Update Portal Passcode')}
                  </button>
                  {passcodeError && (
                    <p className="sm:col-span-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-300">
                      {passcodeError}
                    </p>
                  )}
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {/* 1. ATTENDANCE: 30s Rotating QR + GPS Geofence */}
      {subTab === 'attendance' && (() => {
        const vnToday = getVietnamNow(new Date(), language);
        const activeAttEmp =
          hr.employees.find((e) => e.id === attEmployeeId) ||
          hr.employees.find((e) => e.email.toLowerCase() === (user?.email || '').toLowerCase()) ||
          hr.employees[0] ||
          null;
        const attStatus = deriveAttendanceStatus(
          hr.attendance,
          vnToday.dateStr,
          activeAttEmp?.id,
          activeAttEmp?.email || user?.email || '',
          language,
        );
        const attBadgeClass =
          attStatus.state === 'working'
            ? 'border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
            : attStatus.state === 'completed'
              ? 'border-blue-200 bg-blue-100 text-[#1D4ED8] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300'
              : 'border-slate-300/70 bg-slate-200/80 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200';

        return (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Web chấm công riêng', 'Dedicated Attendance Web')} (<span className="font-mono text-xs">/cham-cong</span>)
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-zinc-400">
                {tr('Trang chấm công dùng trên điện thoại cho nhân viên.', 'Mobile attendance check-in page for staff.')}
              </p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-auto sm:min-w-[240px]">
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/cham-cong`;
                  void navigator.clipboard
                    .writeText(url)
                    .then(() => notify(tr('Đã sao chép link /cham-cong.', 'Copied /cham-cong link.'), 'success'))
                    .catch(() => notify(url, 'info'));
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                {tr('Sao chép link', 'Copy Link')}
              </button>
              <button
                type="button"
                onClick={() => {
                  window.history.pushState({}, '', '/cham-cong');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                  window.scrollTo({ top: 0 });
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-slate-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
              >
                {tr('Mở trang riêng', 'Open Page')}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Dynamic 30s QR Kiosk */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-zinc-800">
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {tr('Mã QR chấm công động', 'Dynamic Attendance QR')}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                  {tr('Tự đổi mỗi 30 giây để nhân viên quét tại quầy.', 'Rotates every 30 seconds for counter scanning.')}
                </p>
              </div>
              <span className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-[#D9FF00] tabular-nums dark:bg-zinc-800">
                {String(qrSecondsLeft).padStart(2, '0')}s
              </span>
            </div>

            <div className="mt-4 flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:bg-zinc-950/70 dark:border-zinc-800 dark:text-zinc-100">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={tr('Mã QR chấm công động 30 giây', '30-second dynamic attendance QR code')}
                  className="h-44 w-44 rounded-xl border border-slate-200 bg-white p-1.5"
                />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-xs text-slate-400 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-400">
                  {tr('Đang tạo QR...', 'Generating QR...')}
                </div>
              )}
              <div className="mt-3 flex w-full min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 pl-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <span className="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-slate-900 dark:text-zinc-100">
                  {qrToken || '...'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAttMethod('qr');
                    setAttQrInput(qrToken);
                    notify(tr('Đã điền mã QR hiện tại vào ô chấm công.', 'Filled current QR code into attendance input.'), 'info');
                  }}
                  className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                >
                  {tr('Dùng mã này', 'Use Code')}
                </button>
              </div>
            </div>

            {isManagerOrOwner && (
              <form onSubmit={handleSaveGpsConfig} className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-xs dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 font-bold text-slate-800 dark:text-zinc-200">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
                    <span className="truncate">{tr('Tọa độ GPS & Bán kính shop', 'Store GPS & Geofence Radius')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => detectBrowserGps('shop_cfg')}
                    className="shrink-0 whitespace-nowrap font-semibold text-[#1D4ED8] underline dark:text-blue-400"
                  >
                    {tr('Lấy vị trí hiện tại', 'Use Current Location')}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="min-w-0 text-slate-700 dark:text-zinc-300">
                    {tr('Vĩ độ (Lat)', 'Latitude')}
                    <input value={cfgLat} onChange={(e) => setCfgLat(e.target.value)} className="mt-1 min-h-[42px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 font-mono text-base text-slate-900 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                  </label>
                  <label className="min-w-0 text-slate-700 dark:text-zinc-300">
                    {tr('Kinh độ (Lng)', 'Longitude')}
                    <input value={cfgLng} onChange={(e) => setCfgLng(e.target.value)} className="mt-1 min-h-[42px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 font-mono text-base text-slate-900 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                  </label>
                  <label className="min-w-0 text-slate-700 dark:text-zinc-300">
                    {tr('Bán kính (m)', 'Radius (m)')}
                    <input type="number" min={25} max={5000} value={cfgRadius} onChange={(e) => setCfgRadius(e.target.value)} className="mt-1 min-h-[42px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 font-mono text-base text-slate-900 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={savingCfg}
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white font-semibold text-slate-800 transition-colors hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  {savingCfg ? tr('Đang lưu...', 'Saving...') : tr('Lưu tọa độ GPS shop', 'Save Store GPS Coordinates')}
                </button>
              </form>
            )}
          </div>

          {/* Staff Check-In / Out Form + History */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <div className="space-y-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                    {tr('Chấm công ca trực', 'Shift Attendance')}
                  </h3>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-zinc-400">
                    {vnToday.timeStr} · {vnToday.displayDate}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${attBadgeClass}`}>
                  {attStatus.state === 'idle' ? <Clock className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  {attStatus.badgeText}
                </span>
              </div>

              {isManagerOrOwner && hr.employees.length > 0 ? (
                <label className="block min-w-0 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Nhân viên (Quản lý có thể chọn hộ)', 'Employee (Managers can select on behalf)')}
                  <select
                    value={activeAttEmp?.id || ''}
                    onChange={(e) => setAttEmployeeId(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-base font-medium text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  >
                    {hr.employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({getStaffPositionLabel(emp.position, language)})
                      </option>
                    ))}
                  </select>
                </label>
              ) : activeAttEmp ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm dark:bg-zinc-950 dark:text-zinc-100">
                  <span className="text-slate-500 dark:text-zinc-400">{tr('Nhân viên', 'Employee')}</span>
                  <span className="truncate font-bold text-slate-900 dark:text-zinc-100">{activeAttEmp.fullName}</span>
                </div>
              ) : null}

              {/* Shift Quick Selector */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  {attStatus.openRecord ? tr('Ca đang mở', 'Active shift') : tr('Chọn nhanh ca làm việc', 'Quick select shift')}
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {SHIFT_QUICK_OPTIONS.map((opt) => {
                    const activeShift = attStatus.openRecord ? attStatus.openRecord.shift : attShift;
                    const selected = activeShift === opt.id;
                    const disabled = Boolean(attStatus.openRecord);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setAttShift(opt.id)}
                        className={`flex min-h-[44px] items-center justify-center rounded-xl border text-sm font-semibold transition-colors ${
                          selected
                            ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200'
                        } ${disabled && !selected ? 'opacity-40' : ''}`}
                      >
                        {getShiftShortLabel(opt.id, language)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Method 2-Column Segmented Control */}
              <div
                role="group"
                aria-label={tr('Phương thức chấm công', 'Attendance method')}
                className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-zinc-800 dark:text-zinc-100"
              >
                <button
                  type="button"
                  aria-pressed={attMethod === 'qr'}
                  onClick={() => setAttMethod('qr')}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors sm:text-sm ${
                    attMethod === 'qr'
                      ? 'bg-white text-[#1D4ED8] shadow-xs dark:bg-zinc-900 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-zinc-100'
                  }`}
                >
                  <QrCode className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">QR 30s</span>
                </button>
                <button
                  type="button"
                  aria-pressed={attMethod === 'gps'}
                  onClick={() => setAttMethod('gps')}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors sm:text-sm ${
                    attMethod === 'gps'
                      ? 'bg-white text-[#1D4ED8] shadow-xs dark:bg-zinc-900 dark:text-blue-400'
                      : 'text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-zinc-100'
                  }`}
                >
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">{tr('GPS Shop', 'Store GPS')}</span>
                </button>
              </div>

              {attMethod === 'qr' ? (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                  <input
                    value={attQrInput}
                    onChange={(e) => setAttQrInput(e.target.value.toUpperCase())}
                    placeholder={tr('Nhập mã QR 30 giây tại quầy...', 'Enter 30-second counter QR code...')}
                    className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:flex">
                    <button
                      type="button"
                      onClick={() => setAttScannerOpen(true)}
                      className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
                    >
                      <Camera className="h-4 w-4 shrink-0" />
                      {tr('Quét QR bằng camera', 'Scan QR with Camera')}
                    </button>
                    {isManagerOrOwner && qrToken && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttQrInput(qrToken);
                          notify(tr('Đã điền nhanh mã QR quầy hiện tại.', 'Filled current counter QR code.'), 'info');
                        }}
                        className="inline-flex min-h-[46px] shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                      >
                        {tr(`Điền nhanh (${qrSecondsLeft}s)`, `Quick Fill (${qrSecondsLeft}s)`)}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr(`Bán kính cho phép: ${hr.config.geofenceRadiusMeters}m`, `Allowed radius: ${hr.config.geofenceRadiusMeters}m`)}
                    </span>
                    <button
                      type="button"
                      onClick={() => detectBrowserGps('staff')}
                      className="font-bold text-[#1D4ED8] underline dark:text-blue-400"
                    >
                      {tr('Lấy vị trí GPS', 'Get GPS Location')}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={attLat}
                      onChange={(e) => setAttLat(e.target.value)}
                      placeholder={tr('Lat (vd: 10.776889)', 'Lat (e.g. 10.776889)')}
                      className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                    <input
                      value={attLng}
                      onChange={(e) => setAttLng(e.target.value)}
                      placeholder={tr('Lng (vd: 106.700806)', 'Lng (e.g. 106.700806)')}
                      className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 font-mono text-base text-slate-900 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </div>
                </div>
              )}

              {/* Collapsible optional note */}
              <div>
                <button
                  type="button"
                  aria-expanded={attNoteOpen}
                  onClick={() => setAttNoteOpen((v) => !v)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                >
                  {attNoteOpen ? (
                    <>
                      <ChevronUp className="h-4 w-4" />
                      {tr('Ẩn ghi chú', 'Hide note')}
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      {tr('Thêm ghi chú (tùy chọn)', 'Add note (optional)')}
                    </>
                  )}
                </button>
                {attNoteOpen && (
                  <input
                    value={attNote}
                    onChange={(e) => setAttNote(e.target.value)}
                    placeholder={tr('Ghi chú ca trực (nếu có)...', 'Shift note (optional)...')}
                    className="mt-1 min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                )}
              </div>

              {/* Single state-driven primary action button */}
              <div className="pt-1">
                <button
                  type="button"
                  disabled={attBusy || !activeAttEmp}
                  onClick={() =>
                    void handleAttendanceAction(attStatus.action, {
                      employeeId: activeAttEmp?.id,
                      shift: attStatus.openRecord?.shift || attShift,
                    })
                  }
                  className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold tracking-wide text-white shadow-sm transition-colors disabled:opacity-50 sm:text-base ${
                    attStatus.action === 'checkout'
                      ? 'bg-orange-600 hover:bg-orange-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {attStatus.action === 'checkout' ? (
                    <LogOut className="h-5 w-5 shrink-0" />
                  ) : (
                    <LogIn className="h-5 w-5 shrink-0" />
                  )}
                  <span>{attBusy ? tr('Đang xử lý...', 'Processing...') : attStatus.actionLabel}</span>
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-800 dark:bg-zinc-800/70 dark:border-zinc-800 dark:text-zinc-100">
                {tr(`Nhật ký chấm công gần đây (${hr.attendance.length})`, `Recent Attendance Log (${hr.attendance.length})`)}
              </div>

              {/* Mobile vertical cards (< md) — zero text clipping */}
              <div className="divide-y divide-slate-100 md:hidden dark:divide-zinc-800">
                {hr.attendance.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-400 dark:text-zinc-500">
                    {tr('Chưa có lượt chấm công nào.', 'No attendance records yet.')}
                  </p>
                ) : (
                  hr.attendance.slice(0, 15).map((a) => (
                    <article key={a.id} className="space-y-1.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-slate-900 dark:text-zinc-100">{a.employeeName}</p>
                        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                          {a.method === 'qr' ? 'QR 30s' : `GPS (${a.distanceMeters ?? 0}m)`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        <span className="font-mono tabular-nums">{a.date}</span> · {getShiftShortLabel(a.shift, language)}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1 text-sm">
                        <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-zinc-100">
                          {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : tr('Đang làm', 'Working')}
                        </span>
                        <span className={`font-mono text-xs font-semibold tabular-nums ${a.lateMinutes > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {a.lateMinutes > 0 ? tr(`Trễ ${a.lateMinutes}p`, `Late ${a.lateMinutes}m`) : tr('Đúng giờ', 'On time')}
                          {a.workedHours > 0 ? ` · ${a.workedHours}h` : ''}
                        </span>
                      </div>
                    </article>
                  ))
                )}
              </div>

              {/* Desktop table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[580px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                    <tr>
                      <th className="px-3 py-2.5">{tr('Nhân viên', 'Employee')}</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">{tr('Ngày · Ca', 'Date · Shift')}</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">{tr('Vào → Ra', 'In → Out')}</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">{tr('Xác thực', 'Method')}</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">{tr('Đi muộn / Giờ', 'Late / Hours')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {hr.attendance.slice(0, 15).map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-zinc-800/60">
                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-zinc-100">{a.employeeName}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-700 dark:text-zinc-300">
                          <span className="font-mono tabular-nums">{a.date}</span> · {getShiftShortLabel(a.shift, language)}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap text-slate-900 dark:text-zinc-100">
                          {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : tr('Đang làm', 'Working')}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap text-slate-600 dark:text-zinc-400">
                          {a.method === 'qr' ? 'QR 30s' : `GPS (${a.distanceMeters ?? 0}m)`}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${a.lateMinutes > 0 ? 'font-bold text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {a.lateMinutes > 0 ? tr(`Trễ ${a.lateMinutes}p`, `Late ${a.lateMinutes}m`) : tr('Đúng giờ', 'On time')}
                          {a.workedHours > 0 ? ` · ${a.workedHours}h` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          </div>
        </div>
        );
      })()}

      {/* 1B. OT REPORTS (50K/HOUR) & TELEGRAM 1-TAP APPROVAL */}
      {subTab === 'ot' && (
        <OtRequestPanel
          otRequests={hr.otRequests || []}
          otHourlyRate={hr.config?.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE}
          employees={hr.employees}
          defaultEmployeeId={
            hr.employees.find((e) => e.email.toLowerCase() === (user?.email || '').toLowerCase())?.id || ''
          }
          currentUserEmail={user?.email || ''}
          isManagerOrOwner={isManagerOrOwner}
          showAdminControls={isManagerOrOwner}
          hrConfig={hr.config}
          getAuthHeaders={getAdminAuthHeaders}
          onRefresh={loadHrState}
          onSyncCloud={syncWorkforceCloudBestEffort}
          notify={notify}
        />
      )}

      {/* 2. UNIFIED WEEKLY SHIFT SCHEDULE + LEAVE/SWAP */}
      {subTab === 'shifts' && (() => {
        const selfEmp = hr.employees.find(
          (emp) => emp.email.trim().toLowerCase() === (user?.email || '').trim().toLowerCase(),
        );
        const rosterForNorm = hr.employees.map((emp) => ({
          id: emp.id,
          name: emp.fullName,
          email: emp.email,
        }));
        const requesterId = isManagerOrOwner ? attEmployeeId : selfEmp?.id || attEmployeeId;
        const selectedRequesterEmp = hr.employees.find((emp) => emp.id === requesterId);
        const canonicalRequesterName = isManagerOrOwner && selectedRequesterEmp
          ? selectedRequesterEmp.fullName
          : normalizeDisplayName({
              employees: rosterForNorm,
              email: user?.email,
              uid: user?.uid,
              fallbackName: user?.displayName,
            });
        return (
          <div className="space-y-4">
            <UnifiedWeeklySchedule
              employees={hr.employees}
              shifts={hr.shifts}
              shiftCoverageIssues={shiftCoverageIssues}
              vnTodayIso={vnTodayIso}
              selectedWeekStartIso={selectedWeekStartIso}
              selectedDateIso={selectedDateIso}
              onSelectWeekStart={handleSelectWeekStart}
              onSelectDate={setSelectedDateIso}
              onJumpToday={handleJumpToday}
              canManage={isManagerOrOwner}
              currentUserEmail={user?.email || ''}
              currentUserId={selfEmp?.id || user?.uid}
              otHourlyRate={hr.config?.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE}
              shiftAssignDate={shiftAssignDate}
              shiftAssignSlot={shiftAssignSlot}
              shiftAssignEmpId={shiftAssignEmpId}
              shiftAssignPos={shiftAssignPos}
              onShiftAssignDateChange={setShiftAssignDate}
              onShiftAssignSlotChange={setShiftAssignSlot}
              onShiftAssignEmpIdChange={setShiftAssignEmpId}
              onShiftAssignPosChange={setShiftAssignPos}
              onAddShift={(e) => void handleAddShift(e)}
              onDeleteShift={(shiftId) => void handleDeleteShift(shiftId)}
              onSyncCalendar={isManagerOrOwner ? () => void requestSyncWeekToCalendar() : undefined}
              onQuickRequestForSlot={handleQuickRequestForSlot}
            />
            <LeaveSwapSection
              employees={hr.employees}
              requests={hr.leaveSwapRequests}
              canManage={isManagerOrOwner}
              requesterName={canonicalRequesterName}
              requesterEmployeeId={requesterId}
              reqType={reqType}
              reqDate={reqDate}
              reqShift={reqShift}
              reqTargetEmpId={reqTargetEmpId}
              reqReason={reqReason}
              onReqTypeChange={setReqType}
              onReqRequesterChange={setAttEmployeeId}
              onReqDateChange={setReqDate}
              onReqShiftChange={setReqShift}
              onReqTargetEmpChange={setReqTargetEmpId}
              onReqReasonChange={setReqReason}
              onSubmit={(e) => void handleSubmitLeaveSwap(e)}
              onDecide={(id, decision) => void handleDecideRequest(id, decision)}
            />
          </div>
        );
      })()}

      {/* 3. LEAVE / SHIFT SWAP WORKFLOW WITH 1-TAP AUTO-SCHEDULE UPDATE */}
      {subTab === 'requests' && (() => {
        const selfEmp = hr.employees.find(
          (emp) => emp.email.trim().toLowerCase() === (user?.email || '').trim().toLowerCase(),
        );
        const rosterForNorm = hr.employees.map((emp) => ({
          id: emp.id,
          name: emp.fullName,
          email: emp.email,
        }));
        const requesterId = isManagerOrOwner ? attEmployeeId : selfEmp?.id || attEmployeeId;
        const selectedRequesterEmp = hr.employees.find((emp) => emp.id === requesterId);
        const canonicalRequesterName = isManagerOrOwner && selectedRequesterEmp
          ? selectedRequesterEmp.fullName
          : normalizeDisplayName({
              employees: rosterForNorm,
              email: user?.email,
              uid: user?.uid,
              fallbackName: user?.displayName,
            });
        return (
          <LeaveSwapSection
            employees={hr.employees}
            requests={hr.leaveSwapRequests}
            canManage={isManagerOrOwner}
            requesterName={canonicalRequesterName}
            requesterEmployeeId={requesterId}
            reqType={reqType}
            reqDate={reqDate}
            reqShift={reqShift}
            reqTargetEmpId={reqTargetEmpId}
            reqReason={reqReason}
            onReqTypeChange={setReqType}
            onReqRequesterChange={setAttEmployeeId}
            onReqDateChange={setReqDate}
            onReqShiftChange={setReqShift}
            onReqTargetEmpChange={setReqTargetEmpId}
            onReqReasonChange={setReqReason}
            onSubmit={(e) => void handleSubmitLeaveSwap(e)}
            onDecide={(id, decision) => void handleDecideRequest(id, decision)}
          />
        );
      })()}

      {/* 4. AUTO PAYROLL + PRIVATE PAYSLIP PDF + STAFF ACK */}
      {subTab === 'payroll' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700 dark:text-zinc-200">{tr('Kỳ lương tháng:', 'Payroll period:')}</span>
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div className="flex items-center gap-1.5" role="group" aria-label={tr('Chọn khổ giấy in phiếu lương', 'Select payslip print paper size')}>
                <span className="font-semibold text-slate-600 dark:text-zinc-400">{tr('Khổ in:', 'Paper:')}</span>
                {(['A5', 'A6'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPayslipPaperSize(sz)}
                    className={`h-8 rounded-lg border px-2.5 font-mono text-xs font-bold transition-colors ${
                      payslipPaperSize === sz
                        ? 'border-[#0f172a] bg-[#0f172a] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-zinc-500'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
            {isManagerOrOwner && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleGeneratePayroll(false)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {tr('Tính tổng hợp lương tháng', 'Calculate monthly payroll')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (monthPayslips.length === 0) {
                      notify(
                        tr(`Chưa có dữ liệu bảng lương kỳ ${payMonth} để xuất CSV.`, `No payroll data for ${payMonth} to export as CSV.`),
                        'info',
                      );
                      return;
                    }
                    const csv = buildPayrollExportCsv(monthPayslips, payMonth);
                    triggerCsvDownload(`bang-luong-${payMonth}.csv`, csv);
                    notify(tr(`Đã xuất CSV bảng lương tháng ${payMonth}.`, `Exported payroll CSV for ${payMonth}.`), 'success');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  {tr('Xuất CSV', 'Export CSV')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleGeneratePayroll(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  {tr('Phát hành & Gửi phiếu lương riêng', 'Publish & Send Private Payslips')}
                </button>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700 dark:bg-zinc-800/70 dark:border-zinc-800 dark:text-zinc-200">
              {isManagerOrOwner
                ? tr(`Bảng tổng hợp lương & phiếu lương kỳ ${payMonth}`, `Payroll Summary & Payslips for ${payMonth}`)
                : tr(`Phiếu lương bảo mật cá nhân của bạn (${payMonth})`, `Your Confidential Personal Payslip (${payMonth})`)}
            </div>
            {/* Mobile (< md): Vertical Employee Payroll Cards — Zero Horizontal Scroll */}
            <div className="divide-y divide-slate-100 dark:divide-zinc-800 md:hidden" data-testid="mobile-payroll-cards">
              {monthPayslips.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400 dark:text-zinc-500">
                  {tr(`Chưa có phiếu lương kỳ ${payMonth}.`, `No payslips for ${payMonth}.`)}{' '}
                  {isManagerOrOwner
                    ? tr('Nhấn "Tính tổng hợp lương tháng" để khởi tạo.', 'Click "Calculate monthly payroll" to generate.')
                    : tr('Quản lý chưa phát hành phiếu lương kỳ này.', 'Manager has not published payslips for this period yet.')}
                </div>
              ) : (
                monthPayslips.map((p) => {
                  const bonusTotal = p.mealAllowance + p.kpiBonus + p.salesCommission;
                  const deductTotal = p.latePenalty + p.advanceDeducted;
                  return (
                    <article key={p.id} className="space-y-3 p-4 text-xs">
                      {/* Top: Name + Role/Grade + Status Badge */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-zinc-100">{p.employeeName}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                            {getStaffPositionLabel(p.positionLabel, language)} · {tr('Bậc', 'Grade')} {p.gradeLevel} · {p.workedDays}d / {p.workedHours}h
                            {p.overtimeHours > 0 ? ` (+${p.overtimeHours}h OT)` : ''}
                          </p>
                        </div>
                        <div className="shrink-0">
                          {p.acknowledgedAt ? (
                            <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                              {tr('Đã xác nhận', 'Acknowledged')}
                            </span>
                          ) : p.status === 'published' ? (
                            <button
                              type="button"
                              onClick={() => void handleAckPayslip(p.id)}
                              className="rounded-md border border-[#1D4ED8] bg-[#EFF6FF] px-2 py-1 text-[10px] font-bold text-[#1D4ED8] dark:border-blue-500/50 dark:bg-blue-500/15 dark:text-blue-300"
                            >
                              {tr('Xác nhận xem', 'Acknowledge')}
                            </button>
                          ) : (
                            <div className="flex items-center gap-1">
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-zinc-800 dark:text-zinc-400">
                                {tr('Nháp', 'Draft')}
                              </span>
                              {isManagerOrOwner && (
                                <button
                                  type="button"
                                  onClick={() => void handlePublishSinglePayslip(p.id)}
                                  className="rounded-md border border-[#1D4ED8]/40 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8] dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
                                >
                                  {tr('Phát hành', 'Publish')}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Middle: Highlighted Net Pay + Compact Breakdown */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                            {tr('Thực lĩnh', 'Net pay')}
                          </span>
                          <span className="font-mono text-lg font-extrabold text-[#1D4ED8] dark:text-blue-400 tabular-nums">
                            {formatVND(p.netPay)}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-200/80 pt-2 text-[11px] dark:border-zinc-800">
                          <div className="flex justify-between gap-1 text-slate-600 dark:text-zinc-400">
                            <span>{tr('Cơ bản:', 'Base:')}</span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">{formatVND(p.basePay)}</span>
                          </div>
                          <div className="flex justify-between gap-1 text-slate-600 dark:text-zinc-400">
                            <span>OT:</span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-zinc-100 tabular-nums">+{formatVND(p.overtimePay)}</span>
                          </div>
                          <div className="flex justify-between gap-1 text-emerald-700 dark:text-emerald-400">
                            <span>{tr('Thưởng/PC:', 'Bonus/Allow.:')}</span>
                            <span className="font-mono font-semibold tabular-nums">+{formatVND(bonusTotal)}</span>
                          </div>
                          <div className="flex justify-between gap-1 text-rose-600 dark:text-rose-400">
                            <span>{tr('Khấu trừ:', 'Deductions:')}</span>
                            <span className="font-mono font-semibold tabular-nums">-{formatVND(deductTotal)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Bottom: 2 Equal-Width Action Buttons */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewPayslip(p)}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-800 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {tr('Xem chi tiết', 'View details')}
                        </button>
                        <button
                          type="button"
                          onClick={() => printHtmlHidden(buildPrintablePayslipHtml(p, buildPayslipPrintOptions()))}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#141413] font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          PDF {payslipPaperSize}
                        </button>
                      </div>
                      {isManagerOrOwner && p.employeeEmail && (
                        <button
                          type="button"
                          disabled={sendingPayslipId === p.id}
                          onClick={() => void requestSendPayslipEmail(p)}
                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#1D4ED8]/40 bg-[#EFF6FF] font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-600 dark:hover:text-white"
                        >
                          {sendingPayslipId === p.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Mail className="h-3.5 w-3.5" />
                          )}
                          {sendingPayslipId === p.id ? tr('Đang gửi email...', 'Sending email...') : tr('Gửi phiếu lương qua Email', 'Email Payslip')}
                        </button>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            {/* Desktop (md+): Full Payroll Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-300">
                  <tr>
                    <th className="sticky left-0 z-20 min-w-[156px] bg-slate-50 px-3 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)] dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200">
                      {tr('Nhân viên', 'Employee')}
                    </th>
                    <th className="min-w-[126px] px-3 py-2.5 text-right whitespace-nowrap">{tr('Công / OT', 'Days / OT')}</th>
                    <th className="min-w-[128px] px-3 py-2.5 text-right whitespace-nowrap">{tr('Lương giờ + OT', 'Base + OT')}</th>
                    <th className="min-w-[138px] px-3 py-2.5 text-right whitespace-nowrap">{tr('Ăn trưa + KPI + HH', 'Meal + KPI + Comm.')}</th>
                    <th className="min-w-[128px] px-3 py-2.5 text-right whitespace-nowrap">{tr('Phạt muộn + Ứng', 'Late + Advance')}</th>
                    <th className="min-w-[120px] px-3 py-2.5 text-right whitespace-nowrap">{tr('Thực lĩnh', 'Net Pay')}</th>
                    <th className="min-w-[124px] px-3 py-2.5 whitespace-nowrap">{tr('Trạng thái xem', 'Receipt Status')}</th>
                    <th className="min-w-[140px] px-3 py-2.5 text-right whitespace-nowrap">{tr('Phiếu PDF', 'Payslip PDF')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {monthPayslips.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 dark:text-zinc-500">
                        {tr(`Chưa có phiếu lương kỳ ${payMonth}.`, `No payslips for ${payMonth}.`)}{' '}
                        {isManagerOrOwner
                          ? tr('Nhấn "Tính tổng hợp lương tháng" để khởi tạo.', 'Click "Calculate monthly payroll" to generate.')
                          : tr('Quản lý chưa phát hành phiếu lương kỳ này.', 'Manager has not published payslips for this period yet.')}
                      </td>
                    </tr>
                  ) : (
                    monthPayslips.map((p) => (
                      <tr key={p.id} className="group hover:bg-slate-50 dark:hover:bg-zinc-800/60">
                        <td className="sticky left-0 z-10 min-w-[156px] bg-white px-3 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 dark:bg-zinc-900 dark:text-zinc-100 dark:group-hover:bg-zinc-800">
                          <p className="font-bold text-slate-900 dark:text-zinc-100">{p.employeeName}</p>
                          <p className="text-[11px] text-slate-500 dark:text-zinc-400">{getStaffPositionLabel(p.positionLabel, language)} · {tr('Bậc', 'Grade')} {p.gradeLevel}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap dark:text-zinc-200">
                          {p.workedDays}d / {p.workedHours}h
                          {p.overtimeHours > 0 ? ` (+${p.overtimeHours}h OT)` : ''}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap dark:text-zinc-200">
                          {formatVND(p.basePay + p.overtimePay)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                          +{formatVND(p.mealAllowance + p.kpiBonus + p.salesCommission)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                          -{formatVND(p.latePenalty + p.advanceDeducted)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-sm font-extrabold text-[#1D4ED8] dark:text-blue-400 tabular-nums whitespace-nowrap">
                          {formatVND(p.netPay)}
                        </td>
                        <td className="px-3 py-2.5">
                          {p.acknowledgedAt ? (
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">{tr('Đã xác nhận xem', 'Acknowledged')}</span>
                          ) : p.status === 'published' ? (
                            <button
                              type="button"
                              onClick={() => void handleAckPayslip(p.id)}
                              className="rounded border border-[#1D4ED8] px-2 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#EFF6FF] dark:border-blue-500/60 dark:text-blue-400 dark:hover:bg-blue-500/15"
                            >
                              {tr('Xác nhận đã xem', 'Acknowledge')}
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-slate-400 dark:text-zinc-500">{tr('Bản nháp', 'Draft')}</span>
                              {isManagerOrOwner && (
                                <button
                                  type="button"
                                  onClick={() => void handlePublishSinglePayslip(p.id)}
                                  className="rounded border border-[#1D4ED8]/40 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-600 dark:hover:text-white"
                                >
                                  {tr('Phát hành', 'Publish')}
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPreviewPayslip(p)}
                              className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 font-semibold text-slate-700 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-zinc-500"
                            >
                              <FileText className="h-3 w-3" />
                              {tr('Chi tiết', 'Details')}
                            </button>
                            <button
                              type="button"
                              onClick={() => printHtmlHidden(buildPrintablePayslipHtml(p, buildPayslipPrintOptions()))}
                              className="inline-flex h-7 items-center gap-1 rounded bg-[#141413] px-2 font-semibold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
                            >
                              <Printer className="h-3 w-3" />
                              PDF {payslipPaperSize}
                            </button>
                            {isManagerOrOwner && p.employeeEmail && (
                              <button
                                type="button"
                                disabled={sendingPayslipId === p.id}
                                onClick={() => void requestSendPayslipEmail(p)}
                                title={tr(`Gửi Email HTML phiếu lương qua Resend tới ${p.employeeEmail}`, `Send HTML payslip email via Resend to ${p.employeeEmail}`)}
                                className="inline-flex h-7 items-center gap-1 rounded border border-[#1D4ED8] bg-[#EFF6FF] px-2 font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap disabled:opacity-50 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-600 dark:hover:text-white"
                              >
                                {sendingPayslipId === p.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Mail className="h-3 w-3" />
                                )}
                                {sendingPayslipId === p.id ? tr('Đang gửi...', 'Sending...') : tr('Gửi Email', 'Send Email')}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <form onSubmit={handleAddAdvance} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {isManagerOrOwner
                    ? tr(`Tạm ứng lương kỳ ${payMonth}`, `Salary Advances for ${payMonth}`)
                    : tr(`Xin tạm ứng lương kỳ ${payMonth}`, `Request Salary Advance (${payMonth})`)}
                </h4>
                <span className="text-[11px] text-slate-500 dark:text-zinc-400">{tr('Duyệt qua Telegram / Admin', 'Approve via Telegram / Admin')}</span>
              </div>
              <div className={`grid gap-2 ${isManagerOrOwner ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                {isManagerOrOwner && (
                  <select value={advEmpId} onChange={(e) => setAdvEmpId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                    {hr.employees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                )}
                <input
                  type="number"
                  min={50000}
                  step={50000}
                  value={advAmount}
                  onChange={(e) => setAdvAmount(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <button type="submit" className="h-9 rounded-lg bg-[#141413] px-3 font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white">
                  {isManagerOrOwner ? tr('+ Ghi tạm ứng', '+ Record Advance') : tr('Gửi xin tạm ứng', 'Submit Advance Request')}
                </button>
              </div>
              <input
                value={advReason}
                onChange={(e) => setAdvReason(e.target.value)}
                placeholder={tr('Lý do tạm ứng...', 'Reason for salary advance...')}
                className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
              {hr.advances.filter((a) => a.month === payMonth).length > 0 && (
                <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-zinc-800">
                  <p className="text-[11px] font-bold text-slate-600 dark:text-zinc-400">
                    {tr(`Danh sách tạm ứng kỳ ${payMonth}`, `Salary advances for ${payMonth}`)} ({hr.advances.filter((a) => a.month === payMonth).length})
                  </p>
                  {hr.advances
                    .filter((a) => a.month === payMonth)
                    .slice(0, 8)
                    .map((adv) => {
                      const advStatus = adv.status || 'approved';
                      return (
                        <div key={adv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-zinc-100">
                              {adv.employeeName} · <span className="font-mono text-[#1D4ED8] dark:text-blue-400">{formatVND(adv.amount)}</span>
                            </p>
                            <p className="truncate text-[10.5px] text-slate-500 dark:text-zinc-400">{adv.reason}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {advStatus === 'pending' && isManagerOrOwner ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDecideAdvance(adv.id, 'approved')}
                                  className="rounded bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                                >
                                  {tr('Duyệt ứng', 'Approve')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDecideAdvance(adv.id, 'rejected')}
                                  className="rounded border border-rose-200 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/15"
                                >
                                  {tr('Từ chối', 'Reject')}
                                </button>
                              </>
                            ) : (
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                  advStatus === 'approved'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                    : advStatus === 'rejected'
                                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                      : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                                }`}
                              >
                                {advStatus === 'approved'
                                  ? tr('Đã duyệt (trừ lương)', 'Approved (deducted)')
                                  : advStatus === 'rejected'
                                    ? tr('Từ chối', 'Rejected')
                                    : tr('Chờ duyệt', 'Pending')}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </form>

            {isManagerOrOwner && (
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                    {tr('Quy tắc OT', 'OT Rules')} ({formatVND(hr.config?.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE)}/{tr('giờ', 'hr')}) &amp; {tr('Tạm ứng', 'Advances')}
                  </h4>
                  <p className="mt-1 text-slate-600 dark:text-zinc-400">
                    {language === 'en' ? (
                      <>
                        Payroll only adds overtime from <strong>Approved</strong> OT reports and only deducts salary advances approved on Telegram or the Admin Portal.
                      </>
                    ) : (
                      <>
                        Bảng lương chỉ cộng tiền OT từ báo cáo <strong>Đã duyệt</strong> và chỉ trừ tạm ứng từ yêu cầu đã được phê duyệt trên Telegram hoặc Cổng quản trị.
                      </>
                    )}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSubTab('ot')}
                    className="h-9 rounded-lg bg-[#141413] font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
                  >
                    {tr('Duyệt OT & Telegram', 'Approve OT & Telegram')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('employees')}
                    className="h-9 rounded-lg border border-slate-300 font-bold text-slate-900 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                  >
                    {tr('Định mức nhân sự', 'Staff Pay Rates')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {previewPayslip && (
            <BodyPortal>
              <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 dark:bg-black/75" onClick={() => setPreviewPayslip(null)}>
              <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between bg-[#0f172a] px-5 py-4 text-white dark:border-b dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold tracking-wider">
                        {shopInfo.brandName || 'SỢI STORE'}
                      </span>
                      <span className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-200">
                        {tr('BẢO MẬT', 'CONFIDENTIAL')}
                      </span>
                    </div>
                    <h4 className="mt-1 font-display text-base font-extrabold">
                      {tr(`PHIẾU LƯƠNG KỲ ${previewPayslip.month}`, `PAYSLIP · PERIOD ${previewPayslip.month}`)}
                    </h4>
                    <p className="text-xs text-slate-300">
                      {previewPayslip.employeeName} · {getStaffPositionLabel(previewPayslip.positionLabel, language)} ({tr('Bậc', 'Grade')} {previewPayslip.gradeLevel})
                    </p>
                  </div>
                  <button type="button" onClick={() => setPreviewPayslip(null)} className="rounded-lg border border-white/20 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-white/10">
                    {tr('Đóng', 'Close')}
                  </button>
                </div>
                <div className="p-5 space-y-3 text-xs">
                  <div className="space-y-1.5 text-slate-700 dark:text-zinc-300">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">{tr('I. Khoản thu nhập (+)', 'I. Earnings (+)')}</p>
                    <div className="flex justify-between">
                      <span>{tr(`Lương giờ chuẩn (${previewPayslip.workedDays} công · ${previewPayslip.workedHours}h)`, `Base hourly pay (${previewPayslip.workedDays}d · ${previewPayslip.workedHours}h)`)}</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">+{formatVND(previewPayslip.basePay)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>
                        {tr(
                          `Tăng ca (${previewPayslip.overtimeHours}h OT đã duyệt × ${Math.round(previewPayslip.overtimeRatePerHour || hr.config?.defaultOtHourlyRate || DEFAULT_OT_HOURLY_RATE).toLocaleString('vi-VN')}đ)`,
                          `Overtime (${previewPayslip.overtimeHours}h approved OT × ${Math.round(previewPayslip.overtimeRatePerHour || hr.config?.defaultOtHourlyRate || DEFAULT_OT_HOURLY_RATE).toLocaleString('en-US')} VND)`,
                        )}
                      </span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">+{formatVND(previewPayslip.overtimePay)}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>{tr(`Phụ cấp ăn trưa (${previewPayslip.workedDays} ngày)`, `Meal allowance (${previewPayslip.workedDays} days)`)}</span>
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">+{formatVND(previewPayslip.mealAllowance)}</strong>
                    </div>
                    <div className="flex justify-between"><span>{tr('Thưởng KPI vai trò', 'Role KPI bonus')}</span><strong className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">+{formatVND(previewPayslip.kpiBonus)}</strong></div>
                    <div className="flex justify-between"><span>{tr('Hoa hồng doanh số', 'Sales commission')}</span><strong className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">+{formatVND(previewPayslip.salesCommission)}</strong></div>
                  </div>
                  <div className="border-t border-slate-100 pt-2.5 space-y-1.5 text-slate-700 dark:border-zinc-800 dark:text-zinc-300">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">{tr('II. Khoản khấu trừ (-)', 'II. Deductions (-)')}</p>
                    <div className="flex justify-between">
                      <span>{tr(`Khấu trừ đi muộn (${previewPayslip.lateMinutes} phút)`, `Late arrival deduction (${previewPayslip.lateMinutes} min)`)}</span>
                      <strong className="font-mono text-rose-600 dark:text-rose-400 tabular-nums">-{formatVND(previewPayslip.latePenalty)}</strong>
                    </div>
                    <div className="flex justify-between"><span>{tr('Đã tạm ứng trong kỳ', 'Salary advances deducted')}</span><strong className="font-mono text-rose-600 dark:text-rose-400 tabular-nums">-{formatVND(previewPayslip.advanceDeducted)}</strong></div>
                  </div>
                  <div className="rounded-xl bg-[#0f172a] px-4 py-3 text-white dark:border dark:border-zinc-800 dark:bg-zinc-950">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-bold tracking-wider uppercase text-slate-300">{tr('THỰC LĨNH (NET PAY)', 'NET PAY')}</span>
                      <span className="font-mono text-xl font-extrabold text-white tabular-nums">{formatVND(previewPayslip.netPay)}</span>
                    </div>
                    <p className="mt-1.5 border-t border-white/15 pt-1.5 text-[11px] text-slate-300">
                      {tr('Bằng chữ:', 'Amount:')}{' '}
                      <strong className="text-white">
                        {language === 'en'
                          ? `${Math.round(previewPayslip.netPay).toLocaleString('en-US')} VND`
                          : numberToVietnameseWords(previewPayslip.netPay)}
                      </strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {previewPayslip.acknowledgedAt
                        ? tr(
                            `Đã xác nhận điện tử lúc ${new Date(previewPayslip.acknowledgedAt).toLocaleString(dateLocale)}`,
                            `Electronically acknowledged on ${new Date(previewPayslip.acknowledgedAt).toLocaleString(dateLocale)}`,
                          )
                        : tr('Chờ nhân viên xác nhận', 'Awaiting employee acknowledgement')}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-100">
                        {(['A5', 'A6'] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setPayslipPaperSize(sz)}
                            className={`rounded-md px-2 py-1 font-mono font-bold transition-colors ${
                              payslipPaperSize === sz
                                ? 'bg-[#0f172a] text-white dark:bg-zinc-100 dark:text-zinc-950'
                                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                            }`}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                      {!previewPayslip.acknowledgedAt && previewPayslip.status === 'published' && (
                        <button
                          type="button"
                          onClick={() => void handleAckPayslip(previewPayslip.id)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-600 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {tr('Xác nhận phiếu lương', 'Acknowledge Payslip')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => printHtmlHidden(buildPrintablePayslipHtml(previewPayslip, buildPayslipPrintOptions()))}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0f172a] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        {tr(`In / Xuất PDF ${payslipPaperSize}`, `Print / Export PDF ${payslipPaperSize}`)}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            </BodyPortal>
          )}
        </div>
      )}

      {/* 5. ROLE KPI AUTO-SCORING & QUARTERLY LADDER */}
      {subTab === 'kpi' && (
        <div className="space-y-5">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <button
              type="button"
              onClick={() => setKpiViewMode('role')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                kpiViewMode === 'role'
                  ? 'bg-[#141413] text-[#D9FF00] dark:bg-[#D9FF00] dark:text-zinc-950'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              {tr('KPI theo vai trò & Bậc lương', 'Role KPI & Salary Ladder')}
            </button>
            <button
              type="button"
              onClick={() => setKpiViewMode('quick')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                kpiViewMode === 'quick'
                  ? 'bg-[#141413] text-[#D9FF00] dark:bg-[#D9FF00] dark:text-zinc-950'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              {tr('KPI ca trực nhanh', 'Quick Shift KPI')}
            </button>
          </div>
          {kpiViewMode === 'quick' ? (
            <AdminKpiTab notify={notify} isManagerOrOwner={isManagerOrOwner} />
          ) : (
          <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {isManagerOrOwner && (
              <form onSubmit={handleEvaluateKpi} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs lg:col-span-6 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                    {tr('Chấm điểm KPI tự động theo vai trò', 'Automated Role-Based KPI Scoring')}
                  </h3>
                  <button
                    type="button"
                    onClick={handlePullLiveMetricsForKpi}
                    className="inline-flex items-center gap-1 rounded border border-[#1D4ED8]/30 bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    {tr('Lấy số thực tế', 'Pull live metrics')}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <select value={kpiEmpId} onChange={(e) => setKpiEmpId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                    {hr.employees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                  <select value={kpiRole} onChange={(e) => setKpiRole(e.target.value as KpiRoleType)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-semibold text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                    <option value="warehouse">{tr('Nhân viên Kho', 'Warehouse Staff')}</option>
                    <option value="cskh">{tr('CSKH', 'Customer Support')}</option>
                    <option value="manager">{tr('Quản lý', 'Manager')}</option>
                  </select>
                  <input type="month" value={kpiMonth} onChange={(e) => setKpiMonth(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </div>

                {kpiRole === 'warehouse' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Số đơn gói đúng', 'Accurate orders packed')}
                      <input type="number" value={ordersPacked} onChange={(e) => setOrdersPacked(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Tỷ lệ nhầm / sai sót (%)', 'Error / mismatch rate (%)')}
                      <input type="number" step="0.1" value={packingErrPct} onChange={(e) => setPackingErrPct(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                  </div>
                )}

                {kpiRole === 'cskh' && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('SLA phản hồi (phút)', 'Response SLA (min)')}
                      <input type="number" step="0.5" value={avgSlaMin} onChange={(e) => setAvgSlaMin(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Điểm CSAT (/10)', 'CSAT Score (/10)')}
                      <input type="number" step="0.1" max={10} value={csatScore} onChange={(e) => setCsatScore(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Lượt tư vấn xong', 'Resolved tickets')}
                      <input type="number" value={resolvedTickets} onChange={(e) => setResolvedTickets(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                  </div>
                )}

                {kpiRole === 'manager' && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Doanh số (₫)', 'Revenue (₫)')}
                      <input type="number" value={mgrRev} onChange={(e) => setMgrRev(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Mục tiêu tháng (₫)', 'Monthly target (₫)')}
                      <input type="number" value={mgrTarget} onChange={(e) => setMgrTarget(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                    <label className="font-semibold text-slate-700 dark:text-zinc-300">
                      {tr('Tỷ lệ hao hụt (%)', 'Shrinkage rate (%)')}
                      <input type="number" step="0.1" value={mgrShrinkPct} onChange={(e) => setMgrShrinkPct(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-between rounded-lg bg-[#141413] px-3.5 py-2.5 text-white dark:border dark:border-zinc-800 dark:bg-zinc-950">
                  <div>
                    <span className="text-[11px] text-slate-300">{tr('Điểm KPI tự động', 'Auto KPI score')}</span>
                    <p className="font-mono text-base font-extrabold text-[#D9FF00]">
                      {liveKpiPreview.score}/100 · {tr('Hạng', 'Grade')} {liveKpiPreview.grade}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-300">{tr('Thưởng KPI kỳ', 'Period KPI bonus')}</span>
                    <p className="font-mono text-sm font-bold">{formatVND(liveKpiPreview.bonusAmount)}</p>
                  </div>
                </div>

                <button type="submit" className="h-9 w-full rounded-lg bg-[#1D4ED8] font-bold text-white hover:bg-[#1E40AF]">
                  {tr('Lưu điểm KPI vào bảng lương', 'Save KPI Score to Payroll')}
                </button>
              </form>
            )}

            {/* 5-Tier Career & Salary Progression Ladder */}
            <div className={`space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 ${isManagerOrOwner ? 'lg:col-span-6' : 'lg:col-span-12'}`}>
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100 flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
                {tr('Lộ trình bậc lương & đánh giá năng lực theo quý', 'Salary Grade Ladder & Quarterly Performance')}
              </h3>
              <div className="space-y-1.5">
                {CAREER_SALARY_LADDER.map((step) => {
                  const stepMeta = getSalaryGradeMeta(step.level, language);
                  return (
                    <div key={step.level} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:bg-zinc-950/60 dark:border-zinc-800 dark:text-zinc-100">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-zinc-100">{stepMeta.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">{stepMeta.summary}</p>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <p className="font-bold text-[#1D4ED8] dark:text-blue-400">x{step.baseMultiplier}</p>
                        <p className="text-[10px] text-slate-500 dark:text-zinc-400">{tr(`Quý ≥ ${step.minQuarterlyScore}đ`, `Qtr ≥ ${step.minQuarterlyScore} pts`)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {isManagerOrOwner && (
            <form onSubmit={handleSaveQuarterlyReview} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-6 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <h4 className="sm:col-span-6 font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Ghi nhận đánh giá năng lực theo quý & xét tăng bậc', 'Record Quarterly Review & Grade Promotion')}
              </h4>
              <select value={qRevEmpId} onChange={(e) => setQRevEmpId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                {hr.employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName} ({tr('Bậc', 'Grade')} {e.gradeLevel})</option>
                ))}
              </select>
              <input value={qRevQuarter} onChange={(e) => setQRevQuarter(e.target.value)} placeholder="2026-Q1" className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
              <input type="number" max={100} value={qRevDiscipline} onChange={(e) => setQRevDiscipline(e.target.value)} placeholder={tr('Kỷ luật /100', 'Discipline /100')} className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
              <input type="number" max={100} value={qRevTeamwork} onChange={(e) => setQRevTeamwork(e.target.value)} placeholder={tr('Phối hợp /100', 'Teamwork /100')} className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-mono text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
              <label className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200">
                <input type="checkbox" checked={qRevPromote} onChange={(e) => setQRevPromote(e.target.checked)} className="accent-[#1D4ED8]" />
                {tr('Thăng +1 bậc lương', 'Promote +1 grade')}
              </label>
              <button type="submit" className="h-9 rounded-lg bg-[#141413] font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white">
                {tr('Lưu đánh giá quý', 'Save Quarterly Review')}
              </button>
              <input value={qRevStrengths} onChange={(e) => setQRevStrengths(e.target.value)} placeholder={tr('Điểm mạnh nổi bật...', 'Key strengths...')} className="sm:col-span-3 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
              <input value={qRevGoals} onChange={(e) => setQRevGoals(e.target.value)} placeholder={tr('Mục tiêu quý tới...', 'Next quarter goals...')} className="sm:col-span-3 h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <h4 className="mb-2 font-bold text-slate-900 dark:text-zinc-100">{tr('Lịch sử chấm KPI vai trò', 'Role KPI History')} ({hr.roleKpis.length})</h4>
              <div className="space-y-1.5">
                {hr.roleKpis.map((k) => {
                  const kStatus = k.status || 'approved';
                  return (
                    <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-slate-900 dark:text-zinc-100">{k.employeeName} · {k.month}</p>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              kStatus === 'approved'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                : kStatus === 'rejected'
                                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                  : 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                            }`}
                          >
                            {kStatus === 'approved' ? tr('Đã duyệt', 'Approved') : kStatus === 'rejected' ? tr('Từ chối', 'Rejected') : tr('Chờ duyệt', 'Pending')}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {tr('Vai trò:', 'Role:')} {k.role === 'warehouse' ? tr('Kho', 'Warehouse') : k.role === 'cskh' ? tr('CSKH', 'Support') : tr('Quản lý', 'Manager')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="text-right font-mono">
                          <p className="font-bold text-[#1D4ED8] dark:text-blue-400">{k.score}/100 ({k.grade})</p>
                          <p className="text-emerald-700 dark:text-emerald-400">+{formatVND(k.bonusAmount)}</p>
                        </div>
                        {isManagerOrOwner && kStatus === 'pending' && (
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDecideRoleKpi(k.id, 'approved')}
                              className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700"
                            >
                              {tr('Duyệt', 'Approve')}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDecideRoleKpi(k.id, 'rejected')}
                              className="rounded border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-300 dark:hover:bg-rose-500/15"
                            >
                              {tr('Từ chối', 'Reject')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <h4 className="mb-2 font-bold text-slate-900 dark:text-zinc-100">{tr('Lịch sử đánh giá quý & thăng bậc', 'Quarterly Reviews & Promotions')} ({hr.quarterlyReviews.length})</h4>
              <div className="space-y-1.5">
                {hr.quarterlyReviews.map((rv) => {
                  const empReviews = hr.quarterlyReviews.filter((x) => x.employeeId === rv.employeeId);
                  const prog = computeSalaryProgression(empReviews, rv.currentGrade);
                  const nextMeta = prog.nextStep ? getSalaryGradeMeta(prog.nextStep.level, language) : null;
                  return (
                    <div key={rv.id} className="rounded-lg border border-slate-100 bg-slate-50/50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                      <div className="flex items-center justify-between">
                        <strong className="text-slate-900 dark:text-zinc-100">{rv.employeeName} · {rv.quarter}</strong>
                        <span className="font-mono font-bold text-[#1D4ED8] dark:text-blue-400">{rv.overallScore}/100 · {tr('Bậc', 'Grade')} {rv.currentGrade}</span>
                      </div>
                      <p className="mt-0.5 text-slate-600 dark:text-zinc-300">{rv.strengths}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                        {prog.eligibleForPromotion && nextMeta
                          ? tr(`Đủ chuẩn xét lên ${nextMeta.title}`, `Eligible for promotion to ${nextMeta.title}`)
                          : prog.nextStep
                            ? tr(
                                `Cần thêm ${prog.pointsNeeded} điểm trung bình để lên Bậc ${prog.nextStep.level}`,
                                `Needs +${prog.pointsNeeded} avg pts to reach Grade ${prog.nextStep.level}`,
                              )
                            : tr('Đạt bậc cao nhất', 'Reached highest grade')}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          </>
          )}
        </div>
      )}

      {/* 6. INTERNAL NOTICE BOARD */}
      {subTab === 'notices' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {isManagerOrOwner && (
            <form onSubmit={handleCreateNotice} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs lg:col-span-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                {tr('Đăng bảng thông báo nội bộ công ty', 'Post Internal Company Notice')}
              </h3>
              <input required value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} placeholder={tr('Tiêu đề chính sách / mục tiêu...', 'Policy or target headline...')} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select value={noticeCategory} onChange={(e) => setNoticeCategory(e.target.value as NoticeCategory)} className="h-10 rounded-lg border border-slate-200 bg-white px-2 text-base text-slate-900 md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100">
                  <option value="policy">{tr('Chính sách mới', 'New Policy')}</option>
                  <option value="monthly_goal">{tr('Mục tiêu tháng', 'Monthly Target')}</option>
                  <option value="spot_bonus">{tr('Quy định thưởng nóng', 'Spot Bonus Rules')}</option>
                  <option value="ops">{tr('Vận hành kho / quầy', 'Warehouse / Counter Ops')}</option>
                </select>
                <label className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-zinc-200">
                  <input type="checkbox" checked={noticePinned} onChange={(e) => setNoticePinned(e.target.checked)} className="accent-[#1D4ED8]" />
                  {tr('Ghim lên đầu cổng', 'Pin to top of portal')}
                </label>
              </div>
              {noticeCategory === 'monthly_goal' && (
                <label className="block font-semibold text-slate-700 dark:text-zinc-300">
                  {tr('Mục tiêu doanh số tháng (₫)', 'Monthly revenue target (₫)')}
                  <input type="number" value={noticeTargetRev} onChange={(e) => setNoticeTargetRev(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-mono text-base text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100" />
                </label>
              )}
              <input value={noticeSpotRule} onChange={(e) => setNoticeSpotRule(e.target.value)} placeholder={tr('Mức thưởng nóng kèm theo (tùy chọn)...', 'Optional spot bonus details...')} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
              <textarea required rows={3} value={noticeContent} onChange={(e) => setNoticeContent(e.target.value)} placeholder={tr('Nội dung chi tiết gửi toàn thể nhân viên...', 'Full announcement details for all staff...')} className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-base text-slate-900 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500" />
              <button type="submit" className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#141413] font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white">
                <Pin className="h-3.5 w-3.5" />
                {tr('Đăng thông báo nội bộ', 'Publish Internal Notice')}
              </button>
            </form>
          )}

          <div className={`space-y-3 ${isManagerOrOwner ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
            {sortedNotices.map((n) => {
              const target = n.monthlyTargetRevenue || 0;
              const pct = target > 0 ? Math.min(100, Math.round((liveMonthRevenue / target) * 100)) : 0;
              const myEmail = (user?.email || '').trim().toLowerCase();
              const hasAcked = Boolean(myEmail) && n.acknowledgedEmails.includes(myEmail);
              return (
                <article
                  key={n.id}
                  className={`rounded-xl border-2 bg-white p-4 text-xs dark:bg-zinc-900 dark:text-zinc-100 ${
                    n.pinned ? 'border-[#141413] shadow-[4px_4px_0_#141413] dark:border-[#D9FF00]/60 dark:shadow-none' : 'border-slate-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        {n.pinned && <span className="rounded bg-[#D9FF00] px-1.5 py-0.5 text-[#141413]">{tr('ĐÃ GHIM', 'PINNED')}</span>}
                        <span className="text-[#1D4ED8] dark:text-blue-400">
                          {n.category === 'policy'
                            ? tr('Chính sách mới', 'New Policy')
                            : n.category === 'monthly_goal'
                              ? tr('Mục tiêu tháng', 'Monthly Target')
                              : n.category === 'spot_bonus'
                                ? tr('Thưởng nóng', 'Spot Bonus')
                                : tr('Vận hành', 'Operations')}
                        </span>
                        <span className="text-slate-400 dark:text-zinc-500">· {new Date(n.createdAt).toLocaleDateString(dateLocale)}</span>
                      </div>
                      <h4 className="mt-1 break-words font-display text-sm font-extrabold text-slate-900 dark:text-zinc-100">{n.title}</h4>
                    </div>
                    {isManagerOrOwner && (
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const headers = await getAdminAuthHeaders();
                            await fetch(`/api/hr/notices/${encodeURIComponent(n.id)}`, {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json', ...headers },
                              body: JSON.stringify({ pinned: !n.pinned }),
                            });
                            await loadHrState();
                            void syncWorkforceCloudBestEffort();
                          }}
                          className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500"
                        >
                          {n.pinned ? tr('Bỏ ghim', 'Unpin') : tr('Ghim', 'Pin')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditNotice(n)}
                          aria-label={tr(`Sửa thông báo ${n.title}`, `Edit notice ${n.title}`)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-blue-50 dark:border-blue-500/35 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          {tr('Sửa', 'Edit')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingNotice({ id: n.id, title: n.title })}
                          aria-label={tr(`Xóa thông báo ${n.title}`, `Delete notice ${n.title}`)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 text-[11px] font-semibold text-rose-700 hover:border-rose-500 hover:bg-rose-50 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {tr('Xóa', 'Delete')}
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-slate-700 dark:text-zinc-300">{n.content}</p>
                  {n.spotBonusRule && (
                    <p className="mt-2 rounded-lg bg-[#EFF6FF] px-3 py-1.5 font-semibold text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-300">
                      {tr('Thưởng nóng:', 'Spot bonus:')} {n.spotBonusRule}
                    </p>
                  )}
                  {target > 0 && (
                    <div className="mt-2.5 space-y-1">
                      <div className="flex justify-between font-mono text-[11px] text-slate-700 dark:text-zinc-300">
                        <span>{tr('Tiến độ tháng:', 'Monthly progress:')} {formatVND(liveMonthRevenue)} / {formatVND(target)}</span>
                        <strong>{pct}%</strong>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded bg-slate-100 dark:bg-zinc-800 dark:text-zinc-100">
                        <div className="h-full bg-[#1D4ED8] dark:bg-blue-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] dark:border-zinc-800">
                    <span className="text-slate-500 dark:text-zinc-400">
                      {tr(`Đã xác nhận đọc: ${n.acknowledgedEmails.length} nhân sự`, `Read by: ${n.acknowledgedEmails.length} staff`)}
                    </span>
                    <button
                      type="button"
                      disabled={hasAcked}
                      onClick={async () => {
                        const headers = await getAdminAuthHeaders();
                        await fetch(`/api/hr/notices/${encodeURIComponent(n.id)}/ack`, {
                          method: 'POST',
                          headers,
                        });
                        notify(tr('Đã xác nhận đã đọc thông báo.', 'Confirmed notice read.'), 'success');
                        await loadHrState();
                      }}
                      className={`rounded px-2.5 py-1 font-bold ${
                        hasAcked ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-[#141413] text-white hover:bg-[#1D4ED8] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-[#1D4ED8] dark:hover:text-white'
                      }`}
                    >
                      {hasAcked ? tr('Đã đọc', 'Read') : tr('Xác nhận đã đọc', 'Mark as read')}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Edit Internal Notice Modal */}
          {editingNoticeId && (
            <BodyPortal>
              <div
                className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-[2px] dark:bg-black/75 sm:items-center"
                role="dialog"
                aria-modal="true"
                aria-label={tr('Chỉnh sửa thông báo nội bộ', 'Edit internal notice')}
                onClick={() => {
                  if (!savingNoticeEdit) setEditingNoticeId(null);
                }}
              >
                <form
                  onSubmit={handleSaveEditedNotice}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-lg space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                        {tr('Chỉnh sửa thông báo nội bộ', 'Edit Internal Notice')}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                        {tr('Cập nhật trực tiếp lên Cloud Firestore cho toàn bộ cổng nhân sự.', 'Updates directly in Cloud Firestore for the entire staff portal.')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingNoticeId(null)}
                      disabled={savingNoticeEdit}
                      aria-label={tr('Đóng hộp thoại sửa thông báo', 'Close edit notice dialog')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <label className="block space-y-1 font-semibold text-slate-700 dark:text-zinc-300">
                    <span>{tr('Tiêu đề *', 'Title *')}</span>
                    <input
                      required
                      value={editNoticeTitle}
                      onChange={(e) => setEditNoticeTitle(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 font-semibold text-slate-700 dark:text-zinc-300">
                      <span>{tr('Phân loại', 'Category')}</span>
                      <select
                        value={editNoticeCategory}
                        onChange={(e) => setEditNoticeCategory(e.target.value as NoticeCategory)}
                        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base font-normal text-slate-900 md:h-9 md:text-xs dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                      >
                        <option value="policy">{tr('Chính sách mới', 'New Policy')}</option>
                        <option value="monthly_goal">{tr('Mục tiêu tháng', 'Monthly Target')}</option>
                        <option value="spot_bonus">{tr('Quy định thưởng nóng', 'Spot Bonus Rules')}</option>
                        <option value="ops">{tr('Vận hành kho / quầy', 'Warehouse / Counter Ops')}</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 self-end pb-2 font-semibold text-slate-800 dark:text-zinc-200">
                      <input
                        type="checkbox"
                        checked={editNoticePinned}
                        onChange={(e) => setEditNoticePinned(e.target.checked)}
                        className="h-4 w-4 accent-[#141413] dark:accent-[#D9FF00]"
                      />
                      {tr('Ghim lên đầu cổng', 'Pin to top of portal')}
                    </label>
                  </div>

                  {editNoticeCategory === 'monthly_goal' && (
                    <label className="block space-y-1 font-semibold text-slate-700 dark:text-zinc-300">
                      <span>{tr('Mục tiêu doanh số tháng (₫)', 'Monthly revenue target (₫)')}</span>
                      <input
                        type="number"
                        value={editNoticeTargetRev}
                        onChange={(e) => setEditNoticeTargetRev(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-base font-normal text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </label>
                  )}

                  <label className="block space-y-1 font-semibold text-slate-700 dark:text-zinc-300">
                    <span>{tr('Mức thưởng nóng (tùy chọn)', 'Spot bonus details (optional)')}</span>
                    <input
                      value={editNoticeSpotRule}
                      onChange={(e) => setEditNoticeSpotRule(e.target.value)}
                      placeholder={tr('VD: Đạt 100 đơn/ngày thưởng 200k', 'e.g., Hit 100 orders/day for 200k bonus')}
                      className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-base font-normal text-slate-900 md:h-9 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                  </label>

                  <label className="block space-y-1 font-semibold text-slate-700 dark:text-zinc-300">
                    <span>{tr('Nội dung chi tiết *', 'Detailed content *')}</span>
                    <textarea
                      required
                      rows={4}
                      value={editNoticeContent}
                      onChange={(e) => setEditNoticeContent(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white p-3 text-base font-normal text-slate-900 md:text-xs dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingNoticeEdit}
                      onClick={() => setEditingNoticeId(null)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={savingNoticeEdit}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-5 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 dark:bg-[#D9FF00] dark:text-zinc-950 dark:hover:bg-white"
                    >
                      {savingNoticeEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {savingNoticeEdit ? tr('Đang lưu...', 'Saving...') : tr('Lưu thay đổi', 'Save Changes')}
                    </button>
                  </div>
                </form>
              </div>
            </BodyPortal>
          )}

          {/* Delete Internal Notice Confirmation Dialog */}
          {deletingNotice && (
            <BodyPortal>
              <div
                className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px] dark:bg-black/75"
                role="dialog"
                aria-modal="true"
                aria-label={tr('Xác nhận xóa thông báo', 'Confirm delete notice')}
                onClick={() => {
                  if (!deletingNoticeBusy) setDeletingNotice(null);
                }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                        {tr('Xóa thông báo nội bộ?', 'Delete internal notice?')}
                      </h3>
                      <p className="mt-1 break-words text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                        {language === 'en' ? (
                          <>
                            Notice <strong>{deletingNotice.title}</strong> will be permanently deleted from Cloud Firestore and cannot be undone.
                          </>
                        ) : (
                          <>
                            Thông báo <strong>{deletingNotice.title}</strong> sẽ bị xóa bền vững trên Cloud Firestore và không thể hoàn tác.
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={deletingNoticeBusy}
                      onClick={() => setDeletingNotice(null)}
                      className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-700"
                    >
                      {tr('Hủy', 'Cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={deletingNoticeBusy}
                      onClick={() => void handleConfirmDeleteNotice()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {deletingNoticeBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {deletingNoticeBusy ? tr('Đang xóa...', 'Deleting...') : tr('Xác nhận xóa', 'Confirm Delete')}
                    </button>
                  </div>
                </div>
              </div>
            </BodyPortal>
          )}
        </div>
      )}

      {/* 7. ACTIVE ADMIN DEVICE SESSIONS & REMOTE LOGOUT */}
      {subTab === 'devices' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="w-full min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-slate-900 break-words dark:text-zinc-100">
                {tr('Thiết bị & Phiên đăng nhập cổng Admin đang hoạt động', 'Active Admin Portal Devices & Sessions')} ({hr.sessions.length})
              </h3>
              <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
                {tr('Theo dõi máy tính và điện thoại đang mở cổng quản trị; bấm Đăng xuất từ xa để khóa phiên.', 'Monitor computers and phones logged into the admin portal; click Remote Sign Out to revoke a session.')}
              </p>
            </div>
            {isManagerOrOwner && hr.sessions.length > 1 && (
              <button
                type="button"
                onClick={() => void handleRevokeOthers()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-700 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                {tr('Đăng xuất tất cả thiết bị khác', 'Sign out all other devices')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {hr.sessions.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-500">
                {tr('Chưa ghi nhận phiên thiết bị nào.', 'No active device sessions recorded.')}
              </div>
            ) : (
              hr.sessions.map((s) => {
                const isCurrent = s.deviceId === adminDeviceId;
                return (
                  <div
                    key={s.deviceId}
                    className={`flex items-center justify-between gap-3 rounded-xl border-2 bg-white p-4 text-xs dark:bg-zinc-900 dark:text-zinc-100 ${
                      isCurrent ? 'border-[#1D4ED8] dark:border-blue-500/70' : 'border-slate-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-800 dark:bg-zinc-800 dark:text-zinc-100">
                        {s.deviceType === 'mobile' ? <Smartphone className="h-5 w-5" /> : <Laptop className="h-5 w-5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900 dark:text-zinc-100">
                          <span className="truncate">{s.browser} · {s.os}</span>
                          {isCurrent && (
                            <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-300">
                              {tr('Thiết bị hiện tại', 'Current device')}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-slate-600 dark:text-zinc-400">{s.displayName} ({s.email}) · {s.roleTitle}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                          IP: {s.ip} · {tr('Hoạt động:', 'Active:')} {new Date(s.lastActiveAt).toLocaleTimeString(dateLocale)}
                        </p>
                      </div>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(s.deviceId)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 font-bold text-rose-700 hover:bg-rose-600 hover:text-white whitespace-nowrap dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        {tr('Đăng xuất từ xa', 'Remote Sign Out')}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Google Workspace explicit confirmation modal */}
      {wsPendingAction && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 dark:bg-black/75"
          onClick={() => !wsBusy && setWsPendingAction(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">{wsPendingAction.title}</h4>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">{wsPendingAction.description}</p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={wsBusy}
                onClick={() => setWsPendingAction(null)}
                className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                {tr('Hủy', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={wsBusy}
                onClick={() => void executeWsPending()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
              >
                {wsBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {wsPendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
        </BodyPortal>
      )}

      {cleanupModalOpen && (
        <BodyPortal>
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 dark:bg-black/75"
            onClick={() => !cleanupBusy && setCleanupModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                {tr('Dọn sạch dữ liệu mẫu nhân sự & toàn hệ thống', 'Clean Up Demo HR & System Data')}
              </h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                {tr(
                  'Xóa toàn bộ nhân viên mẫu, bản ghi chấm công/OT/ca/tạm ứng/phiếu lương mồ côi, KOL mẫu và dữ liệu demo/seed còn sót trên Cloud Firestore.',
                  'Deletes all sample employees, orphaned attendance/OT/shift/advance/payslip records, demo KOLs, and residual seed data from Cloud Firestore.',
                )}
              </p>
              <p className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                {tr(
                  'Bảo toàn 100% nhân viên thật (La Phát, Sợi Store), sản phẩm thật, đơn hàng thật, cài đặt shop, GA4, CMS và voucher thật.',
                  'Preserves 100% of real staff accounts, real products, real orders, store settings, GA4, CMS, and real vouchers.',
                )}
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={() => setCleanupModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={async () => {
                    setCleanupBusy(true);
                    try {
                      const headers = {
                        'Content-Type': 'application/json',
                        ...(await getAdminAuthHeaders()),
                      };
                      const resp = await fetch('/api/admin/cleanup-demo-data', {
                        method: 'POST',
                        headers,
                      });
                      const data = (await resp.json().catch(() => ({}))) as {
                        ok?: boolean;
                        error?: string;
                        totalDeleted?: number;
                        hr?: { totalDeleted?: number };
                        kol?: { totalDeleted?: number };
                        cskh?: { totalDeleted?: number };
                      };
                      if (!resp.ok || !data.ok) {
                        throw new Error(data.error || tr('Không thể dọn dữ liệu mẫu.', 'Failed to clean up demo data.'));
                      }
                      setCleanupModalOpen(false);
                      await loadHrState();
                      notify(
                        tr(
                          `Đã dọn sạch ${Number(data.totalDeleted || 0)} bản ghi mẫu (HR: ${Number(data.hr?.totalDeleted || 0)}, KOL: ${Number(data.kol?.totalDeleted || 0)}, CSKH: ${Number(data.cskh?.totalDeleted || 0)}).`,
                          `Cleaned up ${Number(data.totalDeleted || 0)} demo records (HR: ${Number(data.hr?.totalDeleted || 0)}, KOL: ${Number(data.kol?.totalDeleted || 0)}, CSKH: ${Number(data.cskh?.totalDeleted || 0)}).`,
                        ),
                        'success',
                      );
                    } catch (err) {
                      notify(err instanceof Error ? err.message : tr('Lỗi khi dọn dữ liệu mẫu.', 'Error cleaning up demo data.'), 'error');
                    } finally {
                      setCleanupBusy(false);
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {cleanupBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {cleanupBusy ? tr('Đang dọn sạch...', 'Cleaning up...') : tr('Xác nhận dọn sạch', 'Confirm Cleanup')}
                </button>
              </div>
            </div>
          </div>
        </BodyPortal>
      )}
      <QrAttendanceScannerModal
        open={attScannerOpen}
        onClose={() => setAttScannerOpen(false)}
        onScanCode={(code) => {
          setAttQrInput(code);
          setAttMethod('qr');
          notify(tr(`Đã quét mã QR: ${code}`, `Scanned QR code: ${code}`), 'success');
        }}
      />
    </div>
  );
}
