import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Award,
  Bell,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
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
  SHIFT_LABELS,
  SHIFT_SHORT_LABELS,
  STAFF_POSITION_LABELS,
  analyzeShiftCoverage,
  buildPrintablePayslipHtml,
  computeRoleKpiScore,
  computeSalaryProgression,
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
  buildPayslipEmailBody,
  clearWorkspaceAccessToken,
  connectGoogleWorkspace,
  createCalendarEvent,
  getWorkspaceSession,
  sendGmailMessage,
} from '../lib/googleWorkspace';
import { AdminKpiTab } from './AdminKpiTab';
import type { AdminMember, RoleTitle } from '../types';

type HrSubTab =
  | 'employees'
  | 'attendance'
  | 'shifts'
  | 'requests'
  | 'payroll'
  | 'kpi'
  | 'notices'
  | 'devices';

interface AdminHrWorkforceTabProps {
  adminRoleTitle: RoleTitle;
  isBootstrapAdmin: boolean;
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

  const [subTab, setSubTab] = useState<HrSubTab>(isManagerOrOwner ? 'employees' : 'attendance');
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
  const [attShift, setAttShift] = useState<ShiftSlot>('morning');
  const [attMethod, setAttMethod] = useState<'qr' | 'gps'>('qr');
  const [attQrInput, setAttQrInput] = useState('');
  const [attLat, setAttLat] = useState('');
  const [attLng, setAttLng] = useState('');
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
  const [newEmpName, setNewEmpName] = useState('');
  const [newEmpEmail, setNewEmpEmail] = useState('');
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
  const [syncingEmpId, setSyncingEmpId] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState(false);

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

  const loadHrState = useCallback(async () => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/hr/state', { headers });
      if (!resp.ok) return;
      const data = (await resp.json()) as HrWorkforceState;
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
    try {
      await ensureWorkspaceSession();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể kết nối Google Workspace.', 'error');
      return;
    }
    setWsPendingAction({
      title: 'Xác nhận gửi phiếu lương qua Gmail',
      description: `Gửi phiếu lương kỳ ${p.month} của ${p.employeeName} (thực lĩnh ${formatVND(p.netPay)}) tới địa chỉ ${p.employeeEmail}.`,
      confirmLabel: 'Gửi qua Gmail',
      run: async () => {
        await sendGmailMessage({
          to: p.employeeEmail,
          subject: `[${shopInfo.brandName || 'SỢI STORE'}] Phiếu lương kỳ ${p.month} - ${p.employeeName}`,
          body: buildPayslipEmailBody(p, shopInfo.brandName || 'SỢI STORE'),
        });
        notify(`Đã gửi phiếu lương kỳ ${p.month} tới ${p.employeeEmail}.`, 'success');
      },
    });
  };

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

