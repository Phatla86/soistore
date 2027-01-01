import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  History,
  LogIn,
  LogOut,
  MapPin,
  Maximize2,
  Minimize2,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Timer,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { syncHrEmployeesCloudBridge } from '../lib/hrFirestore';
import {
  computeAttendanceSummaryStats,
  deriveAttendanceStatus,
  formatAttendanceClock,
  formatOtHours,
  getAttendanceTabs,
  getVietnamNow,
  SHIFT_QUICK_OPTIONS,
  suggestCurrentShift,
  type AttendanceTabId,
} from '../utils/attendanceUi';
import {
  DEFAULT_OT_HOURLY_RATE,
  filterHrStateToRealEmployees,
  SHIFT_SHORT_LABELS,
  type HrWorkforceState,
  type ShiftSlot,
} from '../utils/hrWorkforce';
import { formatVND } from '../utils/commerce';
import { useI18n } from '../contexts/LanguageContext';
import { LanguageToggle } from './LanguageToggle';
import { OtRequestPanel } from './OtRequestPanel';
import { PortalLoginView } from './PortalLoginView';
import { PortalThemeToggle } from './PortalThemeToggle';
import { PWAInstallButton } from './PWAControls';
import { QrAttendanceScannerModal } from './QrAttendanceScannerModal';
import { ToastStack } from './ToastStack';
import { WeeklyShiftRosterPanel } from './WeeklyShiftRosterPanel';

interface AttendancePortalProps {
  onExitToStore: () => void;
  onGoStaff: () => void;
  onGoAdmin: () => void;
}

