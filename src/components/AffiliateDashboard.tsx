import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  MousePointerClick,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingUp,
  UserPlus,
  Wallet,
  X,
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
import {
  filterKolNavItems,
  KOL_NAV_ITEMS,
  normalizeKolTab,
  resolveKolTabBadge,
  type KolDashboardTabId,
} from '../utils/kolTabs';
import { BodyPortal } from './BodyPortal';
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
  const [activeTab, setActiveTab] = useState<KolDashboardTabId>(() => {
    try {
      return normalizeKolTab(new URLSearchParams(window.location.search).get('section'));
    } catch {
      return 'overview';
    }
  });
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showQr, setShowQr] = useState(false);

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
    setSidebarOpen(false);
    setActiveTab('overview');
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
  const filteredNavItems = useMemo(() => filterKolNavItems(sidebarSearch), [sidebarSearch]);
  const activeNavMeta = useMemo(
    () => KOL_NAV_ITEMS.find((item) => item.id === activeTab) || KOL_NAV_ITEMS[0],
    [activeTab],
  );
  const orderLedgerRows = data ? (data.affiliate.orderLedger || data.affiliate.recentOrders || []) : [];
  const pendingPayoutsCount = data ? data.payouts.filter((p) => p.status === 'pending').length : 0;

  const getKolTabIcon = (id: KolDashboardTabId) => {
    if (id === 'orders') return ShoppingBag;
    if (id === 'payout') return Wallet;
    if (id === 'mediakit') return ImageIcon;
    if (id === 'settings') return Settings;
    return LayoutDashboard;
  };

  const getKolTabBadge = (id: KolDashboardTabId) =>
    resolveKolTabBadge(id, {
      ordersCount: orderLedgerRows.length,
      pendingPayoutsCount,
      mediaKitCount: mediaKit.length,
      notificationsCount: (data?.affiliate.notifications || []).length,
    });

  // Unauthenticated / Loading view (Login & Register)
  if (!data) {
    return (
      <div className="min-h-screen overflow-x-clip bg-[#FAF8F4] text-[#141413]">
        <ToastStack />

        <header className="sticky top-0 z-30 border-b border-[#E3DDD2] bg-[#FAF8F4]/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
          <div className="mx-auto flex min-h-[56px] max-w-6xl items-center justify-between gap-2 pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:min-h-[64px] sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={onNavigateStore}
                aria-label="Về cửa hàng"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E3DDD2] bg-white text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] sm:w-auto sm:rounded-xl sm:px-3"
              >
                <ArrowLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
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
              <PWAInstallButton portal="kol" variant="violet" compact iconOnlyOnMobile />
              <div className="inline-flex rounded-xl border border-[#E3DDD2] bg-white p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAuthTab('login')}
                  className={`rounded-lg px-2.5 py-1.5 transition-colors sm:px-3 ${
                    authTab === 'login' ? 'bg-[#141413] text-white' : 'text-[#52525B] hover:text-[#141413]'
                  }`}
                >
                  Đăng nhập
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('register')}
                  className={`rounded-lg px-2.5 py-1.5 transition-colors sm:px-3 ${
                    authTab === 'register' ? 'bg-[#1D4ED8] text-white' : 'text-[#52525B] hover:text-[#141413]'
                  }`}
                >
                  Tạo mã
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl space-y-6 px-4 py-7 pb-16 sm:px-6 sm:py-10">
          {loading ? (
            <div className="flex items-center justify-center rounded-2xl border border-[#E3DDD2] bg-white py-20 text-xs text-[#52525B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1D4ED8]" />
              Đang khôi phục phiên làm việc CTV / KOL...
            </div>
          ) : (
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
          )}
        </main>
      </div>
    );
  }

  // Authenticated KOL Dashboard with Desktop Sticky Sidebar & Mobile Fixed Bottom Bar
  return (
    <div className="portal-sticky-tables flex min-h-screen overflow-x-clip bg-[#FAF8F4] text-[#141413]">
      <ToastStack />

      {/* Mobile/Tablet Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-[55] bg-black/50 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Desktop Fixed/Sticky Left Sidebar + Mobile/Tablet Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 z-[60] flex h-[100dvh] w-[276px] max-w-[85vw] flex-col overflow-hidden border-r border-white/[0.07] bg-[#111113] text-zinc-200 transition-transform duration-200 lg:sticky lg:top-0 lg:z-30 lg:h-screen lg:w-[264px] lg:max-w-none lg:shrink-0 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Pinned Brand Header */}
        <div className="shrink-0 border-b border-white/[0.08] pt-[env(safe-area-inset-top,0px)] lg:pt-0">
          <div className="flex min-h-[64px] items-center justify-between gap-2.5 px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7c3aed] font-display text-xs font-black tracking-tight text-white">
                KOL
              </span>
              <div className="min-w-0 leading-tight">
                <p className="truncate font-display text-sm font-extrabold text-white">SỢI STORE</p>
                <p className="truncate text-[11px] font-medium text-zinc-400">Cổng Đối tác / KOL</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Đóng menu KOL"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Pinned Quick Search */}
        <div className="shrink-0 px-3 pt-3 pb-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Tìm nhanh mục KOL..."
              aria-label="Tìm nhanh mục KOL"
              className="h-9 w-full rounded-xl border border-white/[0.09] bg-white/[0.06] pr-8 pl-8 text-xs text-white placeholder:text-zinc-500 focus:border-[#7c3aed] focus:bg-white/[0.09] focus:outline-none"
            />
            {sidebarSearch && (
              <button
                type="button"
                onClick={() => setSidebarSearch('')}
                aria-label="Xóa tìm kiếm"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Middle Navigation */}
        <nav
          aria-label="Menu cổng KOL"
          className="admin-dark-scroll min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain touch-pan-y px-3 py-2"
        >
          {filteredNavItems.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-zinc-500">
              Không tìm thấy mục phù hợp với &ldquo;{sidebarSearch}&rdquo;.
            </div>
          ) : (
            filteredNavItems.map((item) => {
              const Icon = getKolTabIcon(item.id);
              const active = activeTab === item.id;
              const badge = getKolTabBadge(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`group flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-[13px] transition-colors ${
                    active
                      ? 'bg-white/[0.12] font-semibold text-white ring-1 ring-[#a78bfa]/50'
                      : 'font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      active ? 'text-[#c4b5fd]' : 'text-zinc-500 group-hover:text-zinc-300'
                    }`}
                    strokeWidth={active ? 2.1 : 1.75}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate text-left">{item.label}</span>
                  {badge > 0 && (
                    <span
                      className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold tabular-nums ${
                        active ? 'bg-[#7c3aed] text-white' : 'bg-white/10 text-zinc-300'
                      }`}
                    >
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </nav>

        {/* Pinned Bottom Account & Portal Switch Block */}
        <div className="shrink-0 border-t border-white/[0.08] bg-[#0B0B0D] p-3.5 pb-safe text-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#7c3aed]/25 font-mono text-[11px] font-bold text-[#c4b5fd]">
              {(data.affiliate.displayName || data.affiliate.code).slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 leading-snug">
              <p className="truncate text-[13px] font-semibold text-white">
                {data.affiliate.displayName || data.affiliate.code}
              </p>
              <p className="truncate font-mono text-[11px] text-zinc-400">
                {data.affiliate.code} · {activeTier?.effectiveRatePct ?? data.affiliate.commissionRatePct ?? 10}%
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={onNavigateStore}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/10"
            >
              <Store className="h-3.5 w-3.5 shrink-0 text-[#c4b5fd]" aria-hidden="true" />
              Xem shop
            </button>
            <button
              type="button"
              onClick={() => {
                clearSession();
                setAuthTab('login');
                notify('Đã đăng xuất khỏi cổng CTV / KOL.', 'info');
              }}
              title="Đăng xuất CTV / KOL"
              aria-label="Đăng xuất CTV / KOL"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-zinc-300 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              clearSession();
              setAuthTab('register');
            }}
            className="mt-2 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#7c3aed]/35 bg-[#7c3aed]/15 px-2.5 text-[11px] font-semibold text-[#ddd6fe] transition-colors hover:bg-[#7c3aed] hover:text-white"
          >
            <UserPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Tạo tài khoản / Mã KOL mới
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Mobile & Tablet Header (< lg) */}
        <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#141413] pt-[env(safe-area-inset-top,0px)] text-white lg:hidden">
          <div className="flex min-h-[56px] items-center justify-between gap-2 pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#7c3aed] font-display text-[11px] font-black tracking-tight text-white">
                KOL
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-sm font-extrabold leading-tight text-white">
                  {data.affiliate.code}
                </p>
                <p className="truncate text-[11px] font-medium leading-tight text-zinc-300">
                  {activeNavMeta.label}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <PWAInstallButton portal="kol" variant="violet" compact iconOnlyOnMobile />
              <button
                type="button"
                onClick={() => void refreshSession(token)}
                aria-label="Làm mới số liệu"
                title="Làm mới số liệu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-zinc-200 transition-colors hover:bg-white/15 hover:text-white"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onNavigateStore}
                aria-label="Về cửa hàng"
                title="Về cửa hàng"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-zinc-200 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Store className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Mở menu KOL"
                title="Menu KOL"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-zinc-200 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Tablet Horizontal Tab Strip (md .. < lg) */}
        <div className="sticky top-[var(--app-header-offset)] z-20 hidden border-b border-[#E3DDD2] bg-[#FAF8F4]/95 px-5 py-2 backdrop-blur-md md:flex lg:hidden">
          <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto">
            {KOL_NAV_ITEMS.map((item) => {
              const Icon = getKolTabIcon(item.id);
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#141413] text-white'
                      : 'border border-[#E3DDD2] bg-white text-[#52525B] hover:text-[#141413]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Sticky Top Header (lg:+) */}
        <header className="sticky top-0 z-30 hidden min-h-[64px] items-center justify-between gap-4 border-b border-[#E3DDD2] bg-white/95 px-6 pt-[env(safe-area-inset-top,0px)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-md lg:flex lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="text-xs font-medium text-slate-500">Cổng CTV / KOL</span>
            <span aria-hidden="true" className="text-slate-300">/</span>
            <h1 className="truncate font-display text-[15px] font-extrabold tracking-tight text-[#141413]">
              {activeNavMeta.label}
            </h1>
            <span className="rounded-lg border border-[#1D4ED8]/25 bg-[#EFF6FF] px-2.5 py-1 font-mono text-xs font-bold text-[#1D4ED8]">
              {data.affiliate.code}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton portal="kol" variant="violet" compact iconOnlyOnMobile />
            <button
              type="button"
              onClick={() => void refreshSession(token)}
              aria-label="Làm mới số liệu"
              title="Làm mới số liệu"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413]"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={handleExportSettlementCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs font-semibold text-[#141413] hover:border-[#1D4ED8]"
            >
              <Download className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              Xuất CSV
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                activeTab === 'settings'
                  ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'border-[#E3DDD2] bg-white text-[#141413] hover:border-[#141413]'
              }`}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Cài đặt
            </button>
          </div>
        </header>

        {/* Active Tab Workspace (renders strictly 1 active tab at a time) */}
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 pb-28 sm:px-6 sm:py-6 md:pb-10 lg:px-8">
          {/* TAB 1: TỔNG QUAN */}
          {activeTab === 'overview' && (
            <div className="space-y-5">
              <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Profile & Bio Share Link */}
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
                      <h2 className="mt-1.5 font-display text-xl font-bold text-[#141413]">
                        {data.affiliate.displayName || data.affiliate.code}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#52525B]">
                        Cập nhật gần nhất: {new Date(data.affiliate.updatedAt).toLocaleString('vi-VN')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowQr((s) => !s)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3 text-xs font-semibold text-[#141413] hover:border-[#1D4ED8]"
                    >
                      <QrCode className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                      {showQr ? 'Ẩn mã QR' : 'Lấy QR Bio'}
                    </button>
                  </div>

                  <div className="mt-5 space-y-3 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] p-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#52525B]">
                        Đường dẫn gắn Bio / Video (tự động đếm click &amp; đơn)
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <code className="min-w-[180px] flex-1 truncate rounded-lg border border-[#E3DDD2] bg-white px-3 py-2 font-mono text-xs text-[#141413]">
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
                        Hoặc khách nhập trực tiếp mã{' '}
                        <strong className="font-mono text-[#1D4ED8]">{data.affiliate.code}</strong> ở bước Thanh toán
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
                        <p className="font-bold text-[#141413]">
                          Mã QR giới thiệu riêng của {data.affiliate.displayName}
                        </p>
                        <p className="text-[#52525B]">
                          Lưu ảnh QR này chèn vào story hoặc livestream. Khách quét mã sẽ mở thẳng SỢI STORE kèm tracking ?aff={data.affiliate.code}.
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Commission Wallet Summary Card */}
                <div className="flex flex-col justify-between rounded-2xl border border-[#1D4ED8]/25 bg-[#141413] p-5 text-white shadow-xs sm:p-6 lg:col-span-4">
                  <div>
                    <div className="flex items-center justify-between text-xs text-white/70">
                      <span>Ví hoa hồng khả dụng</span>
                      <Wallet className="h-4 w-4 text-blue-400" aria-hidden="true" />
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
                  <div className="mt-4 space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (data.summary.available >= 50000) {
                          setPayoutAmount(String(data.summary.available));
                        }
                        setActiveTab('payout');
                      }}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-[#D9FF00] text-xs font-bold text-[#141413] hover:bg-[#c8eb00]"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      Mở ví &amp; Rút hoa hồng
                    </button>
                    <p className="text-center text-[11px] text-white/70">
                      Mở khóa sau 7 ngày giao · Rút tối thiểu 50.000₫
                    </p>
                  </div>
                </div>
              </section>

              {/* Ready-to-Withdraw Banner */}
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
                      setActiveTab('payout');
                      notify(`Đã điền sẵn ${formatVND(data.summary.available)} vào mục Rút tiền.`, 'info');
                    }}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-3 font-bold text-white hover:bg-emerald-800"
                  >
                    Rút ngay →
                  </button>
                </section>
              )}

              {/* KPI Cards */}
              <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
                <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <div className="flex items-center justify-between text-xs text-[#52525B]">
                    <span>Lượt click link</span>
                    <MousePointerClick className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono text-xl font-extrabold text-[#141413] tabular-nums sm:text-2xl">
                    {data.affiliate.clicks.toLocaleString('vi-VN')}
                  </p>
                </article>

                <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <div className="flex items-center justify-between text-xs text-[#52525B]">
                    <span>Đơn thành công</span>
                    <ShoppingBag className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono text-xl font-extrabold text-emerald-700 tabular-nums sm:text-2xl">
                    {data.affiliate.orders}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#52525B]">Chuyển đổi {conversionRate}%</p>
                </article>

                <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <div className="flex items-center justify-between text-xs text-[#52525B]">
                    <span>Chờ xử lý / hủy</span>
                    <Award className="h-4 w-4 text-amber-600" aria-hidden="true" />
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

                <article className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <div className="flex items-center justify-between text-xs text-[#52525B]">
                    <span>Doanh số thành công</span>
                    <Award className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono text-xl font-extrabold text-[#141413] tabular-nums sm:text-2xl">
                    {formatVND(data.affiliate.revenueTotal || 0)}
                  </p>
                </article>

                <article className="col-span-2 rounded-2xl border border-[#E3DDD2] bg-white p-4 sm:col-span-1">
                  <div className="flex items-center justify-between text-xs text-[#52525B]">
                    <span>Hoa hồng thực nhận</span>
                    <DollarSign className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono text-xl font-extrabold text-emerald-700 tabular-nums sm:text-2xl">
                    {formatVND(data.summary.earned)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-amber-700">
                    Tạm tính: {formatVND(data.affiliate.pendingCommissionTotal || 0)}
                  </p>
                </article>
              </section>

              {/* Recent Auto Notifications */}
              <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141413]">
                    <Bell className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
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
                  <ul className="mt-4 max-h-64 space-y-2.5 overflow-y-auto pr-1 text-xs">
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
              </section>
            </div>
          )}

          {/* TAB 2: ĐƠN HÀNG */}
          {activeTab === 'orders' && (
            <div className="space-y-5">
              <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <p className="text-[11px] font-medium text-[#52525B]">Đơn thành công</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-emerald-700 tabular-nums">
                    {data.affiliate.orders}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <p className="text-[11px] font-medium text-[#52525B]">Đơn chờ giao</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-amber-700 tabular-nums">
                    {data.affiliate.pendingOrders ?? 0}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <p className="text-[11px] font-medium text-[#52525B]">Đơn hủy / hoàn</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-rose-600 tabular-nums">
                    {data.affiliate.cancelledOrders ?? 0}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E3DDD2] bg-white p-4">
                  <p className="text-[11px] font-medium text-[#52525B]">Tổng hoa hồng duyệt</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-[#1D4ED8] tabular-nums">
                    {formatVND(data.summary.earned)}
                  </p>
                </div>
              </section>

              <section className="overflow-hidden rounded-2xl border border-[#E3DDD2] bg-white shadow-xs">
                <div className="flex flex-col gap-2 border-b border-[#E3DDD2] px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <h2 className="font-display text-base font-bold text-[#141413] break-words">
                      Danh sách đơn chuyển đổi &amp; hoa hồng
                    </h2>
                    <p className="text-xs text-[#52525B] break-words">
                      Vuốt ngang trên di động — cột Mã đơn luôn được ghim cố định bên trái.
                    </p>
                  </div>
                  <span className="self-start rounded-lg bg-[#FAF8F4] px-2.5 py-1 font-mono text-xs font-bold text-[#52525B] sm:shrink-0">
                    {orderLedgerRows.length} đơn
                  </span>
                </div>

                {orderLedgerRows.length === 0 ? (
                  <p className="m-5 rounded-xl border border-dashed border-[#E3DDD2] bg-[#FAF8F4] p-8 text-center text-xs text-[#52525B]">
                    Chưa có đơn hàng mới ghi nhận. Hãy chia sẻ link gắn Bio ở mục Tổng quan để bắt đầu tích lũy hoa hồng!
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead className="border-b border-[#E3DDD2] bg-slate-50 text-[#52525B]">
                        <tr>
                          <th className="sticky left-0 z-20 bg-slate-50 px-4 py-3 font-semibold shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)]">
                            Mã đơn
                          </th>
                          <th className="px-3 py-3 font-semibold">Thời gian</th>
                          <th className="px-3 py-3 font-semibold">Trạng thái duyệt</th>
                          <th className="px-3 py-3 text-right font-semibold">Giá trị đơn</th>
                          <th className="px-4 py-3 text-right font-semibold">Hoa hồng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA]">
                        {orderLedgerRows.map((item) => {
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
                            <tr key={`${item.orderCode}-${item.createdAt}`} className="group hover:bg-slate-50">
                              <td className="sticky left-0 z-10 bg-white px-4 py-3 font-mono font-bold text-[#141413] shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50 whitespace-nowrap">
                                <span>{item.orderCode}</span>
                                {isSelf && (
                                  <span className="ml-1.5 inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[9px] font-bold text-rose-700">
                                    <ShieldAlert className="h-2.5 w-2.5" />
                                    Tự đặt · 0₫
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-3 text-[#52525B] whitespace-nowrap">
                                {new Date(item.createdAt).toLocaleString('vi-VN')}
                              </td>
                              <td className="px-3 py-3">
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
                              <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatVND(item.orderTotal)}
                              </td>
                              <td
                                className={`px-4 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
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
              </section>

              {leaderboard.length > 0 && (
                <section className="overflow-hidden rounded-2xl border border-[#E3DDD2] bg-white shadow-xs">
                  <div className="flex flex-col gap-2 border-b border-[#E3DDD2] px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
                    <h2 className="flex min-w-0 flex-1 items-start gap-2 font-display text-base font-bold text-[#141413] break-words">
                      <Award className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                      <span className="min-w-0 flex-1">Bảng xếp hạng KOL tháng này</span>
                    </h2>
                    <span className="self-start text-xs text-[#52525B] sm:shrink-0">Top 5</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-xs">
                      <thead className="border-b border-[#E3DDD2] bg-slate-50 text-[#52525B]">
                        <tr>
                          <th className="sticky left-0 z-20 bg-slate-50 px-4 py-2.5 shadow-[2px_0_6px_-2px_rgba(0,0,0,0.08)]">
                            Hạng
                          </th>
                          <th className="px-3 py-2.5">KOL / CTV</th>
                          <th className="px-3 py-2.5">Bậc</th>
                          <th className="px-3 py-2.5 text-right">Đơn</th>
                          <th className="px-4 py-2.5 text-right">Doanh số</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFEFEA]">
                        {leaderboard.slice(0, 5).map((row) => (
                          <tr
                            key={row.code}
                            className={`group hover:bg-slate-50 ${
                              row.code === data.affiliate.code ? 'bg-[#EFF6FF]/60 font-semibold' : ''
                            }`}
                          >
                            <td className="sticky left-0 z-10 bg-white px-4 py-2.5 font-mono font-bold shadow-[2px_0_6px_-2px_rgba(0,0,0,0.06)] group-hover:bg-slate-50">
                              #{row.rank}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.displayName}{' '}
                              <span className="font-mono text-[10px] text-[#52525B]">({row.code})</span>
                            </td>
                            <td className="px-3 py-2.5">{row.tierName}</td>
                            <td className="px-3 py-2.5 text-right font-mono">{row.deliveredOrders}</td>
                            <td className="px-4 py-2.5 text-right font-mono font-bold">{formatVND(row.totalRevenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* TAB 3: RÚT TIỀN */}
          {activeTab === 'payout' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-5 lg:col-span-5">
                <div className="rounded-2xl border border-[#1D4ED8]/25 bg-[#141413] p-5 text-white">
                  <p className="text-xs text-white/70">Số dư khả dụng để rút</p>
                  <p className="mt-1 font-mono text-3xl font-extrabold tabular-nums">
                    {formatVND(data.summary.available)}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-xs">
                    <div>
                      <p className="text-white/60">Đang chờ duyệt</p>
                      <p className="font-mono font-bold text-amber-300">{formatVND(data.summary.pending)}</p>
                    </div>
                    <div>
                      <p className="text-white/60">Đã thanh toán</p>
                      <p className="font-mono font-bold text-emerald-300">{formatVND(data.summary.paid)}</p>
                    </div>
                  </div>
                </div>

                <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:p-6">
                  <h2 className="flex items-center gap-2 font-display text-base font-bold text-[#141413]">
                    <CreditCard className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    Gửi yêu cầu rút hoa hồng
                  </h2>
                  <p className="mt-1 text-xs text-[#52525B]">
                    Tối thiểu 50.000₫ / lần. Tiền được chuyển khoản trực tiếp sau khi quản trị đối soát.
                  </p>
                  <form onSubmit={(e) => void handleRequestPayout(e)} className="mt-4 space-y-3 text-xs">
                    <div>
                      <label htmlFor="kol-payout-amount" className="block font-semibold text-[#141413]">
                        Số tiền muốn rút (₫)
                      </label>
                      <div className="mt-1 flex gap-2">
                        <input
                          id="kol-payout-amount"
                          type="number"
                          min={50000}
                          max={Math.max(50000, data.summary.available)}
                          step={10000}
                          value={payoutAmount}
                          onChange={(e) => setPayoutAmount(e.target.value)}
                          placeholder={`Tối đa ${formatVND(data.summary.available)}`}
                          className="h-10 flex-1 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3 font-mono font-semibold"
                        />
                        {data.summary.available >= 50000 && (
                          <button
                            type="button"
                            onClick={() => setPayoutAmount(String(data.summary.available))}
                            className="h-10 shrink-0 rounded-xl border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 font-bold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white"
                          >
                            Rút tối đa
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label htmlFor="kol-payout-bank" className="block font-semibold text-[#141413]">
                        Thông tin ngân hàng nhận tiền
                      </label>
                      <input
                        id="kol-payout-bank"
                        value={payoutBank}
                        onChange={(e) => setPayoutBank(e.target.value)}
                        placeholder="Ngân hàng · STK · Tên chủ tài khoản"
                        className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                      />
                    </div>
                    <div>
                      <label htmlFor="kol-payout-note" className="block font-semibold text-[#141413]">
                        Ghi chú (tùy chọn)
                      </label>
                      <input
                        id="kol-payout-note"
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
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      {submittingPayout ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu rút tiền'}
                    </button>
                  </form>
                </section>
              </div>

              <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:p-6 lg:col-span-7">
                <div className="flex flex-col gap-2 border-b border-[#E3DDD2] pb-3 sm:flex-row sm:items-start sm:justify-between">
                  <h2 className="min-w-0 flex-1 font-display text-base font-bold text-[#141413] break-words">
                    Lịch sử thanh toán &amp; yêu cầu rút tiền
                  </h2>
                  <span className="self-start font-mono text-xs text-[#52525B] sm:shrink-0">{data.payouts.length} giao dịch</span>
                </div>

                {data.payouts.length === 0 ? (
                  <p className="mt-5 rounded-xl border border-dashed border-[#E3DDD2] bg-[#FAF8F4] p-8 text-center text-xs text-[#52525B]">
                    Chưa có yêu cầu rút tiền nào. Khi số dư khả dụng đạt tối thiểu 50.000₫, bạn có thể gửi yêu cầu ở biểu mẫu bên cạnh.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5 text-xs">
                    {data.payouts.map((p) => (
                      <li
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-sm font-extrabold text-[#141413] tabular-nums">
                            {formatVND(p.amount)}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] font-medium text-[#52525B]">
                            {p.bankInfo}
                          </p>
                          {p.createdAt && (
                            <p className="mt-0.5 font-mono text-[10px] text-[#71717A]">
                              {new Date(p.createdAt).toLocaleString('vi-VN')}
                            </p>
                          )}
                        </div>
                        <span
                          className={`rounded-md px-2.5 py-1 text-[11px] font-bold ${
                            p.status === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : p.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {p.status === 'paid' ? 'Đã chuyển khoản' : p.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* TAB 4: MEDIA KIT */}
          {activeTab === 'mediakit' && (
            <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-col gap-3 border-b border-[#E3DDD2] pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="w-full min-w-0 flex-1">
                  <h2 className="flex items-start gap-2 font-display text-base font-bold text-[#141413] break-words">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                    <span className="min-w-0 flex-1">Kho Media Kit &amp; Caption mẫu (tự động gắn ?aff={data.affiliate.code})</span>
                  </h2>
                  <p className="mt-0.5 text-xs text-[#52525B] break-words">
                    Tải ảnh/video gốc từ SỢI STORE và sao chép nhanh kịch bản đăng TikTok / Facebook / Reels kèm link giới thiệu của bạn.
                  </p>
                </div>
                <span className="self-start rounded-lg bg-[#EFF6FF] px-2.5 py-1 font-mono text-xs font-bold text-[#1D4ED8] sm:shrink-0">
                  {mediaKit.length} tài nguyên
                </span>
              </div>

              {mediaKit.length === 0 ? (
                <div className="mt-5 rounded-xl border border-dashed border-[#E3DDD2] bg-[#FAF8F4] p-8 text-center text-xs text-[#52525B]">
                  <ImageIcon className="mx-auto h-8 w-8 text-[#A1A1AA]" aria-hidden="true" />
                  <p className="mt-2 font-semibold text-[#141413]">Kho Media Kit đang được cập nhật</p>
                  <p className="mt-1">
                    Bạn vẫn có thể lấy Link Bio hoặc Mã QR ở mục Tổng quan để gắn lên TikTok, Facebook và Instagram.
                  </p>
                </div>
              ) : (
                <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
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
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy Caption + Link
                          </button>
                          {asset.mediaUrl && (
                            <a
                              href={asset.mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E3DDD2] bg-white px-2.5 text-[11px] font-semibold text-[#141413] hover:border-[#141413]"
                            >
                              <Download className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                              Tải media
                            </a>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 5: CÀI ĐẶT */}
          {activeTab === 'settings' && (
            <div className="space-y-5">
              {/* Partner Tier & Milestones */}
              {activeTier && (
                <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:p-6">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex w-full min-w-0 flex-1 items-start gap-2">
                      <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                      <h2 className="min-w-0 flex-1 font-display text-base font-bold text-[#141413] break-words">
                        Hạng đối tác tháng: {activeTier.tierBadge} · Thực nhận {activeTier.effectiveRatePct}%
                      </h2>
                    </div>
                    <span className="self-start text-xs text-[#52525B] sm:shrink-0">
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
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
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
                </section>
              )}

              {/* Export CSV & Quick Account Actions */}
              <section className="flex flex-col gap-3 rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:flex-row sm:items-start sm:justify-between">
                <div className="w-full min-w-0 flex-1">
                  <h2 className="font-display text-sm font-bold text-[#141413] break-words">
                    Xuất sao kê đối soát &amp; Tạo mã mới
                  </h2>
                  <p className="mt-0.5 text-xs text-[#52525B] break-words">
                    Tải file CSV toàn bộ đơn hàng chuyển đổi hoặc đăng ký thêm tài khoản CTV / KOL mới.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportSettlementCsv}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3.5 text-xs font-semibold text-[#141413] hover:border-[#1D4ED8]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                    Xuất sao kê CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearSession();
                      setAuthTab('register');
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#1D4ED8]/35 bg-[#EFF6FF] px-3.5 text-xs font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white"
                  >
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Tạo mã KOL mới
                  </button>
                </div>
              </section>

              {/* Profile & Change Password Form */}
              <section className="rounded-2xl border border-[#E3DDD2] bg-white p-5 shadow-xs sm:p-6">
                <div className="flex items-center gap-2 border-b border-[#E4E4E0] pb-3">
                  <KeyRound className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#141413]">
                    Cập nhật hồ sơ &amp; đổi mật khẩu ({data.affiliate.code})
                  </h2>
                </div>
                <form
                  onSubmit={(e) => void handleSaveProfile(e)}
                  className="mt-4 grid grid-cols-1 gap-3.5 text-xs sm:grid-cols-2 lg:grid-cols-3"
                >
                  <div>
                    <label htmlFor="kol-edit-name" className="block font-semibold text-[#141413]">
                      Tên hiển thị
                    </label>
                    <input
                      id="kol-edit-name"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      required
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="kol-edit-email" className="block font-semibold text-[#141413]">
                      Email
                    </label>
                    <input
                      id="kol-edit-email"
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="kol-edit-phone" className="block font-semibold text-[#141413]">
                      SĐT / Zalo
                    </label>
                    <input
                      id="kol-edit-phone"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="kol-edit-bank" className="block font-semibold text-[#141413]">
                      Ngân hàng đối soát mặc định
                    </label>
                    <input
                      id="kol-edit-bank"
                      value={editBank}
                      onChange={(e) => setEditBank(e.target.value)}
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div>
                    <label htmlFor="kol-edit-pw" className="block font-semibold text-[#141413]">
                      Đổi mật khẩu mới
                    </label>
                    <input
                      id="kol-edit-pw"
                      type="password"
                      value={editPassword}
                      onChange={(e) => setEditPassword(e.target.value)}
                      placeholder="Để trống nếu giữ nguyên"
                      className="mt-1 h-10 w-full rounded-xl border border-[#E3DDD2] bg-[#FAF8F4] px-3"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 sm:col-span-2 lg:col-span-3">
                    <button
                      type="button"
                      onClick={() => {
                        clearSession();
                        setAuthTab('login');
                        notify('Đã đăng xuất khỏi cổng CTV / KOL.', 'info');
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      Đăng xuất tài khoản
                    </button>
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
            </div>
          )}
        </main>
      </div>

      {/* Mobile Fixed 5-Column Bottom Navigation Bar (< md) portaled to document.body matching /staff & /admin */}
      <BodyPortal>
        <nav
          aria-label="Điều hướng di động cổng KOL"
          className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-5 items-stretch border-t border-slate-200 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom,0px)] md:hidden"
        >
          {KOL_NAV_ITEMS.map((item) => {
            const Icon = getKolTabIcon(item.id);
            const active = activeTab === item.id;
            const badge = getKolTabBadge(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setActiveTab(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`relative flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10.5px] transition-colors ${
                  active ? 'font-bold text-[#0F172A]' : 'font-medium text-slate-500 active:text-slate-800'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-3 h-[2.5px] rounded-b-full bg-[#7c3aed]" aria-hidden="true" />
                )}
                <span
                  className={`relative inline-flex h-7 w-10 items-center justify-center rounded-xl transition-colors ${
                    active ? 'bg-[#7c3aed] text-white' : 'text-slate-500'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                  {badge > 0 && (
                    <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold leading-none text-white ring-1 ring-white tabular-nums">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
                <span className="w-full truncate text-center leading-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>
      </BodyPortal>
    </div>
  );
}
