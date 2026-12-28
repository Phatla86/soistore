import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BellRing,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardList,
  Gift,
  Headphones,
  Layers,
  Lock,
  LogOut,
  Package,
  Printer,
  QrCode,
  RefreshCcw,
  RefreshCw,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tag,
  Users,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { Order, OrderStatus, PaymentStatus, ReturnRequestStatus } from '../types';
import {
  ADMIN_PERMISSION_SECTIONS,
  formatVND,
  getAllowedAdminSectionIds,
  ORDER_STATUS_LABELS,
} from '../utils/commerce';
import { computeEnhancedCodRisk } from '../utils/operationsPro';
import { getOrderStatusBadgeClass, ORDER_STATUS_SHORT_LABELS } from '../utils/adminMobile';
import { AdminArticlesTab } from './AdminArticlesTab';
import { AdminChecklistTab } from './AdminChecklistTab';
import { AdminExtensionsPanel } from './AdminExtensionsPanel';
import { AdminGiftCardsTab } from './AdminGiftCardsTab';
import { AdminHrWorkforceTab } from './AdminHrWorkforceTab';
import { AdminKolManagementTab } from './AdminKolManagementTab';
import { AdminPosTab } from './AdminPosTab';
import { AdminShopInfoTab } from './AdminShopInfoTab';
import { AdminWorkspacePanel } from './AdminWorkspacePanel';
import { BatchPrintModal } from './BatchPrintModal';
import { PackingProofModal } from './PackingProofModal';
import { PWAInstallButton } from './PWAControls';
import { QrOrderScannerModal } from './QrOrderScannerModal';
import {
  StaffAnalyticsPanel,
  StaffAuditPanel,
  StaffCrmPanel,
  StaffNotificationsPanel,
  StaffProductsPanel,
  StaffReviewsPanel,
  StaffSupportPanel,
  StaffUniformsPanel,
  StaffVouchersPanel,
} from './StaffGrantedPanels';
import { AdminSuite100Panel } from './suite100/AdminSuite100Panel';
import { ToastStack } from './ToastStack';

const RETURN_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  completed: 'Hoàn tất',
};

interface StaffPortalProps {
  onExitToStore: () => void;
  onGoAdmin?: () => void;
}

const SECTION_META: Record<
  string,
  { label: string; shortLabel: string; icon: typeof Package }
> = {
  analytics: { label: 'Doanh thu & Lợi nhuận', shortLabel: 'Doanh thu', icon: BarChart3 },
  orders: { label: 'Đơn hàng & Đóng gói', shortLabel: 'Đơn hàng', icon: Package },
  pos: { label: 'Bán tại quầy (POS)', shortLabel: 'POS', icon: ShoppingBag },
  returns: { label: 'Đổi size / Trả hàng', shortLabel: 'Đổi trả', icon: RefreshCcw },
  uniforms: { label: 'Đặt đồng phục & Sỉ', shortLabel: 'Đồng phục', icon: Layers },
  vouchers: { label: 'Voucher & Flash Sale', shortLabel: 'Voucher', icon: Tag },
  gift_cards: { label: 'Thẻ quà tặng', shortLabel: 'Thẻ quà', icon: Gift },
  kol: { label: 'Quản lý KOL / CTV', shortLabel: 'KOL/CTV', icon: Award },
  products: { label: 'Sản phẩm & Kho', shortLabel: 'SP & Kho', icon: Warehouse },
  articles: { label: 'Bài viết & Tạp chí', shortLabel: 'Tạp chí', icon: BookOpen },
  crm: { label: 'Khách hàng (CRM)', shortLabel: 'CRM', icon: Users },
  notifications: { label: 'Nhắc hàng & ZNS/Email', shortLabel: 'Nhắc hàng', icon: BellRing },
  reviews: { label: 'Đánh giá sản phẩm', shortLabel: 'Đánh giá', icon: Star },
  support: { label: 'Hỗ trợ & Tin nhanh', shortLabel: 'CSKH', icon: Headphones },
  checklist: { label: 'Checklist ca làm', shortLabel: 'Checklist', icon: ClipboardList },
  hr: { label: 'Nhân sự & Ca làm', shortLabel: 'Ca & Lương', icon: Shield },
  extensions: { label: 'Mở rộng & Workspace', shortLabel: 'Mở rộng', icon: Sparkles },
  audit: { label: 'Nhật ký quản trị', shortLabel: 'Nhật ký', icon: ClipboardList },
  shop: { label: 'Thông tin shop', shortLabel: 'Cài đặt', icon: Store },
};