export function AttendancePortal({ onExitToStore, onGoStaff, onGoAdmin }: AttendancePortalProps) {
  const { t, tr, language } = useI18n();
  const {
    user,
    authReady,
    adminRoleChecked,
    isAdmin,
    isBootstrapAdmin,
    adminRoleTitle,
    shopInfo,
    getAdminAuthHeaders,
    signInWithGoogle,
    logout,
    notify,
  } = useApp();

  const isManagerOrOwner = isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager';
  const isOwner = isBootstrapAdmin || adminRoleTitle === 'owner';

  const [vnNow, setVnNow] = useState(() => getVietnamNow(new Date(), language));
  const [activeTab, setActiveTab] = useState<AttendanceTabId>('checkin');
  const [hr, setHr] = useState<HrWorkforceState | null>(null);
  const [loading, setLoading] = useState(false);

  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [shift, setShift] = useState<ShiftSlot>(() => suggestCurrentShift(getVietnamNow().hour));
  const [method, setMethod] = useState<'qr' | 'gps'>('qr');
  const [qrInput, setQrInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);

  // Dynamic QR state for Manager/Owner Kiosk tab
  const [qrToken, setQrToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(30);
  const [qrExpiresAtMs, setQrExpiresAtMs] = useState(0);
  const [qrFullscreen, setQrFullscreen] = useState(false);

  const tabs = useMemo(() => getAttendanceTabs(isManagerOrOwner, language), [isManagerOrOwner, language]);

  // Live Vietnam clock tick (1s)
  useEffect(() => {
    setVnNow(getVietnamNow(new Date(), language));
    const id = window.setInterval(() => setVnNow(getVietnamNow(new Date(), language)), 1000);
    return () => window.clearInterval(id);
  }, [language]);

  // Ensure non-managers cannot stay on QR kiosk tab
  useEffect(() => {
    if (!isManagerOrOwner && activeTab === 'qr') {
      setActiveTab('checkin');
      setQrFullscreen(false);
    }
  }, [activeTab, isManagerOrOwner]);

  const loadState = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/hr/state', { headers });
      if (!resp.ok) {
        const d = await resp.json().catch(() => ({}));
        notify(d.error || tr('Không thể tải dữ liệu chấm công.', 'Failed to load attendance data.'), 'error');
        return;
      }
      const rawData = (await resp.json()) as HrWorkforceState;
      const data = filterHrStateToRealEmployees(rawData);
      setHr(data);
      const userEmail = (user?.email || '').trim().toLowerCase();
      const selfEmp = data.employees.find((e) => e.email.trim().toLowerCase() === userEmail);
      const firstId = data.employees[0]?.id || '';
      setSelectedEmpId((prev) => {
        if (prev && data.employees.some((e) => e.id === prev)) return prev;
        return selfEmp?.id || firstId;
      });
    } catch {
      notify(tr('Lỗi kết nối máy chủ chấm công.', 'Network error loading attendance server.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, isAdmin, notify, tr, user?.email]);

  const loadQrToken = useCallback(async () => {
    if (!isAdmin) return;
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
      const url = await QRCode.toDataURL(d.token, {
        width: 360,
        margin: 2,
        color: { dark: '#141413', light: '#FFFFFF' },
      });
      setQrDataUrl(url);
    } catch {
      // ignore transient QR refresh errors
    }
  }, [getAdminAuthHeaders, isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void (async () => {
      if (isOwner) {
        try {
          const headers = await getAdminAuthHeaders();
          await syncHrEmployeesCloudBridge({ headers, isOwner: true });
        } catch {
          // non-fatal
        }
      }
      await loadState();
    })();
    if (isManagerOrOwner) {
      void loadQrToken();
    }
  }, [getAdminAuthHeaders, isAdmin, isManagerOrOwner, isOwner, loadQrToken, loadState]);

  // Rotate QR automatically every 30s for Manager/Owner
  useEffect(() => {
    if (!isAdmin || !isManagerOrOwner) return;
    const id = window.setInterval(() => {
      if (!qrExpiresAtMs) return;
      const left = Math.ceil((qrExpiresAtMs - Date.now()) / 1000);
      if (left <= 0) {
        setQrSecondsLeft(30);
        void loadQrToken();
      } else {
        setQrSecondsLeft(left);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [isAdmin, isManagerOrOwner, loadQrToken, qrExpiresAtMs]);

  const myEmail = (user?.email || '').trim().toLowerCase();
  const activeEmployee = useMemo(() => {
    const list = hr?.employees || [];
    if (isManagerOrOwner) {
      return (
        list.find((e) => e.id === selectedEmpId) ||
        list.find((e) => e.email.toLowerCase() === myEmail) ||
        list[0] ||
        null
      );
    }
    return list.find((e) => e.email.toLowerCase() === myEmail) || null;
  }, [hr?.employees, isManagerOrOwner, myEmail, selectedEmpId]);

  const statusInfo = useMemo(
    () =>
      deriveAttendanceStatus(
        hr?.attendance || [],
        vnNow.dateStr,
        activeEmployee?.id,
        activeEmployee?.email || myEmail,
        language,
      ),
    [activeEmployee?.email, activeEmployee?.id, hr?.attendance, language, myEmail, vnNow.dateStr],
  );

  const summaryStats = useMemo(
    () =>
      computeAttendanceSummaryStats(hr?.attendance || [], hr?.otRequests || [], {
        dateStr: vnNow.dateStr,
        isManagerOrOwner,
        myEmail,
        employeeId: activeEmployee?.id,
      }),
    [activeEmployee?.id, hr?.attendance, hr?.otRequests, isManagerOrOwner, myEmail, vnNow.dateStr],
  );

  const recentLogs = useMemo(() => {
    if (isManagerOrOwner) return (hr?.attendance || []).slice(0, 30);
    return (hr?.attendance || [])
      .filter((a) => a.employeeEmail.toLowerCase() === myEmail)
      .slice(0, 20);
  }, [hr?.attendance, isManagerOrOwner, myEmail]);

  const handleGetGps = () => {
    if (!navigator.geolocation) {
      notify(tr('Trình duyệt không hỗ trợ định vị GPS.', 'Geolocation is not supported by this browser.'), 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatStr(pos.coords.latitude.toFixed(6));
        setLngStr(pos.coords.longitude.toFixed(6));
        setLocating(false);
        notify(tr('Đã lấy tọa độ GPS thành công.', 'GPS location captured.'), 'success');
      },
      () => {
        setLocating(false);
        notify(tr('Không lấy được vị trí GPS. Hãy cấp quyền vị trí trên trình duyệt.', 'Could not get GPS location. Please allow location access.'), 'error');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handlePrimaryCheck = async () => {
    const action = statusInfo.action;
    if (!activeEmployee) {
      notify(tr('Không tìm thấy hồ sơ nhân viên trùng với tài khoản này. Liên hệ quản lý.', 'No staff profile matches this account. Contact a manager.'), 'error');
      return;
    }
    if (method === 'qr' && !qrInput.trim()) {
      notify(tr('Vui lòng quét hoặc nhập mã QR 30 giây tại quầy.', 'Please scan or enter the 30-second QR code.'), 'error');
      return;
    }
    if (method === 'gps' && (!latStr.trim() || !lngStr.trim())) {
      notify(tr('Vui lòng bấm "Lấy vị trí GPS" trước khi chấm công.', 'Please tap "Get GPS Location" before checking in.'), 'error');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await getAdminAuthHeaders();
      const targetShift =
        action === 'checkout' && statusInfo.openRecord ? statusInfo.openRecord.shift : shift;
      const resp = await fetch('/api/hr/attendance/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          employeeId: activeEmployee.id,
          employeeEmail: activeEmployee.email,
          shift: targetShift,
          method,
          action,
          qrToken: method === 'qr' ? qrInput.trim().toUpperCase() : undefined,
          lat: method === 'gps' ? Number(latStr) : undefined,
          lng: method === 'gps' ? Number(lngStr) : undefined,
          note: note.trim(),
        }),
      });
      const d = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        notify(d.error || tr('Chấm công thất bại.', 'Attendance check failed.'), 'error');
        return;
      }
      notify(
        action === 'checkin'
          ? tr(
              `Check-in thành công cho ${activeEmployee.fullName}!${d.record?.lateMinutes > 0 ? ` (Đi muộn ${d.record.lateMinutes} phút)` : ' (Đúng giờ)'}`,
              `Checked in ${activeEmployee.fullName}!${d.record?.lateMinutes > 0 ? ` (Late ${d.record.lateMinutes}m)` : ' (On time)'}`,
            )
          : tr(
              `Check-out thành công: ${d.record?.workedHours ?? 0} giờ. Nếu có tăng ca, vui lòng gửi báo cáo ở mục Báo OT.`,
              `Checked out: ${d.record?.workedHours ?? 0}h. Submit an OT report if you worked overtime.`,
            ),
        'success',
      );
      setQrInput('');
      setNote('');
      setNoteOpen(false);
      await loadState();
    } catch {
      notify(tr('Lỗi mạng khi gửi dữ liệu chấm công.', 'Network error submitting attendance.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(msg, 'success');
    } catch {
      notify(tr('Không thể sao chép tự động, vui lòng bôi đen để copy.', 'Could not copy automatically. Please copy manually.'), 'info');
    }
  };

  const attendanceShareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/cham-cong` : '/cham-cong';
  const effectiveOtRate = hr?.config?.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE;

  if (!authReady || (user && !adminRoleChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] dark:bg-zinc-950 dark:text-zinc-100">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-700 shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <RefreshCw className="h-4 w-4 animate-spin text-[#1D4ED8]" />
          {tr('Đang kiểm tra tài khoản chấm công...', 'Verifying attendance account...')}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <ToastStack />
        <PortalLoginView
          title={t('portal.attendanceTitle')}
          subtitle={t('portal.attendanceSubtitle')}
          brandName={shopInfo.brandName || 'SỢI STORE'}
          onExitToStore={onExitToStore}
          topSlot={
            <div className="rounded-lg border border-gray-100 bg-[#F6F7F8] px-4 py-4 text-center dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <p className="font-mono text-3xl font-semibold tracking-tight text-neutral-900 dark:text-zinc-100 tabular-nums">
                {vnNow.timeStr}
              </p>
              <p className="mt-1 text-xs font-medium capitalize text-neutral-500 dark:text-zinc-400">
                {vnNow.displayDate}
              </p>
            </div>
          }
        >
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
          >
            <LogIn className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {t('common.signInWithGoogle')}
          </button>
        </PortalLoginView>
      </>
    );
  }

  // Signed in, but not authorized or locked
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center overflow-x-clip bg-[#F4F5F7] px-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[calc(2rem+env(safe-area-inset-top,0px))] dark:bg-zinc-950 dark:text-zinc-100">
        <div className="w-full max-w-md rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-sm dark:border-rose-500/30 dark:bg-zinc-900 dark:text-zinc-100">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-lg font-extrabold text-slate-900 dark:text-zinc-50">
            {tr('Tài khoản chưa được cấp quyền', 'Access not granted')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
            {tr(
              `Email ${user.email} chưa có trong danh sách nhân viên đang hoạt động hoặc đã bị tạm khóa. Vui lòng liên hệ quản lý.`,
              `Email ${user.email} is not on the active staff list or has been suspended. Please contact your manager.`,
            )}
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[48px] w-full rounded-xl bg-[#141413] text-sm font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-zinc-800 dark:border dark:border-[#D9FF00]/40 dark:hover:bg-[#1D4ED8] dark:hover:border-[#1D4ED8]"
            >
              {tr('Đổi tài khoản Google khác', 'Switch Google Account')}
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="min-h-[48px] w-full rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:border-slate-900 dark:border-zinc-700 dark:text-zinc-200 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
            >
              {tr('Về trang cửa hàng', 'Back to Store')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const statusDotClass =
    statusInfo.state === 'working'
      ? 'bg-emerald-600'
      : statusInfo.state === 'completed'
        ? 'bg-blue-600'
        : 'bg-slate-400';

  const getTabIcon = (id: AttendanceTabId) => {
    if (id === 'checkin') return UserCheck;
    if (id === 'ot') return Timer;
    if (id === 'history') return History;
    if (id === 'roster') return CalendarDays;
    return QrCode;
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F4F5F7] text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
      <ToastStack />

      {/* Notch-safe Compact App Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0f172a] pt-[env(safe-area-inset-top,0px)] text-white">
        <div className="mx-auto flex h-[52px] max-w-5xl items-center justify-between gap-3 px-4 md:h-[60px]">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9FF00] text-[#141413]">
              <Clock className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-extrabold leading-tight">
                {shopInfo.brandName} · {tr('Chấm Công', 'Attendance')}
              </p>
              <p className="truncate text-[11px] text-slate-300">
                {activeEmployee?.fullName || user.displayName || user.email}
                {' · '}
                {isOwner
                  ? tr('Chủ shop', 'Owner')
                  : isManagerOrOwner
                    ? tr('Quản lý', 'Manager')
                    : tr('Nhân viên', 'Staff')}
              </p>
            </div>
          </div>

          {/* Desktop Top Tab Bar */}
          <nav
            aria-label={tr('Mục chấm công', 'Attendance navigation')}
            className="hidden items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-1 md:flex"
          >
            {tabs.map((tab) => {
              const Icon = getTabIcon(tab.id);
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    active ? 'bg-[#D9FF00] text-[#141413]' : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <LanguageToggle compact tone="dark" />
            <PortalThemeToggle compact tone="dark-surface" />
            <PWAInstallButton portal="chamcong" variant="dark" compact iconOnlyOnMobile dismissible />
            <button
              type="button"
              onClick={isManagerOrOwner ? onGoAdmin : onGoStaff}
              className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-white/20 px-2.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">{isManagerOrOwner ? (language === 'vi' ? 'Quản trị' : 'Admin') : (language === 'vi' ? 'Cổng NV' : 'Staff')}</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label={t('common.signOut')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] dark:bg-zinc-950 dark:text-zinc-100 md:py-7 md:pb-8">
        {/* TAB 1: CHẤM CÔNG (Ultra simple, 1-tap primary action) */}
        {activeTab === 'checkin' && (
          <section className="mx-auto max-w-lg space-y-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
              {/* Centered Vietnam Clock & Clear Status Badge */}
              <div className="flex flex-col items-center text-center">
                <p className="font-mono text-5xl font-extrabold tracking-tight text-[#141413] tabular-nums dark:text-zinc-100 sm:text-6xl">
                  {vnNow.timeStr}
                </p>
                <p className="mt-1 text-sm font-medium capitalize text-slate-500 dark:text-zinc-400">
                  {vnNow.displayDate}
                </p>
                <div
                  data-testid="attendance-status-badge"
                  className="mt-3.5 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm font-medium text-slate-800 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass}`}
                    aria-hidden="true"
                  />
                  <span>{statusInfo.badgeText}</span>
                </div>
                {statusInfo.state === 'completed' && statusInfo.latestCompletedRecord && (
                  <p className="mt-1.5 font-mono text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                    {tr('Ca gần nhất:', 'Last shift:')} {formatAttendanceClock(statusInfo.latestCompletedRecord.checkInAt)} →{' '}
                    {formatAttendanceClock(statusInfo.latestCompletedRecord.checkOutAt)}
                    {statusInfo.latestCompletedRecord.workedHours > 0
                      ? ` · ${statusInfo.latestCompletedRecord.workedHours}h`
                      : ''}
                  </p>
                )}
              </div>

              <div className="mt-6 space-y-4">
                {/* Auto-filled employee; dropdown only for Manager/Owner */}
                {isManagerOrOwner && (hr?.employees?.length || 0) > 0 ? (
                  <label className="block text-xs font-semibold text-slate-600 dark:text-zinc-300">
                    {tr('Nhân viên chấm công (Quản lý có thể chọn hộ)', 'Employee (Managers may select on behalf)')}
                    <select
                      value={activeEmployee?.id || ''}
                      onChange={(e) => setSelectedEmpId(e.target.value)}
                      className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base font-semibold text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                    >
                      {(hr?.employees || []).map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName} ({emp.email})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : activeEmployee ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm dark:bg-zinc-800/70 dark:text-zinc-100">
                    <span className="text-slate-500 dark:text-zinc-400">{tr('Nhân viên', 'Employee')}</span>
                    <span className="truncate font-bold text-slate-900 dark:text-zinc-100">{activeEmployee.fullName}</span>
                  </div>
                ) : !loading ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                    {tr(
                      `Chưa có hồ sơ nhân viên trùng với ${user.email}. Vui lòng liên hệ quản lý thêm vào mục Nhân sự.`,
                      `No staff profile matches ${user.email}. Ask a manager to add you under Team.`,
                    )}
                  </div>
                ) : null}

                {/* Shift Quick Pills */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-zinc-400">
                      {statusInfo.openRecord ? tr('Ca đang mở', 'Active shift') : tr('Ca làm việc', 'Shift')}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                      {
                        SHIFT_QUICK_OPTIONS.find(
                          (o) => o.id === (statusInfo.openRecord?.shift || shift),
                        )?.timeRange
                      }
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {SHIFT_QUICK_OPTIONS.map((opt) => {
                      const activeShift = statusInfo.openRecord ? statusInfo.openRecord.shift : shift;
                      const selected = activeShift === opt.id;
                      const disabled = Boolean(statusInfo.openRecord);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={disabled}
                          onClick={() => setShift(opt.id)}
                          className={`flex min-h-[48px] items-center justify-center rounded-xl border text-sm font-bold transition-colors ${
                            selected
                              ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-200 dark:hover:border-zinc-600'
                          } ${disabled && !selected ? 'opacity-40' : ''}`}
                        >
                          {language === 'en' ? opt.shortLabelEn : opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Method Big Pill Switch */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMethod('qr')}
                    className={`flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl border px-2 text-sm font-bold transition-colors ${
                      method === 'qr'
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8] dark:border-blue-500/60 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <QrCode className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap sm:hidden">QR 30s</span>
                    <span className="hidden whitespace-nowrap sm:inline">{tr('Quét / Nhập QR 30s', 'Scan / Enter QR 30s')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('gps')}
                    className={`flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl border px-2 text-sm font-bold transition-colors ${
                      method === 'gps'
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8] dark:border-blue-500/60 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <MapPin className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap sm:hidden">{tr('GPS Shop', 'Shop GPS')}</span>
                    <span className="hidden whitespace-nowrap sm:inline">{tr('Định vị GPS Shop', 'Shop GPS Check')}</span>
                  </button>
                </div>

                {/* Method Input Area */}
                {method === 'qr' ? (
                  <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:bg-zinc-800/60 dark:border-zinc-800 dark:text-zinc-100">
                    <input
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value.toUpperCase())}
                      placeholder={tr('Nhập mã QR 30s tại quầy...', 'Enter 30s counter QR code...')}
                      aria-label={tr('Mã QR 30 giây', '30-second QR code')}
                      className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                    />
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#141413] px-4 text-sm font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white dark:bg-zinc-900 dark:border dark:border-[#D9FF00]/40 dark:hover:bg-[#1D4ED8] dark:hover:border-[#1D4ED8]"
                      >
                        <Camera className="h-4 w-4 shrink-0" />
                        {tr('Quét QR bằng camera', 'Scan QR Camera')}
                      </button>
                      {isManagerOrOwner && qrToken && (
                        <button
                          type="button"
                          onClick={() => {
                            setQrInput(qrToken);
                            notify(tr('Đã điền nhanh mã quầy hiện tại.', 'Filled current desk QR code.'), 'info');
                          }}
                          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:border-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                        >
                          {tr(`Điền nhanh mã quầy (${qrSecondsLeft}s)`, `Use Desk Code (${qrSecondsLeft}s)`)}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:bg-zinc-800/60 dark:border-zinc-800 dark:text-zinc-100">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-zinc-300">
                      <span className="font-semibold">
                        {tr('Bán kính shop:', 'Shop radius:')} {hr?.config?.geofenceRadiusMeters ?? 150}m
                      </span>
                      <span className="font-mono text-slate-500 dark:text-zinc-400 tabular-nums">
                        {latStr && lngStr ? `${latStr}, ${lngStr}` : tr('Chưa định vị', 'Not located')}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={locating}
                      onClick={handleGetGps}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      <MapPin className="h-4 w-4 shrink-0" />
                      {locating
                        ? tr('Đang lấy vị trí GPS...', 'Getting GPS location...')
                        : latStr && lngStr
                          ? tr('Cập nhật lại vị trí GPS', 'Refresh GPS Location')
                          : tr('Lấy vị trí GPS', 'Get GPS Location')}
                    </button>
                  </div>
                )}

                {/* Collapsible Optional Note */}
                <div>
                  <button
                    type="button"
                    aria-expanded={noteOpen}
                    onClick={() => setNoteOpen((v) => !v)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                  >
                    {noteOpen ? (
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
                  {noteOpen && (
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={tr('Nhập ghi chú ca trực nếu cần...', 'Optional shift note...')}
                      aria-label={tr('Ghi chú ca trực', 'Shift note')}
                      className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                    />
                  )}
                </div>

                {/* SINGLE HUGE CLEAR PRIMARY ACTION BUTTON */}
                <button
                  type="button"
                  data-testid="attendance-primary-cta"
                  disabled={submitting || !activeEmployee}
                  onClick={() => void handlePrimaryCheck()}
                  className={`flex min-h-[58px] w-full items-center justify-center gap-2.5 rounded-2xl text-base font-extrabold tracking-wide text-white shadow-md transition-all active:scale-[0.99] disabled:opacity-50 ${
                    statusInfo.action === 'checkout'
                      ? 'bg-orange-600 hover:bg-orange-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {statusInfo.action === 'checkout' ? (
                    <LogOut className="h-5 w-5 shrink-0" />
                  ) : (
                    <LogIn className="h-5 w-5 shrink-0" />
                  )}
                  <span>{submitting ? tr('Đang xử lý...', 'Processing...') : statusInfo.actionLabel}</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* TAB 2: BÁO OT */}
        {activeTab === 'ot' && (
          <section className="mx-auto max-w-2xl">
            <OtRequestPanel
              mode="form"
              otRequests={hr?.otRequests || []}
              otHourlyRate={effectiveOtRate}
              employees={hr?.employees || []}
              defaultEmployeeId={activeEmployee?.id || ''}
              currentUserEmail={user.email || ''}
              isManagerOrOwner={isManagerOrOwner}
              showAdminControls={false}
              getAuthHeaders={getAdminAuthHeaders}
              onRefresh={loadState}
              notify={notify}
            />
          </section>
        )}

        {/* TAB 3: LỊCH SỬ (3 stats in 1 row + Mobile Vertical Cards) */}
        {activeTab === 'history' && (
          <section className="space-y-4">
            {/* 3 Compact Summary Cards in 1 row */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">{tr('Hôm nay', 'Today')}</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-[#141413] dark:text-zinc-50 tabular-nums">
                  {summaryStats.todayCount}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">{tr('Đang làm', 'Working')}</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {summaryStats.workingCount}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">{tr('OT đã duyệt', 'Approved OT')}</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-[#1D4ED8] dark:text-blue-400 tabular-nums">
                  {formatOtHours(summaryStats.approvedOtHours)}h
                </p>
                <p className="truncate font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  +{formatVND(summaryStats.approvedOtPay)}
                </p>
              </div>
            </div>

            {/* Attendance History: Vertical Cards on mobile (< md), Table on desktop */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <h2 className="font-display text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {isManagerOrOwner
                    ? tr('Lịch sử chấm công toàn bộ nhân sự', 'Team Attendance History')
                    : tr('Lịch sử chấm công của bạn', 'Your Attendance History')}
                </h2>
                <button
                  type="button"
                  onClick={() => void loadState()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  {tr('Làm mới', 'Refresh')}
                </button>
              </div>

              {/* Mobile vertical cards (< md) */}
              <div className="divide-y divide-slate-100 dark:divide-zinc-800 md:hidden">
                {recentLogs.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-400 dark:text-zinc-500">
                    {tr('Chưa có lượt chấm công nào được ghi nhận.', 'No attendance records yet.')}
                  </p>
                ) : (
                  recentLogs.map((a) => {
                    const shiftLabel = language === 'en'
                      ? SHIFT_QUICK_OPTIONS.find((o) => o.id === a.shift)?.shortLabelEn || a.shift
                      : SHIFT_SHORT_LABELS[a.shift];
                    return (
                    <article key={a.id} className="space-y-1.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-slate-900 dark:text-zinc-100">{a.employeeName}</p>
                        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                          {a.method === 'gps' ? `GPS${a.distanceMeters != null ? ` ${a.distanceMeters}m` : ''}` : 'QR 30s'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        <span className="font-mono tabular-nums">{a.date}</span> · {shiftLabel}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1 text-sm">
                        <span className="font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                          {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : tr('Đang làm', 'Working')}
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {a.workedHours > 0 ? (
                            <span className="text-slate-700 dark:text-zinc-300">{a.workedHours}h</span>
                          ) : null}
                          {a.lateMinutes > 0 ? (
                            <span className="ml-2 text-rose-600 dark:text-rose-400">{tr(`Trễ ${a.lateMinutes}p`, `Late ${a.lateMinutes}m`)}</span>
                          ) : (
                            <span className="ml-2 text-emerald-700 dark:text-emerald-400">{tr('Đúng giờ', 'On time')}</span>
                          )}
                        </span>
                      </div>
                    </article>
                    );
                  })
                )}
              </div>

              {/* Desktop table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[580px] text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-2.5">{tr('Nhân viên', 'Employee')}</th>
                      <th className="px-3 py-2.5">{tr('Ngày & Ca', 'Date & Shift')}</th>
                      <th className="px-3 py-2.5">{tr('Giờ vào → Giờ ra', 'In → Out')}</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-right">{tr('Giờ / Trễ', 'Hours / Late')}</th>
                      <th className="whitespace-nowrap px-4 py-2.5 text-right">{tr('Phương thức', 'Method')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                    {recentLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400 dark:text-zinc-500">
                          {tr('Chưa có lượt chấm công nào được ghi nhận.', 'No attendance records yet.')}
                        </td>
                      </tr>
                    ) : (
                      recentLogs.map((a) => {
                        const shiftLabel = language === 'en'
                          ? SHIFT_QUICK_OPTIONS.find((o) => o.id === a.shift)?.shortLabelEn || a.shift
                          : SHIFT_SHORT_LABELS[a.shift];
                        return (
                        <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-zinc-800/60">
                          <td className="px-4 py-3 font-bold text-slate-900 dark:text-zinc-100">{a.employeeName}</td>
                          <td className="px-3 py-3 text-slate-600 dark:text-zinc-300">
                            <span className="font-mono tabular-nums">{a.date}</span> · {shiftLabel}
                          </td>
                          <td className="px-3 py-3 font-mono font-medium text-slate-800 dark:text-zinc-200 tabular-nums">
                            {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : tr('Đang làm', 'Working')}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums">
                            <span>{a.workedHours > 0 ? `${a.workedHours}h` : '—'}</span>
                            {a.lateMinutes > 0 && (
                              <span className="block text-[11px] text-rose-600 dark:text-rose-400">{tr(`Trễ ${a.lateMinutes}p`, `Late ${a.lateMinutes}m`)}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                              {a.method === 'gps' ? `GPS${a.distanceMeters != null ? ` ${a.distanceMeters}m` : ''}` : 'QR 30s'}
                            </span>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* OT History Cards */}
            <OtRequestPanel
              mode="history"
              otRequests={hr?.otRequests || []}
              otHourlyRate={effectiveOtRate}
              employees={hr?.employees || []}
              defaultEmployeeId={activeEmployee?.id || ''}
              currentUserEmail={user.email || ''}
              isManagerOrOwner={isManagerOrOwner}
              showAdminControls={false}
              getAuthHeaders={getAdminAuthHeaders}
              onRefresh={loadState}
              notify={notify}
            />
          </section>
        )}

        {/* TAB: LỊCH CA & NGHỈ PHÉP */}
        {activeTab === 'roster' && (
          <section>
            <WeeklyShiftRosterPanel
              employees={(hr?.employees || []).map((emp) => ({
                id: emp.id,
                name: emp.fullName,
                email: emp.email,
                roleTitle: emp.roleTitle === 'owner' ? 'Owner' : emp.roleTitle === 'manager' ? 'Manager' : 'Staff',
              }))}
              currentEmployee={
                activeEmployee
                  ? {
                      id: activeEmployee.id,
                      name: activeEmployee.fullName,
                      email: activeEmployee.email,
                      roleTitle: activeEmployee.roleTitle || 'staff',
                    }
                  : {
                      id: user.uid,
                      name: user.displayName || user.email || 'Staff',
                      email: user.email || '',
                      roleTitle: isManagerOrOwner ? 'manager' : 'staff',
                    }
              }
              canManage={isManagerOrOwner}
              onNotify={notify}
            />
          </section>
        )}

        {/* TAB 4: QR QUẦY (Manager / Owner only) */}
        {activeTab === 'qr' && isManagerOrOwner && (
          <section className="mx-auto max-w-lg">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <p className="text-xs font-bold tracking-wide text-[#1D4ED8] dark:text-blue-400">
                {tr('MÃ QR ĐỘNG TẠI QUẦY · TỰ ĐỔI MỖI 30 GIÂY', 'DYNAMIC COUNTER QR · ROTATES EVERY 30S')}
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-[#141413] dark:text-zinc-50 tabular-nums">
                {vnNow.timeStr}
              </p>
              <p className="mt-0.5 text-sm capitalize text-slate-500 dark:text-zinc-400">{vnNow.displayDate}</p>

              <div className="mx-auto mt-6 flex h-64 w-64 items-center justify-center rounded-2xl border-2 border-[#141413] bg-white p-4 shadow-inner sm:h-72 sm:w-72 dark:border-zinc-300 dark:bg-white">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={tr('Mã QR chấm công 30 giây', '30-second attendance QR code')}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <RefreshCw className="h-8 w-8 animate-spin text-slate-400" />
                )}
              </div>

              <div className="mx-auto mt-5 max-w-xs">
                <div className="flex items-center justify-between text-sm font-semibold text-slate-600 dark:text-zinc-300">
                  <span>{tr('Hiệu lực còn lại', 'Expires in')}</span>
                  <span className="font-mono text-[#1D4ED8] dark:text-blue-400 tabular-nums">{qrSecondsLeft}s</span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8] transition-all duration-1000"
                    style={{ width: `${Math.max(0, Math.min(100, (qrSecondsLeft / 30) * 100))}%` }}
                  />
                </div>
              </div>

              <div className="mt-5">
                <code className="inline-block rounded-xl bg-[#141413] px-5 py-2.5 font-mono text-lg font-extrabold tracking-widest text-[#D9FF00] dark:bg-zinc-800 dark:border dark:border-zinc-700">
                  {qrToken || '------'}
                </code>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyText(qrToken, tr('Đã sao chép mã QR 30 giây.', 'Copied 30s QR code.'))}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 hover:border-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  <Copy className="h-4 w-4 shrink-0" />
                  {tr('Copy mã', 'Copy code')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(attendanceShareUrl, tr('Đã sao chép link /cham-cong.', 'Copied /cham-cong link.'))
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 hover:border-slate-900 dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  <Copy className="h-4 w-4 shrink-0" />
                  {tr('Copy link /cham-cong', 'Copy link')}
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadQrToken()}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700 hover:border-slate-900 dark:bg-zinc-800 dark:border-zinc-700 dark:text-zinc-100 dark:hover:border-zinc-500"
                >
                  <RefreshCw className="h-4 w-4 shrink-0" />
                  {tr('Đổi mã mới', 'Regenerate')}
                </button>
                <button
                  type="button"
                  onClick={() => setQrFullscreen(true)}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-3 text-sm font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white dark:bg-zinc-800 dark:border dark:border-[#D9FF00]/40 dark:hover:bg-[#1D4ED8] dark:hover:border-[#1D4ED8]"
                >
                  <Maximize2 className="h-4 w-4 shrink-0" />
                  {tr('Toàn màn hình', 'Fullscreen')}
                </button>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                {tr(
                  'Đặt màn hình này tại quầy thu ngân hoặc kho. Nhân viên mở /cham-cong trên điện thoại để quét mã hoặc nhập mã này.',
                  'Display this screen at the counter or warehouse. Staff open /cham-cong on mobile to scan or enter this code.',
                )}
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Tab Navigation (3 tabs for staff, 4 for manager/owner) */}
      <nav
        aria-label={tr('Thanh chuyển mục chấm công', 'Attendance navigation')}
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom,0px)] dark:bg-zinc-900/95 dark:border-zinc-800 dark:text-zinc-100 md:hidden"
      >
        <div
          className={`mx-auto grid h-[60px] max-w-lg items-center ${
            tabs.length >= 5 ? 'grid-cols-5' : tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
          }`}
        >
          {tabs.map((tab) => {
            const Icon = getTabIcon(tab.id);
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0 });
                }}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                  active ? 'text-[#1D4ED8] dark:text-[#D9FF00]' : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Fullscreen QR Kiosk Overlay */}
      {qrFullscreen && isManagerOrOwner && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={tr('Mã QR quầy toàn màn hình', 'Fullscreen desk QR')}
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-[#0f172a] px-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[calc(2rem+env(safe-area-inset-top,0px))] text-center text-white"
        >
          <p className="text-xs font-bold tracking-widest text-[#D9FF00]">
            {shopInfo.brandName} · {tr('MÃ QR CHẤM CÔNG 30 GIÂY', '30-SECOND ATTENDANCE QR')}
          </p>
          <p className="mt-2 font-mono text-4xl font-extrabold tabular-nums sm:text-5xl">
            {vnNow.timeStr}
          </p>
          <div className="mt-6 flex h-72 w-72 items-center justify-center rounded-3xl bg-white p-5 shadow-2xl sm:h-80 sm:w-80 dark:bg-white">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt={tr('Mã QR chấm công toàn màn hình', 'Fullscreen attendance QR code')} className="h-full w-full object-contain" />
            ) : (
              <RefreshCw className="h-10 w-10 animate-spin text-slate-400" />
            )}
          </div>
          <code className="mt-6 rounded-2xl bg-white/10 px-6 py-3 font-mono text-2xl font-extrabold tracking-widest text-[#D9FF00]">
            {qrToken || '------'}
          </code>
          <p className="mt-3 font-mono text-base font-semibold text-slate-300 tabular-nums">
            {tr(`Tự đổi sau ${qrSecondsLeft}s`, `Rotates in ${qrSecondsLeft}s`)}
          </p>
          <button
            type="button"
            onClick={() => setQrFullscreen(false)}
            className="mt-8 inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-white px-6 text-sm font-bold text-[#0f172a] dark:bg-zinc-100 dark:text-zinc-950"
          >
            <Minimize2 className="h-4 w-4" />
            {tr('Thoát toàn màn hình', 'Exit fullscreen')}
          </button>
        </div>
      )}

      {/* Camera QR Scanner Modal */}
      <QrAttendanceScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanCode={(code) => {
          setQrInput(code);
          setMethod('qr');
          notify(tr(`Đã quét mã QR: ${code}`, `Scanned QR: ${code}`), 'success');
        }}
      />
    </div>
  );
}
