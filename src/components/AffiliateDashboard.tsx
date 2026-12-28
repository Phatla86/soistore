import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  Bell,
  Check,
  Clock,
  Copy,
  CreditCard,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  MousePointerClick,
  QrCode,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { formatVND } from '../utils/commerce';
import {
  buildAffiliateSettlementCsv,
  computeAffiliateMonthlyTier,
  KOL_MILESTONE_BONUSES,
  normalizeAffiliateCode,
  type AffiliatePayoutRequest,
  type AffiliateStat,
  type KolLeaderboardItem,
} from '../utils/features';
import { PaymentQR } from './PaymentQR';
import { PWAInstallButton } from './PWAControls';
import { ToastStack } from './ToastStack';
import { canAccessAdminSection } from '../utils/commerce';
import { syncAffiliatesCloudBridge } from '../lib/affiliateFirestore';
import type { KolMediaKitAsset } from '../utils/upgradeFeatures';

interface AffiliateDashboardProps {
  onNavigateStore: () => void;
}

interface AffiliateLookupResponse {
  affiliate: AffiliateStat;
  summary: {
    earned: number;
    paid: number;
    pending: number;
    holding?: number;
    unlocked?: number;
    available: number;
  };
  payouts: AffiliatePayoutRequest[];
  token?: string;
}

const TOKEN_STORAGE_KEY = 'soi_affiliate_token_v1';