export function StaffPortal({ onExitToStore, onGoAdmin }: StaffPortalProps) {
  const {
    authReady,
    user,
    profile,
    isAdmin,
    isBootstrapAdmin,
    adminRoleTitle,
    adminAllowedSections,
    refreshAdminPermissions,
    adminOrders,
    adminProducts,
    adminMembers,
    addAdminMember,
    removeAdminMember,
    returnRequests,
    uniformRequests,
    restockAlerts,
    shopInfo,
    signInWithGoogle,
    logout,
    updateOrderStatus,
    updateReturnRequestStatus,
    notify,
  } = useApp();

  // Compute exact dynamic tabs granted to the signed-in employee
  const allowedSectionIds = useMemo(
    () => getAllowedAdminSectionIds(adminRoleTitle, isBootstrapAdmin, adminAllowedSections),
    [adminRoleTitle, isBootstrapAdmin, adminAllowedSections],
  );

  const navItems = useMemo(
    () =>
      allowedSectionIds.map((id) => {
        const meta = SECTION_META[id] || {
          label: ADMIN_PERMISSION_SECTIONS.find((s) => s.id === id)?.label || id,
          shortLabel: id,
          icon: Package,
        };
        return { id, ...meta };
      }),
    [allowedSectionIds],
  );

  const [activeTab, setActiveTab] = useState<string>('');
  const [refreshingPerms, setRefreshingPerms] = useState(false);
  const [extSubTab, setExtSubTab] = useState<'extensions' | 'suite100' | 'workspace'>('extensions');
  const [searchQuery, setSearchQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<'active' | 'pending' | 'cod_risk' | 'shipping' | 'all'>('active');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [printOrders, setPrintOrders] = useState<Order[]>([]);
  const [qrOpen, setQrOpen] = useState(false);
  const [proofOrder, setProofOrder] = useState<Order | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyReturnId, setBusyReturnId] = useState<string | null>(null);

  // Keep activeTab strictly within currently granted permissions (handles live grant/revoke!)
  useEffect(() => {
    if (allowedSectionIds.length === 0) {
      if (activeTab !== '') setActiveTab('');
      return;
    }
    if (!activeTab || !allowedSectionIds.includes(activeTab)) {
      setActiveTab(allowedSectionIds.includes('orders') ? 'orders' : allowedSectionIds[0]);
    }
  }, [allowedSectionIds, activeTab]);

  // Auto-open scanned order from /staff?scan=ORDER_CODE (only if orders permission is granted)
  useEffect(() => {
    if (!authReady || !isAdmin || adminOrders.length === 0) return;
    if (!allowedSectionIds.includes('orders')) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const scanCode = (params.get('scan') || '').trim().toUpperCase();
      if (!scanCode) return;
      const found = adminOrders.find(
        (o) =>
          o.orderCode.toUpperCase() === scanCode ||
          (o.waybillCode || '').toUpperCase() === scanCode,
      );
      setActiveTab('orders');
      setOrderFilter('all');
      setSearchQuery(scanCode);
      if (found) {
        setProofOrder(found);
        notify(`Đã mở đơn ${found.orderCode} để xác nhận đóng gói.`, 'info');
      }
      params.delete('scan');
      const nextSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`,
      );
    } catch {
      // ignore URL errors
    }
  }, [authReady, isAdmin, adminOrders, allowedSectionIds, notify]);

  const codRiskMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeEnhancedCodRisk>>();
    for (const o of adminOrders) {
      map.set(o.id, computeEnhancedCodRisk(adminOrders, o));
    }
    return map;
  }, [adminOrders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adminOrders.filter((o) => {
      if (orderFilter === 'active' && (o.status === 'delivered' || o.status === 'cancelled')) return false;
      if (orderFilter === 'pending' && o.status !== 'pending') return false;
      if (orderFilter === 'shipping' && o.status !== 'shipping' && o.status !== 'confirmed') return false;
      if (orderFilter === 'cod_risk' && !codRiskMap.get(o.id)?.requiresCallConfirm) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        (o.waybillCode || '').toLowerCase().includes(q)
      );
    });
  }, [adminOrders, orderFilter, searchQuery, codRiskMap]);

  const pendingCount = useMemo(
    () => adminOrders.filter((o) => o.status === 'pending').length,
    [adminOrders],
  );
  const codRiskCount = useMemo(
    () => adminOrders.filter((o) => codRiskMap.get(o.id)?.requiresCallConfirm).length,
    [adminOrders, codRiskMap],
  );
  const pendingReturnsCount = useMemo(
    () => returnRequests.filter((r) => r.status === 'pending').length,
    [returnRequests],
  );
  const pendingUniformsCount = useMemo(
    () => uniformRequests.filter((r) => r.status === 'pending').length,
    [uniformRequests],
  );
  const waitingRestockCount = useMemo(
    () => restockAlerts.filter((a) => a.status === 'waiting').length,
    [restockAlerts],
  );

  const canOpenOwnerAdmin = isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager';
  const hasOrdersPermission = allowedSectionIds.includes('orders');

  const handleRefreshPermissions = async () => {
    setRefreshingPerms(true);
    try {
      await refreshAdminPermissions();
      notify('Đã đồng bộ lại danh sách quyền mới nhất từ hệ thống.', 'success');
    } finally {
      setRefreshingPerms(false);
    }
  };

  const handleQuickStatus = async (order: Order, nextStatus: OrderStatus, nextPay?: PaymentStatus) => {
    setBusyOrderId(order.id);
    try {
      await updateOrderStatus(
        order.id,
        nextStatus,
        nextPay || order.paymentStatus,
        order.trackingNote || '',
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleReturnTransition = async (reqId: string, nextStatus: ReturnRequestStatus) => {
    setBusyReturnId(reqId);
    try {
      await updateReturnRequestStatus(reqId, nextStatus, `Nhân viên ${profile?.displayName || user?.email || ''} cập nhật.`);
    } finally {
      setBusyReturnId(null);
    }
  };

  const toggleSelectOrder = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] text-sm font-medium text-slate-600">
        Đang tải không gian làm việc nhân viên...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#141413] px-4 py-12 text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1C1C1A] p-8 shadow-2xl">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#D9FF00] text-[#141413]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#D9FF00]">
            /staff · Không gian vận hành nội bộ
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-white">
            Cổng Nhân Viên
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Đăng nhập bằng email Google đã được Chủ sở hữu cấp quyền. Mọi chức năng bạn được phân quyền trong mục Nhân sự sẽ tự động mở khóa tại đây.
          </p>
          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-bold text-[#141413] transition-colors hover:bg-zinc-200"
          >
            Đăng nhập Google nhân viên
          </button>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <PWAInstallButton portal="staff" variant="teal" compact />
            <button
              type="button"
              onClick={onExitToStore}
              className="text-xs font-medium text-zinc-400 hover:text-white"
            >
              ← Quay lại cửa hàng khách
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F5F7] px-4 py-12 text-slate-900">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Shield className="mx-auto h-10 w-10 text-red-500" aria-hidden="true" />
          <h1 className="mt-4 font-display text-xl font-bold">Chưa được cấp quyền nhân viên</h1>
          <p className="mt-2 text-sm text-slate-600">
            Tài khoản <strong>{user.email}</strong> chưa có trong danh sách nhân sự SỢI STORE. Vui lòng gửi mã UID dưới đây cho quản lý để kích hoạt.
          </p>
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 break-all">
            UID: {user.uid}
          </p>
          <div className="mt-6 flex gap-2.5">
            <button
              type="button"
              onClick={logout}
              className="h-10 flex-1 rounded-lg bg-[#141413] text-xs font-semibold text-white"
            >
              Đăng xuất
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="h-10 flex-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
            >
              Về trang chủ
            </button>
          </div>
        </div>
      </div>
    );
  }

  const getTabBadge = (id: string): number => {
    if (id === 'orders') return pendingCount;
    if (id === 'returns') return pendingReturnsCount;
    if (id === 'uniforms') return pendingUniformsCount;
    if (id === 'notifications') return waitingRestockCount;
    return 0;
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-slate-900">
      <ToastStack />

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#141413] text-white">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9FF00] font-display text-sm font-black text-[#141413]">
              NV
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold leading-tight">
                {shopInfo.brandName} · Cổng Nhân Viên
              </p>
              <p className="truncate text-[10px] text-zinc-400">
                {profile?.displayName || user.displayName || user.email} ·{' '}
                {adminRoleTitle === 'staff'
                  ? 'Nhân viên vận hành'
                  : adminRoleTitle === 'manager'
                    ? 'Quản lý'
                    : 'Chủ sở hữu'}{' '}
                · {allowedSectionIds.length}/{ADMIN_PERMISSION_SECTIONS.length} quyền
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton portal="staff" variant="teal" compact />
            <button
              type="button"
              onClick={() => void handleRefreshPermissions()}
              disabled={refreshingPerms}
              title="Đồng bộ lại quyền mới nhất"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/20 px-2.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingPerms ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden lg:inline">Đồng bộ quyền</span>
            </button>
            {hasOrdersPermission && (
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D9FF00] px-3 text-xs font-bold text-[#141413] hover:bg-[#c8eb00]"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Quét mã đóng gói</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                window.history.pushState({}, '', '/cham-cong');
                window.dispatchEvent(new PopStateEvent('popstate'));
                window.scrollTo({ top: 0 });
              }}
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-white/20 px-3 text-xs font-semibold text-[#D9FF00] hover:bg-white/10 sm:inline-flex"
            >
              Chấm công
            </button>
            {canOpenOwnerAdmin && onGoAdmin && (
              <button
                type="button"
                onClick={onGoAdmin}
                className="hidden h-9 items-center gap-1.5 rounded-lg border border-white/20 px-3 text-xs font-semibold text-white hover:bg-white/10 sm:inline-flex"
              >
                Quản trị /admin
              </button>
            )}
            <button
              type="button"
              onClick={onExitToStore}
              aria-label="Về cửa hàng"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <Store className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={logout}
              aria-label="Đăng xuất"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout */}
      <div className="mx-auto max-w-[1440px] px-4 py-5 pb-24 sm:px-6 md:grid md:grid-cols-[240px_minmax(0,1fr)] md:gap-6 md:pb-8">
        {/* Desktop Sidebar (100% dynamic based on granted permissions) */}
        <aside className="hidden md:block">
          <nav aria-label="Điều hướng cổng nhân viên" className="sticky top-20 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const badge = getTabBadge(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#1D4ED8] text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-rose-500 text-white'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
            <p className="px-3 pt-3 text-[10px] leading-relaxed text-slate-500">
              Hiển thị chính xác <strong>{navItems.length}</strong> mục đã được cấp quyền trên tài khoản của bạn.
            </p>
          </nav>
        </aside>

        {/* Workspace Content */}
        <main className="min-w-0 space-y-4">
          {navItems.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <Shield className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
              <h1 className="mt-3 font-display text-base font-bold text-slate-900">
                Tài khoản chưa được cấp mục chức năng nào
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                Vui lòng liên hệ Chủ sở hữu để bật quyền truy cập, sau đó bấm nút &ldquo;Đồng bộ quyền&rdquo;.
              </p>
            </div>
          )}

          {/* Analytics (if granted) */}
          {activeTab === 'analytics' && allowedSectionIds.includes('analytics') && (
            <StaffAnalyticsPanel
              onJumpToProducts={
                allowedSectionIds.includes('products')
                  ? () => setActiveTab('products')
                  : undefined
              }
            />
          )}

          {/* Orders & Packing Tab */}
          {activeTab === 'orders' && allowedSectionIds.includes('orders') && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <div>
                  <h1 className="font-display text-lg font-extrabold text-slate-900">
                    Đơn hàng cần soạn &amp; đóng gói
                  </h1>
                  <p className="text-xs text-slate-500">
                    Chờ xác nhận: <strong className="text-slate-900">{pendingCount}</strong> · Cần gọi kiểm tra COD:{' '}
                    <strong className="text-amber-700">{codRiskCount}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = adminOrders.filter((o) => selectedIds.includes(o.id));
                        if (chosen.length > 0) setPrintOrders(chosen);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3 text-xs font-bold text-white hover:bg-[#1D4ED8]"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      In phiếu + checklist ({selectedIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQrOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-slate-900"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    Quét QR đơn
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['active', 'Đang xử lý'],
                    ['pending', `Chờ duyệt (${pendingCount})`],
                    ['cod_risk', `Cần gọi COD (${codRiskCount})`],
                    ['shipping', 'Đang giao'],
                    ['all', 'Tất cả'],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOrderFilter(key)}
                      className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                        orderFilter === key
                          ? 'border-[#141413] bg-[#141413] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm mã đơn, SĐT, vận đơn..."
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const risk = codRiskMap.get(order.id);
                  const checked = selectedIds.includes(order.id);
                  const busy = busyOrderId === order.id;
                  return (
                    <article
                      key={order.id}
                      className={`rounded-2xl border bg-white p-4 transition-colors ${
                        checked ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/25' : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectOrder(order.id)}
                            aria-label={`Chọn đơn ${order.orderCode}`}
                            className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#1D4ED8]"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-sm font-extrabold text-[#1D4ED8]">
                                {order.orderCode}
                              </span>
                              <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${getOrderStatusBadgeClass(order.status)}`}>
                                {ORDER_STATUS_SHORT_LABELS[order.status]}
                              </span>
                              {risk && risk.level !== 'low' && (
                                <span
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                                    risk.level === 'high'
                                      ? 'bg-red-100 text-red-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  COD {risk.level === 'high' ? 'rủi ro cao' : 'cần xác nhận'}
                                </span>
                              )}
                              {order.packingProofUrl && (
                                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <CheckCircle2 className="h-3 w-3" /> Đã chụp đóng gói
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-semibold text-slate-900">
                              {order.customerName} ·{' '}
                              <a href={`tel:${order.customerPhone}`} className="font-mono text-[#1D4ED8] hover:underline">
                                {order.customerPhone}
                              </a>
                            </p>
                            <p className="text-[11px] text-slate-500">{order.shippingAddress}</p>
                            {risk && risk.reasons.length > 0 && (
                              <p className="mt-1 text-[11px] text-amber-800">
                                Lưu ý: {risk.reasons[0]}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                            {formatVND(order.total)}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {order.paymentMethod === 'cod'
                              ? order.paymentStatus === 'paid'
                                ? 'COD (Đã TT)'
                                : 'Thu hộ COD'
                              : order.paymentStatus === 'paid'
                                ? 'Đã chuyển khoản'
                                : 'Chờ CK VietQR'}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 rounded-xl bg-slate-50 p-2.5 text-xs">
                        <ul className="space-y-1">
                          {order.items.map((item, idx) => (
                            <li key={idx} className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-800">
                                {item.name} · <span className="text-slate-500">{item.color}</span> ·{' '}
                                <strong className="font-mono">Size {item.size}</strong>
                              </span>
                              <span className="font-mono font-bold text-slate-900">×{item.quantity}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {order.status === 'pending' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleQuickStatus(order, 'confirmed')}
                            className="inline-flex h-8 items-center rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-bold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                          >
                            Xác nhận đơn
                          </button>
                        )}
                        {order.status === 'confirmed' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleQuickStatus(order, 'shipping')}
                            className="inline-flex h-8 items-center rounded-lg bg-indigo-600 px-3 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            Bàn giao vận chuyển
                          </button>
                        )}
                        {order.status === 'shipping' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleQuickStatus(order, 'delivered', 'paid')}
                            className="inline-flex h-8 items-center rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Đã giao thành công
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setProofOrder(order)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          Chụp đóng gói
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintOrders([order])}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900"
                        >
                          <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                          In phiếu nhặt
                        </button>
                        <span className="ml-auto text-[10px] text-slate-400">
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                    </article>
                  );
                })}
                {filteredOrders.length === 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                    Không có đơn hàng nào khớp bộ lọc hiện tại.
                  </div>
                )}
              </div>
            </section>
          )}

          {/* POS Tab */}
          {activeTab === 'pos' && allowedSectionIds.includes('pos') && (
            <AdminPosTab
              products={adminProducts}
              shopInfo={shopInfo}
              adminName={profile?.displayName || user.displayName || user.email || 'Thu ngân'}
              notify={notify}
            />
          )}

          {/* Returns Tab */}
          {activeTab === 'returns' && allowedSectionIds.includes('returns') && (
            <section className="space-y-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <h1 className="font-display text-lg font-extrabold text-slate-900">
                  Yêu cầu đổi size / trả hàng
                </h1>
                <p className="text-xs text-slate-500">
                  Kiểm tra tình trạng áo, xác nhận size còn kho và chuyển trạng thái hỗ trợ khách.
                </p>
              </div>
              {returnRequests.map((req) => (
                <div key={req.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#1D4ED8]">{req.orderCode}</p>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {req.customerName} · {req.customerPhone}
                      </p>
                      <p className="mt-1 text-slate-600">Lý do: {req.reason}</p>
                      {(req.requestedSize || req.itemSummary) && (
                        <p className="mt-0.5 font-medium text-indigo-700">
                          {req.itemSummary ? `${req.itemSummary} ` : ''}
                          {req.requestedSize ? `→ Size mong muốn: ${req.requestedSize}` : ''}
                        </p>
                      )}
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700">
                      {RETURN_STATUS_LABELS[req.status]}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {req.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          disabled={busyReturnId === req.id}
                          onClick={() => void handleReturnTransition(req.id, 'approved')}
                          className="h-8 rounded-lg bg-[#1D4ED8] px-3 font-bold text-white"
                        >
                          Duyệt đổi/trả
                        </button>
                        <button
                          type="button"
                          disabled={busyReturnId === req.id}
                          onClick={() => void handleReturnTransition(req.id, 'rejected')}
                          className="h-8 rounded-lg border border-red-200 bg-red-50 px-3 font-semibold text-red-700"
                        >
                          Từ chối
                        </button>
                      </>
                    )}
                    {req.status === 'approved' && (
                      <button
                        type="button"
                        disabled={busyReturnId === req.id}
                        onClick={() => void handleReturnTransition(req.id, 'completed')}
                        className="h-8 rounded-lg bg-emerald-600 px-3 font-bold text-white"
                      >
                        Đã nhận &amp; hoàn tất
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {returnRequests.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  Hiện chưa có yêu cầu đổi size hoặc trả hàng nào.
                </div>
              )}
            </section>
          )}

          {/* Full Products & Inventory (when granted 'products') */}
          {activeTab === 'products' && allowedSectionIds.includes('products') && (
            <StaffProductsPanel />
          )}

          {/* Uniforms / Wholesale */}
          {activeTab === 'uniforms' && allowedSectionIds.includes('uniforms') && (
            <StaffUniformsPanel />
          )}

          {/* Vouchers & Flash Sale */}
          {activeTab === 'vouchers' && allowedSectionIds.includes('vouchers') && (
            <StaffVouchersPanel />
          )}

          {/* Gift Cards */}
          {activeTab === 'gift_cards' && allowedSectionIds.includes('gift_cards') && (
            <AdminGiftCardsTab notify={notify} />
          )}

          {/* KOL / Affiliate */}
          {activeTab === 'kol' && allowedSectionIds.includes('kol') && (
            <AdminKolManagementTab
              orders={adminOrders}
              notify={notify}
              adminRoleTitle={adminRoleTitle}
              isBootstrapAdmin={isBootstrapAdmin}
            />
          )}

          {/* Articles / Journal */}
          {activeTab === 'articles' && allowedSectionIds.includes('articles') && (
            <AdminArticlesTab notify={notify} />
          )}

          {/* CRM */}
          {activeTab === 'crm' && allowedSectionIds.includes('crm') && (
            <StaffCrmPanel />
          )}

          {/* Notifications / Restock Alerts */}
          {activeTab === 'notifications' && allowedSectionIds.includes('notifications') && (
            <StaffNotificationsPanel />
          )}

          {/* Reviews Moderation */}
          {activeTab === 'reviews' && allowedSectionIds.includes('reviews') && (
            <StaffReviewsPanel />
          )}

          {/* Support Chat + Quick Replies */}
          {activeTab === 'support' && allowedSectionIds.includes('support') && (
            <StaffSupportPanel />
          )}

          {/* Daily Shift Checklist */}
          {activeTab === 'checklist' && allowedSectionIds.includes('checklist') && (
            <AdminChecklistTab />
          )}

          {/* HR Self-Service / Shifts / Payroll */}
          {activeTab === 'hr' && allowedSectionIds.includes('hr') && (
            <AdminHrWorkforceTab
              adminRoleTitle={adminRoleTitle}
              isBootstrapAdmin={isBootstrapAdmin}
              notify={notify}
              adminMembers={adminMembers}
              onSyncFirestoreAdmin={async (m) => {
                await addAdminMember(m);
              }}
              onRevokeFirestoreAdmin={async (targetUid, meta) => {
                await removeAdminMember(targetUid, meta);
              }}
            />
          )}

          {/* Extensions & Workspace (if explicitly granted by Owner) */}
          {activeTab === 'extensions' && allowedSectionIds.includes('extensions') && (
            <div className="space-y-4">
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setExtSubTab('extensions')}
                  className={`rounded-lg px-3 py-1.5 font-semibold ${extSubTab === 'extensions' ? 'bg-[#141413] text-[#D9FF00]' : 'text-slate-600'}`}
                >
                  Tính năng mở rộng
                </button>
                <button
                  type="button"
                  onClick={() => setExtSubTab('suite100')}
                  className={`rounded-lg px-3 py-1.5 font-semibold ${extSubTab === 'suite100' ? 'bg-[#141413] text-[#D9FF00]' : 'text-slate-600'}`}
                >
                  100 tính năng vận hành
                </button>
                <button
                  type="button"
                  onClick={() => setExtSubTab('workspace')}
                  className={`rounded-lg px-3 py-1.5 font-semibold ${extSubTab === 'workspace' ? 'bg-[#141413] text-[#D9FF00]' : 'text-slate-600'}`}
                >
                  Google Workspace
                </button>
              </div>
              {extSubTab === 'extensions' && <AdminExtensionsPanel />}
              {extSubTab === 'suite100' && <AdminSuite100Panel />}
              {extSubTab === 'workspace' && <AdminWorkspacePanel />}
            </div>
          )}

          {/* Audit Log (if explicitly granted by Owner) */}
          {activeTab === 'audit' && allowedSectionIds.includes('audit') && (
            <StaffAuditPanel />
          )}

          {/* Shop Info (if explicitly granted by Owner) */}
          {activeTab === 'shop' && allowedSectionIds.includes('shop') && (
            <AdminShopInfoTab />
          )}
        </main>
      </div>

      {/* Mobile One-Handed Quick Action Thumb Pill (compact, <= 12% viewport total with nav) */}
      {(allowedSectionIds.includes('orders') || allowedSectionIds.includes('products')) && (
        <div className="fixed bottom-16 right-3 z-30 flex items-center gap-1.5 md:hidden">
          {allowedSectionIds.includes('orders') && (
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label="Quét QR đơn hàng nhanh"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#141413] px-3.5 text-xs font-bold text-[#D9FF00] shadow-lg ring-1 ring-white/20 whitespace-nowrap"
            >
              <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
              Quét QR đơn
            </button>
          )}
          {allowedSectionIds.includes('products') && activeTab !== 'products' && (
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              aria-label="Mở nhanh kiểm kho sản phẩm"
              className="inline-flex h-10 items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 shadow-lg whitespace-nowrap"
            >
              <Warehouse className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
              Kho
            </button>
          )}
        </div>
      )}

      {/* Mobile Bottom Nav (scrollable horizontally so all granted permissions stay accessible!) */}
      <nav
        aria-label="Điều hướng di động nhân viên"
        className="fixed bottom-0 left-0 right-0 z-30 flex overflow-x-auto border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom,0px)] md:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex min-w-[68px] flex-1 flex-col items-center justify-center gap-0.5 px-2 py-2 text-[10px] font-semibold ${
                active ? 'text-[#1D4ED8]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <BatchPrintModal
        open={printOrders.length > 0}
        onClose={() => setPrintOrders([])}
        orders={printOrders}
        shopInfo={shopInfo}
      />
      <PackingProofModal
        open={Boolean(proofOrder)}
        order={proofOrder}
        onClose={() => setProofOrder(null)}
      />
      <QrOrderScannerModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        orders={adminOrders}
        onUpdateStatus={updateOrderStatus}
        onOpenInvoice={(order) => {
          setQrOpen(false);
          setPrintOrders([order]);
        }}
        onOpenPackingProof={(order) => {
          setQrOpen(false);
          setProofOrder(order);
        }}
      />
    </div>
  );
}
