import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  LogIn,
  LogOut,
  MapPin,
  Monitor,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Store,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { syncHrEmployeesCloudBridge } from '../lib/hrFirestore';
import {
  SHIFT_LABELS,
  SHIFT_SHORT_LABELS,
  type HrWorkforceState,
  type ShiftSlot,
} from '../utils/hrWorkforce';

interface AttendancePortalProps {
  onExitToStore: () => void;
  onGoStaff: () => void;
  onGoAdmin: () => void;
}

function getVietnamNow() {
  const now = new Date();
  const vnMs = now.getTime() + 7 * 3_600_000;
  const vnDate = new Date(vnMs);
  return {
    dateStr: vnDate.toISOString().slice(0, 10),
    timeStr: vnDate.toISOString().slice(11, 19),
    displayDate: vnDate.toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    hour: vnDate.getUTCHours(),
  };
}

function formatClock(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

function suggestCurrentShift(hour: number): ShiftSlot {
  if (hour < 14) return 'morning';
  if (hour < 20) return 'afternoon';
  return 'evening';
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
  const [mode, setMode] = useState<'checkin' | 'kiosk'>('checkin');
  const [hr, setHr] = useState<HrWorkforceState | null>(null);
  const [loading, setLoading] = useState(false);

  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [shift, setShift] = useState<ShiftSlot>(() => suggestCurrentShift(getVietnamNow().hour));
  const [method, setMethod] = useState<'qr' | 'gps'>('qr');
  const [qrInput, setQrInput] = useState('');
  const [latStr, setLatStr] = useState('');
  const [lngStr, setLngStr] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);

  // Dynamic QR state for Manager/Owner Kiosk display
  const [qrToken, setQrToken] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSecondsLeft, setQrSecondsLeft] = useState(30);
  const [qrExpiresAtMs, setQrExpiresAtMs] = useState(0);

  // Live clock tick (1s)
  useEffect(() => {
    const id = window.setInterval(() => setVnNow(getVietnamNow()), 1000);
    return () => window.clearInterval(id);
  }, []);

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
        width: 300,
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

  // Rotate QR automatically every 30s when in kiosk mode (or manager active)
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
      return list.find((e) => e.id === selectedEmpId) || list.find((e) => e.email.toLowerCase() === myEmail) || list[0] || null;
    }
    return list.find((e) => e.email.toLowerCase() === myEmail) || null;
  }, [hr?.employees, isManagerOrOwner, myEmail, selectedEmpId]);

  const todayAttendanceAll = useMemo(() => {
    return (hr?.attendance || []).filter((a) => a.date === vnNow.dateStr);
  }, [hr?.attendance, vnNow.dateStr]);

  const myOpenSession = useMemo(() => {
    if (!activeEmployee) return null;
    return (
      todayAttendanceAll.find((a) => a.employeeId === activeEmployee.id && !a.checkOutAt) || null
    );
  }, [activeEmployee, todayAttendanceAll]);

  const myTodayShifts = useMemo(() => {
    if (!activeEmployee) return [];
    return (hr?.shifts || []).filter(
      (s) => s.date === vnNow.dateStr && s.employeeId === activeEmployee.id && s.status !== 'on_leave',
    );
  }, [activeEmployee, hr?.shifts, vnNow.dateStr]);

  const recentLogs = useMemo(() => {
    if (isManagerOrOwner) return (hr?.attendance || []).slice(0, 30);
    return (hr?.attendance || []).filter((a) => a.employeeEmail.toLowerCase() === myEmail).slice(0, 20);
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

  const handleCheck = async (action: 'checkin' | 'checkout') => {
    if (!activeEmployee) {
      notify('Không tìm thấy hồ sơ nhân viên trùng với tài khoản này. Liên hệ quản lý.', 'error');
      return;
    }
    if (method === 'qr' && !qrInput.trim()) {
      notify('Vui lòng nhập hoặc dán mã QR 30 giây hiển thị tại quầy.', 'error');
      return;
    }
    if (method === 'gps' && (!latStr.trim() || !lngStr.trim())) {
      notify('Vui lòng nhấn "Lấy vị trí GPS" trước khi chấm công.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/hr/attendance/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          employeeId: activeEmployee.id,
          employeeEmail: activeEmployee.email,
          shift: action === 'checkout' && myOpenSession ? myOpenSession.shift : shift,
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
          : `Check-out thành công: ${d.record?.workedHours ?? 0}h${d.record?.overtimeHours > 0 ? ` (+${d.record.overtimeHours}h OT)` : ''}.`,
        'success',
      );
      setQrInput('');
      setNote('');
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

  if (!authReady || (user && !adminRoleChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4">
        <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-700 shadow-sm">
          <RefreshCw className="h-4 w-4 animate-spin text-[#1D4ED8]" />
          Đang kiểm tra tài khoản chấm công...
        </div>
      </div>
    );
  }

  // Not signed in — ultra clean single-action login screen
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#141413] px-4 py-10 text-white">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white p-7 text-slate-900 shadow-2xl">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3 py-1 text-[11px] font-bold tracking-wide text-[#D9FF00]">
              <Clock className="h-3.5 w-3.5" />
              CHẤM CÔNG
            </span>
            <span className="text-xs font-semibold text-slate-500">{shopInfo.brandName}</span>
          </div>

          <div className="mt-6 rounded-2xl bg-[#F4F5F7] p-4 text-center">
            <p className="font-mono text-4xl font-extrabold tracking-tight text-[#141413] tabular-nums">
              {vnNow.timeStr}
            </p>
            <p className="mt-1 text-xs font-medium capitalize text-slate-500">{vnNow.displayDate}</p>
          </div>

          <h1 className="mt-6 font-display text-xl font-extrabold text-[#141413]">
            Chấm công nhân viên &amp; quản lý
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Chỉ cần đăng nhập bằng tài khoản Google đã được cấp quyền để Check-in / Check-out ca làm việc bằng QR 30 giây hoặc GPS.
          </p>

          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#1E40AF]"
          >
            <LogIn className="h-4 w-4" />
            Đăng nhập Google để chấm công
          </button>

          <button
            type="button"
            onClick={onExitToStore}
            className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:border-slate-900 hover:text-slate-900"
          >
            <Store className="h-3.5 w-3.5" />
            Về trang cửa hàng
          </button>
        </div>
      </div>
    );
  }

  // Signed in, but not authorized or locked
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F5F7] px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-lg font-extrabold text-slate-900">
            Tài khoản chưa được cấp quyền chấm công
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Email <strong>{user.email}</strong> chưa có trong danh sách nhân viên đang hoạt động hoặc đã bị tạm khóa đăng nhập. Vui lòng liên hệ quản lý.
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={() => void logout()}
              className="h-10 w-full rounded-xl bg-[#141413] text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white"
            >
              Đăng xuất &amp; đổi tài khoản khác
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="h-10 w-full rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:border-slate-900"
            >
              Về trang cửa hàng
            </button>
          </div>
        </div>
      </div>
    );
  }

  const attendanceShareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/cham-cong` : '/cham-cong';

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#141413] text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D9FF00] text-[#141413]">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-sm font-extrabold leading-tight">
                {shopInfo.brandName} · Chấm Công
              </p>
              <p className="text-[11px] text-slate-300">
                {user.displayName || user.email} ·{' '}
                {isOwner ? 'Chủ sở hữu' : isManagerOrOwner ? 'Quản lý' : 'Nhân viên'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isManagerOrOwner && (
              <div className="inline-flex rounded-lg border border-white/15 bg-white/5 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('checkin')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                    mode === 'checkin' ? 'bg-[#D9FF00] text-[#141413]' : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Chấm công
                </button>
                <button
                  type="button"
                  onClick={() => setMode('kiosk')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-semibold transition-colors ${
                    mode === 'kiosk' ? 'bg-[#D9FF00] text-[#141413]' : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  QR quầy 30s
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCopyText(attendanceShareUrl, 'Đã sao chép link trang chấm công /cham-cong.')}
              className="hidden h-8 items-center gap-1 rounded-lg border border-white/20 px-2.5 text-[11px] font-semibold text-white hover:bg-white/10 sm:inline-flex"
            >
              <Copy className="h-3 w-3" />
              Copy link
            </button>
            <button
              type="button"
              onClick={isManagerOrOwner ? onGoAdmin : onGoStaff}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/20 px-2.5 text-[11px] font-semibold text-white hover:bg-white/10"
            >
              <ExternalLink className="h-3 w-3" />
              {isManagerOrOwner ? 'Quản trị' : 'Cổng NV'}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              title="Đăng xuất"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 text-white hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 pb-24 lg:pb-6">
        {/* Kiosk QR Display Mode (Manager / Owner) */}
        {mode === 'kiosk' && isManagerOrOwner ? (
          <div className="mx-auto max-w-xl rounded-3xl border-2 border-[#141413] bg-white p-8 text-center shadow-lg">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#141413] px-3 py-1 text-xs font-bold text-[#D9FF00]">
              <QrCode className="h-3.5 w-3.5" />
              MÃ QR ĐỘNG TẠI QUẦY · TỰ ĐỔI MỖI 30 GIÂY
            </span>
            <p className="mt-4 font-mono text-3xl font-extrabold text-[#141413] tabular-nums">
              {vnNow.timeStr}
            </p>
            <p className="mt-0.5 text-xs capitalize text-slate-500">{vnNow.displayDate}</p>

            <div className="mx-auto mt-6 flex h-72 w-72 items-center justify-center rounded-2xl border border-slate-200 bg-white p-4 shadow-inner">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="Mã QR chấm công 30 giây" className="h-full w-full object-contain" />
              ) : (
                <RefreshCw className="h-8 w-8 animate-spin text-slate-400" />
              )}
            </div>

            <div className="mx-auto mt-5 max-w-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span>Thời gian hiệu lực</span>
                <span className="font-mono text-[#1D4ED8] tabular-nums">{qrSecondsLeft}s</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-[#1D4ED8] transition-all duration-1000"
                  style={{ width: `${Math.max(0, Math.min(100, (qrSecondsLeft / 30) * 100))}%` }}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <code className="rounded-xl bg-[#141413] px-4 py-2 font-mono text-lg font-extrabold tracking-widest text-[#D9FF00]">
                {qrToken || '------'}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyText(qrToken, 'Đã sao chép mã QR 30 giây.')}
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:border-slate-900"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy mã
              </button>
              <button
                type="button"
                onClick={() => void loadQrToken()}
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:border-slate-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Đổi mã mới
              </button>
            </div>

            <p className="mt-4 text-xs text-slate-500">
              Nhân viên mở <strong className="text-slate-800">/cham-cong</strong> trên điện thoại, đăng nhập Google rồi nhập mã này hoặc chấm công GPS để Check-in / Check-out.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Personal Check-in / Check-out Card */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-[#141413] px-4 py-3 text-white">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-slate-300">Giờ hệ thống</p>
                  <p className="font-mono text-2xl font-extrabold text-[#D9FF00] tabular-nums">
                    {vnNow.timeStr}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] capitalize text-slate-300">{vnNow.displayDate}</p>
                  {myOpenSession ? (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Đang trong ca ({formatClock(myOpenSession.checkInAt)})
                    </span>
                  ) : (
                    <span className="mt-1 inline-flex rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                      Chưa vào ca
                    </span>
                  )}
                </div>
              </div>

              {isManagerOrOwner && (hr?.employees?.length || 0) > 0 && (
                <label className="block text-xs font-semibold text-slate-700">
                  Nhân viên chấm công (Quản lý có thể chọn hộ)
                  <select
                    value={activeEmployee?.id || ''}
                    onChange={(e) => setSelectedEmpId(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900"
                  >
                    {(hr?.employees || []).map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({emp.email})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {!activeEmployee && !loading && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  Chưa tìm thấy hồ sơ nhân viên trùng với <strong>{user.email}</strong>. Hãy thêm hồ sơ trong mục <strong>Nhân sự &amp; Phân quyền</strong> để bắt đầu chấm công.
                </div>
              )}

              {myTodayShifts.length > 0 && (
                <div className="rounded-xl border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-[#1D4ED8]">
                  <strong>Ca trực hôm nay:</strong>{' '}
                  {myTodayShifts.map((s) => SHIFT_SHORT_LABELS[s.shift]).join(' · ')}
                </div>
              )}

              <label className="block text-xs font-semibold text-slate-700">
                Chọn ca làm việc
                <select
                  value={shift}
                  onChange={(e) => setShift(e.target.value as ShiftSlot)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900"
                >
                  <option value="morning">{SHIFT_LABELS.morning}</option>
                  <option value="afternoon">{SHIFT_LABELS.afternoon}</option>
                  <option value="evening">{SHIFT_LABELS.evening}</option>
                </select>
              </label>

              {/* Method toggle */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setMethod('qr')}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg transition-colors ${
                    method === 'qr' ? 'bg-white text-[#141413] shadow-sm' : 'text-slate-500'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Mã QR 30 giây
                </button>
                <button
                  type="button"
                  onClick={() => setMethod('gps')}
                  className={`flex h-9 items-center justify-center gap-1.5 rounded-lg transition-colors ${
                    method === 'gps' ? 'bg-white text-[#141413] shadow-sm' : 'text-slate-500'
                  }`}
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Định vị GPS
                </button>
              </div>

              {method === 'qr' ? (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Nhập mã QR đang hiển thị tại quầy
                    <input
                      value={qrInput}
                      onChange={(e) => setQrInput(e.target.value.toUpperCase())}
                      placeholder="VD: SOI-ATT-123456-ABCD1234"
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 font-mono text-xs uppercase tracking-wider text-slate-900"
                    />
                  </label>
                  {isManagerOrOwner && qrToken && (
                    <button
                      type="button"
                      onClick={() => setQrInput(qrToken)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                    >
                      Điền nhanh mã quầy hiện tại ({qrSecondsLeft}s)
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700">
                      Bán kính shop: {hr?.config?.geofenceRadiusMeters ?? 150}m
                    </span>
                    <button
                      type="button"
                      disabled={locating}
                      onClick={handleGetGps}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-bold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      <MapPin className="h-3 w-3" />
                      {locating ? 'Đang định vị...' : 'Lấy vị trí GPS'}
                    </button>
                  </div>
                  <p className="font-mono text-[11px] text-slate-500">
                    {latStr && lngStr ? `Tọa độ: ${latStr}, ${lngStr}` : 'Chưa lấy tọa độ thiết bị.'}
                  </p>
                </div>
              )}

              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú (không bắt buộc)..."
                className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
              />

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting || !activeEmployee}
                  onClick={() => void handleCheck('checkin')}
                  className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  <LogIn className="h-4 w-4" />
                  CHECK-IN
                </button>
                <button
                  type="button"
                  disabled={submitting || !activeEmployee}
                  onClick={() => void handleCheck('checkout')}
                  className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-[#141413] text-sm font-extrabold text-[#D9FF00] shadow-sm hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" />
                  CHECK-OUT
                </button>
              </div>
            </section>

            {/* Right: Today's Live Board & Attendance History */}
            <section className="space-y-4 lg:col-span-7">
              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold text-slate-500">Lượt hôm nay</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-[#141413] tabular-nums">
                    {isManagerOrOwner
                      ? todayAttendanceAll.length
                      : todayAttendanceAll.filter((a) => a.employeeEmail.toLowerCase() === myEmail).length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold text-slate-500">Đang làm việc</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-emerald-600 tabular-nums">
                    {isManagerOrOwner
                      ? todayAttendanceAll.filter((a) => !a.checkOutAt).length
                      : todayAttendanceAll.filter((a) => a.employeeEmail.toLowerCase() === myEmail && !a.checkOutAt).length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold text-slate-500">
                    {isManagerOrOwner ? 'Nhân sự hoạt động' : 'Ca được xếp'}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-extrabold text-[#1D4ED8] tabular-nums">
                    {isManagerOrOwner
                      ? (hr?.employees || []).filter((e) => e.active !== false).length
                      : myTodayShifts.length}
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                  <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-slate-900">
                    <Users className="h-4 w-4 text-[#1D4ED8]" />
                    {isManagerOrOwner ? 'Lịch sử chấm công toàn bộ nhân sự' : 'Lịch sử chấm công của bạn'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => void loadState()}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:border-slate-900"
                  >
                    <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                    Làm mới
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[580px] text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5">Nhân viên</th>
                        <th className="px-3 py-2.5">Ngày / Ca</th>
                        <th className="px-3 py-2.5">Vào / Ra</th>
                        <th className="whitespace-nowrap px-3 py-2.5 text-right">Giờ / Trễ</th>
                        <th className="whitespace-nowrap px-3 py-2.5">Hình thức</th>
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
                            <td className="px-3 py-2.5 font-bold text-slate-900">{a.employeeName}</td>
                            <td className="px-3 py-2.5 text-slate-600">
                              <span className="font-mono">{a.date}</span> · {SHIFT_SHORT_LABELS[a.shift]}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-800">
                              {formatClock(a.checkInAt)} → {a.checkOutAt ? formatClock(a.checkOutAt) : 'Đang làm'}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono tabular-nums">
                              <span>{a.workedHours > 0 ? `${a.workedHours}h` : '—'}</span>
                              {a.overtimeHours > 0 && (
                                <span className="ml-1 text-emerald-700">(+{a.overtimeHours} OT)</span>
                              )}
                              {a.lateMinutes > 0 && (
                                <span className="block whitespace-nowrap text-[10px] text-rose-600">Trễ {a.lateMinutes}p</span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <span className="inline-flex whitespace-nowrap rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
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
            </section>
          </div>
        )}
      </main>

      {/* Mobile One-Handed Check-In / Check-Out Thumb Bar */}
      {mode === 'checkin' && (
        <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-md pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] lg:hidden">
          <div className="mx-auto grid max-w-md grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={submitting || !activeEmployee}
              onClick={() => void handleCheck('checkin')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              CHECK-IN NHANH
            </button>
            <button
              type="button"
              disabled={submitting || !activeEmployee}
              onClick={() => void handleCheck('checkout')}
              className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-[#141413] text-xs font-extrabold text-[#D9FF00] shadow-sm hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              CHECK-OUT
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