export function AffiliateDashboard({ onNavigateStore }: AffiliateDashboardProps) {
  const {
    notify,
    user,
    isAdmin,
    adminRoleTitle,
    adminAllowedSections,
    isBootstrapAdmin,
    getAdminAuthHeaders,
  } = useApp();

  const syncCloudIfKolAdmin = useCallback(async () => {
    if (
      !user?.emailVerified ||
      !isAdmin ||
      !canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'kol', adminAllowedSections)
    ) {
      return;
    }
    try {
      const headers = await getAdminAuthHeaders();
      await syncAffiliatesCloudBridge({ headers, canAccessKol: true });
    } catch {
      // non-fatal best-effort cloud backup
    }
  }, [user, isAdmin, adminRoleTitle, isBootstrapAdmin, adminAllowedSections, getAdminAuthHeaders]);

  const [token, setToken] = useState<string>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [data, setData] = useState<AffiliateLookupResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(token));
  const [authTab, setAuthTab] = useState<'login' | 'register'>(() => {
    try {
      const action = new URLSearchParams(window.location.search).get('tab');
      return action === 'register' || action === 'signup' ? 'register' : 'login';
    } catch {
      return 'login';
    }
  });

  // Login form
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);

  // Register CTV / KOL account form
  const [regCode, setRegCode] = useState('');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regBank, setRegBank] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [registering, setRegistering] = useState(false);

  // Dashboard UI state
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showProfileSettings, setShowProfileSettings] = useState(false);

  // Profile / security update form
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editBank, setEditBank] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Payout form
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutBank, setPayoutBank] = useState('');
  const [payoutNote, setPayoutNote] = useState('');
  const [submittingPayout, setSubmittingPayout] = useState(false);
  const [leaderboard, setLeaderboard] = useState<KolLeaderboardItem[]>([]);
  const [mediaKit, setMediaKit] = useState<KolMediaKitAsset[]>([]);

  const persistSession = useCallback((nextToken: string, payload: AffiliateLookupResponse) => {
    setToken(nextToken);
    setData(payload);
    setEditName(payload.affiliate.displayName || '');
    setEditPhone(payload.affiliate.contactPhone || '');
    setEditEmail(payload.affiliate.email || '');
    setEditBank(payload.affiliate.bankInfo || '');
    if (payload.affiliate.bankInfo) {
      setPayoutBank((prev) => prev || payload.affiliate.bankInfo || '');
    }
    if (payload.summary.available >= 50000) {
      setPayoutAmount((prev) => prev || String(payload.summary.available));
    }
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const clearSession = useCallback(() => {
    setToken('');
    setData(null);
    setShowProfileSettings(false);
    setShowQr(false);
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const refreshSession = useCallback(
    async (activeToken: string) => {
      if (!activeToken) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const resp = await fetch('/api/features/affiliates/session', {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        const json = (await resp.json().catch(() => ({}))) as Partial<AffiliateLookupResponse> & {
          error?: string;
        };
        if (!resp.ok || !json.affiliate || !json.summary) {
          clearSession();
          if (resp.status === 401) {
            notify('Phiên CTV / KOL đã hết hạn. Vui lòng đăng nhập lại bằng mã KOL / Email & mật khẩu.', 'info');
          }
          return;
        }
        persistSession(activeToken, {
          affiliate: json.affiliate,
          summary: json.summary,
          payouts: Array.isArray(json.payouts) ? json.payouts : [],
        });
      } catch {
        notify('Không thể kết nối máy chủ để tải dữ liệu CTV / KOL.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [clearSession, notify, persistSession],
  );

  useEffect(() => {
    if (token) {
      void refreshSession(token);
    } else {
      setLoading(false);
    }
  }, [token, refreshSession]);

  const referralUrl =
    typeof window !== 'undefined' && data?.affiliate
      ? `${window.location.origin}/?aff=${encodeURIComponent(data.affiliate.code)}`
      : '';

  const handleCopy = async (text: string, which: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'link') {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 1800);
      } else {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      }
      notify(which === 'link' ? 'Đã sao chép đường dẫn giới thiệu KOL.' : 'Đã sao chép mã giới thiệu.', 'success');
    } catch {
      notify('Không thể sao chép tự động, vui lòng bôi đen để copy.', 'info');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginIdentifier.trim() || !loginPassword) {
      notify('Vui lòng nhập mã CTV / KOL (hoặc email) và mật khẩu.', 'error');
      return;
    }
    setLoggingIn(true);
    try {
      const resp = await fetch('/api/features/affiliates/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier.trim(),
          password: loginPassword,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as Partial<AffiliateLookupResponse> & {
        error?: string;
      };
      if (!resp.ok || !json.affiliate || !json.summary || !json.token) {
        throw new Error(json.error || 'Đăng nhập CTV / KOL thất bại.');
      }
      persistSession(json.token, {
        affiliate: json.affiliate,
        summary: json.summary,
        payouts: Array.isArray(json.payouts) ? json.payouts : [],
      });
      setLoginPassword('');
      notify(`Chào mừng ${json.affiliate.displayName || json.affiliate.code}!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi đăng nhập CTV / KOL.', 'error');
    } finally {
      setLoggingIn(false);
    }
  };

  const [authError, setAuthError] = useState('');

  const handleDemoAccess = async () => {
    setAuthError('');
    setLoggingIn(true);
    try {
      const resp = await fetch('/api/features/affiliates/demo', { method: 'POST' });
      const json = (await resp.json().catch(() => ({}))) as Partial<AffiliateLookupResponse> & {
        error?: string;
      };
      if (!resp.ok || !json.affiliate || !json.summary || !json.token) {
        throw new Error(json.error || 'Không thể mở tài khoản mẫu lúc này.');
      }
      persistSession(json.token, {
        affiliate: json.affiliate,
        summary: json.summary,
        payouts: Array.isArray(json.payouts) ? json.payouts : [],
      });
      notify(`Đang xem tài khoản mẫu ${json.affiliate.code}.`, 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi mở tài khoản mẫu.';
      setAuthError(msg);
      notify(msg, 'error');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeAffiliateCode(regCode);
    if (cleanCode.length < 3) {
      notify('Mã KOL / CTV cần ít nhất 3 ký tự (chữ in hoa, số hoặc gạch ngang).', 'error');
      return;
    }
    if (regName.trim().length < 2) {
      notify('Vui lòng nhập tên hiển thị KOL / Cộng tác viên.', 'error');
      return;
    }
    if (regPassword.length < 6) {
      notify('Mật khẩu tài khoản CTV / KOL cần tối thiểu 6 ký tự.', 'error');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      notify('Mật khẩu xác nhận chưa khớp.', 'error');
      return;
    }
    setRegistering(true);
    try {
      const resp = await fetch('/api/features/affiliates/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          displayName: regName.trim(),
          contactPhone: regPhone.trim(),
          email: regEmail.trim(),
          bankInfo: regBank.trim(),
          password: regPassword,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as Partial<AffiliateLookupResponse> & {
        error?: string;
      };
      if (!resp.ok || !json.affiliate || !json.summary || !json.token) {
        throw new Error(json.error || 'Không thể tạo tài khoản cộng tác viên.');
      }
      persistSession(json.token, {
        affiliate: json.affiliate,
        summary: json.summary,
        payouts: Array.isArray(json.payouts) ? json.payouts : [],
      });
      setRegPassword('');
      setRegPasswordConfirm('');
      notify(`Đã tạo & kích hoạt tài khoản CTV / KOL ${cleanCode}!`, 'success');
      void syncCloudIfKolAdmin();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi tạo tài khoản CTV / KOL.', 'error');
    } finally {
      setRegistering(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (editPassword && editPassword.length < 6) {
      notify('Mật khẩu mới cần tối thiểu 6 ký tự.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      const resp = await fetch('/api/features/affiliates/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          displayName: editName.trim(),
          contactPhone: editPhone.trim(),
          email: editEmail.trim(),
          bankInfo: editBank.trim(),
          ...(editPassword ? { newPassword: editPassword } : {}),
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as Partial<AffiliateLookupResponse> & {
        error?: string;
      };
      if (!resp.ok || !json.affiliate || !json.summary) {
        throw new Error(json.error || 'Không thể cập nhật thông tin tài khoản.');
      }
      persistSession(token, {
        affiliate: json.affiliate,
        summary: json.summary,
        payouts: Array.isArray(json.payouts) ? json.payouts : [],
      });
      setEditPassword('');
      setShowProfileSettings(false);
      notify('Đã cập nhật hồ sơ CTV / KOL.', 'success');
      void syncCloudIfKolAdmin();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi cập nhật hồ sơ.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRequestPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.affiliate) return;
    const amount = Math.round(Number(payoutAmount) || 0);
    if (amount < 50000) {
      notify('Số tiền rút tối thiểu là 50.000₫.', 'error');
      return;
    }
    if (!payoutBank.trim() && !data.affiliate.bankInfo) {
      notify('Vui lòng nhập thông tin ngân hàng nhận hoa hồng.', 'error');
      return;
    }
    setSubmittingPayout(true);
    try {
      const resp = await fetch('/api/features/affiliates/payout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          code: data.affiliate.code,
          amount,
          bankInfo: payoutBank.trim() || data.affiliate.bankInfo || '',
          note: payoutNote.trim(),
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { error?: string };
      if (!resp.ok) {
        throw new Error(json.error || 'Không thể gửi yêu cầu rút hoa hồng.');
      }
      setPayoutNote('');
      setPayoutAmount('');
      notify('Đã gửi yêu cầu đối soát & rút hoa hồng thành công!', 'success');
      void syncCloudIfKolAdmin();
      await refreshSession(token);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi gửi yêu cầu rút hoa hồng.', 'error');
    } finally {
      setSubmittingPayout(false);
    }
  };

  useEffect(() => {
    if (!data) return;
    let active = true;
    fetch('/api/features/affiliates/leaderboard')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { leaderboard?: KolLeaderboardItem[] } | null) => {
        if (active && json && Array.isArray(json.leaderboard)) {
          setLeaderboard(json.leaderboard);
        }
      })
      .catch(() => {});
    fetch('/api/features/kol-media-kit')
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { items?: KolMediaKitAsset[] } | null) => {
        if (active && json && Array.isArray(json.items)) {
          setMediaKit(json.items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [data?.affiliate.code, data?.affiliate.updatedAt]);

  const handleExportSettlementCsv = () => {
    if (!data?.affiliate) return;
    const csv = buildAffiliateSettlementCsv(data.affiliate);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sao-ke-kol-${data.affiliate.code}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('Đã xuất file sao kê đối soát CSV.', 'success');
  };

  const conversionRate =
    data?.affiliate && data.affiliate.clicks > 0
      ? Math.round((data.affiliate.orders / data.affiliate.clicks) * 1000) / 10
      : 0;
  const activeTier = data?.affiliate
    ? computeAffiliateMonthlyTier(
        data.affiliate.revenueTotal || 0,
        data.affiliate.baseCommissionRatePct ?? data.affiliate.commissionRatePct ?? 10,
      )
    : null;
  const holdingAmount = data?.summary.holding ?? data?.affiliate.holdingCommissionTotal ?? 0;
  const unlockedAmount = data?.summary.unlocked ?? data?.affiliate.unlockedCommissionTotal ?? data?.summary.earned ?? 0;

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#141413]">
      <ToastStack />

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-[#E3DDD2] bg-[#FAF8F4]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onNavigateStore}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-white px-3 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Về cửa hàng</span>
            </button>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-extrabold tracking-tight text-[#141413] sm:text-base">
                <span className="sm:hidden">SỢI · KOL</span>
                <span className="hidden sm:inline">SỢI STORE · Cổng CTV / KOL</span>
              </p>
              <p className="hidden text-[11px] text-[#52525B] sm:block">
                Không gian quản lý riêng cho Cộng tác viên &amp; Creator
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PWAInstallButton portal="kol" variant="violet" compact />
            {data ? (
              <>
                <span className="hidden rounded-lg border border-[#1D4ED8]/25 bg-[#EFF6FF] px-2.5 py-1.5 font-mono text-xs font-bold text-[#1D4ED8] sm:inline-block">
                  {data.affiliate.code}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshSession(token)}
                  aria-label="Làm mới số liệu"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413]"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setShowProfileSettings((s) => !s)}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                    showProfileSettings
                      ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413]'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Hồ sơ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearSession();
                    setAuthTab('register');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#1D4ED8]/35 bg-[#EFF6FF] px-3 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">Tạo tài khoản CTV / KOL</span>
                  <span className="md:hidden">Tạo mã</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearSession();
                    setAuthTab('login');
                    notify('Đã đăng xuất khỏi cổng CTV / KOL.', 'info');
                  }}
                  aria-label="Đăng xuất tài khoản CTV / KOL"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-white px-3 text-xs font-semibold text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </>
            ) : (
              <div className="inline-flex rounded-xl border border-[#E3DDD2] bg-white p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`rounded-lg px-3 py-1.5 transition-colors ${
                    authTab === 'login' ? 'bg-[#141413] text-white' : 'text-[#52525B] hover:text-[#141413]'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`rounded-lg px-3 py-1.5 transition-colors ${
                    authTab === 'register' ? 'bg-[#1D4ED8] text-white' : 'text-[#52525B] hover:text-[#141413]'
                  }`}
                >
                  Tạo tài khoản
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6 sm:py-10">
        {loading && !data ? (
          <div className="flex items-center justify-center rounded-2xl border border-[#E3DDD2] bg-white py-20 text-xs text-[#52525B]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1D4ED8]" />
            Đang khôi phục phiên làm việc CTV / KOL...
          </div>
        ) : !data ? (
          <div className="mx-auto max-w-2xl">
            <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E0] pb-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Cổng Affiliate Độc Lập · Chiết khấu 10%
                  </span>
                  <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-[#141413] sm:text-3xl">
                    {authTab === 'login' ? 'Đăng nhập CTV / KOL' : 'Tạo tài khoản CTV / KOL'}
                  </h1>
                  <p className="mt-1 text-xs leading-relaxed text-[#52525B]">
                    {authTab === 'login'
                      ? 'Đăng nhập bằng mã giới thiệu hoặc email riêng để xem lượt click, đơn thành công và rút hoa hồng.'
                      : 'Khởi tạo tài khoản đối tác riêng với mật khẩu bảo mật, link gắn bio và QR theo dõi đơn hàng theo thời gian thực.'}
                  </p>
                </div>
              </div>

              {/* Dual Tab Switcher */}
              <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-lg transition-all ${
                    authTab === 'login'
                      ? 'bg-white text-[#141413] shadow-xs ring-1 ring-[#E3DDD2]'
                      : 'text-[#52525B] hover:text-[#141413]'
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Đăng nhập CTV / KOL
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-lg transition-all ${
                    authTab === 'register'
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'text-[#52525B] hover:text-[#141413]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Tạo tài khoản CTV / KOL
                </button>
              </div>

              {authTab === 'login' ? (
                <form onSubmit={(e) => void handleLogin(e)} className="mt-5 space-y-4">
                  <div>
                    <label htmlFor="kol-login-id" className="block text-xs font-semibold text-[#141413]">
                      Mã CTV / KOL hoặc Email *
                    </label>
                    <input
                      id="kol-login-id"
                      value={loginIdentifier}
                      onChange={(e) => setLoginIdentifier(e.target.value)}
                      placeholder="VD: KOL-MINHANH hoặc kol@example.com"
                      required
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="kol-login-pw" className="block text-xs font-semibold text-[#141413]">
                      Mật khẩu *
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="kol-login-pw"
                        type={showLoginPw ? 'text' : 'password'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Nhập mật khẩu tài khoản CTV / KOL"
                        required
                        className="h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 pr-11 text-sm text-[#141413] focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPw((v) => !v)}
                        aria-label={showLoginPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#52525B] hover:text-[#141413]"
                      >
                        {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {authError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
                    >
                      {authError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loggingIn}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#141413] text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                  >
                    {loggingIn ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
                    {loggingIn ? 'Đang xác thực...' : 'Đăng nhập vào Dashboard KOL'}
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4E4E0] pt-4 text-xs">
                    <button
                      type="button"
                      onClick={() => { setAuthError(''); setAuthTab('register'); }}
                      className="font-semibold text-[#1D4ED8] hover:underline"
                    >
                      Chưa có tài khoản? Tạo tài khoản CTV / KOL →
                    </button>
                    <button
                      type="button"
                      disabled={loggingIn}
                      onClick={() => void handleDemoAccess()}
                      className="font-medium text-[#52525B] hover:text-[#141413] hover:underline disabled:opacity-50"
                    >
                      Xem thử mẫu (KOL-LINHCHI)
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={(e) => void handleRegister(e)} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="kol-reg-code" className="block text-xs font-semibold text-[#141413]">
                      Mã CTV / KOL riêng *
                    </label>
                    <input
                      id="kol-reg-code"
                      value={regCode}
                      onChange={(e) => setRegCode(normalizeAffiliateCode(e.target.value))}
                      placeholder="VD: KOL-MINHANH"
                      required
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 font-mono text-xs font-bold uppercase focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-[#71717A]">
                      Link bio: <span className="font-mono text-[#1D4ED8]">/?aff={regCode || 'MA_KOL'}</span>
                    </p>
                  </div>
                  <div>
                    <label htmlFor="kol-reg-name" className="block text-xs font-semibold text-[#141413]">
                      Tên hiển thị / Tên kênh *
                    </label>
                    <input
                      id="kol-reg-name"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="VD: Minh Anh Daily"
                      required
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="kol-reg-email" className="block text-xs font-semibold text-[#141413]">
                      Email đăng nhập &amp; báo cáo
                    </label>
                    <input
                      id="kol-reg-email"
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="kol@example.com"
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="kol-reg-phone" className="block text-xs font-semibold text-[#141413]">
                      Số điện thoại / Zalo
                    </label>
                    <input
                      id="kol-reg-phone"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="09xx xxx xxx"
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="kol-reg-bank" className="block text-xs font-semibold text-[#141413]">
                      Tài khoản ngân hàng nhận hoa hồng
                    </label>
                    <input
                      id="kol-reg-bank"
                      value={regBank}
                      onChange={(e) => setRegBank(e.target.value)}
                      placeholder="VD: Techcombank · 1903xxxxxxx · NGUYEN MINH ANH"
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="kol-reg-pw" className="block text-xs font-semibold text-[#141413]">
                      Mật khẩu (tối thiểu 6 ký tự) *
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="kol-reg-pw"
                        type={showRegPw ? 'text' : 'password'}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="••••••"
                        minLength={6}
                        required
                        className="h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 pr-10 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPw((v) => !v)}
                        aria-label={showRegPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#52525B] hover:text-[#141413]"
                      >
                        {showRegPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="kol-reg-pw2" className="block text-xs font-semibold text-[#141413]">
                      Nhập lại mật khẩu *
                    </label>
                    <input
                      id="kol-reg-pw2"
                      type={showRegPw ? 'text' : 'password'}
                      value={regPasswordConfirm}
                      onChange={(e) => setRegPasswordConfirm(e.target.value)}
                      placeholder="••••••"
                      minLength={6}
                      required
                      className="mt-1.5 h-11 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 text-xs focus:border-[#1D4ED8] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-2 sm:col-span-2">
                    <button
                      type="submit"
                      disabled={registering}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1D4ED8] px-6 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      {registering ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                      {registering ? 'Đang khởi tạo tài khoản...' : 'Tạo tài khoản CTV / KOL'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        ) : (
          <>
            {showProfileSettings && (
              <section className="rounded-2xl border border-[#1D4ED8]/30 bg-white p-5 shadow-xs sm:p-6">
                <div className="flex items-center justify-between gap-2 border-b border-[#E4E4E0] pb-3">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    <h2 className="font-display text-base font-bold text-[#141413]">
                      Cập nhật hồ sơ &amp; mật khẩu CTV / KOL ({data.affiliate.code})
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowProfileSettings(false)}
                    className="text-xs font-semibold text-[#52525B] hover:text-[#141413]"
                  >
                    Đóng
                  </button>
                </div>
                <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
                  <div>
                    <label className="block font-semibold text-[#141413]">Tên hiển thị</label>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#141413]">Email</label>
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#141413]">SĐT / Zalo</label>
                    <input
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#141413]">Ngân hàng đối soát</label>
                    <input
                      value={editBank}
                      onChange={(e) => setEditBank(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#141413]">Đổi mật khẩu mới</label>
                    <input
                      type="password"
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder="Để trống nếu giữ nguyên"
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div className="sm:col-span-2 lg:col-span-5 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-5 font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                    >
                      {savingProfile ? 'Đang lưu...' : 'Lưu thông tin tài khoản'}
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* Profile & Share Link Box */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:p-6 lg:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-lg font-extrabold text-[#1D4ED8]">
                        {data.affiliate.code}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          data.affiliate.active === false
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {data.affiliate.active === false ? 'Tạm ngưng' : 'Đang hoạt động'}
                      </span>
                      <span className="rounded-md border border-[#E3DDD2] bg-[#FAF8F4] px-2 py-0.5 font-mono text-[11px] font-bold text-[#141413]">
                        Hoa hồng {activeTier?.effectiveRatePct ?? data.affiliate.commissionRatePct ?? 10}%
                      </span>
                      {activeTier && (
                        <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                          {activeTier.tierBadge}
                        </span>
                      )}
                    </div>
                    <h1 className="mt-1.5 font-display text-xl font-bold text-[#141413]">
                      {data.affiliate.displayName || data.affiliate.code}
                    </h1>
                    <p className="mt-0.5 text-xs text-[#52525B]">
                      Cập nhật gần nhất: {new Date(data.affiliate.updatedAt).toLocaleString('vi-VN')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportSettlementCsv}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs font-semibold text-[#141413] hover:border-[#1D4ED8]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      Xuất sao kê CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQr((s) => !s)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs font-semibold text-[#141413] hover:border-[#1D4ED8]"
                    >
                      <QrCode className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      {showQr ? 'Ẩn mã QR' : 'Lấy QR Bio'}
                    </button>
                  </div>
                </div>

                <div className="mt-5 space-y-3 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
                      Đường dẫn gắn Bio / Video (tự động đếm click &amp; đơn)
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <code className="min-w-[200px] flex-1 truncate rounded-lg border border-[#E3DDD2] bg-white px-3 py-2 font-mono text-xs text-[#141413]">
                        {referralUrl}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopy(referralUrl, 'link')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                      >
                        {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedLink ? 'Đã sao chép' : 'Copy link'}
                      </button>
                      <a
                        href={referralUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#E3DDD2] bg-white px-3 text-xs font-semibold text-[#141413] hover:border-[#141413]"
                      >
                        Thử link <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3DDD2] pt-3 text-xs">
                    <span className="text-[#52525B]">
                      Hoặc khách nhập trực tiếp mã <strong className="font-mono text-[#1D4ED8]">{data.affiliate.code}</strong> ở bước Thanh toán
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(data.affiliate.code, 'code')}
                      className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline"
                    >
                      {copiedCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy mã {data.affiliate.code}
                    </button>
                  </div>
                </div>

                {showQr && referralUrl && (
                  <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-[#1D4ED8]/25 bg-[#EFF6FF] p-4">
                    <PaymentQR value={referralUrl} size={136} />
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <p className="font-bold text-[#141413]">Mã QR giới thiệu riêng của {data.affiliate.displayName}</p>
                      <p className="text-[#52525B]">
                        Lưu ảnh QR này chèn vào story hoặc livestream. Khách quét mã sẽ mở thẳng SỢI STORE kèm tracking ?aff={data.affiliate.code}.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Balance & Quick Summary */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#1D4ED8]/25 bg-[#141413] p-6 text-white shadow-xs lg:col-span-4">
                <div>
                  <div className="flex items-center justify-between text-xs text-white/70">
                    <span>Hoa hồng khả dụng để rút</span>
                    <Wallet className="h-4 w-4 text-blue-400" />
                  </div>
                  <p className="mt-2 font-mono text-3xl font-extrabold tracking-tight text-white tabular-nums">
                    {formatVND(data.summary.available)}
                  </p>
                  <div className="mt-4 space-y-1.5 border-t border-white/10 pt-4 text-xs">
                    <div className="flex justify-between">
                      <span className="text-white/70">Tổng đã tích lũy:</span>
                      <span className="font-mono font-bold">{formatVND(data.summary.earned)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/70">Đang giữ 7 ngày:</span>
                      <span className="font-mono font-semibold text-amber-300">{formatVND(holdingAmount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/70">Đã mở khóa rút:</span>
                      <span className="font-mono font-semibold text-blue-300">{formatVND(unlockedAmount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/70">Đang chờ duyệt rút:</span>
                      <span className="font-mono font-semibold text-amber-300">{formatVND(data.summary.pending)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-white/70">Đã chuyển khoản:</span>
                      <span className="font-mono font-semibold text-emerald-300">{formatVND(data.summary.paid)}</span>
                    </div>
                  </div>
                </div>
                <p className="mt-4 rounded-xl bg-white/10 px-3 py-2 text-[11px] text-white/80">
                  Mỗi đơn mở khóa sau 7 ngày giao thành công · Rút tối thiểu 50.000₫.
                </p>
              </div>
            </section>

            {/* Unlocked Commission Ready-to-Withdraw Alert */}
            {data.summary.available >= 50000 && (
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 text-xs text-emerald-950">
                <div className="flex items-center gap-2.5">
                  <Wallet className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <p>
                    <strong>Bạn có {formatVND(data.summary.available)} hoa hồng đã mở khóa sẵn sàng rút!</strong>{' '}
                    (Từ các đơn đã giao xong sau 7 ngày đối soát.)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPayoutAmount(String(data.summary.available));
                    notify(`Đã điền sẵn ${formatVND(data.summary.available)} vào ô rút hoa hồng.`, 'info');
                  }}
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-3 font-bold text-white hover:bg-emerald-800"
                >
                  Điền nhanh lệnh rút →
                </button>
              </section>
            )}

            {/* Monthly Tier Progress */}
            {activeTier && (
              <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[#1D4ED8]" />
                    <h2 className="font-display text-sm font-bold text-[#141413]">
                      Bậc hoa hồng tháng hiện tại: {activeTier.tierBadge} · Thực nhận {activeTier.effectiveRatePct}%
                    </h2>
                  </div>
                  <span className="text-xs text-[#52525B]">
                    {activeTier.nextTierRevenue !== null
                      ? `Cần thêm ${formatVND(activeTier.revenueToNextTier)} để lên bậc tiếp theo`
                      : 'Đã đạt bậc hoa hồng cao nhất tháng'}
                  </span>
                </div>
                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#EFEFEA]">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8] transition-all"
                    style={{ width: `${activeTier.progressPct}%` }}
                  />
                </div>
              </section>
            )}

            {/* KPI Cards */}
            <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
              <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#52525B]">
                  <span>Lượt click link</span>
                  <MousePointerClick className="h-4 w-4 text-[#1D4ED8]" />
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold text-[#141413] tabular-nums sm:text-2xl">
                  {data.affiliate.clicks.toLocaleString('vi-VN')}
                </p>
              </article>

              <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#52525B]">
                  <span>Đơn thành công</span>
                  <ShoppingBag className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold text-emerald-700 tabular-nums sm:text-2xl">
                  {data.affiliate.orders}
                </p>
                <p className="mt-0.5 text-[11px] text-[#52525B]">Chuyển đổi {conversionRate}%</p>
              </article>

              <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#52525B]">
                  <span>Chờ xử lý / hủy</span>
                  <Award className="h-4 w-4 text-amber-600" />
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold text-[#141413] tabular-nums sm:text-2xl">
                  {data.affiliate.pendingOrders ?? 0}
                  <span className="ml-1.5 text-sm font-bold text-rose-600">
                    / {data.affiliate.cancelledOrders ?? 0} hủy
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-[#52525B]">
                  Tổng mã gắn: {data.affiliate.totalReferredOrders ?? data.affiliate.orders}
                </p>
              </article>

              <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#52525B]">
                  <span>Doanh số thành công</span>
                  <Award className="h-4 w-4 text-[#1D4ED8]" />
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold text-[#141413] tabular-nums sm:text-2xl">
                  {formatVND(data.affiliate.revenueTotal || 0)}
                </p>
              </article>

              <article className="col-span-2 rounded-2xl border border-[#E3DDD2] bg-white p-4 sm:col-span-1 sm:p-5">
                <div className="flex items-center justify-between text-xs text-[#52525B]">
                  <span>Hoa hồng thực nhận</span>
                  <DollarSign className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-2 font-mono text-xl font-extrabold text-emerald-700 tabular-nums sm:text-2xl">
                  {formatVND(data.summary.earned)}
                </p>
                <p className="mt-0.5 text-[11px] text-amber-700">
                  Tạm tính: {formatVND(data.affiliate.pendingCommissionTotal || 0)}
                </p>
              </article>
            </section>

            {/* Recent Conversions & Payout Request */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-[#141413]">
                    Đơn hàng phát sinh gần đây
                  </h2>
                  <span className="font-mono text-xs text-[#52525B]">
                    {(data.affiliate.recentOrders || []).length} đơn gần nhất
                  </span>
                </div>
                {!data.affiliate.recentOrders || data.affiliate.recentOrders.length === 0 ? (
                  <p className="mt-6 rounded-xl border border-dashed border-[#E3DDD2] bg-[#FAF8F4] p-6 text-center text-xs text-[#52525B]">
                    Chưa có đơn hàng mới ghi nhận. Hãy chia sẻ đường dẫn giới thiệu ở trên để bắt đầu tích lũy hoa hồng!
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[540px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E3DDD2] text-[#52525B]">
                          <th className="py-2 pr-3">Mã đơn</th>
                          <th className="py-2 px-3">Thời gian</th>
                          <th className="py-2 px-3">Trạng thái</th>
                          <th className="py-2 px-3 text-right">Giá trị đơn</th>
                          <th className="py-2 pl-3 text-right">Hoa hồng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA]">
                        {(data.affiliate.orderLedger || data.affiliate.recentOrders || []).map((item) => {
                          const outcome =
                            item.outcome ||
                            (item.status === 'cancelled' || item.paymentStatus === 'refunded'
                              ? 'cancelled'
                              : item.status === 'delivered'
                                ? 'earned'
                                : item.status
                                  ? 'pending'
                                  : 'earned');
                          const isSelf = Boolean(item.isSelfReferral || item.selfReferralBlocked);
                          return (
                            <tr key={`${item.orderCode}-${item.createdAt}`}>
                              <td className="py-2.5 pr-3 font-mono font-bold text-[#141413]">
                                <span>{item.orderCode}</span>
                                {isSelf && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                                    <ShieldAlert className="h-2.5 w-2.5" />
                                    Tự đặt · 0₫
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-[#52525B]">
                                {new Date(item.createdAt).toLocaleString('vi-VN')}
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                      outcome === 'earned'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : outcome === 'cancelled'
                                          ? 'bg-rose-50 text-rose-700'
                                          : 'bg-amber-50 text-amber-800'
                                    }`}
                                  >
                                    {outcome === 'earned'
                                      ? 'Thành công'
                                      : outcome === 'cancelled'
                                        ? 'Hủy / Hoàn tiền'
                                        : 'Chờ giao'}
                                  </span>
                                  {outcome === 'earned' && !isSelf && (
                                    <span
                                      className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                        item.holdingStatus === 'holding'
                                          ? 'bg-amber-50 text-amber-800'
                                          : 'bg-blue-50 text-blue-700'
                                      }`}
                                    >
                                      <Clock className="h-2.5 w-2.5" />
                                      {item.holdingStatus === 'holding'
                                        ? `Giữ ${item.holdingDaysRemaining ?? 7}d`
                                        : 'Đã mở khóa'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                {formatVND(item.orderTotal)}
                              </td>
                              <td
                                className={`py-2.5 pl-3 text-right font-mono font-bold tabular-nums ${
                                  isSelf || outcome === 'cancelled'
                                    ? 'text-rose-600 line-through'
                                    : outcome === 'earned'
                                      ? 'text-emerald-700'
                                      : 'text-amber-700'
                                }`}
                              >
                                {isSelf || outcome === 'cancelled'
                                  ? '0₫'
                                  : outcome === 'pending'
                                    ? `~${formatVND(item.commission)}`
                                    : `+${formatVND(item.commission)}`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="space-y-5 rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6 lg:col-span-5">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#141413]">
                  <CreditCard className="h-4 w-4 text-[#1D4ED8]" />
                  Yêu cầu rút hoa hồng
                </h2>
                <form onSubmit={(e) => void handleRequestPayout(e)} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#141413]">Số tiền muốn rút (₫)</label>
                    <input
                      type="number"
                      min={50000}
                      max={Math.max(50000, data.summary.available)}
                      step={10000}
                      value={payoutAmount}
                      onChange={(e) => setPayoutAmount(e.target.value)}
                      placeholder={`Tối đa ${formatVND(data.summary.available)}`}
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3 font-mono font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#141413]">Thông tin ngân hàng nhận tiền</label>
                    <input
                      value={payoutBank}
                      onChange={(e) => setPayoutBank(e.target.value)}
                      placeholder="Ngân hàng · STK · Tên chủ tài khoản"
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#141413]">Ghi chú (tùy chọn)</label>
                    <input
                      value={payoutNote}
                      onChange={(e) => setPayoutNote(e.target.value)}
                      placeholder="Đối soát tuần..."
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingPayout || data.summary.available < 50000}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    {submittingPayout ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu rút tiền'}
                  </button>
                </form>

                {data.payouts.length > 0 && (
                  <div className="border-t border-[#E3DDD2] pt-4">
                    <h3 className="text-xs font-bold text-[#141413]">Lịch sử yêu cầu rút tiền</h3>
                    <ul className="mt-2.5 max-h-48 space-y-2 overflow-y-auto text-xs">
                      {data.payouts.map((p) => (
                        <li key={p.id} className="flex items-center justify-between rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3 py-2">
                          <div>
                            <p className="font-mono font-bold text-[#141413] tabular-nums">{formatVND(p.amount)}</p>
                            <p className="max-w-[180px] truncate text-[11px] text-[#52525B]">{p.bankInfo}</p>
                          </div>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              p.status === 'paid'
                                ? 'bg-emerald-50 text-emerald-700'
                                : p.status === 'rejected'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {p.status === 'paid' ? 'Đã chuyển' : p.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>

            {/* Milestone Bonuses, Leaderboard & Notifications */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-4 rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141413]">
                    <Award className="h-4 w-4 text-[#1D4ED8]" />
                    Thưởng mốc đơn &amp; Bảng xếp hạng KOL
                  </h2>
                  <span className="text-xs text-[#52525B]">Đơn đã giao thành công: {data.affiliate.orders}</span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {KOL_MILESTONE_BONUSES.map((m) => {
                    const reached = data.affiliate.orders >= m.targetOrders;
                    return (
                      <div
                        key={m.targetOrders}
                        className={`rounded-xl border p-3 text-xs ${
                          reached
                            ? 'border-emerald-200 bg-emerald-50/70'
                            : 'border-[#E3DDD2] bg-[#FAF8F4]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-[#141413]">{m.badge}</span>
                          {reached && <Check className="h-3.5 w-3.5 text-emerald-700" />}
                        </div>
                        <p className="mt-1 font-mono font-extrabold text-emerald-700">+{formatVND(m.bonusAmount)}</p>
                        <p className="mt-0.5 text-[11px] text-[#52525B]">{m.title}</p>
                      </div>
                    );
                  })}
                </div>

                {leaderboard.length > 0 && (
                  <div className="overflow-x-auto border-t border-[#E3DDD2] pt-3">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E3DDD2] text-[#52525B]">
                          <th className="py-2 pr-2">Hạng</th>
                          <th className="py-2 px-2">KOL / CTV</th>
                          <th className="py-2 px-2">Bậc</th>
                          <th className="py-2 px-2 text-right">Đơn</th>
                          <th className="py-2 pl-2 text-right">Doanh số</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA]">
                        {leaderboard.slice(0, 5).map((row) => (
                          <tr
                            key={row.code}
                            className={row.code === data.affiliate.code ? 'bg-[#EFF6FF]/60 font-semibold' : ''}
                          >
                            <td className="py-2 pr-2 font-mono font-bold">#{row.rank}</td>
                            <td className="py-2 px-2">
                              {row.displayName}{' '}
                              <span className="font-mono text-[10px] text-[#52525B]">({row.code})</span>
                            </td>
                            <td className="py-2 px-2">{row.tierName}</td>
                            <td className="py-2 px-2 text-right font-mono">{row.deliveredOrders}</td>
                            <td className="py-2 pl-2 text-right font-mono font-bold">{formatVND(row.totalRevenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141413]">
                    <Bell className="h-4 w-4 text-[#1D4ED8]" />
                    Thông báo tự động (Zalo / Email)
                  </h2>
                  <span className="font-mono text-xs text-[#52525B]">
                    {(data.affiliate.notifications || []).length} tin
                  </span>
                </div>
                {!data.affiliate.notifications || data.affiliate.notifications.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-[#E3DDD2] bg-[#FAF8F4] p-5 text-center text-xs text-[#52525B]">
                    Chưa có thông báo mới. Hệ thống sẽ tự động báo khi có đơn qua link hoặc khi chuyển khoản hoa hồng.
                  </p>
                ) : (
                  <ul className="mt-4 max-h-72 space-y-2.5 overflow-y-auto pr-1 text-xs">
                    {data.affiliate.notifications.map((n) => (
                      <li key={n.id} className="rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-[#141413]">{n.title}</p>
                          <span className="shrink-0 font-mono text-[10px] text-[#71717A]">
                            {new Date(n.createdAt).toLocaleDateString('vi-VN')}
                          </span>
                        </div>
                        <p className="mt-1 leading-relaxed text-[#52525B]">{n.body}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            {/* Media Kit & Caption Templates Gallery */}
            {mediaKit.length > 0 && (
              <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141413]">
                      <Sparkles className="h-4 w-4 text-[#1D4ED8]" />
                      Kho Media Kit &amp; Caption mẫu (tự động gắn link ?aff={data.affiliate.code})
                    </h2>
                    <p className="mt-0.5 text-xs text-[#52525B]">
                      Tải ảnh/video gốc từ SỢI STORE và sao chép nhanh kịch bản đăng TikTok / Facebook / Reels kèm link giới thiệu của bạn.
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {mediaKit.map((asset) => {
                    const fullCopy = `${asset.captionTemplate}\n\nĐặt hàng chính hãng tại đây: ${referralUrl}\n${asset.hashtags}`.trim();
                    return (
                      <article
                        key={asset.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#E3DDD2] bg-[#FAF8F4] p-4 text-xs"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#1D4ED8]">
                              {asset.mediaType === 'video' ? 'Video / Reels' : asset.mediaType === 'pack' ? 'Pack tổng hợp' : 'Ảnh Lookbook'}
                            </span>
                            {asset.productCode && (
                              <span className="font-mono text-[10px] font-semibold text-[#52525B]">
                                {asset.productCode}
                              </span>
                            )}
                          </div>
                          <h3 className="mt-2 font-display text-sm font-bold text-[#141413]">{asset.title}</h3>
                          {asset.mediaUrl && asset.mediaType === 'image' && (
                            <div className="mt-2.5 h-36 overflow-hidden rounded-xl border border-[#E3DDD2] bg-white">
                              <img
                                src={asset.mediaUrl}
                                alt={asset.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            </div>
                          )}
                          <p className="mt-2.5 whitespace-pre-line leading-relaxed text-[#3F3F3C] line-clamp-4">
                            {asset.captionTemplate}
                          </p>
                          {asset.hashtags && (
                            <p className="mt-1.5 font-mono text-[10px] font-semibold text-[#1D4ED8]">
                              {asset.hashtags}
                            </p>
                          )}
                        </div>

                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#E3DDD2] pt-3">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(fullCopy);
                                notify(`Đã sao chép Caption + Link ?aff=${data.affiliate.code}!`, 'success');
                              } catch {
                                notify('Không thể copy tự động, hãy thử lại.', 'error');
                              }
                            }}
                            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-3 text-[11px] font-bold text-white hover:bg-[#1D4ED8]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Copy Caption + Link
                          </button>
                          {asset.mediaUrl && (
                            <a
                              href={asset.mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E3DDD2] bg-white px-2.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#1D4ED8]" />
                              Tải media
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
