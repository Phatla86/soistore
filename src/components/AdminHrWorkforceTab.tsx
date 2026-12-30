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
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  ADMIN_PERMISSION_SECTIONS,
  ROLE_PERMISSION_PRESETS,
  formatVND,
  getOrderTimestampValue,
} from '../utils/commerce';
import {
  CAREER_SALARY_LADDER,
  DEFAULT_OT_HOURLY_RATE,
  SHIFT_LABELS,
  SHIFT_SHORT_LABELS,
  STAFF_POSITION_LABELS,
  analyzeShiftCoverage,
  buildPrintablePayslipHtml,
  computeRoleKpiScore,
  computeSalaryProgression,
  filterHrStateToRealEmployees,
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

function getWeekDates(baseDateStr: string): string[] {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr) ? new Date(`${baseDateStr}T00:00:00`) : new Date();
  const day = base.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(base.getTime() + diffToMon * 86_400_000);
  const res: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getTime() + i * 86_400_000);
    res.push(d.toISOString().slice(0, 10));
  }
  return res;
}

const WEEKDAY_VN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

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

  // Shift Scheduler state
  const [weekAnchorDate, setWeekAnchorDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shiftAssignDate, setShiftAssignDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shiftAssignSlot, setShiftAssignSlot] = useState<ShiftSlot>('morning');
  const [shiftAssignEmpId, setShiftAssignEmpId] = useState('');
  const [shiftAssignPos, setShiftAssignPos] = useState<'cashier' | 'packer' | 'support' | 'manager'>('cashier');
  const [shiftAlertExpanded, setShiftAlertExpanded] = useState(false);
  const [selectedMobileDay, setSelectedMobileDay] = useState(() => new Date().toISOString().slice(0, 10));

  // Leave / Swap request state
  const [reqType, setReqType] = useState<'leave' | 'swap'>('leave');
  const [reqDate, setReqDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reqShift, setReqShift] = useState<ShiftSlot>('morning');
  const [reqTargetEmpId, setReqTargetEmpId] = useState('');
  const [reqReason, setReqReason] = useState('');

  // Payroll & Payslip state
  const [payMonth, setPayMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [advEmpId, setAdvEmpId] = useState('');
  const [advAmount, setAdvAmount] = useState('500000');
  const [advReason, setAdvReason] = useState('Tạm ứng giữa tháng');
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
      notify('Không thể tải dữ liệu nhân sự & chấm công.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, notify]);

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
        `Đã sao lưu ${empRes.synced} nhân sự & ${wfRes.syncedSections} phân hệ chấm công/ca/KPI/lương lên cloud bền vững.`,
        'success',
      );
      await loadHrState();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể đồng bộ cloud.', 'error');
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

  const weekDates = useMemo(() => getWeekDates(weekAnchorDate), [weekAnchorDate]);
  // Order mobile selector Sun -> Sat (CN · T2 · T3 · T4 · T5 · T6 · T7)
  const mobileWeekDates = useMemo(() => {
    if (weekDates.length !== 7) return weekDates;
    return [weekDates[6], weekDates[0], weekDates[1], weekDates[2], weekDates[3], weekDates[4], weekDates[5]];
  }, [weekDates]);

  useEffect(() => {
    if (mobileWeekDates.length === 0) return;
    if (!mobileWeekDates.includes(selectedMobileDay)) {
      const today = new Date().toISOString().slice(0, 10);
      setSelectedMobileDay(mobileWeekDates.includes(today) ? today : mobileWeekDates[1] || mobileWeekDates[0]);
    }
  }, [mobileWeekDates, selectedMobileDay]);

  const ensureWorkspaceSession = useCallback(async () => {
    const existing = getWorkspaceSession();
    if (existing) return existing;
    const connected = await connectGoogleWorkspace();
    notify(`Đã kết nối Google Workspace (${connected.email || 'Google'}).`, 'success');
    return connected;
  }, [notify]);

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
        notify(err instanceof Error ? err.message : 'Không thể hoàn tất thao tác Google Workspace.', 'error');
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
      notify(`Tuần ${weekDates[0]} → ${weekDates[6]} chưa có ca trực nào đang hoạt động để đồng bộ.`, 'info');
      return;
    }
    try {
      await ensureWorkspaceSession();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể kết nối Google Workspace.', 'error');
      return;
    }
    const slotHours: Record<ShiftSlot, { start: string; end: string }> = {
      morning: { start: '08:00', end: '14:00' },
      afternoon: { start: '14:00', end: '20:00' },
      evening: { start: '20:00', end: '23:00' },
    };
    setWsPendingAction({
      title: 'Xác nhận đồng bộ ca trực sang Google Calendar',
      description: `Tạo ${activeShifts.length} sự kiện ca trực trong tuần (${weekDates[0]} → ${weekDates[6]}) trên Google Calendar chính, kèm thông báo nhắc trước 30 phút.`,
      confirmLabel: `Đồng bộ ${activeShifts.length} ca`,
      run: async () => {
        let okCount = 0;
        let failCount = 0;
        for (const shift of activeShifts) {
          const hours = slotHours[shift.shift] || slotHours.morning;
          const posLabel = STAFF_POSITION_LABELS[shift.position] || shift.position;
          try {
            await createCalendarEvent({
              summary: `[${shopInfo.brandName || 'SỢI'}] ${SHIFT_SHORT_LABELS[shift.shift]} · ${shift.employeeName} (${posLabel})`,
              description: `Ca trực ${SHIFT_LABELS[shift.shift]}\nNhân viên: ${shift.employeeName}\nVị trí: ${posLabel}${shift.note ? `\nGhi chú: ${shift.note}` : ''}`,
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
            ? `Đã đồng bộ thành công ${okCount} ca trực lên Google Calendar (nhắc trước 30 phút).`
            : `Đã đồng bộ ${okCount}/${activeShifts.length} ca (${failCount} ca lỗi).`,
          failCount === 0 ? 'success' : 'error',
        );
      },
    });
  };

  const requestSendPayslipEmail = async (p: PayslipRecord) => {
    if (!p.employeeEmail) {
      notify(`Nhân viên ${p.employeeName} chưa có địa chỉ email để gửi phiếu lương.`, 'error');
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
        notify(data.error || 'Không thể gửi email phiếu lương qua Resend.', 'error');
        return;
      }
      notify(`Đã gửi Email HTML phiếu lương kỳ ${p.month} tới ${p.employeeEmail}.`, 'success');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } finally {
      setSendingPayslipId(null);
    }
  };

  const buildPayslipPrintOptions = (sizeOverride?: 'A5' | 'A6') => ({
    brandName: shopInfo.brandName || 'SỢI STORE',
    hotline: shopInfo.hotline || '0901 234 567',
    address: shopInfo.address || 'TP. Hồ Chí Minh · Việt Nam',
    website: 'https://soistore.id.vn',
    paperSize: sizeOverride || payslipPaperSize,
  });

  const shiftCoverageIssues = useMemo(() => {
    if (!hr) return [];
    return analyzeShiftCoverage(hr.shifts, weekDates, ['morning', 'afternoon']);
  }, [hr, weekDates]);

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
      notify('Vui lòng nhập hoặc quét mã QR 30 giây đang hiển thị.', 'error');
      return;
    }
    if (attMethod === 'gps' && (!attLat.trim() || !attLng.trim())) {
      notify('Vui lòng lấy vị trí GPS trước khi chấm công.', 'error');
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
        notify(data.error || 'Chấm công thất bại.', 'error');
        return;
      }
      notify(
        action === 'checkin'
          ? `Đã Check-in (${attMethod === 'qr' ? 'QR động 30s' : `GPS ${data.record?.distanceMeters ?? 0}m`}).`
          : `Đã Check-out: ${data.record?.workedHours ?? 0}h. Nếu có tăng ca, vui lòng gửi báo cáo OT tại tab Tăng ca (OT).`,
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
        notify('Trình duyệt không hỗ trợ GPS, đã điền tọa độ mẫu của shop để kiểm tra.', 'info');
      } else {
        notify('Trình duyệt không hỗ trợ định vị GPS.', 'error');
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
        notify(`Đã lấy tọa độ GPS (${latStr}, ${lngStr}).`, 'success');
      },
      () => {
        if (target === 'staff' && hr?.config) {
          setAttLat(String(hr.config.shopLat));
          setAttLng(String(hr.config.shopLng));
          notify('Không đọc được GPS thiết bị (hoặc bị chặn); có thể chỉnh tọa độ kiểm thử.', 'info');
        } else {
          notify('Không lấy được quyền truy cập vị trí GPS.', 'error');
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
        notify(err.error || 'Không lưu được cấu hình GPS.', 'error');
        return;
      }
      notify('Đã cập nhật tọa độ & bán kính GPS cửa hàng.', 'success');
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
      notify('Chưa có nhân viên nào để xếp ca. Hãy thêm nhân viên trước.', 'error');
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
      notify(d.error || 'Không thể xếp ca.', 'error');
      return;
    }
    notify(`Đã xếp ca cho ${targetEmp.fullName}.`, 'success');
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
      notify('Đã xóa ca khỏi lịch.', 'info');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    }
  };

  const handleSubmitLeaveSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    const headers = await getAdminAuthHeaders();
    const resp = await fetch('/api/hr/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({
        type: reqType,
        requesterId: attEmployeeId,
        date: reqDate,
        shift: reqShift,
        targetEmployeeId: reqType === 'swap' ? reqTargetEmpId : undefined,
        reason: reqReason.trim(),
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || 'Không thể gửi đơn.', 'error');
      return;
    }
    setReqReason('');
    notify('Đã gửi đơn xin nghỉ phép / đổi ca.', 'success');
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
      notify(d.error || 'Không thể duyệt đơn.', 'error');
      return;
    }
    notify(
      decision === 'approved'
        ? 'Đã duyệt 1 chạm & tự động cập nhật vào lịch ca!'
        : 'Đã từ chối yêu cầu.',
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
      notify(d.error || 'Không thể tính lương.', 'error');
      return;
    }
    notify(
      publish
        ? `Đã phát hành & gửi phiếu lương tháng ${payMonth} tới tài khoản từng nhân viên.`
        : `Đã tính nháp bảng lương tháng ${payMonth}.`,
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
      notify(d.error || 'Không thể phát hành phiếu lương.', 'error');
      return;
    }
    notify('Đã phát hành phiếu lương riêng cho nhân viên.', 'success');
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
      notify(d.error || 'Không thể xác nhận phiếu lương.', 'error');
      return;
    }
    notify('Đã xác nhận đã xem phiếu lương.', 'success');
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
      notify('Vui lòng nhập họ tên và email Google của nhân viên.', 'error');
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
        notify(d.error || 'Không thể lưu thông tin nhân viên.', 'error');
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
          notify('Đã lưu tạm trên máy chủ nhưng chưa đồng bộ được lên cloud — hãy bấm "Sao lưu Cloud".', 'error');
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
            // non-fatal: user can click "Đồng bộ Firestore" button to retry
          }
        }
      }
      resetEmployeeForm();
      notify(
        payload.active === false
          ? 'Đã lưu hồ sơ & tạm khóa quyền đăng nhập cổng quản trị (đã lưu cloud).'
          : editingEmpId
            ? 'Đã cập nhật hồ sơ & phân quyền nhân viên (đồng bộ cloud & tức thì).'
            : 'Đã thêm nhân viên mới và lưu bền vững trên cloud.',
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
      notify(d.error || 'Không thể thay đổi trạng thái nhân viên.', 'error');
      return;
    }
    const updatedEmp = (d as { employee?: EmployeeCompProfile }).employee;
    if (updatedEmp && emp.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      try {
        await upsertHrEmployeeToFirestore(updatedEmp);
      } catch {
        notify('Đã cập nhật trạng thái nhưng chưa đồng bộ được lên cloud.', 'error');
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
            // non-fatal: server lock already blocks access immediately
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
          // non-fatal: user can click "Đồng bộ Firestore" button to retry
        }
      }
    }
    notify(
      nextActive
        ? 'Đã mở khóa & khôi phục quyền đăng nhập cổng quản trị cho nhân viên (đã lưu cloud).'
        : 'Đã tạm khóa tài khoản & thu hồi quyền đăng nhập cổng quản trị (đã lưu cloud).',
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
      notify(d.error || 'Không thể xóa nhân viên.', 'error');
      return;
    }
    if (targetEmp?.email && targetEmp.email.toLowerCase() !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      try {
        await deleteHrEmployeeFromFirestore(targetEmp.email);
      } catch {
        // non-fatal if cloud doc wasn't created yet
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
        // non-fatal: HR profile already deleted and server denies access
      }
    }
    setConfirmDeleteEmpId(null);
    if (editingEmpId === empId) resetEmployeeForm();
    notify('Đã xóa hồ sơ & thu hồi quyền truy cập nhân viên trên cloud.', 'success');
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
      notify('Chưa có nhân viên nào để ghi nhận tạm ứng.', 'error');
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
        reason: advReason,
      }),
    });
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      notify(d.error || 'Không thể gửi yêu cầu tạm ứng lương.', 'error');
      return;
    }
    setAdvReason('');
    const advStatus = d?.advance?.status;
    notify(
      advStatus === 'pending'
        ? `Đã gửi đề nghị tạm ứng lương cho ${targetEmp.fullName} (Chờ Chủ shop/Quản lý duyệt).`
        : `Đã ghi nhận tạm ứng cho ${targetEmp.fullName}.`,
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
      notify(d.error || 'Không thể xử lý đơn tạm ứng.', 'error');
      return;
    }
    notify(
      decision === 'approved'
        ? 'Đã duyệt tạm ứng & tự động trừ vào kỳ lương.'
        : 'Đã từ chối yêu cầu tạm ứng.',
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
      notify(d.error || 'Không thể xử lý KPI.', 'error');
      return;
    }
    notify(
      decision === 'approved'
        ? 'Đã duyệt KPI vai trò & ghi nhận vào thưởng kỳ.'
        : 'Đã từ chối KPI vai trò.',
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
    notify('Đã đồng bộ số liệu thực tế từ hệ thống đơn hàng.', 'info');
  };

  const handleEvaluateKpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = resolveEmpSelection(kpiEmpId);
    if (!targetEmp) {
      notify('Chưa có nhân viên nào để chấm điểm KPI.', 'error');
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
      notify(d.error || 'Không thể lưu điểm KPI vai trò.', 'error');
      return;
    }
    notify(`Đã chấm & lưu điểm KPI cho ${targetEmp.fullName}.`, 'success');
    await loadHrState();
    void syncWorkforceCloudBestEffort();
  };

  const handleSaveQuarterlyReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = resolveEmpSelection(qRevEmpId);
    if (!targetEmp) {
      notify('Chưa có nhân viên nào để đánh giá quý.', 'error');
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
      notify(d.error || 'Không thể lưu đánh giá năng lực quý.', 'error');
      return;
    }
    setQRevStrengths('');
    setQRevGoals('');
    setQRevPromote(false);
    notify(`Đã lưu đánh giá quý cho ${targetEmp.fullName}.`, 'success');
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
      notify(d.error || 'Không thể đăng thông báo.', 'error');
      return;
    }
    setNoticeTitle('');
    setNoticeContent('');
    setNoticeSpotRule('');
    notify('Đã đăng thông báo nội bộ.', 'success');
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
      notify('Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo.', 'error');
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
        notify(d.error || 'Không thể cập nhật thông báo nội bộ.', 'error');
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
      notify('Đã lưu thay đổi thông báo lên Cloud Firestore.', 'success');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } catch {
      notify('Lỗi kết nối khi cập nhật thông báo.', 'error');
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
        notify(d.error || 'Không thể xóa thông báo nội bộ.', 'error');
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
      notify('Đã xóa thông báo nội bộ khỏi Cloud Firestore.', 'success');
      await loadHrState();
      void syncWorkforceCloudBestEffort();
    } catch {
      notify('Lỗi kết nối khi xóa thông báo.', 'error');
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
      notify('Đã gửi lệnh đăng xuất từ xa tức thì tới thiết bị.', 'success');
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
      notify('Đã đăng xuất toàn bộ các thiết bị khác.', 'success');
      await loadHrState();
    }
  };

  if (loading || !hr) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải phân hệ Nhân sự, Chấm công & Thiết bị...
      </div>
    );
  }

  const pendingReqCount = hr.leaveSwapRequests.filter((r) => r.status === 'pending').length;
  const pendingOtCount = (hr.otRequests || []).filter((r) => r.status === 'pending').length;
  const subTabs: Array<{ id: HrSubTab; label: string; icon: typeof QrCode; badge?: number }> = [
    ...(isManagerOrOwner
      ? [{ id: 'employees' as const, label: 'Nhân viên & Phân quyền', icon: Shield, badge: hr.employees.length }]
      : []),
    { id: 'attendance', label: 'Chấm công QR/GPS', icon: QrCode },
    { id: 'ot', label: 'Tăng ca (OT)', icon: Clock, badge: pendingOtCount },
    { id: 'shifts', label: 'Lịch ca trực', icon: CalendarDays, badge: shiftCoverageIssues.length },
    { id: 'requests', label: 'Nghỉ phép / Đổi ca', icon: UserCheck, badge: pendingReqCount },
    { id: 'payroll', label: 'Lương & Phiếu PDF', icon: DollarSign },
    { id: 'kpi', label: 'KPI & Bậc lương', icon: Award },
    { id: 'notices', label: 'Thông báo nội bộ', icon: Bell },
    { id: 'devices', label: 'Phiên thiết bị', icon: Laptop, badge: hr.sessions.length },
  ];

  const activeSubTabMeta = subTabs.find((t) => t.id === subTab) || subTabs[0];
  const ActiveSubTabIcon = activeSubTabMeta.icon;
  const sortedNotices = [...hr.notices].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const monthPayslips = hr.payslips.filter((p) => p.month === payMonth);

  return (
    <div className="space-y-5">
      {/* Sticky Sub-navigation bar */}
      <div className="sticky -top-3 z-20 -mx-3 -mt-3 border-b border-slate-200 bg-[#F4F5F7] px-3 py-2 sm:-top-6 sm:-mx-6 sm:-mt-6 sm:px-6 lg:top-[var(--app-header-offset)] lg:mx-0 lg:mt-0 lg:border-b-0 lg:px-0 lg:py-1.5">
        {/* Mobile (< md): Compact 1-line selector opening a 2-column Bottom Sheet */}
        <button
          type="button"
          onClick={() => setMobileSubTabSheetOpen(true)}
          aria-expanded={mobileSubTabSheetOpen}
          aria-haspopup="dialog"
          className="flex h-11 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-left shadow-xs transition-colors active:bg-slate-50 md:hidden"
        >
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#141413] text-[#D9FF00]">
              <ActiveSubTabIcon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="truncate text-[13px] font-bold text-slate-900">
              {activeSubTabMeta.label}
            </span>
            {activeSubTabMeta.badge !== undefined && activeSubTabMeta.badge > 0 && (
              <span className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-md bg-rose-100 px-1.5 font-mono text-[10px] font-bold text-rose-700 tabular-nums">
                {activeSubTabMeta.badge}
              </span>
            )}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 whitespace-nowrap">
            <span>Đổi mục</span>
            <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          </span>
        </button>

        {/* Desktop & Tablet (md:+): Original horizontal sub-tabs */}
        <div className="hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm md:flex md:flex-wrap md:items-center md:gap-1.5">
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
                    ? 'bg-[#141413] text-[#D9FF00]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t.label}</span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                      active ? 'bg-[#D9FF00] text-[#141413]' : 'bg-rose-100 text-rose-700'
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
        title="Chọn mục Nhân sự"
        subtitle="Chạm để chuyển nhanh phân hệ nhân sự"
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
                    ? 'border-[#141413] bg-[#141413] text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      active
                        ? 'bg-[#D9FF00] text-[#141413]'
                        : 'bg-white text-slate-700 shadow-2xs ring-1 ring-slate-200/80'
                    }`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  </span>
                  {t.badge !== undefined && t.badge > 0 ? (
                    <span
                      className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold tabular-nums ${
                        active ? 'bg-[#D9FF00] text-[#141413]' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {t.badge}
                    </span>
                  ) : active ? (
                    <Check className="h-4 w-4 text-[#D9FF00]" aria-hidden="true" />
                  ) : null}
                </div>
                <span className={`text-xs leading-snug ${active ? 'font-bold text-white' : 'font-semibold text-slate-900'}`}>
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
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="space-y-3 border-b border-slate-100 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <h4 className="min-w-0 truncate font-display text-sm font-bold text-slate-900 sm:text-base">
                    Danh sách nhân viên ({hr.employees.length})
                  </h4>
                  <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                    Lưu Cloud
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openNewEmployeeModal}
                  className="hidden min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white sm:inline-flex"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Thêm nhân viên
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Tài khoản đồng bộ bền vững trên Cloud, không bị mất khi cập nhật hệ thống.
              </p>

              <button
                type="button"
                onClick={openNewEmployeeModal}
                className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-4 text-sm font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white sm:hidden"
              >
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                Thêm nhân viên
              </button>

              {isManagerOrOwner && (
                <div className={`grid gap-2 ${isOwner ? 'grid-cols-2' : 'grid-cols-1'} sm:flex sm:flex-wrap sm:items-center`}>
                  {isOwner && (
                    <button
                      type="button"
                      disabled={cleanupBusy}
                      onClick={() => setCleanupModalOpen(true)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:border-rose-400 hover:bg-rose-100 disabled:opacity-50"
                    >
                      {cleanupBusy ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      Dọn dữ liệu mẫu
                    </button>
                  )}
                  {isManagerOrOwner && (
                    <button
                      type="button"
                      disabled={cloudSyncing}
                      onClick={() => void handleManualCloudSync()}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-900 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${cloudSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                      {cloudSyncing ? 'Đang đồng bộ...' : 'Sao lưu Cloud'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {hr.employees.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 px-4 py-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                  <Users className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-800">Chưa có nhân viên nào</p>
                  <p className="text-xs text-slate-500">Thêm email Google của nhân viên để tự động cấp quyền truy cập.</p>
                </div>
                <button
                  type="button"
                  onClick={openNewEmployeeModal}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-5 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Thêm nhân viên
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
                        ? 'Chủ sở hữu'
                        : effectiveRole === 'manager'
                          ? 'Quản lý'
                          : STAFF_POSITION_LABELS[emp.position] || emp.position;
                    const roleMetaText =
                      effectiveRole === 'owner' ? roleLabel : `${roleLabel} · Bậc ${emp.gradeLevel}`;
                    const permissionLabel =
                      effectiveRole === 'owner'
                        ? 'Toàn quyền'
                        : `${emp.allowedSections?.length ?? 0}/${ADMIN_PERMISSION_SECTIONS.length} mục`;

                    return (
                      <article
                        key={emp.id}
                        className={`min-w-0 space-y-2.5 overflow-hidden rounded-xl border p-3.5 ${
                          emp.active === false
                            ? 'border-slate-200 bg-slate-50/80'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex min-w-0 items-start justify-between gap-2.5">
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <div
                              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                                effectiveRole === 'owner'
                                  ? 'bg-violet-100 text-violet-700'
                                  : effectiveRole === 'manager'
                                    ? 'bg-blue-100 text-[#1D4ED8]'
                                    : 'bg-slate-100 text-slate-700'
                              }`}
                              aria-hidden="true"
                            >
                              {initialLetter}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {emp.fullName}
                              </p>
                              <p className="truncate text-xs text-slate-500">{emp.email}</p>
                            </div>
                          </div>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                              emp.active === false
                                ? 'border-rose-200 bg-rose-50 text-rose-700'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {emp.active === false ? 'Tạm khóa' : 'Hoạt động'}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              effectiveRole === 'owner'
                                ? 'border-violet-200 bg-violet-50 text-violet-700'
                                : effectiveRole === 'manager'
                                  ? 'border-blue-200 bg-blue-50 text-[#1D4ED8]'
                                  : 'border-slate-200 bg-slate-100 text-slate-700'
                            }`}
                          >
                            {roleMetaText}
                          </span>
                          <span className="inline-flex items-center whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                            {permissionLabel}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              emp.uid
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-amber-200 bg-amber-50 text-amber-800'
                            }`}
                          >
                            {emp.uid ? (
                              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            {emp.uid ? 'Đã liên kết' : 'Chờ liên kết'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                          {isBootstrapRow ? (
                            <span className="text-xs font-medium text-slate-400">Chủ hệ thống</span>
                          ) : (
                            <>
                              {canManageRow && (
                                <button
                                  type="button"
                                  onClick={() => startEditEmployee(emp)}
                                  className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-slate-900"
                                >
                                  <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  Phân quyền
                                </button>
                              )}
                              {canManageRow && (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleEmployeeActive(emp)}
                                  className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold ${
                                    emp.active === false
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                      : 'border-amber-200 bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {emp.active === false ? (
                                    <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  )}
                                  {emp.active === false ? 'Mở khóa' : 'Khóa'}
                                </button>
                              )}
                              {isOwner && emp.active !== false && emp.uid && !syncedInFirestore && onSyncFirestoreAdmin && (
                                <button
                                  type="button"
                                  disabled={syncingEmpId === emp.id}
                                  onClick={() => void handleSyncEmployeeToFirestore(emp)}
                                  className="inline-flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#1D4ED8]/30 bg-blue-50 px-3 text-xs font-semibold text-[#1D4ED8] disabled:opacity-50"
                                >
                                  <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncingEmpId === emp.id ? 'animate-spin' : ''}`} aria-hidden="true" />
                                  {syncingEmpId === emp.id ? 'Đang sync...' : 'Đồng bộ'}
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
                                      Xác nhận xóa
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEmpId(null)}
                                      className="inline-flex min-h-[36px] items-center justify-center whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600"
                                    >
                                      Hủy
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteEmpId(emp.id)}
                                    aria-label={`Xóa nhân viên ${emp.fullName}`}
                                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-rose-200 bg-white px-2.5 text-rose-600 hover:bg-rose-50"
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
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="sticky left-0 z-20 min-w-[160px] bg-slate-50 px-4 py-3 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)]">
                          Nhân viên
                        </th>
                        <th className="min-w-[140px] px-4 py-3">Vai trò &amp; Vị trí</th>
                        <th className="min-w-[110px] px-4 py-3">Quyền mục</th>
                        <th className="min-w-[130px] px-4 py-3">Liên kết Google UID</th>
                        <th className="min-w-[110px] px-4 py-3">Trạng thái</th>
                        <th className="min-w-[120px] px-4 py-3 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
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
                            className={`group hover:bg-slate-50 ${emp.active === false ? 'bg-slate-50/70 opacity-75' : ''}`}
                          >
                            <td className="sticky left-0 z-10 min-w-[160px] bg-white px-4 py-3 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50">
                              <p className="font-semibold text-slate-900">{emp.fullName}</p>
                              <p className="text-[11px] text-slate-500">{emp.email}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                  effectiveRole === 'owner'
                                    ? 'border-violet-200 bg-violet-50 text-violet-700'
                                    : effectiveRole === 'manager'
                                      ? 'border-blue-200 bg-blue-50 text-[#1D4ED8]'
                                      : 'border-slate-200 bg-slate-100 text-slate-700'
                                }`}
                              >
                                {effectiveRole === 'owner'
                                  ? 'Chủ sở hữu'
                                  : effectiveRole === 'manager'
                                    ? 'Quản lý'
                                    : 'Nhân viên'}
                              </span>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {STAFF_POSITION_LABELS[emp.position] || emp.position} · Bậc {emp.gradeLevel}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                              {effectiveRole === 'owner'
                                ? 'Toàn quyền'
                                : `${emp.allowedSections?.length ?? 0}/${ADMIN_PERMISSION_SECTIONS.length} mục`}
                            </td>
                            <td className="px-4 py-3">
                              {emp.uid ? (
                                <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                  Đã liên kết UID
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                  <Clock className="h-3 w-3" aria-hidden="true" />
                                  Chờ đăng nhập Google
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                disabled={isBootstrapRow || !canManageRow}
                                onClick={() => void handleToggleEmployeeActive(emp)}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-semibold disabled:opacity-50 ${
                                  emp.active === false
                                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                                    : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {emp.active === false ? <Lock className="h-3 w-3" aria-hidden="true" /> : <Check className="h-3 w-3" aria-hidden="true" />}
                                {emp.active === false ? 'Đã khóa' : 'Hoạt động'}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {isOwner && emp.active !== false && emp.uid && !isBootstrapRow && !syncedInFirestore && onSyncFirestoreAdmin && (
                                  <button
                                    type="button"
                                    disabled={syncingEmpId === emp.id}
                                    onClick={() => void handleSyncEmployeeToFirestore(emp)}
                                    className="inline-flex h-7 items-center gap-1 rounded border border-[#1D4ED8]/30 bg-blue-50 px-2 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-100 disabled:opacity-50"
                                  >
                                    {syncingEmpId === emp.id ? 'Đang đồng bộ...' : 'Đồng bộ Firestore'}
                                  </button>
                                )}
                                {canManageRow && !isBootstrapRow && (
                                  <button
                                    type="button"
                                    onClick={() => startEditEmployee(emp)}
                                    className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-slate-900"
                                  >
                                    <Pencil className="h-3 w-3" aria-hidden="true" />
                                    Sửa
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
                                        Xác nhận xóa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteEmpId(null)}
                                        className="inline-flex h-7 items-center rounded border border-slate-200 px-2 text-[11px] text-slate-600"
                                      >
                                        Hủy
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEmpId(emp.id)}
                                      className="inline-flex h-7 items-center gap-1 rounded border border-rose-200 bg-white px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                                    >
                                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                                      Xóa
                                    </button>
                                  )
                                )}
                                {isBootstrapRow && (
                                  <span className="text-[11px] font-medium text-slate-400">Chủ hệ thống</span>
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
                aria-label={editingEmpId ? 'Chỉnh sửa nhân viên' : 'Thêm nhân viên'}
                className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
                onClick={() => {
                  setEmployeeModalOpen(false);
                  setSalaryAccordionOpen(false);
                }}
              >
                <div
                  className="soi-sheet-in flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {editingEmpId ? 'Chỉnh sửa nhân viên' : 'Thêm nhân viên'}
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Đăng nhập đúng email Google để tự động liên kết quyền.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEmployeeModalOpen(false);
                        setSalaryAccordionOpen(false);
                      }}
                      aria-label="Đóng biểu mẫu nhân viên"
                      className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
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
                        <label className="block min-w-0 font-semibold text-slate-700">
                          Họ và tên *
                          <input
                            required
                            value={newEmpName}
                            onChange={(e) => setNewEmpName(e.target.value)}
                            placeholder="VD: Nguyễn Minh Anh"
                            className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-normal sm:text-sm"
                          />
                        </label>
                        <label className="block min-w-0 font-semibold text-slate-700">
                          Email Google *
                          <input
                            required
                            type="email"
                            autoCapitalize="none"
                            autoCorrect="off"
                            value={newEmpEmail}
                            onChange={(e) => setNewEmpEmail(e.target.value)}
                            placeholder="nhanvien@gmail.com"
                            className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-normal sm:text-sm"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="block min-w-0 font-semibold text-slate-700">
                            Vị trí
                            <select
                              value={newEmpPos}
                              onChange={(e) => setNewEmpPos(e.target.value as 'cashier' | 'packer' | 'support' | 'manager')}
                              className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 text-base font-medium sm:text-sm"
                            >
                              <option value="cashier">Thu ngân / Bán hàng</option>
                              <option value="packer">Đóng gói / Kho</option>
                              <option value="support">CSKH</option>
                              <option value="manager">Quản lý vận hành</option>
                            </select>
                          </label>
                          <label className="block min-w-0 font-semibold text-slate-700">
                            Vai trò
                            <select
                              value={newEmpRoleTitle}
                              onChange={(e) => setNewEmpRoleTitle(e.target.value as 'staff' | 'manager' | 'owner')}
                              className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 text-base font-medium sm:text-sm"
                            >
                              <option value="staff">Nhân viên</option>
                              {isOwner && <option value="manager">Quản lý</option>}
                              {isOwner && <option value="owner">Chủ sở hữu</option>}
                            </select>
                          </label>
                        </div>
                      </div>

                      <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
                        <button
                          type="button"
                          aria-expanded={salaryAccordionOpen}
                          onClick={() => setSalaryAccordionOpen((prev) => !prev)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-bold text-slate-800 hover:bg-slate-100/70"
                        >
                          <span>Cài đặt lương &amp; ngày sinh</span>
                          {salaryAccordionOpen ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                          )}
                        </button>
                        {salaryAccordionOpen && (
                          <div className="grid grid-cols-2 gap-3 border-t border-slate-200 bg-white p-3.5">
                            <label className="block min-w-0 font-semibold text-slate-700">
                              Lương/giờ (đ)
                              <input
                                type="number"
                                min={0}
                                value={newEmpHourly}
                                onChange={(e) => setNewEmpHourly(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal sm:text-sm"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700">
                              Ăn trưa/ngày (đ)
                              <input
                                type="number"
                                min={0}
                                value={newEmpMeal}
                                onChange={(e) => setNewEmpMeal(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal sm:text-sm"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700">
                              Lương cơ bản (đ)
                              <input
                                type="number"
                                min={0}
                                value={newEmpBaseSalary}
                                onChange={(e) => setNewEmpBaseSalary(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal sm:text-sm"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700">
                              Hoa hồng (%)
                              <input
                                type="number"
                                min={0}
                                max={30}
                                step="0.5"
                                value={newEmpCommPct}
                                onChange={(e) => setNewEmpCommPct(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal sm:text-sm"
                              />
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700">
                              Bậc lương
                              <select
                                value={newEmpGrade}
                                onChange={(e) => setNewEmpGrade(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-medium sm:text-sm"
                              >
                                {[1, 2, 3, 4, 5].map((lv) => (
                                  <option key={lv} value={lv}>Bậc {lv}</option>
                                ))}
                              </select>
                            </label>
                            <label className="block min-w-0 font-semibold text-slate-700">
                              Ngày sinh
                              <input
                                type="date"
                                value={newEmpBirthday}
                                onChange={(e) => setNewEmpBirthday(e.target.value)}
                                className="mt-1 box-border min-h-[44px] w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200 bg-white px-2.5 font-mono text-base font-normal sm:text-sm"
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
                          { key: 'Bán hàng', title: 'Bán hàng' },
                          { key: 'Kho & Sản phẩm', title: 'Kho & Sản phẩm' },
                          { key: 'Nội dung & Đánh giá', title: 'Nội dung & CSKH' },
                          { key: 'Nhân sự & Hệ thống', title: 'Nhân sự & Hệ thống' },
                        ];

                        return (
                          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900">
                                  Mẫu quyền nhanh (1 chạm)
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-slate-600">
                                  {new Set([...newEmpAllowedSections, 'hr']).size}/{ADMIN_PERMISSION_SECTIONS.length} quyền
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
                                          : 'border-slate-300 bg-white text-slate-800 hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                                      }`}
                                    >
                                      <span className="min-w-0 flex-1 break-words">{preset.label}</span>
                                      {isActive && (
                                        <span className="shrink-0 whitespace-nowrap rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                          Đang chọn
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
                                    className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 bg-slate-50/80 px-2.5 py-2">
                                      <div className="flex min-w-0 items-center gap-1.5">
                                        <h4 className="truncate text-xs font-bold text-slate-900">{group.title}</h4>
                                        <span className="shrink-0 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#1D4ED8]">
                                          {enabledCount}/{items.length}
                                        </span>
                                      </div>
                                      {editableIds.length > 0 && (
                                        <div className="flex items-center gap-1">
                                          <button
                                            type="button"
                                            disabled={allEditableSelected}
                                            onClick={handleSelectGroup}
                                            className="min-h-[28px] whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8] disabled:opacity-40"
                                          >
                                            Chọn hết
                                          </button>
                                          <button
                                            type="button"
                                            disabled={enabledCount === (items.some((opt) => opt.id === 'hr') ? 1 : 0)}
                                            onClick={handleClearGroup}
                                            className="min-h-[28px] whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:border-rose-400 hover:text-rose-700 disabled:opacity-40"
                                          >
                                            Bỏ hết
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
                                                ? 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400'
                                                : checked
                                                  ? 'border-[#1D4ED8]/45 bg-blue-50/80 font-semibold text-[#1E3A8A]'
                                                  : 'border-slate-200 bg-white font-medium text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                                            }`}
                                          >
                                            <span className="min-w-0 flex-1 break-words leading-snug">
                                              {opt.label}
                                            </span>
                                            <span
                                              className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                                lockedForManager
                                                  ? 'bg-slate-100 text-slate-400'
                                                  : checked
                                                    ? 'bg-[#1D4ED8] text-white'
                                                    : 'bg-slate-100 text-slate-500'
                                              }`}
                                            >
                                              {lockedForManager ? 'Khóa' : forced ? 'Mặc định' : checked ? 'Bật' : 'Tắt'}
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

                      <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={newEmpActive}
                          onChange={(e) => setNewEmpActive(e.target.checked)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#1D4ED8]"
                        />
                        <span>Cho phép đăng nhập cổng quản trị</span>
                      </label>
                    </div>

                    <div className="grid shrink-0 grid-cols-2 gap-2.5 border-t border-slate-100 bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:flex sm:items-center sm:justify-end sm:px-5">
                      <button
                        type="button"
                        onClick={() => {
                          setEmployeeModalOpen(false);
                          setSalaryAccordionOpen(false);
                        }}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={savingEmp}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#141413] px-5 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-60 sm:w-auto"
                      >
                        {savingEmp ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                        ) : (
                          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {savingEmp
                          ? 'Đang lưu...'
                          : editingEmpId
                            ? 'Lưu thay đổi'
                            : 'Thêm nhân viên'}
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </BodyPortal>
          )}

          {/* Owner Admin Portal Passcode settings (consolidated from former roles tab) */}
          {isBootstrapAdmin && onSavePasscode && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Mật khẩu riêng Cổng quản lý
                </h4>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                {gateSource === 'env'
                  ? 'Mật khẩu hiện đang được quản lý qua biến môi trường ADMIN_PORTAL_PASSCODE.'
                  : 'Lớp khóa bảo mật hiển thị trước bước đăng nhập Google. Khi đổi mật khẩu mới, toàn bộ phiên đang mở trên thiết bị khác sẽ bị khóa lại.'}
              </p>
              {gateSource !== 'env' && (
                <form onSubmit={onSavePasscode} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="password"
                    value={newPasscode}
                    onChange={(e) => onNewPasscodeChange?.(e.target.value)}
                    placeholder="Mật khẩu mới (≥6 ký tự)"
                    className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                  <input
                    type="password"
                    value={confirmPasscode}
                    onChange={(e) => onConfirmPasscodeChange?.(e.target.value)}
                    placeholder="Xác nhận mật khẩu mới"
                    className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={passcodeSaving}
                    className="h-10 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                  >
                    {passcodeSaving ? 'Đang cập nhật...' : 'Cập nhật mật khẩu cổng'}
                  </button>
                  {passcodeError && (
                    <p className="sm:col-span-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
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
        const vnToday = getVietnamNow();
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
        );
        const attBadgeClass =
          attStatus.state === 'working'
            ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
            : attStatus.state === 'completed'
              ? 'border-blue-200 bg-blue-100 text-[#1D4ED8]'
              : 'border-slate-300/70 bg-slate-200/80 text-slate-700';

        return (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900">
                Web chấm công riêng (<span className="font-mono text-xs">/cham-cong</span>)
              </p>
              <p className="mt-0.5 truncate text-xs text-slate-500">
                Giao diện 1 chạm dùng chung trên điện thoại cho nhân viên.
              </p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-auto sm:min-w-[240px]">
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/cham-cong`;
                  void navigator.clipboard
                    .writeText(url)
                    .then(() => notify('Đã sao chép link /cham-cong.', 'success'))
                    .catch(() => notify(url, 'info'));
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 whitespace-nowrap transition-colors hover:bg-slate-50"
              >
                Sao chép link
              </button>
              <button
                type="button"
                onClick={() => {
                  window.history.pushState({}, '', '/cham-cong');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                  window.scrollTo({ top: 0 });
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-slate-800"
              >
                Mở trang riêng
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Dynamic 30s QR Kiosk */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Mã QR chấm công động
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tự đổi mỗi 30 giây để nhân viên quét tại quầy.
                </p>
              </div>
              <span className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-[#D9FF00] tabular-nums">
                {String(qrSecondsLeft).padStart(2, '0')}s
              </span>
            </div>

            <div className="mt-4 flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Mã QR chấm công động 30 giây"
                  className="h-44 w-44 rounded-xl border border-slate-200 bg-white p-1.5"
                />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-xs text-slate-400">
                  Đang tạo QR...
                </div>
              )}
              <div className="mt-3 flex w-full min-w-0 items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 pl-3">
                <span className="min-w-0 flex-1 truncate font-mono text-xs font-semibold text-slate-900">
                  {qrToken || '...'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAttMethod('qr');
                    setAttQrInput(qrToken);
                    notify('Đã điền mã QR hiện tại vào ô chấm công.', 'info');
                  }}
                  className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF]"
                >
                  Dùng mã này
                </button>
              </div>
            </div>

            {isManagerOrOwner && (
              <form onSubmit={handleSaveGpsConfig} className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5 font-bold text-slate-800">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
                    <span className="truncate">Tọa độ GPS &amp; Bán kính shop</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => detectBrowserGps('shop_cfg')}
                    className="shrink-0 whitespace-nowrap font-semibold text-[#1D4ED8] underline"
                  >
                    Lấy vị trí hiện tại
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="min-w-0">
                    Vĩ độ (Lat)
                    <input value={cfgLat} onChange={(e) => setCfgLat(e.target.value)} className="mt-1 min-h-[42px] w-full min-w-0 rounded-lg border border-slate-200 px-2 font-mono text-base md:text-xs" />
                  </label>
                  <label className="min-w-0">
                    Kinh độ (Lng)
                    <input value={cfgLng} onChange={(e) => setCfgLng(e.target.value)} className="mt-1 min-h-[42px] w-full min-w-0 rounded-lg border border-slate-200 px-2 font-mono text-base md:text-xs" />
                  </label>
                  <label className="min-w-0">
                    Bán kính (m)
                    <input type="number" min={25} max={5000} value={cfgRadius} onChange={(e) => setCfgRadius(e.target.value)} className="mt-1 min-h-[42px] w-full min-w-0 rounded-lg border border-slate-200 px-2 font-mono text-base md:text-xs" />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={savingCfg}
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white font-semibold text-slate-800 transition-colors hover:border-slate-900"
                >
                  {savingCfg ? 'Đang lưu...' : 'Lưu tọa độ GPS shop'}
                </button>
              </form>
            )}
          </div>

          {/* Staff Check-In / Out Form + History */}
          <div className="min-w-0 space-y-4 lg:col-span-7">
            <div className="space-y-4 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Chấm công ca trực
                  </h3>
                  <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                    {vnToday.timeStr} · {vnToday.displayDate}
                  </p>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${attBadgeClass}`}>
                  {attStatus.state === 'idle' ? <Clock className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                  {attStatus.badgeText}
                </span>
              </div>

              {isManagerOrOwner && hr.employees.length > 0 ? (
                <label className="block min-w-0 text-xs font-semibold text-slate-700">
                  Nhân viên (Quản lý có thể chọn hộ)
                  <select
                    value={activeAttEmp?.id || ''}
                    onChange={(e) => setAttEmployeeId(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-base font-medium text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                  >
                    {hr.employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({STAFF_POSITION_LABELS[emp.position]})
                      </option>
                    ))}
                  </select>
                </label>
              ) : activeAttEmp ? (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm">
                  <span className="text-slate-500">Nhân viên</span>
                  <span className="truncate font-bold text-slate-900">{activeAttEmp.fullName}</span>
                </div>
              ) : null}

              {/* Shift Quick Selector */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">
                  {attStatus.openRecord ? 'Ca đang mở' : 'Chọn nhanh ca làm việc'}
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
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                        } ${disabled && !selected ? 'opacity-40' : ''}`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Method 2-Column Segmented Control */}
              <div
                role="group"
                aria-label="Phương thức chấm công"
                className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1"
              >
                <button
                  type="button"
                  aria-pressed={attMethod === 'qr'}
                  onClick={() => setAttMethod('qr')}
                  className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors sm:text-sm ${
                    attMethod === 'qr'
                      ? 'bg-white text-[#1D4ED8] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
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
                      ? 'bg-white text-[#1D4ED8] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span className="whitespace-nowrap">GPS Shop</span>
                </button>
              </div>

              {attMethod === 'qr' ? (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <input
                    value={attQrInput}
                    onChange={(e) => setAttQrInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã QR 30 giây tại quầy..."
                    className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                  />
                  <div className="grid grid-cols-1 gap-2 sm:flex">
                    <button
                      type="button"
                      onClick={() => setAttScannerOpen(true)}
                      className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white"
                    >
                      <Camera className="h-4 w-4 shrink-0" />
                      Quét QR bằng camera
                    </button>
                    {isManagerOrOwner && qrToken && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttQrInput(qrToken);
                          notify('Đã điền nhanh mã QR quầy hiện tại.', 'info');
                        }}
                        className="inline-flex min-h-[46px] shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:border-slate-900"
                      >
                        Điền nhanh ({qrSecondsLeft}s)
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      Bán kính cho phép: {hr.config.geofenceRadiusMeters}m
                    </span>
                    <button
                      type="button"
                      onClick={() => detectBrowserGps('staff')}
                      className="font-bold text-[#1D4ED8] underline"
                    >
                      Lấy vị trí GPS
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      value={attLat}
                      onChange={(e) => setAttLat(e.target.value)}
                      placeholder="Lat (vd: 10.776889)"
                      className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 font-mono text-base md:text-xs"
                    />
                    <input
                      value={attLng}
                      onChange={(e) => setAttLng(e.target.value)}
                      placeholder="Lng (vd: 106.700806)"
                      className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 font-mono text-base md:text-xs"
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
                  className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
                >
                  {attNoteOpen ? (
                    <>
                      <ChevronUp className="h-4 w-4" />
                      Ẩn ghi chú
                    </>
                  ) : (
                    <>
                      <Plus className="h-4 w-4" />
                      Thêm ghi chú (tùy chọn)
                    </>
                  )}
                </button>
                {attNoteOpen && (
                  <input
                    value={attNote}
                    onChange={(e) => setAttNote(e.target.value)}
                    placeholder="Ghi chú ca trực (nếu có)..."
                    className="mt-1 min-h-[44px] w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 text-base focus:border-[#1D4ED8] focus:outline-none md:text-sm"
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
                  <span>{attBusy ? 'Đang xử lý...' : attStatus.actionLabel}</span>
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-800">
                Nhật ký chấm công gần đây ({hr.attendance.length})
              </div>

              {/* Mobile vertical cards (< md) — zero text clipping */}
              <div className="divide-y divide-slate-100 md:hidden">
                {hr.attendance.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-400">
                    Chưa có lượt chấm công nào.
                  </p>
                ) : (
                  hr.attendance.slice(0, 15).map((a) => (
                    <article key={a.id} className="space-y-1.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-slate-900">{a.employeeName}</p>
                        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                          {a.method === 'qr' ? 'QR 30s' : `GPS (${a.distanceMeters ?? 0}m)`}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono tabular-nums">{a.date}</span> · {SHIFT_SHORT_LABELS[a.shift]}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1 text-sm">
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : 'Đang làm'}
                        </span>
                        <span className={`font-mono text-xs font-semibold tabular-nums ${a.lateMinutes > 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                          {a.lateMinutes > 0 ? `Trễ ${a.lateMinutes}p` : 'Đúng giờ'}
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
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2.5">Nhân viên</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Ngày · Ca</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Vào → Ra</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Xác thực</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Đi muộn / Giờ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {hr.attendance.slice(0, 15).map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-semibold text-slate-900">{a.employeeName}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="font-mono tabular-nums">{a.date}</span> · {SHIFT_SHORT_LABELS[a.shift]}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap">
                          {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : 'Đang làm'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                          {a.method === 'qr' ? 'QR 30s' : `GPS (${a.distanceMeters ?? 0}m)`}
                        </td>
                        <td className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${a.lateMinutes > 0 ? 'font-bold text-rose-600' : 'text-emerald-700'}`}>
                          {a.lateMinutes > 0 ? `Trễ ${a.lateMinutes}p` : 'Đúng giờ'}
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

      {/* 2. SHIFT SCHEDULER + MISSING CASHIER / PACKER ALERTS */}
      {subTab === 'shifts' && (
        <div className="space-y-4">
          {shiftCoverageIssues.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-rose-300 bg-rose-50 text-xs text-rose-950" data-testid="shift-missing-accordion">
              <button
                type="button"
                aria-expanded={shiftAlertExpanded}
                onClick={() => setShiftAlertExpanded((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left font-bold text-rose-700 hover:bg-rose-100/60 transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    ⚠️ Có {shiftCoverageIssues.length} ca đang thiếu người · {shiftAlertExpanded ? 'Thu gọn ▴' : 'Xem chi tiết ▾'}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 transition-transform ${shiftAlertExpanded ? 'rotate-180' : ''}`}
                />
              </button>
              {shiftAlertExpanded && (
                <div className="border-t border-rose-200 px-4 py-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {shiftCoverageIssues.map((issue) => (
                    <div key={`${issue.date}-${issue.shift}`} className="rounded border border-rose-200 bg-white px-2.5 py-1.5 font-medium">
                      {issue.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Toàn bộ ca Sáng &amp; Chiều trong tuần đã đủ cả vị trí Thu ngân và Đóng gói!
            </div>
          )}

          {isManagerOrOwner && (
            <form onSubmit={handleAddShift} className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-5">
              <label className="min-w-0 font-semibold">
                Ngày trực
                <input
                  type="date"
                  value={shiftAssignDate}
                  onChange={(e) => setShiftAssignDate(e.target.value)}
                  className="mt-1 h-9 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 px-2"
                />
              </label>
              <label className="min-w-0 font-semibold">
                Ca trực
                <select value={shiftAssignSlot} onChange={(e) => setShiftAssignSlot(e.target.value as ShiftSlot)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
                  <option value="morning">Ca sáng (08–14h)</option>
                  <option value="afternoon">Ca chiều (14–20h)</option>
                  <option value="evening">Ca tối (20–23h)</option>
                </select>
              </label>
              <label className="min-w-0 font-semibold">
                Nhân viên
                <select value={shiftAssignEmpId} onChange={(e) => setShiftAssignEmpId(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
                  {hr.employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName}</option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 font-semibold">
                Vị trí đảm nhận
                <select value={shiftAssignPos} onChange={(e) => setShiftAssignPos(e.target.value as 'cashier' | 'packer' | 'support' | 'manager')} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
                  <option value="cashier">Thu ngân</option>
                  <option value="packer">Đóng gói</option>
                  <option value="support">CSKH</option>
                  <option value="manager">Quản lý ca</option>
                </select>
              </label>
              <div className="flex items-end">
                <button type="submit" className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#141413] font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white">
                  <Plus className="h-3.5 w-3.5" />
                  Xếp vào ca
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <h3 className="min-w-0 flex-1 font-display text-sm font-bold text-slate-900 break-words">
                Bảng lịch ca trực tuần ({weekDates[0]} → {weekDates[6]})
              </h3>
              <div className="flex flex-wrap items-center gap-2 self-start sm:w-auto sm:shrink-0">
                {isManagerOrOwner && (
                  <button
                    type="button"
                    onClick={() => void requestSyncWeekToCalendar()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1D4ED8] bg-[#EFF6FF] px-3 text-xs font-semibold text-[#1D4ED8] transition-colors hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                  >
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    Đồng bộ Google Calendar
                  </button>
                )}
                <input
                  type="date"
                  value={weekAnchorDate}
                  onChange={(e) => setWeekAnchorDate(e.target.value)}
                  aria-label="Chọn tuần xem lịch"
                  className="h-8 w-full max-w-full min-w-0 box-border sm:w-auto rounded-lg border border-slate-200 px-2 text-xs font-mono"
                />
              </div>
            </div>

            {/* Mobile (< md): 7-day selector bar (CN · T2 · T3 · T4 · T5 · T6 · T7) + 3 Shift Cards */}
            <div className="space-y-3 md:hidden" data-testid="mobile-shift-view">
              <div className="grid grid-cols-7 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                {mobileWeekDates.map((d) => {
                  const dt = new Date(`${d}T00:00:00`);
                  const dowLabel = WEEKDAY_VN[dt.getDay()];
                  const dayNum = d.slice(8, 10);
                  const isSelected = d === selectedMobileDay;
                  const dayHasIssue = shiftCoverageIssues.some((iss) => iss.date === d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelectedMobileDay(d)}
                      className={`relative flex flex-col items-center justify-center rounded-lg py-2 text-center transition-colors ${
                        isSelected
                          ? 'bg-[#141413] text-[#D9FF00] shadow-xs'
                          : 'bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-[11px] font-bold leading-none">{dowLabel}</span>
                      <span className={`mt-1 font-mono text-[10px] leading-none ${isSelected ? 'text-white/90' : 'text-slate-400'}`}>
                        {dayNum}
                      </span>
                      {dayHasIssue && (
                        <span
                          className={`mt-1 h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-rose-400' : 'bg-rose-500'}`}
                          aria-label="Có ca thiếu người"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                {(
                  [
                    { slot: 'morning' as ShiftSlot, title: 'Sáng 08–14h', accent: 'border-amber-200 bg-amber-50/40', badge: 'bg-amber-100 text-amber-800' },
                    { slot: 'afternoon' as ShiftSlot, title: 'Chiều 14–20h', accent: 'border-blue-200 bg-blue-50/40', badge: 'bg-blue-100 text-blue-800' },
                    { slot: 'evening' as ShiftSlot, title: 'Tối 20–23h', accent: 'border-indigo-200 bg-indigo-50/40', badge: 'bg-indigo-100 text-indigo-800' },
                  ]
                ).map(({ slot, title, accent, badge }) => {
                  const cellItems = hr.shifts.filter((s) => s.date === selectedMobileDay && s.shift === slot);
                  const issue = shiftCoverageIssues.find((iss) => iss.date === selectedMobileDay && iss.shift === slot);
                  return (
                    <div
                      key={slot}
                      className={`rounded-xl border p-3.5 text-xs ${issue ? 'border-rose-300 bg-rose-50/40' : accent}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${badge}`}>
                            {title}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">{selectedMobileDay}</span>
                        </div>
                        {issue ? (
                          <span className="text-[11px] font-bold text-rose-600">Thiếu người</span>
                        ) : cellItems.length > 0 ? (
                          <span className="text-[11px] font-semibold text-emerald-700">{cellItems.length} nhân sự</span>
                        ) : (
                          <span className="text-[11px] font-medium text-slate-400">Đang trống</span>
                        )}
                      </div>

                      {cellItems.length === 0 ? (
                        <p className="mt-2.5 rounded-lg border border-dashed border-slate-300 bg-white/80 px-3 py-2 text-[11px] text-slate-500">
                          Chưa có nhân viên trực ca này.
                        </p>
                      ) : (
                        <div className="mt-2.5 space-y-1.5">
                          {cellItems.map((item) => (
                            <div
                              key={item.id}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                                item.status === 'on_leave'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800 line-through'
                                  : 'border-slate-200 bg-white text-slate-900'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-bold">{item.employeeName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {STAFF_POSITION_LABELS[item.position]}
                                  {item.status === 'on_leave' ? ' · Đã xin nghỉ' : ''}
                                </p>
                              </div>
                              {isManagerOrOwner && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteShift(item.id)}
                                  aria-label={`Xóa ca ${item.employeeName}`}
                                  className="shrink-0 rounded-md p-1.5 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Desktop (md+): Full 7-Column Weekly Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="sticky left-0 z-20 w-32 min-w-[112px] bg-slate-50 p-2.5 font-bold text-slate-700 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)]">
                      Ca trực
                    </th>
                    {weekDates.map((d) => {
                      const dow = WEEKDAY_VN[new Date(`${d}T00:00:00`).getDay()];
                      return (
                        <th key={d} className="min-w-[108px] p-2.5 font-bold text-slate-700">
                          <div>{dow}</div>
                          <div className="font-mono text-[10px] font-normal text-slate-500">{d.slice(5)}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(['morning', 'afternoon', 'evening'] as ShiftSlot[]).map((slot) => (
                    <tr key={slot} className="group hover:bg-slate-50/60">
                      <td className="sticky left-0 z-10 w-32 min-w-[112px] bg-white p-2.5 align-top font-semibold text-slate-800 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50">
                        {SHIFT_SHORT_LABELS[slot]}
                      </td>
                      {weekDates.map((d) => {
                        const cellItems = hr.shifts.filter((s) => s.date === d && s.shift === slot);
                        const hasIssue = shiftCoverageIssues.some((iss) => iss.date === d && iss.shift === slot);
                        return (
                          <td
                            key={d}
                            className={`p-2 align-top border-l border-slate-100 ${
                              hasIssue ? 'bg-rose-50/40' : ''
                            }`}
                          >
                            <div className="space-y-1">
                              {cellItems.map((item) => (
                                <div
                                  key={item.id}
                                  className={`flex items-center justify-between gap-1 rounded border px-1.5 py-1 text-[11px] ${
                                    item.status === 'on_leave'
                                      ? 'border-amber-200 bg-amber-50 text-amber-800 line-through'
                                      : 'border-slate-200 bg-slate-50 text-slate-900'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold">{item.employeeName}</p>
                                    <p className="text-[10px] text-slate-500">
                                      {STAFF_POSITION_LABELS[item.position]}
                                    </p>
                                  </div>
                                  {isManagerOrOwner && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteShift(item.id)}
                                      aria-label={`Xóa ca ${item.employeeName}`}
                                      className="shrink-0 text-rose-500 hover:text-rose-700"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              {cellItems.length === 0 && (
                                <span className="text-[10px] text-slate-400">— Trống</span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. LEAVE / SHIFT SWAP WORKFLOW WITH 1-TAP AUTO-SCHEDULE UPDATE */}
      {subTab === 'requests' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form onSubmit={handleSubmitLeaveSwap} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs lg:col-span-5">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Gửi đơn xin nghỉ phép / đổi ca
            </h3>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setReqType('leave')}
                className={`h-8 rounded-md font-semibold ${reqType === 'leave' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
              >
                Xin nghỉ phép
              </button>
              <button
                type="button"
                onClick={() => setReqType('swap')}
                className={`h-8 rounded-md font-semibold ${reqType === 'swap' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
              >
                Xin đổi ca
              </button>
            </div>
            <label className="block font-semibold">
              Nhân viên gửi đơn
              <select value={attEmployeeId} onChange={(e) => setAttEmployeeId(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
                {hr.employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block min-w-0 font-semibold">
                Ngày ca
                <input
                  type="date"
                  value={reqDate}
                  onChange={(e) => setReqDate(e.target.value)}
                  className="mt-1 h-10 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 px-2.5 sm:h-9"
                />
              </label>
              <label className="block min-w-0 font-semibold">
                Ca trực
                <select value={reqShift} onChange={(e) => setReqShift(e.target.value as ShiftSlot)} className="mt-1 h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 sm:h-9">
                  <option value="morning">Ca sáng</option>
                  <option value="afternoon">Ca chiều</option>
                  <option value="evening">Ca tối</option>
                </select>
              </label>
            </div>
            {reqType === 'swap' && (
              <label className="block font-semibold">
                Đồng nghiệp nhận đổi / trực thay
                <select value={reqTargetEmpId} onChange={(e) => setReqTargetEmpId(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
                  {hr.employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="block font-semibold">
              Lý do chi tiết
              <textarea
                rows={3}
                required
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="Ghi rõ lý do để quản lý duyệt nhanh..."
                className="mt-1 w-full rounded-lg border border-slate-200 p-2.5"
              />
            </label>
            <button type="submit" className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#141413] font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white">
              <Send className="h-3.5 w-3.5" />
              Gửi yêu cầu
            </button>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Danh sách đơn nghỉ phép / đổi ca ({hr.leaveSwapRequests.length})
            </h3>
            <div className="space-y-2.5">
              {hr.leaveSwapRequests.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">Chưa có đơn xin nghỉ phép hoặc đổi ca.</p>
              ) : (
                hr.leaveSwapRequests.map((r) => (
                  <div key={r.id} className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center text-xs">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900">
                        <span>{r.requesterName}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-[#1D4ED8]">{r.type === 'swap' ? `Đổi ca với ${r.targetEmployeeName || 'Đồng nghiệp'}` : 'Xin nghỉ phép'}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono">{r.date} ({SHIFT_SHORT_LABELS[r.shift]})</span>
                      </div>
                      <p className="text-slate-600">{r.reason}</p>
                      <p className="text-[11px] text-slate-400">
                        Trạng thái:{' '}
                        <strong
                          className={
                            r.status === 'approved'
                              ? 'text-emerald-700'
                              : r.status === 'rejected'
                                ? 'text-rose-600'
                                : 'text-amber-700'
                          }
                        >
                          {r.status === 'approved' ? 'Đã duyệt & cập nhật lịch ca' : r.status === 'rejected' ? 'Đã từ chối' : 'Chờ quản lý duyệt'}
                        </strong>
                      </p>
                    </div>
                    {isManagerOrOwner && r.status === 'pending' && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleDecideRequest(r.id, 'approved')}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 font-bold text-white hover:bg-emerald-700 whitespace-nowrap"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Duyệt 1 chạm
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDecideRequest(r.id, 'rejected')}
                          className="inline-flex h-8 items-center rounded-lg border border-rose-200 px-2.5 font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          Từ chối
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. AUTO PAYROLL + PRIVATE PAYSLIP PDF + STAFF ACK */}
      {subTab === 'payroll' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-700">Kỳ lương tháng:</span>
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => setPayMonth(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 px-2.5 font-mono"
                />
              </div>
              <div className="flex items-center gap-1.5" role="group" aria-label="Chọn khổ giấy in phiếu lương">
                <span className="font-semibold text-slate-600">Khổ in:</span>
                {(['A5', 'A6'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPayslipPaperSize(sz)}
                    className={`h-8 rounded-lg border px-2.5 font-mono text-xs font-bold transition-colors ${
                      payslipPaperSize === sz
                        ? 'border-[#0f172a] bg-[#0f172a] text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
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
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-900 hover:border-slate-900"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Tính tổng hợp lương tháng
                </button>
                <button
                  type="button"
                  onClick={() => void handleGeneratePayroll(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  Phát hành &amp; Gửi phiếu lương riêng
                </button>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-700">
              {isManagerOrOwner
                ? `Bảng tổng hợp lương & phiếu lương kỳ ${payMonth}`
                : `Phiếu lương bảo mật cá nhân của bạn (${payMonth})`}
            </div>
            {/* Mobile (< md): Vertical Employee Payroll Cards — Zero Horizontal Scroll */}
            <div className="divide-y divide-slate-100 md:hidden" data-testid="mobile-payroll-cards">
              {monthPayslips.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-400">
                  Chưa có phiếu lương kỳ {payMonth}.{' '}
                  {isManagerOrOwner
                    ? 'Nhấn "Tính tổng hợp lương tháng" để khởi tạo.'
                    : 'Quản lý chưa phát hành phiếu lương kỳ này.'}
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
                          <p className="truncate text-sm font-bold text-slate-900">{p.employeeName}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {p.positionLabel} · Bậc {p.gradeLevel} · {p.workedDays}d / {p.workedHours}h
                            {p.overtimeHours > 0 ? ` (+${p.overtimeHours}h OT)` : ''}
                          </p>
                        </div>
                        <div className="shrink-0">
                          {p.acknowledgedAt ? (
                            <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              Đã xác nhận
                            </span>
                          ) : p.status === 'published' ? (
                            <button
                              type="button"
                              onClick={() => void handleAckPayslip(p.id)}
                              className="rounded-md border border-[#1D4ED8] bg-[#EFF6FF] px-2 py-1 text-[10px] font-bold text-[#1D4ED8]"
                            >
                              Xác nhận xem
                            </button>
                          ) : (
                            <div className="flex items-center gap-1">
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                                Nháp
                              </span>
                              {isManagerOrOwner && (
                                <button
                                  type="button"
                                  onClick={() => void handlePublishSinglePayslip(p.id)}
                                  className="rounded-md border border-[#1D4ED8]/40 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]"
                                >
                                  Phát hành
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Middle: Highlighted Thực lĩnh + Compact Breakdown */}
                      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Thực lĩnh
                          </span>
                          <span className="font-mono text-lg font-extrabold text-[#1D4ED8] tabular-nums">
                            {formatVND(p.netPay)}
                          </span>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t border-slate-200/80 pt-2 text-[11px]">
                          <div className="flex justify-between gap-1 text-slate-600">
                            <span>Cơ bản:</span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">{formatVND(p.basePay)}</span>
                          </div>
                          <div className="flex justify-between gap-1 text-slate-600">
                            <span>OT:</span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">+{formatVND(p.overtimePay)}</span>
                          </div>
                          <div className="flex justify-between gap-1 text-emerald-700">
                            <span>Thưởng/PC:</span>
                            <span className="font-mono font-semibold tabular-nums">+{formatVND(bonusTotal)}</span>
                          </div>
                          <div className="flex justify-between gap-1 text-rose-600">
                            <span>Khấu trừ:</span>
                            <span className="font-mono font-semibold tabular-nums">-{formatVND(deductTotal)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Bottom: 2 Equal-Width Action Buttons */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewPayslip(p)}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white font-bold text-slate-800 hover:border-slate-900"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Xem chi tiết
                        </button>
                        <button
                          type="button"
                          onClick={() => printHtmlHidden(buildPrintablePayslipHtml(p, buildPayslipPrintOptions()))}
                          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#141413] font-bold text-white hover:bg-[#1D4ED8]"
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
                          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#1D4ED8]/40 bg-[#EFF6FF] font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
                        >
                          {sendingPayslipId === p.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Mail className="h-3.5 w-3.5" />
                          )}
                          {sendingPayslipId === p.id ? 'Đang gửi email...' : 'Gửi phiếu lương qua Email'}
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
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="sticky left-0 z-20 min-w-[156px] bg-slate-50 px-3 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)]">
                      Nhân viên
                    </th>
                    <th className="min-w-[126px] px-3 py-2.5 text-right whitespace-nowrap">Công / OT</th>
                    <th className="min-w-[128px] px-3 py-2.5 text-right whitespace-nowrap">Lương giờ + OT</th>
                    <th className="min-w-[138px] px-3 py-2.5 text-right whitespace-nowrap">Ăn trưa + KPI + HH</th>
                    <th className="min-w-[128px] px-3 py-2.5 text-right whitespace-nowrap">Phạt muộn + Ứng</th>
                    <th className="min-w-[120px] px-3 py-2.5 text-right whitespace-nowrap">Thực lĩnh</th>
                    <th className="min-w-[124px] px-3 py-2.5 whitespace-nowrap">Trạng thái xem</th>
                    <th className="min-w-[140px] px-3 py-2.5 text-right whitespace-nowrap">Phiếu PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthPayslips.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Chưa có phiếu lương kỳ {payMonth}. {isManagerOrOwner ? 'Nhấn "Tính tổng hợp lương tháng" để khởi tạo.' : 'Quản lý chưa phát hành phiếu lương kỳ này.'}
                      </td>
                    </tr>
                  ) : (
                    monthPayslips.map((p) => (
                      <tr key={p.id} className="group hover:bg-slate-50">
                        <td className="sticky left-0 z-10 min-w-[156px] bg-white px-3 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50">
                          <p className="font-bold text-slate-900">{p.employeeName}</p>
                          <p className="text-[11px] text-slate-500">{p.positionLabel} · Bậc {p.gradeLevel}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {p.workedDays}d / {p.workedHours}h
                          {p.overtimeHours > 0 ? ` (+${p.overtimeHours}h OT)` : ''}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatVND(p.basePay + p.overtimePay)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums whitespace-nowrap">
                          +{formatVND(p.mealAllowance + p.kpiBonus + p.salesCommission)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-600 tabular-nums whitespace-nowrap">
                          -{formatVND(p.latePenalty + p.advanceDeducted)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-sm font-extrabold text-[#1D4ED8] tabular-nums whitespace-nowrap">
                          {formatVND(p.netPay)}
                        </td>
                        <td className="px-3 py-2.5">
                          {p.acknowledgedAt ? (
                            <span className="text-emerald-700 font-semibold">Đã xác nhận xem</span>
                          ) : p.status === 'published' ? (
                            <button
                              type="button"
                              onClick={() => void handleAckPayslip(p.id)}
                              className="rounded border border-[#1D4ED8] px-2 py-1 text-[11px] font-bold text-[#1D4ED8] hover:bg-[#EFF6FF]"
                            >
                              Xác nhận đã xem
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="text-slate-400">Bản nháp</span>
                              {isManagerOrOwner && (
                                <button
                                  type="button"
                                  onClick={() => void handlePublishSinglePayslip(p.id)}
                                  className="rounded border border-[#1D4ED8]/40 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white"
                                >
                                  Phát hành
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
                              className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 px-2 font-semibold text-slate-700 hover:border-slate-900"
                            >
                              <FileText className="h-3 w-3" />
                              Chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => printHtmlHidden(buildPrintablePayslipHtml(p, buildPayslipPrintOptions()))}
                              className="inline-flex h-7 items-center gap-1 rounded bg-[#141413] px-2 font-semibold text-white hover:bg-[#1D4ED8]"
                            >
                              <Printer className="h-3 w-3" />
                              PDF {payslipPaperSize}
                            </button>
                            {isManagerOrOwner && p.employeeEmail && (
                              <button
                                type="button"
                                disabled={sendingPayslipId === p.id}
                                onClick={() => void requestSendPayslipEmail(p)}
                                title={`Gửi Email HTML phiếu lương qua Resend tới ${p.employeeEmail}`}
                                className="inline-flex h-7 items-center gap-1 rounded border border-[#1D4ED8] bg-[#EFF6FF] px-2 font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap disabled:opacity-50"
                              >
                                {sendingPayslipId === p.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Mail className="h-3 w-3" />
                                )}
                                {sendingPayslipId === p.id ? 'Đang gửi...' : 'Gửi Email'}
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
            <form onSubmit={handleAddAdvance} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-slate-900">
                  {isManagerOrOwner ? `Tạm ứng lương kỳ ${payMonth}` : `Xin tạm ứng lương kỳ ${payMonth}`}
                </h4>
                <span className="text-[11px] text-slate-500">Duyệt qua Telegram / Admin</span>
              </div>
              <div className={`grid gap-2 ${isManagerOrOwner ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                {isManagerOrOwner && (
                  <select value={advEmpId} onChange={(e) => setAdvEmpId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2">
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
                  className="h-9 rounded-lg border border-slate-200 px-2.5 font-mono"
                />
                <button type="submit" className="h-9 rounded-lg bg-[#141413] px-3 font-bold text-white hover:bg-[#1D4ED8]">
                  {isManagerOrOwner ? '+ Ghi tạm ứng' : 'Gửi xin tạm ứng'}
                </button>
              </div>
              <input
                value={advReason}
                onChange={(e) => setAdvReason(e.target.value)}
                placeholder="Lý do tạm ứng..."
                className="h-8 w-full rounded-lg border border-slate-200 px-2.5"
              />
              {hr.advances.filter((a) => a.month === payMonth).length > 0 && (
                <div className="mt-2 space-y-1.5 border-t border-slate-100 pt-2.5">
                  <p className="text-[11px] font-bold text-slate-600">
                    Danh sách tạm ứng kỳ {payMonth} ({hr.advances.filter((a) => a.month === payMonth).length})
                  </p>
                  {hr.advances
                    .filter((a) => a.month === payMonth)
                    .slice(0, 8)
                    .map((adv) => {
                      const advStatus = adv.status || 'approved';
                      return (
                        <div key={adv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900">
                              {adv.employeeName} · <span className="font-mono text-[#1D4ED8]">{formatVND(adv.amount)}</span>
                            </p>
                            <p className="truncate text-[10.5px] text-slate-500">{adv.reason}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {advStatus === 'pending' && isManagerOrOwner ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDecideAdvance(adv.id, 'approved')}
                                  className="rounded bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                                >
                                  Duyệt ứng
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDecideAdvance(adv.id, 'rejected')}
                                  className="rounded border border-rose-200 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  Từ chối
                                </button>
                              </>
                            ) : (
                              <span
                                className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                  advStatus === 'approved'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : advStatus === 'rejected'
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-amber-50 text-amber-800'
                                }`}
                              >
                                {advStatus === 'approved' ? 'Đã duyệt (trừ lương)' : advStatus === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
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
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Quy tắc OT ({formatVND(hr.config?.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE)}/giờ) &amp; Tạm ứng
                  </h4>
                  <p className="mt-1 text-slate-600">
                    Bảng lương chỉ cộng tiền OT từ báo cáo <strong>Đã duyệt</strong> và chỉ trừ tạm ứng từ yêu cầu đã được phê duyệt trên Telegram hoặc Cổng quản trị.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSubTab('ot')}
                    className="h-9 rounded-lg bg-[#141413] font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white"
                  >
                    Duyệt OT &amp; Telegram
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('employees')}
                    className="h-9 rounded-lg border border-slate-300 font-bold text-slate-900 hover:border-slate-900"
                  >
                    Định mức nhân sự
                  </button>
                </div>
              </div>
            )}
          </div>

          {previewPayslip && (
            <BodyPortal>
              <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" onClick={() => setPreviewPayslip(null)}>
              <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between bg-[#0f172a] px-5 py-4 text-white">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold tracking-wider">
                        {shopInfo.brandName || 'SỢI STORE'}
                      </span>
                      <span className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-slate-200">
                        BẢO MẬT
                      </span>
                    </div>
                    <h4 className="mt-1 font-display text-base font-extrabold">
                      PHIẾU LƯƠNG KỲ {previewPayslip.month}
                    </h4>
                    <p className="text-xs text-slate-300">
                      {previewPayslip.employeeName} · {previewPayslip.positionLabel} (Bậc {previewPayslip.gradeLevel})
                    </p>
                  </div>
                  <button type="button" onClick={() => setPreviewPayslip(null)} className="rounded-lg border border-white/20 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-white/10">
                    Đóng
                  </button>
                </div>
                <div className="p-5 space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700">I. Khoản thu nhập (+)</p>
                    <div className="flex justify-between"><span>Lương giờ chuẩn ({previewPayslip.workedDays} công · {previewPayslip.workedHours}h)</span><strong className="font-mono text-emerald-700 tabular-nums">+{formatVND(previewPayslip.basePay)}</strong></div>
                    <div className="flex justify-between">
                      <span>Tăng ca ({previewPayslip.overtimeHours}h OT đã duyệt × {Math.round(previewPayslip.overtimeRatePerHour || hr.config?.defaultOtHourlyRate || DEFAULT_OT_HOURLY_RATE).toLocaleString('vi-VN')}đ)</span>
                      <strong className="font-mono text-emerald-700 tabular-nums">+{formatVND(previewPayslip.overtimePay)}</strong>
                    </div>
                    <div className="flex justify-between"><span>Phụ cấp ăn trưa ({previewPayslip.workedDays} ngày)</span><strong className="font-mono text-emerald-700 tabular-nums">+{formatVND(previewPayslip.mealAllowance)}</strong></div>
                    <div className="flex justify-between"><span>Thưởng KPI vai trò</span><strong className="font-mono text-emerald-700 tabular-nums">+{formatVND(previewPayslip.kpiBonus)}</strong></div>
                    <div className="flex justify-between"><span>Hoa hồng doanh số</span><strong className="font-mono text-emerald-700 tabular-nums">+{formatVND(previewPayslip.salesCommission)}</strong></div>
                  </div>
                  <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                    <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-rose-600">II. Khoản khấu trừ (-)</p>
                    <div className="flex justify-between"><span>Khấu trừ đi muộn ({previewPayslip.lateMinutes} phút)</span><strong className="font-mono text-rose-600 tabular-nums">-{formatVND(previewPayslip.latePenalty)}</strong></div>
                    <div className="flex justify-between"><span>Đã tạm ứng trong kỳ</span><strong className="font-mono text-rose-600 tabular-nums">-{formatVND(previewPayslip.advanceDeducted)}</strong></div>
                  </div>
                  <div className="rounded-xl bg-[#0f172a] px-4 py-3 text-white">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-bold tracking-wider uppercase text-slate-300">THỰC LĨNH (NET PAY)</span>
                      <span className="font-mono text-xl font-extrabold text-white tabular-nums">{formatVND(previewPayslip.netPay)}</span>
                    </div>
                    <p className="mt-1.5 border-t border-white/15 pt-1.5 text-[11px] text-slate-300">
                      Bằng chữ: <strong className="text-white">{numberToVietnameseWords(previewPayslip.netPay)}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      {previewPayslip.acknowledgedAt
                        ? `✓ Đã xác nhận điện tử lúc ${new Date(previewPayslip.acknowledgedAt).toLocaleString('vi-VN')}`
                        : 'Chờ nhân viên xác nhận'}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                        {(['A5', 'A6'] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => setPayslipPaperSize(sz)}
                            className={`rounded-md px-2 py-1 font-mono font-bold transition-colors ${
                              payslipPaperSize === sz
                                ? 'bg-[#0f172a] text-white'
                                : 'text-slate-600 hover:text-slate-900'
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
                          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-600 px-3 text-xs font-bold text-emerald-700 hover:bg-emerald-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Xác nhận phiếu lương
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => printHtmlHidden(buildPrintablePayslipHtml(previewPayslip, buildPayslipPrintOptions()))}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0f172a] px-4 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        In / Xuất PDF {payslipPaperSize}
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
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 text-xs">
            <button
              type="button"
              onClick={() => setKpiViewMode('role')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                kpiViewMode === 'role'
                  ? 'bg-[#141413] text-[#D9FF00]'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              KPI theo vai trò &amp; Bậc lương
            </button>
            <button
              type="button"
              onClick={() => setKpiViewMode('quick')}
              className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                kpiViewMode === 'quick'
                  ? 'bg-[#141413] text-[#D9FF00]'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              KPI ca trực nhanh
            </button>
          </div>
          {kpiViewMode === 'quick' ? (
            <AdminKpiTab notify={notify} isManagerOrOwner={isManagerOrOwner} />
          ) : (
          <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {isManagerOrOwner && (
              <form onSubmit={handleEvaluateKpi} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs lg:col-span-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Chấm điểm KPI tự động theo vai trò
                  </h3>
                  <button
                    type="button"
                    onClick={handlePullLiveMetricsForKpi}
                    className="inline-flex items-center gap-1 rounded border border-[#1D4ED8]/30 bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8]"
                  >
                    <Sparkles className="h-3 w-3" />
                    Lấy số thực tế
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <select value={kpiEmpId} onChange={(e) => setKpiEmpId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2">
                    {hr.employees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                  <select value={kpiRole} onChange={(e) => setKpiRole(e.target.value as KpiRoleType)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 font-semibold">
                    <option value="warehouse">Nhân viên Kho</option>
                    <option value="cskh">CSKH</option>
                    <option value="manager">Quản lý</option>
                  </select>
                  <input type="month" value={kpiMonth} onChange={(e) => setKpiMonth(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 font-mono" />
                </div>

                {kpiRole === 'warehouse' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="font-semibold">
                      Số đơn gói đúng
                      <input type="number" value={ordersPacked} onChange={(e) => setOrdersPacked(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono" />
                    </label>
                    <label className="font-semibold">
                      Tỷ lệ nhầm / sai sót (%)
                      <input type="number" step="0.1" value={packingErrPct} onChange={(e) => setPackingErrPct(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono" />
                    </label>
                  </div>
                )}

                {kpiRole === 'cskh' && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="font-semibold">
                      SLA phản hồi (phút)
                      <input type="number" step="0.5" value={avgSlaMin} onChange={(e) => setAvgSlaMin(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 font-mono" />
                    </label>
                    <label className="font-semibold">
                      Điểm CSAT (/10)
                      <input type="number" step="0.1" max={10} value={csatScore} onChange={(e) => setCsatScore(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 font-mono" />
                    </label>
                    <label className="font-semibold">
                      Lượt tư vấn xong
                      <input type="number" value={resolvedTickets} onChange={(e) => setResolvedTickets(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 font-mono" />
                    </label>
                  </div>
                )}

                {kpiRole === 'manager' && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="font-semibold">
                      Doanh số (₫)
                      <input type="number" value={mgrRev} onChange={(e) => setMgrRev(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 font-mono" />
                    </label>
                    <label className="font-semibold">
                      Mục tiêu tháng (₫)
                      <input type="number" value={mgrTarget} onChange={(e) => setMgrTarget(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 font-mono" />
                    </label>
                    <label className="font-semibold">
                      Tỷ lệ hao hụt (%)
                      <input type="number" step="0.1" value={mgrShrinkPct} onChange={(e) => setMgrShrinkPct(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 font-mono" />
                    </label>
                  </div>
                )}

                <div className="flex items-center justify-between rounded-lg bg-[#141413] px-3.5 py-2.5 text-white">
                  <div>
                    <span className="text-[11px] text-slate-300">Điểm KPI tự động</span>
                    <p className="font-mono text-base font-extrabold text-[#D9FF00]">
                      {liveKpiPreview.score}/100 · Hạng {liveKpiPreview.grade}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-300">Thưởng KPI kỳ</span>
                    <p className="font-mono text-sm font-bold">{formatVND(liveKpiPreview.bonusAmount)}</p>
                  </div>
                </div>

                <button type="submit" className="h-9 w-full rounded-lg bg-[#1D4ED8] font-bold text-white hover:bg-[#1E40AF]">
                  Lưu điểm KPI vào bảng lương
                </button>
              </form>
            )}

            {/* 5-Tier Career & Salary Progression Ladder */}
            <div className={`space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs ${isManagerOrOwner ? 'lg:col-span-6' : 'lg:col-span-12'}`}>
              <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-[#1D4ED8]" />
                Lộ trình bậc lương &amp; đánh giá năng lực theo quý
              </h3>
              <div className="space-y-1.5">
                {CAREER_SALARY_LADDER.map((step) => (
                  <div key={step.level} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">{step.title}</p>
                      <p className="text-[11px] text-slate-500">{step.summary}</p>
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      <p className="font-bold text-[#1D4ED8]">x{step.baseMultiplier}</p>
                      <p className="text-[10px] text-slate-500">Quý ≥ {step.minQuarterlyScore}đ</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {isManagerOrOwner && (
            <form onSubmit={handleSaveQuarterlyReview} className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-6">
              <h4 className="sm:col-span-6 font-display text-sm font-bold text-slate-900">
                Ghi nhận đánh giá năng lực theo quý &amp; xét tăng bậc
              </h4>
              <select value={qRevEmpId} onChange={(e) => setQRevEmpId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2">
                {hr.employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.fullName} (Bậc {e.gradeLevel})</option>
                ))}
              </select>
              <input value={qRevQuarter} onChange={(e) => setQRevQuarter(e.target.value)} placeholder="2026-Q1" className="h-9 rounded-lg border border-slate-200 px-2 font-mono" />
              <input type="number" max={100} value={qRevDiscipline} onChange={(e) => setQRevDiscipline(e.target.value)} placeholder="Kỷ luật /100" className="h-9 rounded-lg border border-slate-200 px-2 font-mono" />
              <input type="number" max={100} value={qRevTeamwork} onChange={(e) => setQRevTeamwork(e.target.value)} placeholder="Phối hợp /100" className="h-9 rounded-lg border border-slate-200 px-2 font-mono" />
              <label className="flex items-center gap-1.5 font-semibold text-slate-800">
                <input type="checkbox" checked={qRevPromote} onChange={(e) => setQRevPromote(e.target.checked)} />
                Thăng +1 bậc lương
              </label>
              <button type="submit" className="h-9 rounded-lg bg-[#141413] font-bold text-[#D9FF00]">
                Lưu đánh giá quý
              </button>
              <input value={qRevStrengths} onChange={(e) => setQRevStrengths(e.target.value)} placeholder="Điểm mạnh nổi bật..." className="sm:col-span-3 h-9 rounded-lg border border-slate-200 px-2.5" />
              <input value={qRevGoals} onChange={(e) => setQRevGoals(e.target.value)} placeholder="Mục tiêu quý tới..." className="sm:col-span-3 h-9 rounded-lg border border-slate-200 px-2.5" />
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <h4 className="font-bold text-slate-900 mb-2">Lịch sử chấm KPI vai trò ({hr.roleKpis.length})</h4>
              <div className="space-y-1.5">
                {hr.roleKpis.map((k) => {
                  const kStatus = k.status || 'approved';
                  return (
                    <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 p-2.5">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-slate-900">{k.employeeName} · {k.month}</p>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              kStatus === 'approved'
                                ? 'bg-emerald-50 text-emerald-700'
                                : kStatus === 'rejected'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {kStatus === 'approved' ? 'Đã duyệt' : kStatus === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Vai trò: {k.role === 'warehouse' ? 'Kho' : k.role === 'cskh' ? 'CSKH' : 'Quản lý'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="text-right font-mono">
                          <p className="font-bold text-[#1D4ED8]">{k.score}/100 ({k.grade})</p>
                          <p className="text-emerald-700">+{formatVND(k.bonusAmount)}</p>
                        </div>
                        {isManagerOrOwner && kStatus === 'pending' && (
                          <div className="flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDecideRoleKpi(k.id, 'approved')}
                              className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white"
                            >
                              Duyệt
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDecideRoleKpi(k.id, 'rejected')}
                              className="rounded border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700"
                            >
                              Từ chối
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
              <h4 className="font-bold text-slate-900 mb-2">Lịch sử đánh giá quý &amp; thăng bậc ({hr.quarterlyReviews.length})</h4>
              <div className="space-y-1.5">
                {hr.quarterlyReviews.map((rv) => {
                  const empReviews = hr.quarterlyReviews.filter((x) => x.employeeId === rv.employeeId);
                  const prog = computeSalaryProgression(empReviews, rv.currentGrade);
                  return (
                    <div key={rv.id} className="rounded-lg border border-slate-100 p-2.5">
                      <div className="flex items-center justify-between">
                        <strong className="text-slate-900">{rv.employeeName} · {rv.quarter}</strong>
                        <span className="font-mono font-bold text-[#1D4ED8]">{rv.overallScore}/100 · Bậc {rv.currentGrade}</span>
                      </div>
                      <p className="mt-0.5 text-slate-600">{rv.strengths}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {prog.eligibleForPromotion && prog.nextStep
                          ? `Đủ chuẩn xét lên ${prog.nextStep.title}`
                          : prog.nextStep
                            ? `Cần thêm ${prog.pointsNeeded} điểm trung bình để lên Bậc ${prog.nextStep.level}`
                            : 'Đạt bậc cao nhất'}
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
            <form onSubmit={handleCreateNotice} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs lg:col-span-5">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Đăng bảng thông báo nội bộ công ty
              </h3>
              <input required value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} placeholder="Tiêu đề chính sách / mục tiêu..." className="h-10 w-full rounded-lg border border-slate-200 px-3 text-base md:h-9 md:text-xs" />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select value={noticeCategory} onChange={(e) => setNoticeCategory(e.target.value as NoticeCategory)} className="h-10 rounded-lg border border-slate-200 bg-white px-2 text-base md:h-9 md:text-xs">
                  <option value="policy">Chính sách mới</option>
                  <option value="monthly_goal">Mục tiêu tháng</option>
                  <option value="spot_bonus">Quy định thưởng nóng</option>
                  <option value="ops">Vận hành kho / quầy</option>
                </select>
                <label className="flex items-center gap-1.5 font-semibold">
                  <input type="checkbox" checked={noticePinned} onChange={(e) => setNoticePinned(e.target.checked)} />
                  Ghim lên đầu cổng
                </label>
              </div>
              {noticeCategory === 'monthly_goal' && (
                <label className="block font-semibold">
                  Mục tiêu doanh số tháng (₫)
                  <input type="number" value={noticeTargetRev} onChange={(e) => setNoticeTargetRev(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2.5 font-mono text-base md:h-9 md:text-xs" />
                </label>
              )}
              <input value={noticeSpotRule} onChange={(e) => setNoticeSpotRule(e.target.value)} placeholder="Mức thưởng nóng kèm theo (tùy chọn)..." className="h-10 w-full rounded-lg border border-slate-200 px-3 text-base md:h-9 md:text-xs" />
              <textarea required rows={3} value={noticeContent} onChange={(e) => setNoticeContent(e.target.value)} placeholder="Nội dung chi tiết gửi toàn thể nhân viên..." className="w-full rounded-lg border border-slate-200 p-2.5 text-base md:text-xs" />
              <button type="submit" className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#141413] font-bold text-[#D9FF00]">
                <Pin className="h-3.5 w-3.5" />
                Đăng thông báo nội bộ
              </button>
            </form>
          )}

          <div className={`space-y-3 ${isManagerOrOwner ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
            {sortedNotices.map((n) => {
              const target = n.monthlyTargetRevenue || 0;
              const pct = target > 0 ? Math.min(100, Math.round((liveMonthRevenue / target) * 100)) : 0;
              const myEmail = (user?.email || 'staff@soistudio.vn').toLowerCase();
              const hasAcked = n.acknowledgedEmails.includes(myEmail);
              return (
                <article
                  key={n.id}
                  className={`rounded-xl border-2 bg-white p-4 text-xs ${
                    n.pinned ? 'border-[#141413] shadow-[4px_4px_0_#141413]' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                        {n.pinned && <span className="rounded bg-[#D9FF00] px-1.5 py-0.5 text-[#141413]">ĐÃ GHIM</span>}
                        <span className="text-[#1D4ED8]">
                          {n.category === 'policy'
                            ? 'Chính sách mới'
                            : n.category === 'monthly_goal'
                              ? 'Mục tiêu tháng'
                              : n.category === 'spot_bonus'
                                ? 'Thưởng nóng'
                                : 'Vận hành'}
                        </span>
                        <span className="text-slate-400">· {new Date(n.createdAt).toLocaleDateString('vi-VN')}</span>
                      </div>
                      <h4 className="mt-1 break-words font-display text-sm font-extrabold text-slate-900">{n.title}</h4>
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
                          className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-900"
                        >
                          {n.pinned ? 'Bỏ ghim' : 'Ghim'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEditNotice(n)}
                          aria-label={`Sửa thông báo ${n.title}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-blue-50"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingNotice({ id: n.id, title: n.title })}
                          aria-label={`Xóa thông báo ${n.title}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 text-[11px] font-semibold text-rose-700 hover:border-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Xóa
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-slate-700">{n.content}</p>
                  {n.spotBonusRule && (
                    <p className="mt-2 rounded-lg bg-[#EFF6FF] px-3 py-1.5 font-semibold text-[#1D4ED8]">
                      Thưởng nóng: {n.spotBonusRule}
                    </p>
                  )}
                  {target > 0 && (
                    <div className="mt-2.5 space-y-1">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span>Tiến độ tháng: {formatVND(liveMonthRevenue)} / {formatVND(target)}</span>
                        <strong>{pct}%</strong>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded bg-slate-100">
                        <div className="h-full bg-[#1D4ED8]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px]">
                    <span className="text-slate-500">Đã xác nhận đọc: {n.acknowledgedEmails.length} nhân sự</span>
                    <button
                      type="button"
                      disabled={hasAcked}
                      onClick={async () => {
                        const headers = await getAdminAuthHeaders();
                        await fetch(`/api/hr/notices/${encodeURIComponent(n.id)}/ack`, {
                          method: 'POST',
                          headers,
                        });
                        notify('Đã xác nhận đã đọc thông báo.', 'success');
                        await loadHrState();
                      }}
                      className={`rounded px-2.5 py-1 font-bold ${
                        hasAcked ? 'bg-emerald-50 text-emerald-700' : 'bg-[#141413] text-white hover:bg-[#1D4ED8]'
                      }`}
                    >
                      {hasAcked ? 'Đã đọc' : 'Xác nhận đã đọc'}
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
                className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-[2px] sm:items-center"
                role="dialog"
                aria-modal="true"
                aria-label="Chỉnh sửa thông báo nội bộ"
                onClick={() => {
                  if (!savingNoticeEdit) setEditingNoticeId(null);
                }}
              >
                <form
                  onSubmit={handleSaveEditedNotice}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-lg space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Chỉnh sửa thông báo nội bộ
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Cập nhật trực tiếp lên Cloud Firestore cho toàn bộ cổng nhân sự.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingNoticeId(null)}
                      disabled={savingNoticeEdit}
                      aria-label="Đóng hộp thoại sửa thông báo"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <label className="block space-y-1 font-semibold text-slate-700">
                    <span>Tiêu đề *</span>
                    <input
                      required
                      value={editNoticeTitle}
                      onChange={(e) => setEditNoticeTitle(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-base font-normal text-slate-900 md:h-9 md:text-xs"
                    />
                  </label>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 font-semibold text-slate-700">
                      <span>Phân loại</span>
                      <select
                        value={editNoticeCategory}
                        onChange={(e) => setEditNoticeCategory(e.target.value as NoticeCategory)}
                        className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base font-normal text-slate-900 md:h-9 md:text-xs"
                      >
                        <option value="policy">Chính sách mới</option>
                        <option value="monthly_goal">Mục tiêu tháng</option>
                        <option value="spot_bonus">Quy định thưởng nóng</option>
                        <option value="ops">Vận hành kho / quầy</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 self-end pb-2 font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={editNoticePinned}
                        onChange={(e) => setEditNoticePinned(e.target.checked)}
                        className="h-4 w-4 accent-[#141413]"
                      />
                      Ghim lên đầu cổng
                    </label>
                  </div>

                  {editNoticeCategory === 'monthly_goal' && (
                    <label className="block space-y-1 font-semibold text-slate-700">
                      <span>Mục tiêu doanh số tháng (₫)</span>
                      <input
                        type="number"
                        value={editNoticeTargetRev}
                        onChange={(e) => setEditNoticeTargetRev(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-base font-normal text-slate-900 md:h-9 md:text-xs"
                      />
                    </label>
                  )}

                  <label className="block space-y-1 font-semibold text-slate-700">
                    <span>Mức thưởng nóng (tùy chọn)</span>
                    <input
                      value={editNoticeSpotRule}
                      onChange={(e) => setEditNoticeSpotRule(e.target.value)}
                      placeholder="VD: Đạt 100 đơn/ngày thưởng 200k"
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-base font-normal text-slate-900 md:h-9 md:text-xs"
                    />
                  </label>

                  <label className="block space-y-1 font-semibold text-slate-700">
                    <span>Nội dung chi tiết *</span>
                    <textarea
                      required
                      rows={4}
                      value={editNoticeContent}
                      onChange={(e) => setEditNoticeContent(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-3 text-base font-normal text-slate-900 md:text-xs"
                    />
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingNoticeEdit}
                      onClick={() => setEditingNoticeId(null)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={savingNoticeEdit}
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-5 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
                    >
                      {savingNoticeEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {savingNoticeEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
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
                className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
                role="dialog"
                aria-modal="true"
                aria-label="Xác nhận xóa thông báo"
                onClick={() => {
                  if (!deletingNoticeBusy) setDeletingNotice(null);
                }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        Xóa thông báo nội bộ?
                      </h3>
                      <p className="mt-1 break-words text-xs leading-relaxed text-slate-600">
                        Thông báo <strong>{deletingNotice.title}</strong> sẽ bị xóa bền vững trên Cloud Firestore và không thể hoàn tác.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={deletingNoticeBusy}
                      onClick={() => setDeletingNotice(null)}
                      className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      disabled={deletingNoticeBusy}
                      onClick={() => void handleConfirmDeleteNotice()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {deletingNoticeBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      {deletingNoticeBusy ? 'Đang xóa...' : 'Xác nhận xóa'}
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
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="w-full min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-slate-900 break-words">
                Thiết bị &amp; Phiên đăng nhập cổng Admin đang hoạt động ({hr.sessions.length})
              </h3>
              <p className="text-xs text-slate-500 break-words">
                Theo dõi máy tính và điện thoại đang mở cổng quản trị; bấm Đăng xuất từ xa để khóa phiên tức thì.
              </p>
            </div>
            {isManagerOrOwner && hr.sessions.length > 1 && (
              <button
                type="button"
                onClick={() => void handleRevokeOthers()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-700 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất tất cả thiết bị khác
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {hr.sessions.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                Chưa ghi nhận phiên thiết bị nào.
              </div>
            ) : (
              hr.sessions.map((s) => {
                const isCurrent = s.deviceId === adminDeviceId;
                return (
                  <div
                    key={s.deviceId}
                    className={`flex items-center justify-between gap-3 rounded-xl border-2 bg-white p-4 text-xs ${
                      isCurrent ? 'border-[#1D4ED8]' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-800">
                        {s.deviceType === 'mobile' ? <Smartphone className="h-5 w-5" /> : <Laptop className="h-5 w-5" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                          <span className="truncate">{s.browser} · {s.os}</span>
                          {isCurrent && (
                            <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                              Thiết bị hiện tại
                            </span>
                          )}
                        </div>
                        <p className="truncate text-slate-600">{s.displayName} ({s.email}) · {s.roleTitle}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          IP: {s.ip} · Hoạt động: {new Date(s.lastActiveAt).toLocaleTimeString('vi-VN')}
                        </p>
                      </div>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(s.deviceId)}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 font-bold text-rose-700 hover:bg-rose-600 hover:text-white whitespace-nowrap"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Đăng xuất từ xa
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
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          onClick={() => !wsBusy && setWsPendingAction(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-display text-base font-bold text-slate-900">{wsPendingAction.title}</h4>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">{wsPendingAction.description}</p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={wsBusy}
                onClick={() => setWsPendingAction(null)}
                className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Hủy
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
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
            onClick={() => !cleanupBusy && setCleanupModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h4 className="font-display text-base font-bold text-slate-900">
                Dọn sạch dữ liệu mẫu nhân sự &amp; toàn hệ thống
              </h4>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Xóa toàn bộ nhân viên ảo (Trần Lan Anh, Nguyễn Minh Khoa...), bản ghi chấm công/OT/ca/tạm ứng/phiếu lương mồ côi, KOL mẫu và dữ liệu demo/seed còn sót trên Cloud Firestore.
              </p>
              <p className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-900">
                Bảo toàn 100% nhân viên thật (La Phát, Sợi Store), sản phẩm thật, đơn hàng thật, cài đặt shop, GA4, CMS và voucher thật.
              </p>
              <div className="mt-5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={() => setCleanupModalOpen(false)}
                  className="h-9 rounded-lg border border-slate-200 px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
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
                        throw new Error(data.error || 'Không thể dọn dữ liệu mẫu.');
                      }
                      setCleanupModalOpen(false);
                      await loadHrState();
                      notify(
                        `Đã dọn sạch ${Number(data.totalDeleted || 0)} bản ghi mẫu (HR: ${Number(data.hr?.totalDeleted || 0)}, KOL: ${Number(data.kol?.totalDeleted || 0)}, CSKH: ${Number(data.cskh?.totalDeleted || 0)}).`,
                        'success',
                      );
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Lỗi khi dọn dữ liệu mẫu.', 'error');
                    } finally {
                      setCleanupBusy(false);
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  {cleanupBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {cleanupBusy ? 'Đang dọn sạch...' : 'Xác nhận dọn sạch'}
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
          notify(`Đã quét mã QR: ${code}`, 'success');
        }}
      />
    </div>
  );
}
