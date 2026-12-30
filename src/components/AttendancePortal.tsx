import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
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
  Store,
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
  SHIFT_SHORT_LABELS,
  type HrWorkforceState,
  type ShiftSlot,
} from '../utils/hrWorkforce';
import { formatVND } from '../utils/commerce';
import { OtRequestPanel } from './OtRequestPanel';
import { QrAttendanceScannerModal } from './QrAttendanceScannerModal';
import { ToastStack } from './ToastStack';

interface AttendancePortalProps {
  onExitToStore: () => void;
  onGoStaff: () => void;
  onGoAdmin: () => void;
}

export function AttendancePortal({ onExitToStore, onGoStaff, onGoAdmin }: AttendancePortalProps) {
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

  const [vnNow, setVnNow] = useState(() => getVietnamNow());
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

  const tabs = useMemo(() => getAttendanceTabs(isManagerOrOwner), [isManagerOrOwner]);

  // Live Vietnam clock tick (1s)
  useEffect(() => {
    const id = window.setInterval(() => setVnNow(getVietnamNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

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
        notify(d.error || 'Không thể tải dữ liệu chấm công.', 'error');
        return;
      }
      const data = (await resp.json()) as HrWorkforceState;
      setHr(data);
      const userEmail = (user?.email || '').trim().toLowerCase();
      const selfEmp = data.employees.find((e) => e.email.trim().toLowerCase() === userEmail);
      const firstId = data.employees[0]?.id || '';
      setSelectedEmpId((prev) => {
        if (prev && data.employees.some((e) => e.id === prev)) return prev;
        return selfEmp?.id || firstId;
      });
    } catch {
      notify('Lỗi kết nối máy chủ chấm công.', 'error');
    } finally {
      setLoading(false);
    }
  }, [getAdminAuthHeaders, isAdmin, notify, user?.email]);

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
      ),
    [activeEmployee?.email, activeEmployee?.id, hr?.attendance, myEmail, vnNow.dateStr],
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
      notify('Trình duyệt không hỗ trợ định vị GPS.', 'error');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatStr(pos.coords.latitude.toFixed(6));
        setLngStr(pos.coords.longitude.toFixed(6));
        setLocating(false);
        notify('Đã lấy tọa độ GPS thành công.', 'success');
      },
      () => {
        setLocating(false);
        notify('Không lấy được vị trí GPS. Hãy cấp quyền vị trí trên trình duyệt.', 'error');
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handlePrimaryCheck = async () => {
    const action = statusInfo.action;
    if (!activeEmployee) {
      notify('Không tìm thấy hồ sơ nhân viên trùng với tài khoản này. Liên hệ quản lý.', 'error');
      return;
    }
    if (method === 'qr' && !qrInput.trim()) {
      notify('Vui lòng quét hoặc nhập mã QR 30 giây tại quầy.', 'error');
      return;
    }
    if (method === 'gps' && (!latStr.trim() || !lngStr.trim())) {
      notify('Vui lòng bấm "Lấy vị trí GPS" trước khi chấm công.', 'error');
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
        notify(d.error || 'Chấm công thất bại.', 'error');
        return;
      }
      notify(
        action === 'checkin'
          ? `Check-in thành công cho ${activeEmployee.fullName}!${d.record?.lateMinutes > 0 ? ` (Đi muộn ${d.record.lateMinutes} phút)` : ' (Đúng giờ)'}`
          : `Check-out thành công: ${d.record?.workedHours ?? 0} giờ. Nếu có tăng ca, vui lòng gửi báo cáo ở mục Báo OT.`,
        'success',
      );
      setQrInput('');
      setNote('');
      setNoteOpen(false);
      await loadState();
    } catch {
      notify('Lỗi mạng khi gửi dữ liệu chấm công.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(msg, 'success');
    } catch {
      notify('Không thể sao chép tự động, vui lòng bôi đen để copy.', 'info');
    }
  };

  const attendanceShareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/cham-cong` : '/cham-cong';
  const effectiveOtRate = hr?.config?.defaultOtHourlyRate ?? DEFAULT_OT_HOURLY_RATE;

  if (!authReady || (user && !adminRoleChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-700 shadow-sm">
          <RefreshCw className="h-4 w-4 animate-spin text-[#1D4ED8]" />
          Đang kiểm tra tài khoản chấm công...
        </div>
      </div>
    );
  }

  // Not signed in — ultra clean single-action login screen
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center overflow-x-clip bg-[#141413] px-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[calc(2rem+env(safe-area-inset-top,0px))] text-white">
        <ToastStack />
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white p-6 text-slate-900 shadow-2xl sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold tracking-wide text-[#141413]">
              {shopInfo.brandName}
            </span>
            <span className="text-xs font-semibold text-slate-500">Chấm công ca trực</span>
          </div>

          <div className="mt-5 rounded-2xl bg-[#F4F5F7] px-4 py-6 text-center">
            <p className="font-mono text-5xl font-extrabold tracking-tight text-[#141413] tabular-nums">
              {vnNow.timeStr}
            </p>
            <p className="mt-1.5 text-sm font-medium capitalize text-slate-500">
              {vnNow.displayDate}
            </p>
          </div>

          <h1 className="mt-6 font-display text-2xl font-extrabold text-[#141413]">
            Chấm công 1 chạm
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Đăng nhập bằng tài khoản Google đã được cấp quyền để Check-in / Check-out bằng QR 30 giây hoặc GPS.
          </p>

          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="mt-6 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#1D4ED8] text-base font-bold text-white shadow-sm transition-colors hover:bg-[#1E40AF]"
          >
            <LogIn className="h-5 w-5" />
            Đăng nhập Google
          </button>

          <button
            type="button"
            onClick={onExitToStore}
            className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 text-sm font-semibold text-slate-600 transition-colors hover:border-slate-900 hover:text-slate-900"
          >
            <Store className="h-4 w-4" />
            Về trang cửa hàng
          </button>
        </div>
      </div>
    );
  }

  // Signed in, but not authorized or locked
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center overflow-x-clip bg-[#F4F5F7] px-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[calc(2rem+env(safe-area-inset-top,0px))]">
        <div className="w-full max-w-md rounded-3xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-lg font-extrabold text-slate-900">
            Tài khoản chưa được cấp quyền
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Email <strong>{user.email}</strong> chưa có trong danh sách nhân viên đang hoạt động hoặc đã bị tạm khóa. Vui lòng liên hệ quản lý.
          </p>
          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-[48px] w-full rounded-xl bg-[#141413] text-sm font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white"
            >
              Đổi tài khoản Google khác
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="min-h-[48px] w-full rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:border-slate-900"
            >
              Về trang cửa hàng
            </button>
          </div>
        </div>
      </div>
    );
  }

  const statusBadgeClass =
    statusInfo.state === 'working'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : statusInfo.state === 'completed'
        ? 'bg-blue-100 text-[#1D4ED8] border-blue-200'
        : 'bg-slate-200/80 text-slate-700 border-slate-300/70';

  const getTabIcon = (id: AttendanceTabId) => {
    if (id === 'checkin') return UserCheck;
    if (id === 'ot') return Timer;
    if (id === 'history') return History;
    return QrCode;
  };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F4F5F7] text-slate-900">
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
                {shopInfo.brandName} · Chấm Công
              </p>
              <p className="truncate text-[11px] text-slate-300">
                {activeEmployee?.fullName || user.displayName || user.email}
                {' · '}
                {isOwner ? 'Chủ shop' : isManagerOrOwner ? 'Quản lý' : 'Nhân viên'}
              </p>
            </div>
          </div>

          {/* Desktop Top Tab Bar */}
          <nav
            aria-label="Mục chấm công"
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
            <button
              type="button"
              onClick={isManagerOrOwner ? onGoAdmin : onGoStaff}
              className="inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border border-white/20 px-2.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{isManagerOrOwner ? 'Quản trị' : 'Cổng NV'}</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Đăng xuất"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-rose-500/20"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:py-7 md:pb-8">
        {/* TAB 1: CHẤM CÔNG (Ultra simple, 1-tap primary action) */}
        {activeTab === 'checkin' && (
          <section className="mx-auto max-w-lg space-y-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              {/* Centered Vietnam Clock & Clear Status Badge */}
              <div className="flex flex-col items-center text-center">
                <p className="font-mono text-5xl font-extrabold tracking-tight text-[#141413] tabular-nums sm:text-6xl">
                  {vnNow.timeStr}
                </p>
                <p className="mt-1 text-sm font-medium capitalize text-slate-500">
                  {vnNow.displayDate}
                </p>
                <div
                  data-testid="attendance-status-badge"
                  className={`mt-3.5 inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-sm font-bold ${statusBadgeClass}`}
                >
                  {statusInfo.state === 'working' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  {statusInfo.state === 'completed' && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  {statusInfo.state === 'idle' && <Clock className="h-4 w-4 shrink-0" />}
                  <span>{statusInfo.badgeText}</span>
                </div>
                {statusInfo.state === 'completed' && statusInfo.latestCompletedRecord && (
                  <p className="mt-1.5 font-mono text-xs text-slate-500 tabular-nums">
                    Ca gần nhất: {formatAttendanceClock(statusInfo.latestCompletedRecord.checkInAt)} →{' '}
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
                  <label className="block text-xs font-semibold text-slate-600">
                    Nhân viên chấm công (Quản lý có thể chọn hộ)
                    <select
                      value={activeEmployee?.id || ''}
                      onChange={(e) => setSelectedEmpId(e.target.value)}
                      className="mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base font-semibold text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                    >
                      {(hr?.employees || []).map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.fullName} ({emp.email})
                        </option>
                      ))}
                    </select>
                  </label>
                ) : activeEmployee ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm">
                    <span className="text-slate-500">Nhân viên</span>
                    <span className="truncate font-bold text-slate-900">{activeEmployee.fullName}</span>
                  </div>
                ) : !loading ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                    Chưa có hồ sơ nhân viên trùng với <strong>{user.email}</strong>. Vui lòng liên hệ quản lý thêm vào mục Nhân sự.
                  </div>
                ) : null}

                {/* Shift Quick Pills */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600">
                      {statusInfo.openRecord ? 'Ca đang mở' : 'Ca làm việc'}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums">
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
                              ? 'border-[#141413] bg-[#141413] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                          } ${disabled && !selected ? 'opacity-40' : ''}`}
                        >
                          {opt.shortLabel}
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
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <QrCode className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap sm:hidden">QR 30s</span>
                    <span className="hidden whitespace-nowrap sm:inline">Quét / Nhập QR 30s</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('gps')}
                    className={`flex min-h-[52px] items-center justify-center gap-1.5 rounded-2xl border px-2 text-sm font-bold transition-colors ${
                      method === 'gps'
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    <MapPin className="h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap sm:hidden">GPS Shop</span>
                    <span className="hidden whitespace-nowrap sm:inline">Định vị GPS Shop</span>
                  </button>
                </div>

                {/* Method Input Area */}
                {method === 'qr' ? (
                  <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                    <input
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value.toUpperCase())}
                      placeholder="Nhập mã QR 30s tại quầy..."
                      aria-label="Mã QR 30 giây"
                      className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
                    />
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#141413] px-4 text-sm font-bold text-[#D9FF00] transition-colors hover:bg-[#1D4ED8] hover:text-white"
                      >
                        <Camera className="h-4 w-4 shrink-0" />
                        Quét QR bằng camera
                      </button>
                      {isManagerOrOwner && qrToken && (
                        <button
                          type="button"
                          onClick={() => {
                            setQrInput(qrToken);
                            notify('Đã điền nhanh mã quầy hiện tại.', 'info');
                          }}
                          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:border-slate-900"
                        >
                          Điền nhanh mã quầy ({qrSecondsLeft}s)
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <span className="font-semibold">
                        Bán kính shop: {hr?.config?.geofenceRadiusMeters ?? 150}m
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {latStr && lngStr ? `${latStr}, ${lngStr}` : 'Chưa định vị'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={locating}
                      onClick={handleGetGps}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      <MapPin className="h-4 w-4 shrink-0" />
                      {locating ? 'Đang lấy vị trí GPS...' : latStr && lngStr ? 'Cập nhật lại vị trí GPS' : 'Lấy vị trí GPS'}
                    </button>
                  </div>
                )}

                {/* Collapsible Optional Note */}
                <div>
                  <button
                    type="button"
                    aria-expanded={noteOpen}
                    onClick={() => setNoteOpen((v) => !v)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {noteOpen ? (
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
                  {noteOpen && (
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Nhập ghi chú ca trực nếu cần..."
                      aria-label="Ghi chú ca trực"
                      className="mt-1 min-h-[48px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 focus:border-[#1D4ED8] focus:outline-none md:text-sm"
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
                  <span>{submitting ? 'Đang xử lý...' : statusInfo.actionLabel}</span>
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
              <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                <p className="text-xs font-medium text-slate-500">Hôm nay</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-[#141413] tabular-nums">
                  {summaryStats.todayCount}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                <p className="text-xs font-medium text-slate-500">Đang làm</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 tabular-nums">
                  {summaryStats.workingCount}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
                <p className="text-xs font-medium text-slate-500">OT đã duyệt</p>
                <p className="mt-1 font-mono text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                  {formatOtHours(summaryStats.approvedOtHours)}h
                </p>
                <p className="truncate font-mono text-[11px] font-semibold text-emerald-700 tabular-nums">
                  +{formatVND(summaryStats.approvedOtPay)}
                </p>
              </div>
            </div>

            {/* Attendance History: Vertical Cards on mobile (< md), Table on desktop */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-3">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  {isManagerOrOwner ? 'Lịch sử chấm công toàn bộ nhân sự' : 'Lịch sử chấm công của bạn'}
                </h2>
                <button
                  type="button"
                  onClick={() => void loadState()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-900"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Làm mới
                </button>
              </div>

              {/* Mobile vertical cards (< md) */}
              <div className="divide-y divide-slate-100 md:hidden">
                {recentLogs.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-slate-400">
                    Chưa có lượt chấm công nào được ghi nhận.
                  </p>
                ) : (
                  recentLogs.map((a) => (
                    <article key={a.id} className="space-y-1.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-slate-900">{a.employeeName}</p>
                        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-700">
                          {a.method === 'gps' ? `GPS${a.distanceMeters != null ? ` ${a.distanceMeters}m` : ''}` : 'QR 30s'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono tabular-nums">{a.date}</span> · {SHIFT_SHORT_LABELS[a.shift]}
                      </p>
                      <div className="flex items-center justify-between gap-2 pt-1 text-sm">
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : 'Đang làm'}
                        </span>
                        <span className="font-mono text-xs font-semibold tabular-nums">
                          {a.workedHours > 0 ? (
                            <span className="text-slate-700">{a.workedHours}h</span>
                          ) : null}
                          {a.lateMinutes > 0 ? (
                            <span className="ml-2 text-rose-600">Trễ {a.lateMinutes}p</span>
                          ) : (
                            <span className="ml-2 text-emerald-700">Đúng giờ</span>
                          )}
                        </span>
                      </div>
                    </article>
                  ))
                )}
              </div>

              {/* Desktop table (md+) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[580px] text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Nhân viên</th>
                      <th className="px-3 py-2.5">Ngày &amp; Ca</th>
                      <th className="px-3 py-2.5">Giờ vào → Giờ ra</th>
                      <th className="whitespace-nowrap px-3 py-2.5 text-right">Giờ / Trễ</th>
                      <th className="whitespace-nowrap px-4 py-2.5 text-right">Phương thức</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentLogs.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          Chưa có lượt chấm công nào được ghi nhận.
                        </td>
                      </tr>
                    ) : (
                      recentLogs.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-bold text-slate-900">{a.employeeName}</td>
                          <td className="px-3 py-3 text-slate-600">
                            <span className="font-mono tabular-nums">{a.date}</span> · {SHIFT_SHORT_LABELS[a.shift]}
                          </td>
                          <td className="px-3 py-3 font-mono font-medium text-slate-800 tabular-nums">
                            {formatAttendanceClock(a.checkInAt)} → {a.checkOutAt ? formatAttendanceClock(a.checkOutAt) : 'Đang làm'}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono tabular-nums">
                            <span>{a.workedHours > 0 ? `${a.workedHours}h` : '—'}</span>
                            {a.lateMinutes > 0 && (
                              <span className="block text-[11px] text-rose-600">Trễ {a.lateMinutes}p</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <span className="inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                              {a.method === 'gps' ? `GPS${a.distanceMeters != null ? ` ${a.distanceMeters}m` : ''}` : 'QR 30s'}
                            </span>
                          </td>
                        </tr>
                      ))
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

        {/* TAB 4: QR QUẦY (Manager / Owner only) */}
        {activeTab === 'qr' && isManagerOrOwner && (
          <section className="mx-auto max-w-lg">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
              <p className="text-xs font-bold tracking-wide text-[#1D4ED8]">
                MÃ QR ĐỘNG TẠI QUẦY · TỰ ĐỔI MỖI 30 GIÂY
              </p>
              <p className="mt-2 font-mono text-3xl font-extrabold text-[#141413] tabular-nums">
                {vnNow.timeStr}
              </p>
              <p className="mt-0.5 text-sm capitalize text-slate-500">{vnNow.displayDate}</p>

              <div className="mx-auto mt-6 flex h-64 w-64 items-center justify-center rounded-2xl border-2 border-[#141413] bg-white p-4 shadow-inner sm:h-72 sm:w-72">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Mã QR chấm công 30 giây"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <RefreshCw className="h-8 w-8 animate-spin text-slate-400" />
                )}
              </div>

              <div className="mx-auto mt-5 max-w-xs">
                <div className="flex items-center justify-between text-sm font-semibold text-slate-600">
                  <span>Hiệu lực còn lại</span>
                  <span className="font-mono text-[#1D4ED8] tabular-nums">{qrSecondsLeft}s</span>
                </div>
                <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8] transition-all duration-1000"
                    style={{ width: `${Math.max(0, Math.min(100, (qrSecondsLeft / 30) * 100))}%` }}
                  />
                </div>
              </div>

              <div className="mt-5">
                <code className="inline-block rounded-xl bg-[#141413] px-5 py-2.5 font-mono text-lg font-extrabold tracking-widest text-[#D9FF00]">
                  {qrToken || '------'}
                </code>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleCopyText(qrToken, 'Đã sao chép mã QR 30 giây.')}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 hover:border-slate-900"
                >
                  <Copy className="h-4 w-4 shrink-0" />
                  Copy mã
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(attendanceShareUrl, 'Đã sao chép link /cham-cong.')
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 hover:border-slate-900"
                >
                  <Copy className="h-4 w-4 shrink-0" />
                  Copy link /cham-cong
                </button>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => void loadQrToken()}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-700 hover:border-slate-900"
                >
                  <RefreshCw className="h-4 w-4 shrink-0" />
                  Đổi mã mới
                </button>
                <button
                  type="button"
                  onClick={() => setQrFullscreen(true)}
                  className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#141413] px-3 text-sm font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white"
                >
                  <Maximize2 className="h-4 w-4 shrink-0" />
                  Toàn màn hình
                </button>
              </div>

              <p className="mt-4 text-xs leading-relaxed text-slate-500">
                Đặt màn hình này tại quầy thu ngân hoặc kho. Nhân viên mở <strong className="text-slate-800">/cham-cong</strong> trên điện thoại để quét mã hoặc nhập mã này.
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Mobile Bottom Tab Navigation (3 tabs for staff, 4 for manager/owner) */}
      <nav
        aria-label="Thanh chuyển mục chấm công"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md pb-[env(safe-area-inset-bottom,0px)] md:hidden"
      >
        <div
          className={`mx-auto grid h-[60px] max-w-lg items-center ${
            tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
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
                  active ? 'text-[#1D4ED8]' : 'text-slate-500'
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
          aria-label="Mã QR quầy toàn màn hình"
          className="fixed inset-0 z-[80] flex flex-col items-center justify-center bg-[#0f172a] px-6 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] pt-[calc(2rem+env(safe-area-inset-top,0px))] text-center text-white"
        >
          <p className="text-xs font-bold tracking-widest text-[#D9FF00]">
            {shopInfo.brandName} · MÃ QR CHẤM CÔNG 30 GIÂY
          </p>
          <p className="mt-2 font-mono text-4xl font-extrabold tabular-nums sm:text-5xl">
            {vnNow.timeStr}
          </p>
          <div className="mt-6 flex h-72 w-72 items-center justify-center rounded-3xl bg-white p-5 shadow-2xl sm:h-80 sm:w-80">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Mã QR chấm công toàn màn hình" className="h-full w-full object-contain" />
            ) : (
              <RefreshCw className="h-10 w-10 animate-spin text-slate-400" />
            )}
          </div>
          <code className="mt-6 rounded-2xl bg-white/10 px-6 py-3 font-mono text-2xl font-extrabold tracking-widest text-[#D9FF00]">
            {qrToken || '------'}
          </code>
          <p className="mt-3 font-mono text-base font-semibold text-slate-300 tabular-nums">
            Tự đổi sau {qrSecondsLeft}s
          </p>
          <button
            type="button"
            onClick={() => setQrFullscreen(false)}
            className="mt-8 inline-flex min-h-[52px] items-center justify-center gap-2 rounded-2xl bg-white px-6 text-sm font-bold text-[#0f172a]"
          >
            <Minimize2 className="h-4 w-4" />
            Thoát toàn màn hình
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
          notify(`Đã quét mã QR: ${code}`, 'success');
        }}
      />
    </div>
  );
}