  const handleAttendanceAction = async (action: 'checkin' | 'checkout') => {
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
          employeeId: attEmployeeId,
          shift: attShift,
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
          : `Đã Check-out: ${data.record?.workedHours ?? 0}h (OT ${data.record?.overtimeHours ?? 0}h).`,
        'success',
      );
      setAttQrInput('');
      setAttNote('');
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
    setNewEmpPos('cashier');
    setNewEmpRoleTitle('staff');
    setNewEmpAllowedSections([...ROLE_PERMISSION_PRESETS.cashier.sections]);
    setNewEmpHourly('42000');
    setNewEmpMeal('35000');
    setNewEmpBaseSalary('8000000');
    setNewEmpCommPct('1');
    setNewEmpGrade('1');
    setNewEmpActive(true);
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
    if (sectionId === 'hr') return; // always keep self-service HR accessible
    setNewEmpAllowedSections((prev) =>
      prev.includes(sectionId) ? prev.filter((id) => id !== sectionId) : [...prev, sectionId],
    );
  };

  const startEditEmployee = (emp: EmployeeCompProfile) => {
    setEditingEmpId(emp.id);
    setNewEmpName(emp.fullName);
    setNewEmpEmail(emp.email);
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
    setSubTab('employees');
  };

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
    const targetEmp = resolveEmpSelection(advEmpId);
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
      notify(d.error || 'Không thể ghi nhận tạm ứng lương.', 'error');
      return;
    }
    setAdvReason('');
    notify(`Đã ghi nhận tạm ứng cho ${targetEmp.fullName}.`, 'success');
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
  const subTabs: Array<{ id: HrSubTab; label: string; icon: typeof QrCode; badge?: number }> = [
    ...(isManagerOrOwner
      ? [{ id: 'employees' as const, label: 'Nhân viên & Phân quyền', icon: Shield, badge: hr.employees.length }]
      : []),
    { id: 'attendance', label: 'Chấm công QR/GPS', icon: QrCode },
    { id: 'shifts', label: 'Lịch ca trực', icon: CalendarDays, badge: shiftCoverageIssues.length },
    { id: 'requests', label: 'Nghỉ phép / Đổi ca', icon: UserCheck, badge: pendingReqCount },
    { id: 'payroll', label: 'Lương & Phiếu PDF', icon: DollarSign },
    { id: 'kpi', label: 'KPI & Bậc lương', icon: Award },
    { id: 'notices', label: 'Thông báo nội bộ', icon: Bell },
    { id: 'devices', label: 'Phiên thiết bị', icon: Laptop, badge: hr.sessions.length },
  ];

  const sortedNotices = [...hr.notices].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const monthPayslips = hr.payslips.filter((p) => p.month === payMonth);

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs sm:flex-wrap">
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

      {/* 0. EMPLOYEES & GRANULAR RBAC */}
      {subTab === 'employees' && isManagerOrOwner && (
        <div className="space-y-5">
          <form
            onSubmit={handleSaveEmployee}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  {editingEmpId
                    ? 'Chỉnh sửa hồ sơ & quyền truy cập nhân viên'
                    : 'Thêm nhân viên mới & Phân quyền chi tiết theo Email'}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Không cần nhập Firebase UID thủ công. Nhân viên chỉ cần đăng nhập bằng đúng email Google dưới đây — hệ thống tự liên kết UID và áp dụng quyền ngay lập tức.
                </p>
              </div>
              {editingEmpId && (
                <button
                  type="button"
                  onClick={resetEmployeeForm}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy sửa / Thêm mới
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="font-semibold text-slate-700">
                Họ và tên *
                <input
                  required
                  value={newEmpName}
                  onChange={(e) => setNewEmpName(e.target.value)}
                  placeholder="VD: Nguyễn Minh Anh"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-normal"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Email đăng nhập Google *
                <input
                  required
                  type="email"
                  value={newEmpEmail}
                  onChange={(e) => setNewEmpEmail(e.target.value)}
                  placeholder="nhanvien@gmail.com"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-normal"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Vị trí công việc
                <select
                  value={newEmpPos}
                  onChange={(e) => setNewEmpPos(e.target.value as 'cashier' | 'packer' | 'support' | 'manager')}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-medium"
                >
                  <option value="cashier">Thu ngân / Bán hàng</option>
                  <option value="packer">Đóng gói / Kho</option>
                  <option value="support">CSKH</option>
                  <option value="manager">Quản lý vận hành</option>
                </select>
              </label>
              <label className="font-semibold text-slate-700">
                Vai trò hệ thống
                <select
                  value={newEmpRoleTitle}
                  onChange={(e) => setNewEmpRoleTitle(e.target.value as 'staff' | 'manager' | 'owner')}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-medium"
                >
                  <option value="staff">Nhân viên</option>
                  {isOwner && <option value="manager">Quản lý</option>}
                  {isOwner && <option value="owner">Chủ sở hữu</option>}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <label className="font-semibold text-slate-700">
                Lương/giờ (₫)
                <input
                  type="number"
                  min={0}
                  value={newEmpHourly}
                  onChange={(e) => setNewEmpHourly(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono font-normal"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Ăn trưa/ngày (₫)
                <input
                  type="number"
                  min={0}
                  value={newEmpMeal}
                  onChange={(e) => setNewEmpMeal(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono font-normal"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Lương cơ bản (₫)
                <input
                  type="number"
                  min={0}
                  value={newEmpBaseSalary}
                  onChange={(e) => setNewEmpBaseSalary(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono font-normal"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Hoa hồng (%)
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  value={newEmpCommPct}
                  onChange={(e) => setNewEmpCommPct(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono font-normal"
                />
              </label>
              <label className="font-semibold text-slate-700">
                Bậc lương
                <select
                  value={newEmpGrade}
                  onChange={(e) => setNewEmpGrade(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 font-mono"
                >
                  {[1, 2, 3, 4, 5].map((lv) => (
                    <option key={lv} value={lv}>Bậc {lv}</option>
                  ))}
                </select>
              </label>
            </div>

            {/* Role Presets */}
            {newEmpRoleTitle !== 'owner' && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800">
                    Mẫu quyền nhanh (1 chạm)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(ROLE_PERMISSION_PRESETS) as Array<keyof typeof ROLE_PERMISSION_PRESETS>).map((key) => {
                      if (!isOwner && ROLE_PERMISSION_PRESETS[key].roleTitle !== 'staff') return null;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyPermissionPreset(key)}
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                        >
                          {ROLE_PERMISSION_PRESETS[key].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Grouped permission checkboxes */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                  {(['Bán hàng', 'Kho & Sản phẩm', 'Nội dung & Đánh giá', 'Nhân sự & Hệ thống'] as const).map((group) => {
                    const items = ADMIN_PERMISSION_SECTIONS.filter((s) => s.group === group);
                    return (
                      <div key={group} className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1.5">
                        <p className="border-b border-slate-100 pb-1 text-[11px] font-bold text-slate-900">{group}</p>
                        {items.map((opt) => {
                          const lockedForManager =
                            !isOwner && (opt.id === 'audit' || opt.id === 'shop' || opt.id === 'extensions');
                          const forced = opt.id === 'hr';
                          const checked = forced || newEmpAllowedSections.includes(opt.id);
                          return (
                            <label
                              key={opt.id}
                              className={`flex items-center gap-2 text-[11px] ${
                                lockedForManager ? 'text-slate-400 cursor-not-allowed' : 'text-slate-700 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={forced || lockedForManager}
                                onChange={() => togglePermissionSection(opt.id)}
                                className="h-3.5 w-3.5 rounded border-slate-300 text-[#1D4ED8]"
                              />
                              <span className="truncate">{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={newEmpActive}
                  onChange={(e) => setNewEmpActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#1D4ED8]"
                />
                Cho phép đăng nhập cổng quản trị
              </label>
              <button
                type="submit"
                disabled={savingEmp}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#141413] px-5 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-60"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {savingEmp
                  ? 'Đang lưu...'
                  : editingEmpId
                    ? 'Lưu cập nhật & Phân quyền'
                    : 'Thêm nhân viên & Cấp quyền'}
              </button>
            </div>
          </form>

          {/* Employee Directory Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-display text-sm font-bold text-slate-900">
                  Danh sách nhân viên &amp; Quyền truy cập ({hr.employees.length})
                </h4>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Lưu bền vững Cloud
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-500">
                  Tài khoản không bị mất khi publish lại.
                </span>
                {isManagerOrOwner && (
                  <button
                    type="button"
                    disabled={cloudSyncing}
                    onClick={() => void handleManualCloudSync()}
                    className="inline-flex h-7 items-center gap-1 rounded border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-slate-900 disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${cloudSyncing ? 'animate-spin' : ''}`} />
                    {cloudSyncing ? 'Đang đồng bộ...' : 'Sao lưu Cloud'}
                  </button>
                )}
              </div>
            </div>
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">Nhân viên</th>
                  <th className="px-4 py-3">Vai trò &amp; Vị trí</th>
                  <th className="px-4 py-3">Quyền mục</th>
                  <th className="px-4 py-3">Liên kết Google UID</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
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
                    <tr key={emp.id} className={emp.active === false ? 'bg-slate-50/70 opacity-75' : ''}>
                      <td className="px-4 py-3">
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
                            <CheckCircle2 className="h-3 w-3" />
                            Đã liên kết UID
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            <Clock className="h-3 w-3" />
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
                          {emp.active === false ? <Lock className="h-3 w-3" /> : <Check className="h-3 w-3" />}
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
                              <Pencil className="h-3 w-3" />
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
                                <Trash2 className="h-3 w-3" />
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
      {subTab === 'attendance' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#141413]/15 bg-[#141413] px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#D9FF00]">
                Web chấm công riêng dùng chung (/cham-cong)
              </p>
              <p className="text-[11px] text-slate-300">
                Nhân viên và quản lý chỉ cần đăng nhập Google để chấm công QR 30s hoặc GPS, không cần vào cổng quản trị.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const url = `${window.location.origin}/cham-cong`;
                  void navigator.clipboard
                    .writeText(url)
                    .then(() => notify('Đã sao chép link /cham-cong.', 'success'))
                    .catch(() => notify(url, 'info'));
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/25 px-3 text-[11px] font-semibold text-white hover:bg-white/10"
              >
                Copy link
              </button>
              <button
                type="button"
                onClick={() => {
                  window.history.pushState({}, '', '/cham-cong');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                  window.scrollTo({ top: 0 });
                }}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#D9FF00] px-3 text-[11px] font-extrabold text-[#141413] hover:bg-white"
              >
                Mở web chấm công
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Dynamic 30s QR Kiosk */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Mã QR chấm công động (đổi mỗi 30 giây)
                </h3>
                <p className="text-xs text-slate-500">
                  Mở tại quầy thu ngân hoặc kho để nhân viên quét Check-in/Check-out
                </p>
              </div>
              <span className="rounded-md bg-[#141413] px-2.5 py-1 font-mono text-xs font-bold text-[#D9FF00] tabular-nums">
                {String(qrSecondsLeft).padStart(2, '0')}s
              </span>
            </div>

            <div className="mt-4 flex flex-col items-center rounded-xl border-2 border-[#141413] bg-[#F7F7F5] p-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Mã QR chấm công động 30 giây"
                  className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-1.5"
                />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center text-xs text-slate-400">
                  Đang tạo QR...
                </div>
              )}
              <div className="mt-3 flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                <span className="truncate font-mono font-bold text-slate-900">{qrToken || '...'}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAttMethod('qr');
                    setAttQrInput(qrToken);
                    notify('Đã điền mã QR hiện tại vào ô chấm công.', 'info');
                  }}
                  className="shrink-0 rounded bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
                >
                  Dùng mã này
                </button>
              </div>
            </div>

            {isManagerOrOwner && (
              <form onSubmit={handleSaveGpsConfig} className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#1D4ED8]" />
                    Tọa độ GPS & Bán kính shop
                  </span>
                  <button
                    type="button"
                    onClick={() => detectBrowserGps('shop_cfg')}
                    className="font-semibold text-[#1D4ED8] underline"
                  >
                    Lấy vị trí hiện tại
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label>
                    Vĩ độ (Lat)
                    <input value={cfgLat} onChange={(e) => setCfgLat(e.target.value)} className="mt-1 h-8 w-full rounded border border-slate-200 px-2 font-mono" />
                  </label>
                  <label>
                    Kinh độ (Lng)
                    <input value={cfgLng} onChange={(e) => setCfgLng(e.target.value)} className="mt-1 h-8 w-full rounded border border-slate-200 px-2 font-mono" />
                  </label>
                  <label>
                    Bán kính (m)
                    <input type="number" min={25} max={5000} value={cfgRadius} onChange={(e) => setCfgRadius(e.target.value)} className="mt-1 h-8 w-full rounded border border-slate-200 px-2 font-mono" />
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={savingCfg}
                  className="h-8 w-full rounded-lg border border-slate-300 bg-white font-semibold text-slate-800 hover:border-slate-900"
                >
                  {savingCfg ? 'Đang lưu...' : 'Lưu tọa độ GPS shop'}
                </button>
              </form>
            )}
          </div>

          {/* Staff Check-In / Out Form + History */}
          <div className="space-y-5 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Thực hiện chấm công ca trực
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <label className="font-semibold text-slate-700">
                  Nhân viên
                  <select
                    value={attEmployeeId}
                    onChange={(e) => setAttEmployeeId(e.target.value)}
                    disabled={!isManagerOrOwner && Boolean(user?.email)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-900"
                  >
                    {hr.employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({STAFF_POSITION_LABELS[emp.position]})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="font-semibold text-slate-700">
                  Ca làm việc
                  <select
                    value={attShift}
                    onChange={(e) => setAttShift(e.target.value as ShiftSlot)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 font-medium text-slate-900"
                  >
                    <option value="morning">{SHIFT_LABELS.morning}</option>
                    <option value="afternoon">{SHIFT_LABELS.afternoon}</option>
                    <option value="evening">{SHIFT_LABELS.evening}</option>
                  </select>
                </label>
                <div>
                  <span className="block font-semibold text-slate-700">Phương thức</span>
                  <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setAttMethod('qr')}
                      className={`h-7 rounded-md font-semibold ${attMethod === 'qr' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                    >
                      QR 30s
                    </button>
                    <button
                      type="button"
                      onClick={() => setAttMethod('gps')}
                      className={`h-7 rounded-md font-semibold ${attMethod === 'gps' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
                    >
                      GPS Shop
                    </button>
                  </div>
                </div>
              </div>

              {attMethod === 'qr' ? (
                <div className="mt-3">
                  <label className="block text-xs font-semibold text-slate-700">
                    Mã QR 30 giây từ màn hình quầy
                    <input
                      value={attQrInput}
                      onChange={(e) => setAttQrInput(e.target.value)}
                      placeholder="SOI-ATT-..."
                      className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono text-xs"
                    />
                  </label>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      Tọa độ GPS nhân viên (Bán kính cho phép: {hr.config.geofenceRadiusMeters}m)
                    </span>
                    <button
                      type="button"
                      onClick={() => detectBrowserGps('staff')}
                      className="font-semibold text-[#1D4ED8] underline"
                    >
                      Định vị GPS ngay
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <input
                      value={attLat}
                      onChange={(e) => setAttLat(e.target.value)}
                      placeholder="Lat (vd: 10.776889)"
                      className="h-9 rounded-lg border border-slate-200 px-3 font-mono"
                    />
                    <input
                      value={attLng}
                      onChange={(e) => setAttLng(e.target.value)}
                      placeholder="Lng (vd: 106.700806)"
                      className="h-9 rounded-lg border border-slate-200 px-3 font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  value={attNote}
                  onChange={(e) => setAttNote(e.target.value)}
                  placeholder="Ghi chú ca trực (nếu có)..."
                  className="h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                />
                <button
                  type="button"
                  disabled={attBusy}
                  onClick={() => void handleAttendanceAction('checkin')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Check-in vào ca
                </button>
                <button
                  type="button"
                  disabled={attBusy}
                  onClick={() => void handleAttendanceAction('checkout')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-bold text-slate-900 hover:border-slate-900 whitespace-nowrap"
                >
                  Check-out tan ca
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700">
                Nhật ký chấm công gần đây ({hr.attendance.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Nhân viên</th>
                      <th className="px-3 py-2">Ngày · Ca</th>
                      <th className="px-3 py-2">Xác thực</th>
                      <th className="px-3 py-2 text-right">Đi muộn</th>
                      <th className="px-3 py-2 text-right">Giờ công / OT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {hr.attendance.slice(0, 15).map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-semibold text-slate-900">{a.employeeName}</td>
                        <td className="px-3 py-2">
                          <span className="font-mono">{a.date}</span> · {SHIFT_SHORT_LABELS[a.shift]}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {a.method === 'qr' ? 'QR 30s' : `GPS (${a.distanceMeters ?? 0}m)`}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono tabular-nums ${a.lateMinutes > 0 ? 'font-bold text-rose-600' : 'text-emerald-700'}`}>
                          {a.lateMinutes > 0 ? `${a.lateMinutes} phút` : 'Đúng giờ'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {a.workedHours > 0 ? `${a.workedHours}h (OT ${a.overtimeHours}h)` : 'Đang trong ca'}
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
      )}

      {/* 2. SHIFT SCHEDULER + MISSING CASHIER / PACKER ALERTS */}
      {subTab === 'shifts' && (
        <div className="space-y-4">
          {shiftCoverageIssues.length > 0 ? (
            <div className="rounded-xl border-2 border-rose-500 bg-rose-50 p-4 text-xs text-rose-950">
              <div className="flex items-center gap-2 font-bold text-rose-700">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Cảnh báo tự động: Phát hiện {shiftCoverageIssues.length} ca thiếu Thu ngân hoặc Đóng gói trong tuần!</span>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {shiftCoverageIssues.slice(0, 9).map((issue) => (
                  <div key={`${issue.date}-${issue.shift}`} className="rounded border border-rose-200 bg-white px-2.5 py-1.5 font-medium">
                    {issue.message}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Toàn bộ ca Sáng &amp; Chiều trong tuần đã đủ cả vị trí Thu ngân và Đóng gói!
            </div>
          )}

          {isManagerOrOwner && (
            <form onSubmit={handleAddShift} className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-5">
              <label className="font-semibold">
                Ngày trực
                <input type="date" value={shiftAssignDate} onChange={(e) => setShiftAssignDate(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2" />
              </label>
              <label className="font-semibold">
                Ca trực
                <select value={shiftAssignSlot} onChange={(e) => setShiftAssignSlot(e.target.value as ShiftSlot)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
                  <option value="morning">Ca sáng (08–14h)</option>
                  <option value="afternoon">Ca chiều (14–20h)</option>
                  <option value="evening">Ca tối (20–23h)</option>
                </select>
              </label>
              <label className="font-semibold">
                Nhân viên
                <select value={shiftAssignEmpId} onChange={(e) => setShiftAssignEmpId(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
                  {hr.employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.fullName}</option>
                  ))}
                </select>
              </label>
              <label className="font-semibold">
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
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Bảng lịch ca trực tuần ({weekDates[0]} → {weekDates[6]})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {isManagerOrOwner && (
                  <button
                    type="button"
                    onClick={() => void requestSyncWeekToCalendar()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#1D4ED8] bg-[#EFF6FF] px-3 text-xs font-semibold text-[#1D4ED8] transition-colors hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                  >
                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                    Đồng bộ Google Calendar (nhắc 30p)
                  </button>
                )}
                <input
                  type="date"
                  value={weekAnchorDate}
                  onChange={(e) => setWeekAnchorDate(e.target.value)}
                  aria-label="Chọn tuần xem lịch"
                  className="h-8 rounded-lg border border-slate-200 px-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="p-2.5 font-bold text-slate-700 w-32">Ca trực</th>
                    {weekDates.map((d) => {
                      const dow = WEEKDAY_VN[new Date(`${d}T00:00:00`).getDay()];
                      return (
                        <th key={d} className="p-2.5 font-bold text-slate-700">
                          <div>{dow}</div>
                          <div className="font-mono text-[10px] font-normal text-slate-500">{d.slice(5)}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(['morning', 'afternoon', 'evening'] as ShiftSlot[]).map((slot) => (
                    <tr key={slot}>
                      <td className="p-2.5 font-semibold text-slate-800 align-top">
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
            <div className="grid grid-cols-2 gap-2">
              <label className="font-semibold">
                Ngày ca
                <input type="date" value={reqDate} onChange={(e) => setReqDate(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2" />
              </label>
              <label className="font-semibold">
                Ca trực
                <select value={reqShift} onChange={(e) => setReqShift(e.target.value as ShiftSlot)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2">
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
            <div className="flex items-center gap-2 text-xs">
              <span className="font-bold text-slate-700">Kỳ lương tháng:</span>
              <input
                type="month"
                value={payMonth}
                onChange={(e) => setPayMonth(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 px-2.5 font-mono"
              />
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
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Nhân viên</th>
                    <th className="px-3 py-2.5 text-right">Công / OT</th>
                    <th className="px-3 py-2.5 text-right">Lương giờ + OT</th>
                    <th className="px-3 py-2.5 text-right">Ăn trưa + KPI + HH</th>
                    <th className="px-3 py-2.5 text-right">Phạt muộn + Ứng</th>
                    <th className="px-3 py-2.5 text-right">Thực lĩnh</th>
                    <th className="px-3 py-2.5">Trạng thái xem</th>
                    <th className="px-3 py-2.5 text-right">Phiếu PDF</th>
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
                      <tr key={p.id}>
                        <td className="px-3 py-2.5">
                          <p className="font-bold text-slate-900">{p.employeeName}</p>
                          <p className="text-[11px] text-slate-500">{p.positionLabel} · Bậc {p.gradeLevel}</p>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {p.workedDays}d / {p.workedHours}h
                          {p.overtimeHours > 0 ? ` (+${p.overtimeHours}h OT)` : ''}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {formatVND(p.basePay + p.overtimePay)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700 tabular-nums">
                          +{formatVND(p.mealAllowance + p.kpiBonus + p.salesCommission)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-600 tabular-nums">
                          -{formatVND(p.latePenalty + p.advanceDeducted)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-sm font-extrabold text-[#1D4ED8] tabular-nums">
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
                              onClick={() => printHtmlHidden(buildPrintablePayslipHtml(p, shopInfo.brandName))}
                              className="inline-flex h-7 items-center gap-1 rounded bg-[#141413] px-2 font-semibold text-white hover:bg-[#1D4ED8]"
                            >
                              <Printer className="h-3 w-3" />
                              PDF
                            </button>
                            {isManagerOrOwner && p.status === 'published' && p.employeeEmail && (
                              <button
                                type="button"
                                onClick={() => void requestSendPayslipEmail(p)}
                                title={`Gửi phiếu lương tới ${p.employeeEmail}`}
                                className="inline-flex h-7 items-center gap-1 rounded border border-[#1D4ED8] bg-[#EFF6FF] px-2 font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                              >
                                <Mail className="h-3 w-3" />
                                Gửi Gmail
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

          {isManagerOrOwner && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <form onSubmit={handleAddAdvance} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <h4 className="font-display text-sm font-bold text-slate-900">Ghi nhận Tạm ứng lương kỳ {payMonth}</h4>
                <div className="grid grid-cols-3 gap-2">
                  <select value={advEmpId} onChange={(e) => setAdvEmpId(e.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2">
                    {hr.employees.map((e) => (
                      <option key={e.id} value={e.id}>{e.fullName}</option>
                    ))}
                  </select>
                  <input type="number" min={50000} step={50000} value={advAmount} onChange={(e) => setAdvAmount(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 font-mono" />
                  <button type="submit" className="h-9 rounded-lg bg-[#141413] font-bold text-white hover:bg-[#1D4ED8]">
                    + Ghi tạm ứng
                  </button>
                </div>
                <input value={advReason} onChange={(e) => setAdvReason(e.target.value)} placeholder="Lý do tạm ứng..." className="h-8 w-full rounded-lg border border-slate-200 px-2.5" />
              </form>

              <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Định mức lương &amp; Phân quyền nhân sự
                  </h4>
                  <p className="mt-1 text-slate-600">
                    Thêm/sửa nhân viên, lương giờ, phụ cấp ăn trưa và phân quyền chi tiết nay đã được gom chung tại mục <strong>Nhân viên &amp; Phân quyền</strong> để tránh trùng lặp.
                  </p>
                </div>
                {isManagerOrOwner && (
                  <button
                    type="button"
                    onClick={() => setSubTab('employees')}
                    className="h-9 w-full rounded-lg border border-slate-300 font-bold text-slate-900 hover:border-slate-900"
                  >
                    Mở Nhân viên &amp; Phân quyền
                  </button>
                )}
              </div>
            </div>
          )}

          {previewPayslip && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setPreviewPayslip(null)}>
              <div className="w-full max-w-lg rounded-2xl border-2 border-[#141413] bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start justify-between border-b border-slate-200 pb-3">
                  <div>
                    <h4 className="font-display text-base font-extrabold text-[#141413]">
                      PHIẾU LƯƠNG {previewPayslip.month}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {previewPayslip.employeeName} · {previewPayslip.positionLabel} (Bậc {previewPayslip.gradeLevel})
                    </p>
                  </div>
                  <button type="button" onClick={() => setPreviewPayslip(null)} className="text-xs font-bold text-slate-500">
                    Đóng
                  </button>
                </div>
                <div className="mt-4 space-y-1.5 text-xs">
                  <div className="flex justify-between"><span>Lương giờ chuẩn ({previewPayslip.workedHours}h)</span><strong className="font-mono">{formatVND(previewPayslip.basePay)}</strong></div>
                  <div className="flex justify-between"><span>Tăng ca ({previewPayslip.overtimeHours}h OT)</span><strong className="font-mono">+{formatVND(previewPayslip.overtimePay)}</strong></div>
                  <div className="flex justify-between"><span>Phụ cấp ăn trưa ({previewPayslip.workedDays} công)</span><strong className="font-mono">+{formatVND(previewPayslip.mealAllowance)}</strong></div>
                  <div className="flex justify-between"><span>Thưởng KPI vai trò</span><strong className="font-mono text-emerald-700">+{formatVND(previewPayslip.kpiBonus)}</strong></div>
                  <div className="flex justify-between"><span>Hoa hồng doanh số</span><strong className="font-mono text-emerald-700">+{formatVND(previewPayslip.salesCommission)}</strong></div>
                  <div className="flex justify-between"><span>Đi muộn ({previewPayslip.lateMinutes} phút)</span><strong className="font-mono text-rose-600">-{formatVND(previewPayslip.latePenalty)}</strong></div>
                  <div className="flex justify-between"><span>Đã tạm ứng trong kỳ</span><strong className="font-mono text-rose-600">-{formatVND(previewPayslip.advanceDeducted)}</strong></div>
                </div>
                <div className="mt-4 flex items-center justify-between rounded-xl bg-[#141413] px-4 py-3 text-white">
                  <span className="text-xs font-bold">THỰC LĨNH</span>
                  <span className="font-mono text-lg font-extrabold text-[#D9FF00]">{formatVND(previewPayslip.netPay)}</span>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => printHtmlHidden(buildPrintablePayslipHtml(previewPayslip, shopInfo.brandName))}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-4 text-xs font-bold text-white"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    In / Xuất PDF bảo mật
                  </button>
                </div>
              </div>
            </div>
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
            <AdminKpiTab notify={notify} />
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
                {hr.roleKpis.map((k) => (
                  <div key={k.id} className="flex items-center justify-between rounded-lg border border-slate-100 p-2.5">
                    <div>
                      <p className="font-bold text-slate-900">{k.employeeName} · {k.month}</p>
                      <p className="text-[11px] text-slate-500">
                        Vai trò: {k.role === 'warehouse' ? 'Kho' : k.role === 'cskh' ? 'CSKH' : 'Quản lý'}
                      </p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-bold text-[#1D4ED8]">{k.score}/100 ({k.grade})</p>
                      <p className="text-emerald-700">+{formatVND(k.bonusAmount)}</p>
                    </div>
                  </div>
                ))}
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
              <input required value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} placeholder="Tiêu đề chính sách / mục tiêu..." className="h-9 w-full rounded-lg border border-slate-200 px-3" />
              <div className="grid grid-cols-2 gap-2">
                <select value={noticeCategory} onChange={(e) => setNoticeCategory(e.target.value as NoticeCategory)} className="h-9 rounded-lg border border-slate-200 bg-white px-2">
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
                  <input type="number" value={noticeTargetRev} onChange={(e) => setNoticeTargetRev(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2.5 font-mono" />
                </label>
              )}
              <input value={noticeSpotRule} onChange={(e) => setNoticeSpotRule(e.target.value)} placeholder="Mức thưởng nóng kèm theo (tùy chọn)..." className="h-9 w-full rounded-lg border border-slate-200 px-3" />
              <textarea required rows={3} value={noticeContent} onChange={(e) => setNoticeContent(e.target.value)} placeholder="Nội dung chi tiết gửi toàn thể nhân viên..." className="w-full rounded-lg border border-slate-200 p-2.5" />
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
                  <div className="flex items-start justify-between gap-2">
                    <div>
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
                      <h4 className="mt-1 font-display text-sm font-extrabold text-slate-900">{n.title}</h4>
                    </div>
                    {isManagerOrOwner && (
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
                        className="rounded border border-slate-200 px-2 py-1 font-semibold text-slate-600 hover:border-slate-900"
                      >
                        {n.pinned ? 'Bỏ ghim' : 'Ghim'}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 leading-relaxed text-slate-700">{n.content}</p>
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
        </div>
      )}

      {/* 7. ACTIVE ADMIN DEVICE SESSIONS & REMOTE LOGOUT */}
      {subTab === 'devices' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Thiết bị &amp; Phiên đăng nhập cổng Admin đang hoạt động ({hr.sessions.length})
              </h3>
              <p className="text-xs text-slate-500">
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
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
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
      )}
    </div>
  );
}
