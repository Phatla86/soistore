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
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useDemoMode } from '../contexts/DemoContext';
import { useI18n } from '../contexts/LanguageContext';
import type { Order } from '../types';
import {
  AffiliateStat,
  AffiliatePayoutRequest,
  computeAffiliateMonthlyTier,
  buildKolLeaderboard,
  buildAffiliateSettlementCsv,
  isDemoAffiliateRecord,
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
  const { isDemoMode } = useDemoMode();
  const { language, tr } = useI18n();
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
      notify(tr('Không thể tải danh sách KOL từ máy chủ.', 'Could not load KOL list from server.'), 'error');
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
      notify(tr('Vui lòng nhập tiêu đề và nội dung caption mẫu.', 'Please enter title and sample caption content.'), 'error');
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
        throw new Error(json.error || tr('Không thể lưu Media Kit.', 'Could not save Media Kit.'));
      }
      if (Array.isArray(json.items)) setMediaKit(json.items);
      if (user?.emailVerified) {
        await upsertKolMediaKitToFirestore(json.item).catch(() => {});
      }
      setMkTitle('');
      setMkUrl('');
      setMkSku('');
      setMkCaption('');
      notify(tr('Đã thêm tài nguyên Media Kit & Caption mẫu cho KOL (đã đồng bộ Cloud).', 'Added Media Kit & caption template for KOLs (Cloud synced).'), 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi lưu Media Kit.', 'Error saving Media Kit.'), 'error');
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
      if (!resp.ok) throw new Error(tr('Không thể xóa Media Kit.', 'Could not delete Media Kit.'));
      const json = (await resp.json().catch(() => ({}))) as { items?: KolMediaKitAsset[] };
      if (Array.isArray(json.items)) setMediaKit(json.items);
      if (user?.emailVerified) {
        await deleteKolMediaKitFromFirestore(id).catch(() => {});
      }
      notify(tr('Đã xóa tài nguyên Media Kit.', 'Deleted Media Kit asset.'), 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Lỗi xóa Media Kit.', 'Error deleting Media Kit.'), 'error');
    }
  };

  const handleManualCloudSync = async () => {
    if (!user?.emailVerified) {
      notify(tr('Vui lòng đăng nhập tài khoản Google quản trị để sao lưu Cloud.', 'Please sign in with an admin Google account for Cloud backup.'), 'error');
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
        tr(
          `Đã sao lưu ${synced.syncedCount} tài khoản KOL & ${synced.payoutsCount} yêu cầu rút tiền lên Cloud bền vững.`,
          `Backed up ${synced.syncedCount} KOL accounts & ${synced.payoutsCount} payout requests to Cloud.`,
        ),
        'success',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : tr('Không thể sao lưu dữ liệu KOL lên Cloud.', 'Could not back up KOL data to Cloud.'), 'error');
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
        notify(
          tr(
            `Đã đồng bộ đơn hàng KOL thành công (${res.matchedOrdersCount || 0} đơn khớp).`,
            `Synced KOL orders successfully (${res.matchedOrdersCount || 0} matched orders).`,
          ),
          'success',
        );
        if (user?.emailVerified) {
          void syncAffiliatesCloudBridge({ headers, canAccessKol: true }).catch(() => {});
        }
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || tr('Đồng bộ thất bại.', 'Sync failed.'), 'error');
      }
    } catch {
      notify(tr('Lỗi kết nối khi đồng bộ đơn hàng.', 'Connection error while syncing orders.'), 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeAffiliateCode(newCode);
    if (!cleanCode) {
      notify(tr('Vui lòng nhập mã CTV / KOL hợp lệ.', 'Please enter a valid affiliate / KOL code.'), 'error');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      notify(tr('Mật khẩu đăng nhập KOL cần tối thiểu 6 ký tự (hoặc để trống).', 'KOL login password must be at least 6 characters (or leave blank).'), 'error');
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
            notify(tr('Đã tạo KOL trên máy chủ nhưng chưa đồng bộ Cloud — hãy bấm "Sao lưu Cloud".', 'Created KOL on server but Cloud sync failed — click "Cloud Backup".'), 'info');
          }
        }
        notify(tr(`Đã tạo đối tác KOL ${cleanCode} thành công (đã lưu Cloud).`, `Created KOL partner ${cleanCode} successfully (saved to Cloud).`), 'success');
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
        notify(err.error || tr('Không thể tạo tài khoản KOL.', 'Could not create KOL account.'), 'error');
      }
    } catch {
      notify(tr('Lỗi kết nối khi tạo KOL.', 'Connection error while creating KOL.'), 'error');
    } finally {
      setAddingAffiliate(false);
    }
  };

  const handleUpdateCommissionRate = async (code: string) => {
    const val = Number(tempRate);
    if (isNaN(val) || val < 1 || val > 35) {
      notify(tr('Tỷ lệ hoa hồng gốc phải từ 1% đến 35%.', 'Base commission rate must be between 1% and 35%.'), 'error');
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
        notify(tr(`Đã cập nhật hoa hồng gốc cho ${code} thành ${val}%.`, `Updated base commission for ${code} to ${val}%.`), 'success');
        setEditingRateCode(null);
        await fetchKolData();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || tr('Không thể cập nhật tỷ lệ hoa hồng.', 'Could not update commission rate.'), 'error');
      }
    } catch {
      notify(tr('Lỗi cập nhật tỷ lệ hoa hồng.', 'Error updating commission rate.'), 'error');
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
        notify(tr(`Đã xóa đối tác KOL ${code}.`, `Deleted KOL partner ${code}.`), 'info');
        setConfirmDeleteCode(null);
        await fetchKolData();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || tr('Không thể xóa đối tác KOL.', 'Could not delete KOL partner.'), 'error');
      }
    } catch {
      notify(tr('Lỗi kết nối khi xóa đối tác KOL.', 'Connection error while deleting KOL partner.'), 'error');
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
          notify(tr('Đã xác nhận chuyển khoản hoa hồng & gửi thông báo cho CTV.', 'Confirmed commission transfer & notified affiliate.'), 'success');
        } else {
          notify(tr('Đã từ chối yêu cầu rút hoa hồng.', 'Rejected commission payout request.'), 'info');
        }
        await fetchKolData();
      } else {
        const err = await resp.json().catch(() => ({}));
        notify(err.error || tr('Không thể cập nhật yêu cầu rút tiền.', 'Could not update payout request.'), 'error');
      }
    } catch {
      notify(tr('Lỗi kết nối khi cập nhật yêu cầu.', 'Connection error while updating request.'), 'error');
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
    notify(tr(`Đã xuất file đối soát hoa hồng cho ${aff.code}.`, `Exported commission settlement CSV for ${aff.code}.`), 'success');
  };

  const affiliateList = Object.values(affiliates).filter(
    (a) => isDemoMode || !isDemoAffiliateRecord(a),
  );
  const leaderboard = buildKolLeaderboard(affiliateList, { includeDemo: isDemoMode });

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
          <h2 className="flex items-start gap-2 text-xl font-bold text-slate-900 break-words sm:text-2xl dark:text-zinc-100">
            <Award className="mt-0.5 h-6 w-6 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
            <span className="min-w-0 flex-1">{tr('Quản lý Đối tác KOL & Tiếp thị liên kết (Affiliate)', 'KOL Partners & Affiliate Management')}</span>
          </h2>
          <p className="mt-1 text-sm text-slate-500 break-words dark:text-zinc-400">
            {tr(
              'Giữ hoa hồng 7 ngày tránh đổi trả · Bậc thang tự động theo doanh số · Bảng xếp hạng & Thưởng nóng',
              '7-day commission hold against returns · Auto revenue tiers · Leaderboard & milestone bonuses',
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleManualCloudSync()}
            disabled={cloudSyncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-800 shadow-xs hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
            {cloudSyncing ? tr('Đang lưu Cloud...', 'Backing up...') : tr('Sao lưu Cloud', 'Cloud Backup')}
          </button>
          <button
            type="button"
            onClick={handleSyncOrders}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? tr('Đang đồng bộ...', 'Syncing...') : tr('Đồng bộ đơn hàng', 'Sync Orders')}
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#1E40AF]"
          >
            <Plus className="h-4 w-4" />
            {tr('Thêm KOL mới', 'Add New KOL')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex items-center gap-2 text-slate-500 text-xs dark:text-zinc-400">
            <Users className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
            <span>{tr('Tổng đối tác', 'Total Partners')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-zinc-100">{totalAffiliates}</p>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">{tr('KOL & CTV hoạt động', 'Active KOLs & affiliates')}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex items-center gap-2 text-slate-500 text-xs dark:text-zinc-400">
            <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>{tr('Doanh số KOL', 'KOL Revenue')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-zinc-100">{formatVND(totalReferredRevenue)}</p>
          <p className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">{tr('Đơn giao thành công', 'Delivered orders')}</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs dark:border-amber-500/35 dark:bg-amber-950/30">
          <div className="flex items-center gap-2 text-amber-700 text-xs font-medium dark:text-amber-300">
            <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <span>{tr('Đang giữ 7 ngày', '7-Day Hold')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-amber-900 tabular-nums dark:text-amber-200">{formatVND(totalHolding)}</p>
          <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">{tr('Chờ hết hạn đổi trả', 'Awaiting return window')}</p>
        </div>

        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 shadow-xs dark:border-blue-500/35 dark:bg-blue-950/30">
          <div className="flex items-center gap-2 text-blue-700 text-xs font-medium dark:text-blue-300">
            <CheckCircle2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>{tr('Đã mở khóa', 'Unlocked')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-blue-900 tabular-nums dark:text-blue-200">{formatVND(totalUnlocked)}</p>
          <p className="mt-0.5 text-[11px] text-blue-700 dark:text-blue-400">{tr('Sẵn sàng thanh toán', 'Ready for payout')}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex items-center gap-2 text-slate-500 text-xs dark:text-zinc-400">
            <DollarSign className="h-4 w-4 text-slate-600 dark:text-zinc-400" />
            <span>{tr('Đã thanh toán', 'Paid Out')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900 tabular-nums dark:text-zinc-100">{formatVND(totalPaid)}</p>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">{tr('Đã giải ngân', 'Disbursed')}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex items-center gap-2 text-slate-500 text-xs dark:text-zinc-400">
            <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            <span>{tr('Chờ duyệt rút', 'Pending Payouts')}</span>
          </div>
          <p className="mt-2 text-xl font-bold text-rose-600 tabular-nums dark:text-rose-400">{pendingPayoutsCount} {tr('yêu cầu', 'requests')}</p>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">{tr('Cần kế toán duyệt', 'Needs finance review')}</p>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 text-sm font-semibold dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setActiveSubTab('leaderboard')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'leaderboard'
              ? 'border-[#1D4ED8] text-[#1D4ED8] dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Award className="h-4 w-4" />
          {tr('Bảng xếp hạng & Thưởng mốc', 'Leaderboard & Bonuses')} ({leaderboard.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('affiliates')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'affiliates'
              ? 'border-[#1D4ED8] text-[#1D4ED8] dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Users className="h-4 w-4" />
          {tr('Danh sách CTV / KOL', 'Affiliates / KOLs')} ({affiliateList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('payouts')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'payouts'
              ? 'border-[#1D4ED8] text-[#1D4ED8] dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <DollarSign className="h-4 w-4" />
          {tr('Yêu cầu rút hoa hồng', 'Payout Requests')}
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
              ? 'border-[#1D4ED8] text-[#1D4ED8] dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <ShieldAlert className="h-4 w-4" />
          {tr('Đối soát từng đơn', 'Order Ledger')}
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab('media_kit')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 transition-colors ${
            activeSubTab === 'media_kit'
              ? 'border-[#1D4ED8] text-[#1D4ED8] dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100'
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
          <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50/70 to-indigo-50/40 p-5 shadow-xs dark:border-zinc-800 dark:from-zinc-900 dark:to-zinc-900">
            <h3 className="flex items-center gap-2 text-sm font-bold text-blue-950 dark:text-zinc-100">
              <TrendingUp className="h-4 w-4 text-[#1D4ED8] dark:text-indigo-400" />
              {tr('Chương trình Thưởng Nóng theo Mốc Đơn Hàng Thành Công', 'Milestone Bonus Program for Delivered Orders')}
            </h3>
            <p className="mt-1 text-xs text-blue-800 dark:text-zinc-400">
              {tr(
                'KOL đạt các mốc đơn hàng giao thành công sẽ tự động nhận thưởng nóng cộng thêm vào số dư đối soát.',
                'KOLs reaching delivered order milestones automatically earn bonus credits added to their settlement balance.',
              )}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {KOL_MILESTONE_BONUSES.map((m) => (
                <div key={m.targetOrders} className="rounded-xl border border-blue-200/80 bg-white p-3.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-950">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                      {m.badge}
                    </span>
                    <span className="font-mono text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                      +{formatVND(m.bonusAmount)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-semibold text-slate-900 dark:text-zinc-100">{m.title}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400">
                    {tr(`Mốc ${m.targetOrders} đơn giao thành công`, `${m.targetOrders} delivered orders milestone`)}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Leaderboard Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex flex-col gap-1 border-b border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 break-words dark:text-zinc-300">
                {tr('Bảng xếp hạng KOL tháng này', 'Monthly KOL Leaderboard')}
              </span>
              <span className="self-start text-xs text-slate-500 sm:shrink-0 dark:text-zinc-400">
                {tr('Tự động cập nhật theo doanh số chốt', 'Auto-updated by closed revenue')}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/75 text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{tr('Hạng', 'Rank')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Đối tác', 'Partner')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Bậc hoa hồng', 'Tier')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Số đơn chốt', 'Delivered')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Doanh số tháng', 'Monthly Sales')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Hoa hồng tích lũy', 'Total Commission')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Thưởng mốc', 'Milestone Bonus')}</th>
                    <th className="px-4 py-3 font-semibold text-center">{tr('Mốc tiếp theo', 'Next Milestone')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {leaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        {tr('Chưa có dữ liệu xếp hạng KOL.', 'No KOL leaderboard data yet.')}
                      </td>
                    </tr>
                  ) : (
                    leaderboard.map((item) => {
                      const rankLabel = `#${item.rank}`;
                      return (
                        <tr key={item.code} className="hover:bg-slate-50/60 dark:hover:bg-zinc-800/50 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-xs text-slate-800 tabular-nums dark:text-zinc-100">
                            <span
                              className={`inline-flex h-7 w-7 items-center justify-center rounded-md ${
                                item.rank === 1
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : item.rank <= 3
                                    ? 'bg-slate-200 text-slate-800 dark:bg-zinc-800 dark:text-zinc-200'
                                    : 'bg-slate-100 text-slate-600 dark:bg-zinc-900 dark:text-zinc-300'
                              }`}
                            >
                              {rankLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900 dark:text-zinc-100">{item.displayName}</p>
                            <p className="font-mono text-[11px] text-slate-400">{tr('Mã:', 'Code:')} {item.code}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                              {item.tierName}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-zinc-100">
                            {item.deliveredOrders}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                            {formatVND(item.totalRevenue)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-[#1D4ED8] dark:text-blue-400">
                            {formatVND(item.commissionTotal)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            +{formatVND(item.unlockedBonuses)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {item.nextMilestoneOrders !== null ? (
                              <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                                {tr(`Còn ${item.nextMilestoneOrders} đơn`, `${item.nextMilestoneOrders} orders left`)}
                              </span>
                            ) : (
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                {tr('Đạt mốc cao nhất', 'Top tier reached')}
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
                placeholder={tr('Tìm theo mã KOL, tên, SĐT, email...', 'Search by KOL code, name, phone, email...')}
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {tr(`Hiển thị ${filteredAffiliates.length} / ${affiliateList.length} đối tác`, `Showing ${filteredAffiliates.length} / ${affiliateList.length} partners`)}
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-800 dark:border-zinc-800 dark:text-zinc-300">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{tr('Mã & Đối tác', 'Code & Partner')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Liên hệ & STK', 'Contact & Bank')}</th>
                    <th className="px-4 py-3 font-semibold text-center">{tr('Tỷ lệ %', 'Rate %')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Đơn chốt', 'Orders')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Doanh số', 'Sales')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Đang giữ 7 ngày', '7-Day Hold')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Đã mở khóa', 'Unlocked')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Đã thanh toán', 'Paid Out')}</th>
                    <th className="px-4 py-3 font-semibold text-center">{tr('Thao tác', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {filteredAffiliates.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400 dark:text-zinc-500">
                        {tr('Không tìm thấy đối tác nào phù hợp.', 'No matching partners found.')}
                      </td>
                    </tr>
                  ) : (
                    filteredAffiliates.map((aff) => {
                      const baseRate = aff.baseCommissionRatePct ?? aff.commissionRatePct ?? 10;
                      const tier = computeAffiliateMonthlyTier(aff.revenueTotal || 0, baseRate);
                      const isEditingRate = editingRateCode === aff.code;
                      return (
                        <tr key={aff.code} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/50">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1D4ED8]/10 text-xs font-bold text-[#1D4ED8] dark:bg-blue-500/15 dark:text-blue-300">
                                {(aff.displayName || aff.code).charAt(0).toUpperCase()}
                              </span>
                              <div>
                                <p className="font-bold text-slate-900 dark:text-zinc-100">{aff.displayName || aff.code}</p>
                                <p className="font-mono text-[11px] text-[#1D4ED8] font-semibold dark:text-blue-400">{aff.code}</p>
                              </div>
                            </div>
                            <div className="mt-1">
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                                {tier.tierBadge}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-slate-800 dark:text-zinc-200">{aff.contactPhone || tr('Chưa có SĐT', 'No phone')}</p>
                            <p className="text-slate-400 text-[11px] dark:text-zinc-500">{aff.email || tr('Chưa có email', 'No email')}</p>
                            {aff.bankInfo && (
                              <p className="font-mono text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px] dark:text-zinc-400">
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
                                  className="h-7 w-14 rounded border border-slate-300 bg-white px-1 text-center font-mono text-xs text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                                  min={1}
                                  max={35}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUpdateCommissionRate(aff.code)}
                                  className="rounded bg-emerald-600 px-1.5 py-1 text-[10px] font-bold text-white hover:bg-emerald-700"
                                >
                                  {tr('Lưu', 'Save')}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingRateCode(null)}
                                  className="rounded border border-slate-300 px-1.5 py-1 text-[10px] text-slate-600 dark:border-zinc-700 dark:text-zinc-300"
                                >
                                  {tr('Hủy', 'Cancel')}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRateCode(aff.code);
                                  setTempRate(String(baseRate));
                                }}
                                title={tr('Bấm để chỉnh sửa tỷ lệ hoa hồng gốc', 'Click to edit base commission rate')}
                                className="rounded bg-blue-50 px-2 py-0.5 font-mono text-xs font-bold text-[#1D4ED8] hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60"
                              >
                                {tier.effectiveRatePct}%{tier.bonusRatePct > 0 ? ` (${baseRate}+${tier.bonusRatePct})` : ''}
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-800 dark:text-zinc-200">
                            {aff.orders || 0}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                            {formatVND(aff.revenueTotal || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                            {formatVND(aff.holdingCommissionTotal || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
                            {formatVND(aff.unlockedCommissionTotal || 0)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-zinc-400">
                            {formatVND(aff.commissionPaid || 0)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleExportCsv(aff)}
                                title={tr('Xuất sao kê đối soát CSV', 'Export settlement CSV')}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800"
                              >
                                <Download className="h-3.5 w-3.5 text-[#1D4ED8] dark:text-blue-400" />
                                {tr('Sao kê', 'Statement')}
                              </button>
                              {(isBootstrapAdmin || adminRoleTitle === 'manager') && (
                                confirmDeleteCode === aff.code ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteAffiliate(aff.code)}
                                      className="rounded bg-rose-600 px-2 py-1 text-[10px] font-bold text-white"
                                    >
                                      {tr('Xóa', 'Delete')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteCode(null)}
                                      className="rounded border border-slate-300 px-2 py-1 text-[10px] text-slate-600 dark:border-zinc-700 dark:text-zinc-300"
                                    >
                                      {tr('Hủy', 'Cancel')}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCode(aff.code)}
                                    className="rounded-md border border-rose-200 px-2 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-500/35 dark:text-rose-400 dark:hover:bg-rose-950/50"
                                  >
                                    {tr('Xóa', 'Delete')}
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
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <div className="flex flex-col gap-1 border-b border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 break-words dark:text-zinc-300">
                {tr('Danh sách yêu cầu rút hoa hồng', 'Commission payout requests')}
              </span>
              <span className="self-start text-xs text-slate-500 sm:shrink-0 dark:text-zinc-400">
                {tr('Tự động gửi thông báo khi xác nhận chuyển khoản', 'Automatically notifies KOL when transfer is confirmed')}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{tr('Thời gian', 'Date')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Đối tác', 'Partner')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Thông tin nhận tiền (STK)', 'Bank account details')}</th>
                    <th className="px-4 py-3 font-semibold text-right">{tr('Số tiền rút', 'Payout amount')}</th>
                    <th className="px-4 py-3 font-semibold text-center">{tr('Trạng thái', 'Status')}</th>
                    <th className="px-4 py-3 font-semibold text-center">{tr('Hành động', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {payoutRequests.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        {tr('Chưa có yêu cầu rút tiền nào.', 'No payout requests yet.')}
                      </td>
                    </tr>
                  ) : (
                    payoutRequests.map((p) => {
                      const isPending = p.status === 'pending';
                      const isPaid = p.status === 'paid';
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/50">
                          <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                            {p.createdAt ? new Date(p.createdAt).toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN') : 'N/A'}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900 dark:text-zinc-100">{p.displayName || p.affiliateCode}</p>
                            <p className="font-mono text-[11px] text-slate-400">{tr('Mã:', 'Code:')} {p.affiliateCode}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-800 dark:text-zinc-200">
                            {p.bankInfo || tr('Chưa cung cấp', 'Not provided')}
                            {p.note && <p className="text-[11px] text-slate-400 mt-0.5">{tr('Ghi chú:', 'Note:')} {p.note}</p>}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-sm text-slate-900 dark:text-zinc-100">
                            {formatVND(p.amount)}
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isPaid ? (
                              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                {tr('Đã chuyển khoản', 'Transferred')}
                              </span>
                            ) : p.status === 'rejected' ? (
                              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                                {tr('Đã từ chối', 'Rejected')}
                              </span>
                            ) : (
                              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                {tr('Chờ duyệt', 'Pending')}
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
                                  {tr('Đã chuyển', 'Mark paid')}
                                </button>
                                <button
                                  type="button"
                                  disabled={processingPayoutId === p.id}
                                  onClick={() => handleUpdatePayout(p.id, 'rejected')}
                                  className="inline-flex items-center gap-1 rounded border border-rose-300 bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-500/35 dark:bg-zinc-900 dark:text-rose-400 dark:hover:bg-rose-950/50"
                                >
                                  <XCircle className="h-3 w-3" />
                                  {tr('Từ chối', 'Reject')}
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
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <div className="flex flex-col gap-1 border-b border-slate-100 bg-slate-50 px-5 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-2 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 break-words dark:text-zinc-300">
              {tr('Chi tiết đối soát giữ 7 ngày & Chặn tự đặt đơn', '7-day hold ledger & anti-self-referral audit')}
            </span>
            <span className="self-start text-xs text-slate-500 sm:shrink-0 dark:text-zinc-400">
              {tr('Tự động về 0₫ nếu SĐT/Email người mua trùng KOL', 'Auto-zeroed (0₫) if buyer phone/email matches KOL')}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <tr>
                  <th className="px-4 py-3 font-semibold">{tr('Mã đơn', 'Order code')}</th>
                  <th className="px-4 py-3 font-semibold">{tr('Mã KOL', 'KOL code')}</th>
                  <th className="px-4 py-3 font-semibold text-right">{tr('Giá trị đơn', 'Order value')}</th>
                  <th className="px-4 py-3 font-semibold text-right">{tr('Hoa hồng', 'Commission')}</th>
                  <th className="px-4 py-3 font-semibold text-center">{tr('Giữ 7 ngày', '7-day hold')}</th>
                  <th className="px-4 py-3 font-semibold text-center">{tr('Kiểm soát tự mua', 'Self-order check')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                {affiliateList.flatMap((aff) =>
                  (aff.orderLedger || aff.recentOrders || []).map((row) => ({ affCode: aff.code, ...row })),
                ).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      {tr('Chưa có dữ liệu đơn hàng đối soát. Bấm "Đồng bộ đơn hàng" ở góc phải để cập nhật.', 'No reconciled order ledger yet. Click "Sync orders" at the top right to refresh.')}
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
                      <tr key={`${row.affCode}-${row.orderCode}`} className="hover:bg-slate-50/50 dark:hover:bg-zinc-800/50">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-zinc-100">#{row.orderCode}</td>
                        <td className="px-4 py-3 font-mono text-[#1D4ED8] font-semibold dark:text-blue-400">{row.affCode}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 dark:text-zinc-100">
                          {formatVND(row.orderTotal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatVND(row.commission)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {row.outcome === 'cancelled' ? (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-zinc-800 dark:text-zinc-300">
                              {tr('Đơn hủy (0₫)', 'Cancelled (0₫)')}
                            </span>
                          ) : row.holdingStatus === 'holding' ? (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                              {tr(`Đang giữ (${row.holdingDaysRemaining ?? 7} ngày)`, `Holding (${row.holdingDaysRemaining ?? 7}d)`)}
                            </span>
                          ) : row.outcome === 'earned' ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                              {tr('Đã mở khóa', 'Unlocked')}
                            </span>
                          ) : (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                              {tr('Đang giao', 'In transit')}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {row.isSelfReferral || row.selfReferralBlocked ? (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                              {tr('Chặn tự đặt (0₫)', 'Self-order blocked (0₫)')}
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                              {tr('Hợp lệ', 'Valid')}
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
          <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-zinc-100">
              <ImageIcon className="h-4 w-4 text-[#1D4ED8] dark:text-blue-400" />
              {tr('Thêm Media Kit & Kịch bản đăng bài', 'Add Media Kit & Caption Template')}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              {tr('KOL đăng nhập tại', 'KOLs signed in at')} <span className="font-mono">/kol</span> {tr('sẽ xem kho ảnh/video và sao chép caption kèm sẵn mã giới thiệu.', 'can browse photos/videos and copy captions pre-filled with their referral code.')}
            </p>
            <form onSubmit={(e) => void handleSaveMediaKit(e)} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-zinc-300">{tr('Tiêu đề chiến dịch / Sản phẩm *', 'Campaign / Product title *')}</label>
                <input
                  type="text"
                  required
                  value={mkTitle}
                  onChange={(e) => setMkTitle(e.target.value)}
                  placeholder={tr('VD: Lookbook Áo Boxy 280GSM Obsidian', 'e.g. Boxy Tee 280GSM Obsidian Lookbook')}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-zinc-300">{tr('Loại tài nguyên', 'Asset type')}</label>
                  <select
                    value={mkType}
                    onChange={(e) => setMkType(e.target.value as KolMediaKitAsset['mediaType'])}
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  >
                    <option value="image">{tr('Bộ ảnh sản phẩm', 'Product photo set')}</option>
                    <option value="video">{tr('Video Reels / TikTok', 'Reels / TikTok video')}</option>
                    <option value="pack">{tr('Bộ bài mẫu tổng hợp', 'Complete post bundle')}</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-zinc-300">{tr('Mã SKU (tuỳ chọn)', 'SKU code (optional)')}</label>
                  <input
                    type="text"
                    value={mkSku}
                    onChange={(e) => setMkSku(e.target.value.toUpperCase())}
                    placeholder="SOI-001"
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono uppercase text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-zinc-300">{tr('Link ảnh / Drive / Video', 'Photo / Drive / Video URL')}</label>
                <input
                  type="url"
                  value={mkUrl}
                  onChange={(e) => setMkUrl(e.target.value)}
                  placeholder="https://..."
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-zinc-300">{tr('Nội dung Caption mẫu *', 'Sample caption *')}</label>
                <textarea
                  required
                  rows={4}
                  value={mkCaption}
                  onChange={(e) => setMkCaption(e.target.value)}
                  placeholder={tr('Mặc form Boxy 280GSM lên cực đứng dáng, vải dày dặn mát...', 'Boxy 280GSM fit holds its silhouette cleanly, thick yet breathable fabric...')}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-zinc-300">{tr('Hashtags gợi ý', 'Suggested hashtags')}</label>
                <input
                  type="text"
                  value={mkHashtags}
                  onChange={(e) => setMkHashtags(e.target.value)}
                  placeholder="#SOIStudio #OOTD #HeavyweightTee"
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900 dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>
              <button
                type="submit"
                disabled={savingMediaKit}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#1D4ED8] text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {savingMediaKit ? tr('Đang lưu...', 'Saving...') : tr('Lưu vào Kho Media Kit KOL', 'Save to KOL Media Kit')}
              </button>
            </form>
          </section>

          <section className="space-y-3 lg:col-span-7">
            <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
              {tr(`Danh sách Media Kit đang chia sẻ (${mediaKit.length})`, `Shared Media Kit items (${mediaKit.length})`)}
            </h3>
            {mediaKit.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-400">
                {tr('Chưa có tài nguyên Media Kit nào. Hãy thêm mẫu đầu tiên ở bên trái.', 'No Media Kit assets yet. Add your first template on the left.')}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {mediaKit.map((asset) => (
                  <article key={asset.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-2xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-zinc-100">
                          {asset.mediaType === 'video' ? (
                            <VideoIcon className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
                          ) : asset.mediaType === 'pack' ? (
                            <Package className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
                          ) : (
                            <ImageIcon className="h-4 w-4 shrink-0 text-[#1D4ED8] dark:text-blue-400" />
                          )}
                          <span>{asset.title}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMediaKit(asset.id)}
                          aria-label={tr(`Xóa ${asset.title}`, `Delete ${asset.title}`)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {asset.productCode && (
                        <p className="mt-1 font-mono text-[10px] font-bold text-[#1D4ED8] dark:text-blue-400">SKU: {asset.productCode}</p>
                      )}
                      {asset.mediaUrl && asset.mediaType === 'image' && (
                        <div className="mt-2.5 h-32 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                          <img
                            src={asset.mediaUrl}
                            alt={asset.title}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <p className="mt-2.5 line-clamp-3 whitespace-pre-line text-slate-700 dark:text-zinc-300">{asset.captionTemplate}</p>
                      {asset.hashtags && (
                        <p className="mt-1.5 font-mono text-[10px] text-[#1D4ED8] dark:text-blue-400">{asset.hashtags}</p>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard
                            .writeText(`${asset.captionTemplate}\n\n${asset.hashtags}`)
                            .catch(() => {});
                          notify(tr('Đã sao chép Caption & Hashtags mẫu!', 'Copied sample caption & hashtags!'), 'success');
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                      >
                        <Copy className="h-3 w-3" />
                        {tr('Copy caption', 'Copy caption')}
                      </button>
                      {asset.mediaUrl && (
                        <a
                          href={asset.mediaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-[#1D4ED8] dark:border-blue-500/35 dark:bg-blue-950/40 dark:text-blue-300"
                        >
                          {tr('Mở file', 'Open file')}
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
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-zinc-800">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 dark:text-zinc-100">
                <Award className="h-5 w-5 text-[#1D4ED8] dark:text-blue-400" />
                {tr('Tạo mã KOL / Tiếp thị mới', 'Create new KOL / Affiliate code')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label={tr('Đóng biểu mẫu thêm KOL', 'Close add KOL form')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateAffiliate} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
                  {tr('Mã giới thiệu (KOL code) *', 'Referral code (KOL code) *')}
                </label>
                <input
                  type="text"
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  placeholder={tr('Ví dụ: KOL-HUYENMI, TIKTOK20', 'e.g. KOL-HUYENMI, TIKTOK20')}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs uppercase text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
                  {tr('Họ tên hoặc Kênh KOL *', 'Full name or KOL channel *')}
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={tr('Ví dụ: Huyền Mi Official', 'e.g. Huyen Mi Official')}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
                    {tr('Số điện thoại', 'Phone number')}
                  </label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="0912..."
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
                    {tr('Tỷ lệ hoa hồng (%)', 'Commission rate (%)')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={35}
                    value={newRate}
                    onChange={(e) => setNewRate(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
                  {tr('Email liên hệ', 'Contact email')}
                </label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="kol@gmail.com"
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
                  {tr('Tài khoản nhận hoa hồng (STK & Ngân hàng)', 'Payout bank account (Account # & Bank)')}
                </label>
                <input
                  type="text"
                  value={newBank}
                  onChange={(e) => setNewBank(e.target.value)}
                  placeholder={tr('Ví dụ: 1903... Techcombank - NGUYEN VAN A', 'e.g. 1903... Techcombank - NGUYEN VAN A')}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 dark:text-zinc-300">
                  {tr('Mật khẩu đăng nhập KOL (tuỳ chọn, ≥ 6 ký tự)', 'KOL login password (optional, ≥ 6 chars)')}
                </label>
                <input
                  type="password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder={tr('Để trống nếu KOL tự đặt sau tại /kol', 'Leave blank if KOL sets it later at /kol')}
                  className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:bg-zinc-950 dark:border-zinc-700 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 rounded-lg border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  {tr('Hủy', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={addingAffiliate}
                  className="flex-1 rounded-lg bg-[#1D4ED8] py-2.5 text-xs font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                >
                  {addingAffiliate ? tr('Đang tạo...', 'Creating...') : tr('Tạo KOL', 'Create KOL')}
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
