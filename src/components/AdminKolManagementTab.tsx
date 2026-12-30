import React, { useState, useEffect } from 'react';
import { BodyPortal } from './BodyPortal';
import {
  Award,
  Users,
  DollarSign,
  TrendingUp,
  Clock,
  Download,
  Search,
  CheckCircle2,
  XCircle,
  Plus,
  RefreshCw,
  AlertCircle,
  ShieldAlert,
  Send,
  Calendar,
  Image as ImageIcon,
  Video as VideoIcon,
  Package,
  Copy,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { Order } from '../types';
import {
  AffiliateStat,
  AffiliatePayoutRequest,
  computeAffiliateMonthlyTier,
  buildKolLeaderboard,
  buildAffiliateSettlementCsv,
  KOL_MILESTONE_BONUSES,
  normalizeAffiliateCode,
} from '../utils/features';
import { formatVND, getOrderTimestampValue } from '../utils/commerce';
import {
  deleteAffiliateFromFirestore,
  deleteKolMediaKitFromFirestore,
  syncAffiliatesCloudBridge,
  syncKolMediaKitCloudBridge,
  upsertAffiliateBundleToFirestore,
  upsertAffiliatePayoutToFirestore,
  upsertKolMediaKitToFirestore,
} from '../lib/affiliateFirestore';
import type { KolMediaKitAsset } from '../utils/upgradeFeatures';

interface AdminKolManagementTabProps {
  orders: Order[];
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  adminRoleTitle: 'owner' | 'manager' | 'staff';
  isBootstrapAdmin: boolean;
}

export function AdminKolManagementTab({
  orders,
  notify,
  adminRoleTitle,
  isBootstrapAdmin,
}: AdminKolManagementTabProps) {
  const { getAdminAuthHeaders, user } = useApp();
  const [affiliates, setAffiliates] = useState<Record<string, AffiliateStat>>({});
  const [payoutRequests, setPayoutRequests] = useState<AffiliatePayoutRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSubTab, setActiveSubTab] = useState<'leaderboard' | 'affiliates' | 'payouts' | 'ledger' | 'media_kit'>('leaderboard');

  // KOL Media Kit & Caption Templates
  const [mediaKit, setMediaKit] = useState<KolMediaKitAsset[]>([]);
  const [mkTitle, setMkTitle] = useState('');
  const [mkType, setMkType] = useState<KolMediaKitAsset['mediaType']>('image');
  const [mkUrl, setMkUrl] = useState('');
  const [mkSku, setMkSku] = useState('');
  const [mkCaption, setMkCaption] = useState('');
  const [mkHashtags, setMkHashtags] = useState('#SOIStudio #AoThunHeavyweight #OOTD');
  const [savingMediaKit, setSavingMediaKit] = useState(false);

  // New affiliate modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newBank, setNewBank] = useState('');
  const [newRate, setNewRate] = useState('10');
  const [newPassword, setNewPassword] = useState('');
  const [addingAffiliate, setAddingAffiliate] = useState(false);

  // Quick edit commission rate
  const [editingRateCode, setEditingRateCode] = useState<string | null>(null);
  const [tempRate, setTempRate] = useState('');

  // Payout action & delete confirmation
  const [processingPayoutId, setProcessingPayoutId] = useState<string | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);

  const fetchKolData = async (withCloudSync = false) => {
    try {
      const headers = await getAdminAuthHeaders();
      if (withCloudSync && user?.emailVerified) {
        try {
          const synced = await syncAffiliatesCloudBridge({
            headers,
            canAccessKol: true,
          });
          setAffiliates(synced.affiliates || {});
          setPayoutRequests(synced.payoutRequests || []);
          return;
        } catch {
          // fallback to current server state if Firestore read/write fails transiently
        }
      }
      const [resp, mkResp] = await Promise.all([
        fetch('/api/features/affiliates', { headers }),
        fetch('/api/features/kol-media-kit'),
      ]);
      if (resp.ok) {
        const data = await resp.json();
        setAffiliates(data.affiliates || {});
        setPayoutRequests(data.payoutRequests || []);
      }
      if (mkResp.ok) {
        const mkJson = (await mkResp.json()) as { items?: KolMediaKitAsset[] };
        if (Array.isArray(mkJson.items)) setMediaKit(mkJson.items);
      }
      if (withCloudSync && user?.emailVerified) {
        void syncKolMediaKitCloudBridge({ headers })
          .then((merged) => {
            if (Array.isArray(merged) && merged.length > 0) setMediaKit(merged);
          })
          .catch(() => {});
      }
    } catch {
      notify('Không thể tải danh sách KOL từ máy chủ.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchKolData(true);
  }, []);

  const handleSaveMediaKit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mkTitle.trim() || !mkCaption.trim()) {
      notify('Vui lòng nhập tiêu đề và nội dung caption mẫu.', 'error');
      return;
    }
    setSavingMediaKit(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/kol-media-kit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          title: mkTitle.trim(),
          mediaType: mkType,
          mediaUrl: mkUrl.trim(),
          productCode: mkSku.trim(),
          captionTemplate: mkCaption.trim(),
          hashtags: mkHashtags.trim(),
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        item?: KolMediaKitAsset;
        items?: KolMediaKitAsset[];
        error?: string;
      };
      if (!resp.ok || !json.item) {
        throw new Error(json.error || 'Không thể lưu Media Kit.');
      }
      if (Array.isArray(json.items)) setMediaKit(json.items);
      if (user?.emailVerified) {
        await upsertKolMediaKitToFirestore(json.item).catch(() => {});
      }
      setMkTitle('');
      setMkUrl('');
      setMkSku('');
      setMkCaption('');
      notify('Đã thêm tài nguyên Media Kit & Caption mẫu cho KOL (đã đồng bộ Cloud).', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi lưu Media Kit.', 'error');
    } finally {
      setSavingMediaKit(false);
    }
  };

  const handleDeleteMediaKit = async (id: string) => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/kol-media-kit/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (!resp.ok) throw new Error('Không thể xóa Media Kit.');
      const json = (await resp.json().catch(() => ({}))) as { items?: KolMediaKitAsset[] };
      if (Array.isArray(json.items)) setMediaKit(json.items);
      if (user?.emailVerified) {
        await deleteKolMediaKitFromFirestore(id).catch(() => {});
      }
      notify('Đã xóa tài nguyên Media Kit.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi xóa Media Kit.', 'error');
    }
  };

  const handleManualCloudSync = async () => {
    if (!user?.emailVerified) {
      notify('Vui lòng đăng nhập tài khoản Google quản trị để sao lưu Cloud.', 'error');
      return;
    }
    setCloudSyncing(true);
    try {
      const headers = await getAdminAuthHeaders();
      const synced = await syncAffiliatesCloudBridge({
        headers,
        canAccessKol: true,
        pushAllLocal: true,
      });
      setAffiliates(synced.affiliates || {});
      setPayoutRequests(synced.payoutRequests || []);
      notify(
        `Đã sao lưu ${synced.syncedCount} tài khoản KOL & ${synced.payoutsCount} yêu cầu rút tiền lên Cloud bền vững.`,
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Không thể sao lưu dữ liệu KOL lên Cloud.', 'error');
    } finally {
      setCloudSyncing(false);
    }
  };

  const handleSyncOrders = async () => {
    setSyncing(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/affiliates/sync-orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          orders: orders.map((o) => {
            const ts = getOrderTimestampValue(o);
            const createdIso = ts > 0 ? new Date(ts).toISOString() : undefined;
            return {
              orderCode: o.orderCode,
              referralCode: o.referralCode,
              orderTotal: o.total,
              status: o.status,
              paymentStatus: o.paymentStatus,
              customerPhone: o.customerPhone,
              customerEmail: o.customerEmail,
              deliveredAt:
                o.status === 'delivered'
                  ? (typeof o.updatedAt === 'string' ? o.updatedAt : createdIso)
                  : undefined,
              createdAt: createdIso,
            };
          }),
        }),
      });
      if (resp.ok) {
        const res = await resp.json();
        setAffiliates(res.affiliates || {});
        notify(`Đã đồng bộ đơn hàng KOL thành công (${res.matchedOrdersCount || 0} đơn khớp).`, 'success');
        if (user?.emailVerified) {
          void syncAffiliatesCloudBridge({ headers, canAccessKol: true }).catch(() => {});
        }
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Đồng bộ thất bại.', 'error');
      }
    } catch {
      notify('Lỗi kết nối khi đồng bộ đơn hàng.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeAffiliateCode(newCode);
    if (!cleanCode) {
      notify('Vui lòng nhập mã CTV / KOL hợp lệ.', 'error');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      notify('Mật khẩu đăng nhập KOL cần tối thiểu 6 ký tự (hoặc để trống).', 'error');
      return;
    }
    setAddingAffiliate(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/features/affiliates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          code: cleanCode,
          displayName: newName.trim() || cleanCode,
          contactPhone: newPhone.trim(),
          email: newEmail.trim(),
          bankInfo: newBank.trim(),
          commissionRatePct: Number(newRate) || 10,
          ...(newPassword ? { password: newPassword } : {}),
        }),
      });
      if (resp.ok) {
        const res = (await resp.json().catch(() => ({}))) as {
          affiliate?: AffiliateStat;
          passwordHash?: string;
          verifiers?: { verifierHash?: string; emailVerifierHash?: string } | null;
        };
        if (user?.emailVerified && res.affiliate) {
          try {
            await upsertAffiliateBundleToFirestore(res.affiliate, {
              passwordHash: res.passwordHash,
              verifierHash: res.verifiers?.verifierHash,
              emailVerifierHash: res.verifiers?.emailVerifierHash,
              plaintextPassword: newPassword || undefined,
            });
          } catch {
            notify('Đã tạo KOL trên máy chủ nhưng chưa đồng bộ Cloud — hãy bấm "Sao lưu Cloud".', 'info');
          }
        }
        notify(`Đã tạo đối tác KOL ${cleanCode} thành công (đã lưu Cloud).`, 'success');
        setShowAddModal(false);
        setNewCode('');
        setNewName('');
        setNewPhone('');
        setNewEmail('');
        setNewBank('');
        setNewPassword('');
        await fetchKolData();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể tạo tài khoản KOL.', 'error');
      }
    } catch {
      notify('Lỗi kết nối khi tạo KOL.', 'error');
    } finally {
      setAddingAffiliate(false);
    }
  };

  const handleUpdateCommissionRate = async (code: string) => {
    const val = Number(tempRate);
    if (isNaN(val) || val < 1 || val > 35) {
      notify('Tỷ lệ hoa hồng gốc phải từ 1% đến 35%.', 'error');
      return;
    }
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/affiliates/${code}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ commissionRatePct: val }),
      });
      if (resp.ok) {
        const res = (await resp.json().catch(() => ({}))) as { affiliate?: AffiliateStat };
        if (user?.emailVerified && res.affiliate) {
          void upsertAffiliateBundleToFirestore(res.affiliate).catch(() => {});
        }
        notify(`Đã cập nhật hoa hồng gốc cho ${code} thành ${val}%.`, 'success');
        setEditingRateCode(null);
        await fetchKolData();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể cập nhật tỷ lệ hoa hồng.', 'error');
      }
    } catch {
      notify('Lỗi cập nhật tỷ lệ hoa hồng.', 'error');
    }
  };

  const handleDeleteAffiliate = async (code: string) => {
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/affiliates/${code}`, {
        method: 'DELETE',
        headers,
      });
      if (resp.ok) {
        const res = (await resp.json().catch(() => ({}))) as {
          deletedVerifiers?: { verifierHash?: string; emailVerifierHash?: string } | null;
          rejectedPendingPayouts?: number;
        };
        if (user?.emailVerified) {
          await deleteAffiliateFromFirestore(code, res.deletedVerifiers).catch(() => {});
          if (res.rejectedPendingPayouts && res.rejectedPendingPayouts > 0) {
            void syncAffiliatesCloudBridge({ headers, canAccessKol: true }).catch(() => {});
          }
        }
        notify(`Đã xóa đối tác KOL ${code}.`, 'info');
        setConfirmDeleteCode(null);
        await fetchKolData();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể xóa đối tác KOL.', 'error');
      }
    } catch {
      notify('Lỗi kết nối khi xóa đối tác KOL.', 'error');
    }
  };

  const handleUpdatePayout = async (id: string, status: 'paid' | 'rejected') => {
    setProcessingPayoutId(id);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch(`/api/features/affiliates/payouts/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ status }),
      });
      if (resp.ok) {
        const res = (await resp.json().catch(() => ({}))) as {
          payoutRequest?: AffiliatePayoutRequest;
          affiliate?: AffiliateStat | null;
        };
        if (user?.emailVerified) {
          if (res.payoutRequest) {
            void upsertAffiliatePayoutToFirestore(res.payoutRequest).catch(() => {});
          }
          if (res.affiliate) {
            void upsertAffiliateBundleToFirestore(res.affiliate).catch(() => {});
          }
        }
        if (status === 'paid') {
          notify('Đã xác nhận chuyển khoản hoa hồng & gửi thông báo cho CTV.', 'success');
        } else {
          notify('Đã từ chối yêu cầu rút hoa hồng.', 'info');
        }
        await fetchKolData();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || 'Không thể cập nhật yêu cầu rút tiền.', 'error');
      }
    } catch {
      notify('Lỗi kết nối khi cập nhật yêu cầu.', 'error');
    } finally {
      setProcessingPayoutId(null);
    }
  };

  const handleExportCsv = (aff: AffiliateStat) => {
    const csv = buildAffiliateSettlementCsv(aff);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sao-ke-kol-${aff.code}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(`Đã xuất file đối soát hoa hồng cho ${aff.code}.`, 'success');
  };

  const affiliateList = Object.values(affiliates);
  const leaderboard = buildKolLeaderboard(affiliateList);

  // Overall KPI stats
  const totalAffiliates = affiliateList.length;
  const totalReferredRevenue = affiliateList.reduce((s, a) => s + (a.revenueTotal || 0), 0);
  const totalCommission = affiliateList.reduce((s, a) => s + (a.commissionTotal || 0), 0);
  const totalHolding = affiliateList.reduce((s, a) => s + (a.holdingCommissionTotal || 0), 0);
  const totalUnlocked = affiliateList.reduce((s, a) => s + (a.unlockedCommissionTotal || 0), 0);
  const totalPaid = affiliateList.reduce((s, a) => s + (a.commissionPaid || 0), 0);
  const pendingPayoutsCount = payoutRequests.filter((p) => p.status === 'pending').length;

  const filteredAffiliates = affiliateList.filter((a) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      a.code.toLowerCase().includes(q) ||
      (a.displayName || '').toLowerCase().includes(q) ||
      (a.contactPhone || '').includes(q) ||
      (a.email || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Banner / Title */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="w-full min-w-0 flex-1">
          <h2 className="flex items-start gap-2 text-xl font-bold text-slate-900 break-words sm:text-2xl">
            <Award className="mt-0.5 h-6 w-6 shrink-0 text-[#1D4ED8]" />
            <span className="min-w-0 flex-1">Quản lý Đối tác KOL & Tiếp thị liên kết (Affiliate)</span>
          </h2>
          <p className="mt-1 text-sm text-slate-500 break-words">
            Giữ hoa hồng 7 ngày tránh đổi trả · Bậc thang tự động theo doanh số · Bảng xếp hạng & Thưởng nóng
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleManualCloudSync()}
            disabled={cloudSyncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-800 shadow-xs hover:bg-emerald-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
            {cloudSyncing ? 'Đang lưu Cloud...' : 'Sao lưu Cloud'}
          </button>
          <button
            type="button"
            onClick={handleSyncOrders}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Đang đồng bộ...' : 'Đồng bộ đơn hàng'}
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            Thêm KOL mới
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs">
            <Users className="h-4 w-4 text-[#1D4ED8]" />
            <span>Tổng đối tác</span>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">{totalAffiliates}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">KOL & CTV hoạt động</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            <span>Doanh số KOL</span>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">{formatVND(totalReferredRevenue)}</p>
          <p className="mt-0.5 text-[11px] text-emerald-600">Đơn giao thành công</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-amber-700 text-xs font-medium">
            <Clock className="h-4 w-4 text-amber-600" />
            <span>Đang giữ 7 ngày</span>
          </div>
          <p className="mt-2 text-xl font-bold text-amber-900 tabular-nums">{formatVND(totalHolding)}</p>
          <p className="mt-0.5 text-[11px] text-amber-700">Chờ hết hạn đổi trả</p>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 shadow-xs">
          <div className="flex items-center gap-2 text-blue-700 text-xs font-medium">
            <CheckCircle2 className="h-4 w-4 text-blue-600" />
            <span>Đã mở khóa</span>
          </div>
          <p className="mt-2 text-xl font-bold text-blue-900 tabular-nums">{formatVND(totalUnlocked)}</p>
          <p className="mt-0.5 text-[11px] text-blue-700">Sẵn sàng thanh toán</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs">
            <DollarSign className="h-4 w-4 text-slate-600" />
            <span>Đã thanh toán</span>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums">{formatVND(totalPaid)}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Đã giải ngân</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs">
            <AlertCircle className="h-4 w-4 text-rose-600" />
            <span>Chờ duyệt rút</span>
          </div>
          <p className="mt-2 text-xl font-bold text-rose-600 tabular-nums">{pendingPayoutsCount} yêu cầu</p>
          <p className="mt-0.5 text-[11px] text-slate-400">Cần kế toán duyệt</p>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 text-sm font-semibold">
        <button
          type="button"
          onClick={() => setActiveSubTab('leaderboard')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'leaderboard'
              ? 'border-[#1D4ED8] text-[#1D4ED8]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Award className="h-4 w-4" />
          Bảng xếp hạng & Thưởng mốc ({leaderboard.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('affiliates')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'affiliates'
              ? 'border-[#1D4ED8] text-[#1D4ED8]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <Users className="h-4 w-4" />
          Danh sách CTV / KOL ({affiliateList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('payouts')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'payouts'
              ? 'border-[#1D4ED8] text-[#1D4ED8]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <DollarSign className="h-4 w-4" />
          Yêu cầu rút hoa hồng
          {pendingPayoutsCount > 0 && (
            <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
              {pendingPayoutsCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('ledger')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'ledger'
              ? 'border-[#1D4ED8] text-[#1D4ED8]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          Đối soát từng đơn
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('media_kit')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'media_kit'
              ? 'border-[#1D4ED8] text-[#1D4ED8]'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
          Media Kit &amp; Caption ({mediaKit.length})
        </button>
      </div>

      {/* Tab 1: Leaderboard & Milestone Bonuses */}
      {activeSubTab === 'leaderboard' && (
        <div className="space-y-6">
          {/* Milestone Bonuses Showcase */}
          <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/70 to-indigo-50/40 p-5 shadow-xs">
            <h3 className="text-sm font-bold text-blue-950 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#1D4ED8]" />
              Chương trình Thưởng Nóng theo Mốc Đơn Hàng Thành Công
            </h3>
            <p className="mt-1 text-xs text-blue-800">
              KOL đạt các mốc đơn hàng giao thành công sẽ tự động nhận thưởng nóng cộng thêm vào số dư đối soát.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {KOL_MILESTONE_BONUSES.map((m) => (
                <div key={m.targetOrders} className="rounded-xl border border-blue-200/80 bg-white p-3.5 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-800">
                      {m.badge}
                    </span>
                    <span className="font-mono text-xs font-extrabold text-emerald-700">
                      +{formatVND(m.bonusAmount)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-slate-900">{m.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Mốc {m.targetOrders} đơn giao thành công</p>
                </div>
              ))}
            </div>
          </div>

          {/* Leaderboard Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-col gap-1 border-b border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 break-words">
                Bảng xếp hạng KOL tháng này
              </span>
              <span className="self-start text-xs text-slate-500 sm:shrink-0">
                Tự động cập nhật theo doanh số chốt
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/75 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Hạng</th>
                    <th className="px-4 py-3 font-semibold">Đối tác</th>
                    <th className="px-4 py-3 font-semibold">Bậc hoa hồng</th>
                    <th className="px-4 py-3 font-semibold text-right">Số đơn chốt</th>
                    <th className="px-4 py-3 font-semibold text-right">Doanh số tháng</th>
                    <th className="px-4 py-3 font-semibold text-right">Hoa hồng tích lũy</th>
                    <th className="px-4 py-3 font-semibold text-right">Thưởng mốc</th>
                    <th className="px-4 py-3 font-semibold text-center">Mốc tiếp theo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Chưa có dữ liệu xếp hạng KOL.
                      </td>
                    </tr>
                  ) : (
                    leaderboard.map((item) => {
                      const medal =
                        item.rank === 1 ? '🥇' : item.rank === 2 ? '🥈' : item.rank === 3 ? '🥉' : `#${item.rank}`;
                      return (
                        <tr key={item.code} className="hover:bg-slate-50/60 transition-colors">
                          <td className="px-4 py-3 font-bold text-sm text-slate-800">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-100">
                              {medal}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{item.displayName}</p>
                            <p className="font-mono text-[11px] text-slate-400">Mã: {item.code}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                              {item.tierName}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {item.deliveredOrders}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                            {formatVND(item.totalRevenue)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-[#1D4ED8]">
                            {formatVND(item.commissionTotal)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                            +{formatVND(item.unlockedBonuses)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {item.nextMilestoneOrders !== null ? (
                              <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                                Còn {item.nextMilestoneOrders} đơn
                              </span>
                            ) : (
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                                Đạt đỉnh 👑
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: All Affiliates List */}
      {activeSubTab === 'affiliates' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm theo mã KOL, tên, SĐT, email..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>
            <p className="text-xs text-slate-500">
              Hiển thị {filteredAffiliates.length} / {affiliateList.length} đối tác
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Mã & Đối tác</th>
                    <th className="px-4 py-3 font-semibold">Liên hệ & STK</th>
                    <th className="px-4 py-3 font-semibold text-center">Tỷ lệ %</th>
                    <th className="px-4 py-3 font-semibold text-right">Đơn chốt</th>
                    <th className="px-4 py-3 font-semibold text-right">Doanh số</th>
                    <th className="px-4 py-3 font-semibold text-right">Đang giữ 7 ngày</th>
                    <th className="px-4 py-3 font-semibold text-right">Đã mở khóa</th>
                    <th className="px-4 py-3 font-semibold text-right">Đã thanh toán</th>
                    <th className="px-4 py-3 font-semibold text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAffiliates.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        Không tìm thấy đối tác nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredAffiliates.map((aff) => {
                      const baseRate = aff.baseCommissionRatePct ?? aff.commissionRatePct ?? 10;
                      const tier = computeAffiliateMonthlyTier(aff.revenueTotal || 0, baseRate);
                      const isEditingRate = editingRateCode === aff.code;
                      return (
                        <tr key={aff.code} className="hover:bg-slate-50/50">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1D4ED8]/10 text-xs font-bold text-[#1D4ED8]">
                                {(aff.displayName || aff.code).charAt(0).toUpperCase()}
                              </span>
                              <div>
                                <p className="font-bold text-slate-900">{aff.displayName || aff.code}</p>
                                <p className="font-mono text-[11px] text-[#1D4ED8] font-semibold">{aff.code}</p>
                              </div>
                            </div>
                            <div className="mt-1">
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                {tier.tierBadge}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-800">{aff.contactPhone || 'Chưa có SĐT'}</p>
                            <p className="text-slate-400 text-[11px]">{aff.email || 'Chưa có email'}</p>
                            {aff.bankInfo && (
                              <p className="font-mono text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                                {aff.bankInfo}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isEditingRate ? (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  value={tempRate}
                                  onChange={(e) => setTempRate(e.target.value)}
                                  className="h-7 w-14 rounded border border-slate-300 px-1 text-center font-mono text-xs"
                                  min={1}
                                  max={35}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUpdateCommissionRate(aff.code)}
                                  className="rounded bg-emerald-600 px-1.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                                >
                                  Lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingRateCode(null)}
                                  className="rounded border border-slate-300 px-1.5 py-1 text-[10px] text-slate-600"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRateCode(aff.code);
                                  setTempRate(String(baseRate));
                                }}
                                title="Bấm để chỉnh sửa tỷ lệ hoa hồng gốc"
                                className="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-[#1D4ED8] hover:bg-blue-100"
                              >
                                {tier.effectiveRatePct}%{tier.bonusRatePct > 0 ? ` (${baseRate}+${tier.bonusRatePct})` : ''}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-800">
                            {aff.orders || 0}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900">
                            {formatVND(aff.revenueTotal || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-amber-700">
                            {formatVND(aff.holdingCommissionTotal || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-blue-700">
                            {formatVND(aff.unlockedCommissionTotal || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                            {formatVND(aff.commissionPaid || 0)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleExportCsv(aff)}
                                title="Xuất sao kê đối soát CSV"
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
                              >
                                <Download className="h-3.5 w-3.5 text-[#1D4ED8]" />
                                Sao kê
                              </button>
                              {(isBootstrapAdmin || adminRoleTitle === 'manager') && (
                                confirmDeleteCode === aff.code ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteAffiliate(aff.code)}
                                      className="rounded bg-rose-600 px-2 py-1 text-[10px] font-bold text-white"
                                    >
                                      Xóa
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCode(null)}
                                      className="rounded border border-slate-300 px-2 py-1 text-[10px] text-slate-600"
                                    >
                                      Hủy
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCode(aff.code)}
                                    className="rounded-md border border-rose-200 px-2 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                                  >
                                    Xóa
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Payout Requests */}
      {activeSubTab === 'payouts' && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-col gap-1 border-b border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 break-words">
                Danh sách yêu cầu rút hoa hồng
              </span>
              <span className="self-start text-xs text-slate-500 sm:shrink-0">
                Tự động gửi thông báo khi xác nhận chuyển khoản
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Thời gian</th>
                    <th className="px-4 py-3 font-semibold">Đối tác</th>
                    <th className="px-4 py-3 font-semibold">Thông tin nhận tiền (STK)</th>
                    <th className="px-4 py-3 font-semibold text-right">Số tiền rút</th>
                    <th className="px-4 py-3 font-semibold text-center">Trạng thái</th>
                    <th className="px-4 py-3 font-semibold text-center">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payoutRequests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        Chưa có yêu cầu rút tiền nào.
                      </td>
                    </tr>
                  ) : (
                    payoutRequests.map((p) => {
                      const isPending = p.status === 'pending';
                      const isPaid = p.status === 'paid';
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/50">
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                            {p.createdAt ? new Date(p.createdAt).toLocaleDateString('vi-VN') : 'N/A'}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900">{p.displayName || p.affiliateCode}</p>
                            <p className="font-mono text-[11px] text-slate-400">Mã: {p.affiliateCode}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-800">
                            {p.bankInfo || 'Chưa cung cấp'}
                            {p.note && <p className="text-[11px] text-slate-400 mt-0.5">Ghi chú: {p.note}</p>}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-sm text-slate-900">
                            {formatVND(p.amount)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isPaid ? (
                              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Đã chuyển khoản
                              </span>
                            ) : p.status === 'rejected' ? (
                              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                                Đã từ chối
                              </span>
                            ) : (
                              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                                Chờ duyệt
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isPending && (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={processingPayoutId === p.id}
                                  onClick={() => handleUpdatePayout(p.id, 'paid')}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Đã chuyển
                                </button>
                                <button
                                  type="button"
                                  disabled={processingPayoutId === p.id}
                                  onClick={() => handleUpdatePayout(p.id, 'rejected')}
                                  className="inline-flex items-center gap-1 rounded border border-rose-300 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                                >
                                  <XCircle className="h-3 w-3" />
                                  Từ chối
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Order Ledger & Anti-Self-Referral Audit */}
      {activeSubTab === 'ledger' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-col gap-1 border-b border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 break-words">
              Chi tiết đối soát giữ 7 ngày & Chặn tự đặt đơn
            </span>
            <span className="self-start text-xs text-slate-500 sm:shrink-0">
              Tự động về 0₫ nếu SĐT/Email người mua trùng KOL
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Mã đơn</th>
                  <th className="px-4 py-3 font-semibold">Mã KOL</th>
                  <th className="px-4 py-3 font-semibold text-right">Giá trị đơn</th>
                  <th className="px-4 py-3 font-semibold text-right">Hoa hồng</th>
                  <th className="px-4 py-3 font-semibold text-center">Giữ 7 ngày</th>
                  <th className="px-4 py-3 font-semibold text-center">Kiểm soát tự mua</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {affiliateList.flatMap((aff) =>
                  (aff.orderLedger || aff.recentOrders || []).map((row) => ({ affCode: aff.code, ...row })),
                ).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Chưa có dữ liệu đơn hàng đối soát. Bấm "Đồng bộ đơn hàng" ở góc phải để cập nhật.
                    </td>
                  </tr>
                ) : (
                  affiliateList
                    .flatMap((aff) =>
                      (aff.orderLedger || aff.recentOrders || []).map((row) => ({ affCode: aff.code, ...row })),
                    )
                    .sort((a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0))
                    .slice(0, 80)
                    .map((row) => (
                      <tr key={`${row.affCode}-${row.orderCode}`} className="hover:bg-slate-50/50">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900">#{row.orderCode}</td>
                        <td className="px-4 py-3 font-mono text-[#1D4ED8] font-semibold">{row.affCode}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                          {formatVND(row.orderTotal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700">
                          {formatVND(row.commission)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {row.outcome === 'cancelled' ? (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                              Đơn hủy (0₫)
                            </span>
                          ) : row.holdingStatus === 'holding' ? (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Đang giữ ({row.holdingDaysRemaining ?? 7} ngày)
                            </span>
                          ) : row.outcome === 'earned' ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              Đã mở khóa
                            </span>
                          ) : (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                              Đang giao
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {row.isSelfReferral || row.selfReferralBlocked ? (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                              Chặn tự đặt (0₫)
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Hợp lệ
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 5: KOL Media Kit & Caption Templates */}
      {activeSubTab === 'media_kit' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <ImageIcon className="h-4 w-4 text-[#1D4ED8]" />
              Thêm Media Kit &amp; Kịch bản đăng bài
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              KOL đăng nhập tại <span className="font-mono">/kol</span> sẽ thấy kho ảnh/video &amp; sao chép caption kèm sẵn mã giới thiệu chỉ với 1 chạm.
            </p>
            <form onSubmit={(e) => void handleSaveMediaKit(e)} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Tiêu đề chiến dịch / Sản phẩm *</label>
                <input
                  type="text"
                  required
                  value={mkTitle}
                  onChange={(e) => setMkTitle(e.target.value)}
                  placeholder="VD: Lookbook Áo Boxy 280GSM Obsidian"
                  className="h-9 w-full rounded-lg border border-slate-300 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Loại tài nguyên</label>
                  <select
                    value={mkType}
                    onChange={(e) => setMkType(e.target.value as KolMediaKitAsset['mediaType'])}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5"
                  >
                    <option value="image">Bộ ảnh sản phẩm</option>
                    <option value="video">Video Reels / TikTok</option>
                    <option value="pack">Bộ bài mẫu tổng hợp</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">Mã SKU (tuỳ chọn)</label>
                  <input
                    type="text"
                    value={mkSku}
                    onChange={(e) => setMkSku(e.target.value.toUpperCase())}
                    placeholder="SOI-001"
                    className="h-9 w-full rounded-lg border border-slate-300 px-3 font-mono uppercase"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Link ảnh / Drive / Video</label>
                <input
                  type="url"
                  value={mkUrl}
                  onChange={(e) => setMkUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-9 w-full rounded-lg border border-slate-300 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Nội dung Caption mẫu *</label>
                <textarea
                  required
                  rows={4}
                  value={mkCaption}
                  onChange={(e) => setMkCaption(e.target.value)}
                  placeholder="Mặc form Boxy 280GSM lên cực đứng dáng, vải dày dặn mát..."
                  className="w-full rounded-lg border border-slate-300 p-2.5"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">Hashtags gợi ý</label>
                <input
                  type="text"
                  value={mkHashtags}
                  onChange={(e) => setMkHashtags(e.target.value)}
                  placeholder="#SOIStudio #OOTD #HeavyweightTee"
                  className="h-9 w-full rounded-lg border border-slate-300 px-3"
                />
              </div>
              <button
                type="submit"
                disabled={savingMediaKit}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {savingMediaKit ? 'Đang lưu...' : 'Lưu vào Kho Media Kit KOL'}
              </button>
            </form>
          </section>

          <section className="space-y-3 lg:col-span-7">
            <h3 className="text-sm font-bold text-slate-900">
              Danh sách Media Kit đang chia sẻ ({mediaKit.length})
            </h3>
            {mediaKit.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
                Chưa có tài nguyên Media Kit nào. Hãy thêm mẫu đầu tiên ở bên trái.
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {mediaKit.map((asset) => (
                  <article key={asset.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xs">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          {asset.mediaType === 'video' ? (
                            <VideoIcon className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
                          ) : asset.mediaType === 'pack' ? (
                            <Package className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
                          ) : (
                            <ImageIcon className="h-4 w-4 shrink-0 text-[#1D4ED8]" />
                          )}
                          <span>{asset.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMediaKit(asset.id)}
                          aria-label={`Xóa ${asset.title}`}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {asset.productCode && (
                        <p className="mt-1 font-mono text-[10px] font-bold text-[#1D4ED8]">SKU: {asset.productCode}</p>
                      )}
                      {asset.mediaUrl && asset.mediaType === 'image' && (
                        <div className="mt-2.5 h-32 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                          <img
                            src={asset.mediaUrl}
                            alt={asset.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <p className="mt-2.5 line-clamp-3 whitespace-pre-line text-slate-700">{asset.captionTemplate}</p>
                      {asset.hashtags && (
                        <p className="mt-1.5 font-mono text-[10px] text-[#1D4ED8]">{asset.hashtags}</p>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard
                            .writeText(`${asset.captionTemplate}\n\n${asset.hashtags}`)
                            .catch(() => {});
                          notify('Đã sao chép Caption & Hashtags mẫu!', 'success');
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900"
                      >
                        <Copy className="h-3 w-3" />
                        Copy caption
                      </button>
                      {asset.mediaUrl && (
                        <a
                          href={asset.mediaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-[#1D4ED8]"
                        >
                          Mở file
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Modal: Add new KOL */}
      {showAddModal && (
        <BodyPortal>
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Award className="h-5 w-5 text-[#1D4ED8]" />
                Tạo mã KOL / Tiếp thị mới
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateAffiliate} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mã giới thiệu (KOL code) *
                </label>
                <input
                  type="text"
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  placeholder="Ví dụ: KOL-HUYENMI, TIKTOK20"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs uppercase focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Họ tên hoặc Kênh KOL *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ví dụ: Huyền Mi Official"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại
                  </label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="0912..."
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tỷ lệ hoa hồng (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={35}
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-xs focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email liên hệ
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="kol@gmail.com"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tài khoản nhận hoa hồng (STK & Ngân hàng)
                </label>
                <input
                  type="text"
                  value={newBank}
                  onChange={(e) => setNewBank(e.target.value)}
                  placeholder="Ví dụ: 1903... Techcombank - NGUYEN VAN A"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mật khẩu đăng nhập KOL (tuỳ chọn, ≥ 6 ký tự)
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Để trống nếu KOL tự đặt sau tại /kol"
                  className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 rounded-lg border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={addingAffiliate}
                  className="flex-1 rounded-lg bg-[#1D4ED8] py-2.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {addingAffiliate ? 'Đang tạo...' : 'Tạo KOL'}
                </button>
              </div>
            </form>
          </div>
        </div>
        </BodyPortal>
      )}
    </div>
  );
}
