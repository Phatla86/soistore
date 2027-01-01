import { useEffect, useMemo, useRef, useState } from 'react';
import { BodyPortal } from './BodyPortal';
import {
  Award,
  BarChart3,
  BellRing,
  BookOpen,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  Gift,
  Headphones,
  Layers,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Package,
  Printer,
  QrCode,
  RefreshCcw,
  RefreshCw,
  Search,
  Shield,
  ShoppingBag,
  Star,
  Store,
  Tag,
  User,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useI18n } from '../contexts/LanguageContext';
import type { Order, OrderStatus, PaymentStatus, ReturnRequestStatus } from '../types';
import {
  ADMIN_PERMISSION_SECTIONS,
  formatVND,
  getAllowedAdminSectionIds,
  ORDER_STATUS_LABELS,
} from '../utils/commerce';
import { computeEnhancedCodRisk } from '../utils/operationsPro';
import {
  getAdminBottomTabShortLabel,
  getOrderStatusBadgeClass,
  getOrderStatusDotClass,
  ORDER_STATUS_SHORT_LABELS,
  partitionMobileBottomNav,
  STAFF_MOBILE_MORE_ORDER,
  STAFF_MOBILE_PRIMARY_IDS,
} from '../utils/adminMobile';
import { MobileSheet } from './MobileSheet';
import { AdminRealtimeAlertsButton } from './AdminCommandAndAlerts';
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
import { ShippingLabelA6Modal } from './ShippingLabelA6Modal';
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
import { LanguageToggle } from './LanguageToggle';
import { PortalLoginView } from './PortalLoginView';
import { PortalThemeToggle } from './PortalThemeToggle';
import { ToastStack } from './ToastStack';

const RETURN_STATUS_LABELS_EN: Record<ReturnRequestStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  completed: 'Completed',
};

const RETURN_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  completed: 'Hoàn tất',
};

const ORDER_STATUS_LABELS_EN: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipping: 'Shipping',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

interface StaffPortalProps {
  onExitToStore: () => void;
  onGoAdmin?: () => void;
}

const SECTION_META: Record<
  string,
  { label: string; labelEn: string; shortLabel: string; shortLabelEn: string; icon: typeof Package }
> = {
  analytics: { label: 'Doanh thu & Lợi nhuận', labelEn: 'Revenue & Profit', shortLabel: 'Doanh thu', shortLabelEn: 'Revenue', icon: BarChart3 },
  orders: { label: 'Đơn hàng & Đóng gói', labelEn: 'Orders & Packing', shortLabel: 'Đơn hàng', shortLabelEn: 'Orders', icon: Package },
  pos: { label: 'Bán tại quầy (POS)', labelEn: 'POS Terminal', shortLabel: 'POS', shortLabelEn: 'POS', icon: ShoppingBag },
  returns: { label: 'Đổi size / Trả hàng', labelEn: 'Returns & Exchanges', shortLabel: 'Đổi trả', shortLabelEn: 'Returns', icon: RefreshCcw },
  uniforms: { label: 'Đặt đồng phục & Sỉ', labelEn: 'Uniforms & Wholesale', shortLabel: 'Đồng phục', shortLabelEn: 'Uniforms', icon: Layers },
  vouchers: { label: 'Voucher & Flash Sale', labelEn: 'Vouchers & Flash Sale', shortLabel: 'Voucher', shortLabelEn: 'Vouchers', icon: Tag },
  gift_cards: { label: 'Thẻ quà tặng', labelEn: 'Gift Cards', shortLabel: 'Thẻ quà', shortLabelEn: 'Gift Cards', icon: Gift },
  kol: { label: 'Quản lý KOL / CTV', labelEn: 'KOL & Affiliates', shortLabel: 'KOL/CTV', shortLabelEn: 'KOL', icon: Award },
  products: { label: 'Sản phẩm & Kho', labelEn: 'Products & Stock', shortLabel: 'Kho', shortLabelEn: 'Stock', icon: Warehouse },
  articles: { label: 'Bài viết & Tạp chí', labelEn: 'Articles & Journal', shortLabel: 'Tạp chí', shortLabelEn: 'Journal', icon: BookOpen },
  crm: { label: 'Khách hàng (CRM)', labelEn: 'Customers (CRM)', shortLabel: 'Khách hàng', shortLabelEn: 'CRM', icon: Users },
  notifications: { label: 'Nhắc hàng & ZNS/Email', labelEn: 'Alerts & ZNS/Email', shortLabel: 'Nhắc hàng', shortLabelEn: 'Alerts', icon: BellRing },
  reviews: { label: 'Đánh giá sản phẩm', labelEn: 'Product Reviews', shortLabel: 'Đánh giá', shortLabelEn: 'Reviews', icon: Star },
  support: { label: 'Hỗ trợ & Tin nhanh', labelEn: 'Support & Replies', shortLabel: 'Chat', shortLabelEn: 'Chat', icon: Headphones },
  checklist: { label: 'Checklist ca làm', labelEn: 'Shift Checklist', shortLabel: 'Checklist', shortLabelEn: 'Checklist', icon: ClipboardList },
  hr: { label: 'Nhân sự & Ca làm', labelEn: 'Team & Shifts', shortLabel: 'Nhân sự', shortLabelEn: 'Team', icon: Shield },
  extensions: { label: 'Mở rộng & Workspace', labelEn: 'Extensions & Workspace', shortLabel: 'Mở rộng', shortLabelEn: 'Apps', icon: LayoutGrid },
  audit: { label: 'Nhật ký quản trị', labelEn: 'Audit Log', shortLabel: 'Nhật ký', shortLabelEn: 'Audit', icon: ClipboardList },
  shop: { label: 'Thông tin shop', labelEn: 'Shop Settings', shortLabel: 'Cài đặt', shortLabelEn: 'Settings', icon: Store },
};

export function StaffPortal({ onExitToStore, onGoAdmin }: StaffPortalProps) {
  const { language, t, tr } = useI18n();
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
    getAdminAuthHeaders,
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
    inAppNotifications,
    markInAppNotificationsRead,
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
        const meta = SECTION_META[id];
        if (!meta) {
          const fallbackLabel = ADMIN_PERMISSION_SECTIONS.find((s) => s.id === id)?.label || id;
          return { id, label: fallbackLabel, shortLabel: id, icon: Package };
        }
        return {
          id,
          label: language === 'en' ? meta.labelEn : meta.label,
          shortLabel: language === 'en' ? meta.shortLabelEn : meta.shortLabel,
          icon: meta.icon,
        };
      }),
    [allowedSectionIds, language],
  );

  const [activeTab, setActiveTab] = useState<string>('');
  const [hrSubTabTarget, setHrSubTabTarget] = useState<'ot' | 'payroll' | undefined>(undefined);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const scrollContentToTop = () => {
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);
  const [refreshingPerms, setRefreshingPerms] = useState(false);
  const [extSubTab, setExtSubTab] = useState<'extensions' | 'suite100' | 'workspace'>('extensions');
  const [searchQuery, setSearchQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<'active' | 'pending' | 'cod_risk' | 'shipping' | 'all'>('active');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [printOrders, setPrintOrders] = useState<Order[]>([]);
  const [labelA6Orders, setLabelA6Orders] = useState<Order[]>([]);
  const [qrOpen, setQrOpen] = useState(false);
  const [proofOrder, setProofOrder] = useState<Order | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyReturnId, setBusyReturnId] = useState<string | null>(null);

  const filteredSidebarItems = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return navItems;
    return navItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.shortLabel.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q),
    );
  }, [navItems, sidebarSearch]);

  const activeNavMeta = useMemo(
    () => navItems.find((item) => item.id === activeTab) || navItems[0],
    [navItems, activeTab],
  );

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
        notify(
          tr(
            `Đã mở đơn ${found.orderCode} để xác nhận đóng gói.`,
            `Opened order ${found.orderCode} to verify packing.`,
          ),
          'info',
        );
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
  }, [authReady, isAdmin, adminOrders, allowedSectionIds, notify, tr]);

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
      notify(
        tr(
          'Đã đồng bộ lại danh sách quyền mới nhất từ hệ thống.',
          'Permissions synced with the latest settings.',
        ),
        'success',
      );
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
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5F7] text-sm font-medium text-slate-600 dark:bg-zinc-950 dark:text-zinc-400">
        {tr('Đang tải không gian làm việc nhân viên...', 'Loading staff workspace...')}
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <ToastStack />
        <PortalLoginView
          title={t('portal.staffTitle')}
          subtitle={t('portal.staffSubtitle')}
          brandName={shopInfo.brandName || 'SỢI STORE'}
          onExitToStore={onExitToStore}
          footerSlot={<PWAInstallButton portal="staff" variant="light" compact iconOnlyOnMobile={false} />}
        >
          <button
            type="button"
            onClick={signInWithGoogle}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
          >
            <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {t('common.signInWithGoogle')}
          </button>
        </PortalLoginView>
      </>
    );
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F5F7] px-4 py-12 text-slate-900 dark:bg-zinc-950 dark:text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          <Shield className="mx-auto h-10 w-10 text-red-500" aria-hidden="true" />
          <h1 className="mt-4 font-display text-xl font-bold">
            {tr('Chưa được cấp quyền nhân viên', 'Staff Access Not Granted')}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
            {language === 'vi' ? (
              <>
                Tài khoản <strong>{user.email}</strong> chưa có trong danh sách nhân sự SỢI STORE. Vui lòng gửi mã UID dưới đây cho quản lý để kích hoạt.
              </>
            ) : (
              <>
                Account <strong>{user.email}</strong> is not yet listed as staff for {shopInfo.brandName || 'SỢI STORE'}. Please share the UID below with your manager to activate access.
              </>
            )}
          </p>
          <p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs text-slate-700 break-all dark:bg-zinc-800 dark:text-zinc-200">
            UID: {user.uid}
          </p>
          <div className="mt-6 flex gap-2.5">
            <button
              type="button"
              onClick={logout}
              className="h-10 flex-1 rounded-lg bg-[#141413] text-xs font-semibold text-white hover:bg-black dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
            >
              {t('common.signOut')}
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="h-10 flex-1 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {t('portal.backToHome')}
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

  const { primaryItems: mobilePrimaryTabs, moreItems: mobileMoreTabs } = partitionMobileBottomNav(
    navItems,
    STAFF_MOBILE_PRIMARY_IDS,
    STAFF_MOBILE_MORE_ORDER,
    4,
  );
  const isMoreTabActive = mobileMoreTabs.some((item) => item.id === activeTab);
  const moreUnreadTotal = mobileMoreTabs.reduce((sum, item) => sum + getTabBadge(item.id), 0);
  const isOtQuickActive = activeTab === 'hr' && hrSubTabTarget === 'ot';
  const staffRoleLabel =
    adminRoleTitle === 'staff'
      ? tr('Nhân viên vận hành', 'Operations Staff')
      : adminRoleTitle === 'manager'
        ? tr('Quản lý', 'Manager')
        : tr('Chủ sở hữu', 'Owner');

  const sidebarInner = (
    <>
        {/* Pinned Brand Header */}
        <div className="shrink-0 border-b border-white/[0.08] pt-[env(safe-area-inset-top,0px)] lg:pt-0">
          <div className="flex min-h-[64px] items-center justify-between gap-2.5 px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9FF00] font-display text-sm font-black text-[#141413]">
                NV
              </span>
              <div className="min-w-0 leading-tight">
                <p className="truncate font-display text-sm font-extrabold text-white">
                  {shopInfo.brandName || 'SỢI STORE'}
                </p>
                <p className="truncate text-[11px] font-medium text-zinc-400">
                  {tr(`Cổng Nhân Viên · ${allowedSectionIds.length} quyền`, `Staff Portal · ${allowedSectionIds.length} modules`)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={tr('Đóng menu nhân viên', 'Close staff menu')}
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
              placeholder={tr('Tìm nhanh mục...', 'Quick find module...')}
              aria-label={tr('Tìm nhanh mục nhân viên', 'Quick find staff module')}
              className="h-9 w-full rounded-xl border border-white/[0.09] bg-white/[0.06] pr-8 pl-8 text-xs text-white placeholder:text-zinc-500 focus:border-[#D9FF00]/60 focus:bg-white/[0.09] focus:outline-none"
            />
            {sidebarSearch && (
              <button
                type="button"
                onClick={() => setSidebarSearch('')}
                aria-label={tr('Xóa tìm kiếm', 'Clear search')}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Middle Navigation */}
        <nav
          aria-label={tr('Điều hướng cổng nhân viên', 'Staff portal navigation')}
          className="admin-dark-scroll min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain touch-pan-y px-3 py-2"
        >
          {filteredSidebarItems.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-zinc-500">
              {tr(
                `Không tìm thấy mục phù hợp với "${sidebarSearch}".`,
                `No modules match "${sidebarSearch}".`,
              )}
            </div>
          ) : (
            filteredSidebarItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const badge = getTabBadge(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'hr') setHrSubTabTarget(undefined);
                    setActiveTab(item.id);
                    setSidebarOpen(false);
                    scrollContentToTop();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`group flex min-h-[38px] w-full items-center gap-2.5 rounded-xl px-2.5 text-[13px] transition-colors ${
                    active
                      ? 'bg-white/[0.12] font-semibold text-white ring-1 ring-[#D9FF00]/35'
                      : 'font-medium text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      active ? 'text-[#D9FF00]' : 'text-zinc-500 group-hover:text-zinc-300'
                    }`}
                    strokeWidth={active ? 2.1 : 1.75}
                    aria-hidden="true"
                  />
                  <span className="flex-1 truncate text-left">{item.label}</span>
                  {badge > 0 && (
                    <span
                      className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold tabular-nums ${
                        active ? 'bg-[#D9FF00] text-[#111113]' : 'bg-rose-500/90 text-white'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })
          )}
          <p className="px-2.5 pt-3 text-[10px] leading-relaxed text-zinc-500">
            {language === 'vi' ? (
              <>
                Hiển thị chính xác <strong className="text-zinc-300">{navItems.length}</strong>/{ADMIN_PERMISSION_SECTIONS.length} mục đã cấp quyền.
              </>
            ) : (
              <>
                Showing <strong className="text-zinc-300">{navItems.length}</strong>/{ADMIN_PERMISSION_SECTIONS.length} assigned modules.
              </>
            )}
          </p>
        </nav>

        {/* Pinned Bottom Account & Portal Switch Block */}
        <div className="shrink-0 border-t border-white/[0.08] bg-[#0B0B0D] p-3.5 pb-safe text-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 font-display text-[11px] font-bold text-[#D9FF00]">
              {(profile?.displayName || user.displayName || user.email || 'NV').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 leading-snug">
              <p className="truncate text-[13px] font-semibold text-white">
                {profile?.displayName || user.displayName || user.email}
              </p>
              <p className="truncate text-[11px] text-zinc-400">{staffRoleLabel}</p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1.5">
            <button
              type="button"
              onClick={onExitToStore}
              className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/10"
            >
              <Store className="h-3.5 w-3.5 shrink-0 text-[#D9FF00]" aria-hidden="true" />
              {tr('Xem shop', 'Storefront')}
            </button>
            <button
              type="button"
              onClick={logout}
              title={tr('Đăng xuất nhân viên', 'Sign out')}
              aria-label={t('common.signOut')}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-zinc-300 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {canOpenOwnerAdmin && onGoAdmin && (
            <button
              type="button"
              onClick={onGoAdmin}
              className="mt-2 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-zinc-300 transition-colors hover:bg-white/10 hover:text-[#D9FF00]"
            >
              {tr('Mở cổng Quản trị (/admin)', 'Admin Portal (/admin)')}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              window.history.pushState({}, '', '/cham-cong');
              window.dispatchEvent(new PopStateEvent('popstate'));
              window.scrollTo({ top: 0 });
            }}
            className="mt-1.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#D9FF00]/25 bg-[#D9FF00]/10 px-2.5 text-[11px] font-semibold text-[#D9FF00] transition-colors hover:bg-[#D9FF00] hover:text-[#141413]"
          >
            {tr('Web Chấm Công (/cham-cong)', 'Attendance (/cham-cong)')}
          </button>
        </div>
    </>
  );

  return (
    <div className="portal-sticky-tables fixed inset-0 flex h-[100dvh] flex-col overflow-hidden bg-[#F4F5F7] text-slate-900 dark:bg-zinc-950 dark:text-zinc-100 print:static print:h-auto print:overflow-visible lg:static lg:h-auto lg:min-h-screen lg:flex-row lg:overflow-visible">
      <ToastStack />

      {/* Desktop Sticky Left Sidebar (lg:+) */}
      <aside className="hidden flex-col overflow-hidden border-r border-white/[0.07] bg-[#111113] text-zinc-200 print:hidden lg:sticky lg:top-0 lg:z-30 lg:flex lg:h-screen lg:w-[264px] lg:shrink-0">
        {sidebarInner}
      </aside>

      {/* Mobile/Tablet Slide-Out Sidebar Drawer (< lg) portaled to document.body */}
      {sidebarOpen && (
        <BodyPortal>
          <div
            data-drawer="edge"
            role="dialog"
            aria-modal="true"
            aria-label={tr('Menu nhân viên', 'Staff menu')}
            className="fixed inset-0 z-[60] flex print:hidden lg:hidden"
          >
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="soi-left-drawer-in relative z-10 flex h-[100dvh] w-[276px] max-w-[85vw] flex-col overflow-hidden border-r border-white/[0.07] bg-[#111113] text-zinc-200 shadow-2xl">
              {sidebarInner}
            </aside>
          </div>
        </BodyPortal>
      )}

      {/* Main Content Column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#F4F5F7] dark:bg-zinc-950 lg:min-h-screen lg:overflow-x-clip lg:overflow-y-visible">
        {/* Tier 1: Mobile & Tablet Dark Header (< lg) */}
        <header className="z-30 shrink-0 border-b border-slate-800 bg-[#0f172a] pt-[env(safe-area-inset-top,0px)] text-white print:hidden lg:hidden">
          <div className="flex min-h-[56px] items-center justify-between gap-2 pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9FF00] font-display text-xs font-black text-[#0f172a]">
                NV
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-display text-sm font-extrabold leading-tight text-white">
                  {shopInfo.brandName || 'SỢI'} · NV
                </p>
                <p className="truncate text-[11px] font-medium leading-tight text-slate-300">
                  {isOtQuickActive
                    ? language === 'vi' ? 'Tăng ca (OT)' : 'Overtime (OT)'
                    : activeNavMeta
                      ? getAdminBottomTabShortLabel(activeNavMeta.id, activeNavMeta.shortLabel, language)
                      : t('ops.staffPortalLabel')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              <LanguageToggle compact tone="dark" />
              <PortalThemeToggle compact tone="dark-surface" />
              <AdminRealtimeAlertsButton
                variant="dark-icon"
                alerts={[]}
                inAppNotifications={inAppNotifications}
                onMarkNotificationsRead={markInAppNotificationsRead}
                onJumpToSection={(target) => {
                  if (allowedSectionIds.includes(target)) setActiveTab(target);
                }}
              />
              <PWAInstallButton portal="staff" variant="teal" compact iconOnlyOnMobile />
              {allowedSectionIds.includes('hr') && (
                <button
                  type="button"
                  onClick={() => {
                    setHrSubTabTarget('ot');
                    setActiveTab('hr');
                  }}
                  aria-label={t('ops.submitOt')}
                  title={t('ops.submitOt')}
                  className="hidden h-9 items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 md:inline-flex"
                >
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{language === 'vi' ? 'Gửi báo cáo OT' : t('ops.submitOt')}</span>
                </button>
              )}
              {hasOrdersPermission && (
                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  aria-label={t('ops.scanQr')}
                  title={t('ops.scanQr')}
                  className="inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg bg-[#D9FF00] text-xs font-bold text-[#0f172a] hover:bg-[#c8eb00] sm:h-9 sm:w-9 md:w-auto md:px-3"
                >
                  <QrCode className="h-4 w-4 shrink-0 md:h-3.5 md:w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">{t('ops.scanQr')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleRefreshPermissions()}
                disabled={refreshingPerms}
                aria-label={language === 'vi' ? 'Đồng bộ quyền mới nhất' : 'Sync permissions'}
                title={language === 'vi' ? 'Đồng bộ lại quyền mới nhất' : 'Sync latest permissions'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white disabled:opacity-50 sm:h-9 sm:w-9"
              >
                <RefreshCw className={`h-4 w-4 ${refreshingPerms ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label={language === 'vi' ? 'Mở menu nhân viên' : 'Open staff menu'}
                title={language === 'vi' ? 'Menu nhân viên' : 'Staff menu'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15 hover:text-white sm:h-9 sm:w-9"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Desktop Sticky Header (lg:+) */}
        <header className="sticky top-0 z-30 hidden min-h-[64px] shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-6 pt-[env(safe-area-inset-top,0px)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-md dark:border-zinc-800 dark:bg-zinc-950/95 lg:flex lg:px-8">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">{t('ops.staffPortalLabel')}</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-zinc-700">/</span>
            <h1 className="truncate font-display text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-zinc-100">
              {isOtQuickActive
                ? language === 'vi' ? 'Nhân sự & Tăng ca (OT)' : 'Team & Overtime (OT)'
                : activeNavMeta
                  ? language === 'vi'
                    ? activeNavMeta.label
                    : getAdminBottomTabShortLabel(activeNavMeta.id, activeNavMeta.shortLabel, language)
                  : t('ops.staffPortalLabel')}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <LanguageToggle compact />
            <PortalThemeToggle compact />
            <AdminRealtimeAlertsButton
              alerts={[]}
              inAppNotifications={inAppNotifications}
              onMarkNotificationsRead={markInAppNotificationsRead}
              onJumpToSection={(target) => {
                if (allowedSectionIds.includes(target)) setActiveTab(target);
              }}
            />
            <PWAInstallButton portal="staff" variant="teal" compact iconOnlyOnMobile />
            <button
              type="button"
              onClick={() => void handleRefreshPermissions()}
              disabled={refreshingPerms}
              title={tr('Đồng bộ lại quyền mới nhất', 'Sync latest permissions')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:text-slate-950 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-500 dark:hover:bg-zinc-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingPerms ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{tr('Đồng bộ quyền', 'Sync access')}</span>
            </button>
            {hasOrdersPermission && (
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#141413] px-3 text-xs font-bold text-[#D9FF00] hover:bg-black dark:border dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Quét mã đóng gói', 'Scan packing QR')}</span>
              </button>
            )}
            {allowedSectionIds.includes('hr') && (
              <button
                type="button"
                onClick={() => {
                  setHrSubTabTarget('ot');
                  setActiveTab('hr');
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tr('Gửi báo cáo OT', 'Submit OT Report')}</span>
              </button>
            )}
          </div>
        </header>

        {/* Tier 2: Workspace Content */}
        <main
          ref={mainScrollRef}
          className="ios-scroll-pane min-h-0 w-full min-w-0 max-w-full flex-1 space-y-4 overflow-x-clip overflow-y-auto overscroll-y-contain bg-[#F4F5F7] p-3 pb-6 dark:bg-zinc-950 dark:text-zinc-100 sm:p-6 lg:min-h-[calc(100vh-64px)] lg:overflow-x-clip lg:overflow-y-visible lg:p-8"
        >
          {navItems.length === 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <Shield className="mx-auto h-10 w-10 text-slate-400 dark:text-zinc-500" aria-hidden="true" />
              <h1 className="mt-3 font-display text-base font-bold text-slate-900 dark:text-zinc-100">
                {tr('Tài khoản chưa được cấp mục chức năng nào', 'No modules assigned yet')}
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {tr(
                  'Vui lòng liên hệ Chủ sở hữu để bật quyền truy cập, sau đó bấm nút "Đồng bộ quyền".',
                  'Please ask the Owner to grant module permissions, then click "Sync access".',
                )}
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
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start sm:justify-between dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <div className="w-full min-w-0 flex-1">
                  <h1 className="font-display text-lg font-extrabold text-slate-900 break-words dark:text-zinc-50">
                    {tr('Đơn hàng cần soạn & đóng gói', 'Orders to Pick & Pack')}
                  </h1>
                  <p className="text-xs text-slate-500 break-words dark:text-zinc-400">
                    {tr('Chờ xác nhận:', 'Pending:')} <strong className="text-slate-900 dark:text-zinc-100 tabular-nums">{pendingCount}</strong> · {tr('Cần gọi kiểm tra COD:', 'COD call check:')}{' '}
                    <strong className="text-amber-700 dark:text-amber-400 tabular-nums">{codRiskCount}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedIds.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const chosen = adminOrders.filter((o) => selectedIds.includes(o.id));
                          if (chosen.length > 0) setLabelA6Orders(chosen);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-bold text-white hover:bg-black dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                      >
                        <Printer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        {tr(`In tem A6 (${selectedIds.length})`, `Print A6 Label (${selectedIds.length})`)}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const chosen = adminOrders.filter((o) => selectedIds.includes(o.id));
                          if (chosen.length > 0) setPrintOrders(chosen);
                        }}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                      >
                        <Printer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                        {tr(`In phiếu A6 (${selectedIds.length})`, `Print A6 Slip (${selectedIds.length})`)}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setQrOpen(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr('Quét QR đơn', 'Scan Order QR')}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['active', tr('Đang xử lý', 'Active')],
                    ['pending', tr(`Chờ duyệt (${pendingCount})`, `Pending (${pendingCount})`)],
                    ['cod_risk', tr(`Cần gọi COD (${codRiskCount})`, `COD Check (${codRiskCount})`)],
                    ['shipping', tr('Đang giao', 'Shipping')],
                    ['all', tr('Tất cả', 'All')],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOrderFilter(key)}
                      className={`h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                        orderFilter === key
                          ? 'border-[#141413] bg-[#141413] text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-zinc-500" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={tr('Tìm mã đơn, SĐT, vận đơn...', 'Search order code, phone, waybill...')}
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-xs focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div className="space-y-3">
                {filteredOrders.map((order) => {
                  const risk = codRiskMap.get(order.id);
                  const checked = selectedIds.includes(order.id);
                  const busy = busyOrderId === order.id;
                  const shortStatus =
                    language === 'en'
                      ? ORDER_STATUS_LABELS_EN[order.status]
                      : ORDER_STATUS_SHORT_LABELS[order.status];
                  const fullStatus =
                    language === 'en'
                      ? ORDER_STATUS_LABELS_EN[order.status]
                      : ORDER_STATUS_LABELS[order.status];
                  return (
                    <article
                      key={order.id}
                      className={`rounded-2xl border bg-white p-4 transition-colors dark:bg-zinc-900 dark:text-zinc-100 ${
                        checked ? 'border-[#1D4ED8] ring-1 ring-[#1D4ED8]/25' : 'border-slate-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelectOrder(order.id)}
                            aria-label={tr(`Chọn đơn ${order.orderCode}`, `Select order ${order.orderCode}`)}
                            className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#1D4ED8]"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-sm font-extrabold text-[#1D4ED8] dark:text-blue-400">
                                {order.orderCode}
                              </span>
                              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${getOrderStatusBadgeClass(order.status)}`}>
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${getOrderStatusDotClass(order.status)}`}
                                  aria-hidden="true"
                                />
                                {shortStatus}
                              </span>
                              {risk && risk.level !== 'low' && (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                      risk.level === 'high' ? 'bg-rose-500' : 'bg-amber-500'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  {risk.level === 'high'
                                    ? tr('COD rủi ro cao', 'High COD risk')
                                    : tr('COD cần xác nhận', 'COD verify needed')}
                                </span>
                              )}
                              {order.packingProofUrl && (
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
                                  {tr('Đã chụp đóng gói', 'Packing photo saved')}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-semibold text-slate-900 dark:text-zinc-100">
                              {order.customerName} ·{' '}
                              <a href={`tel:${order.customerPhone}`} className="font-mono text-[#1D4ED8] dark:text-blue-400 hover:underline">
                                {order.customerPhone}
                              </a>
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400">{order.shippingAddress}</p>
                            {risk && risk.reasons.length > 0 && (
                              <p className="mt-1 text-[11px] text-amber-800 dark:text-amber-300">
                                {tr('Lưu ý:', 'Note:')} {risk.reasons[0]}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="font-mono text-sm font-extrabold text-slate-900 dark:text-zinc-50 tabular-nums">
                            {formatVND(order.total)}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                            {order.paymentMethod === 'cod'
                              ? order.paymentStatus === 'paid'
                                ? tr('COD (Đã TT)', 'COD (Paid)')
                                : tr('Thu hộ COD', 'Cash on Delivery')
                              : order.paymentStatus === 'paid'
                                ? tr('Đã chuyển khoản', 'Bank Transfer Paid')
                                : tr('Chờ CK VietQR', 'Awaiting VietQR')}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 rounded-xl bg-slate-50 p-2.5 text-xs dark:bg-zinc-800/60 dark:text-zinc-100">
                        <ul className="space-y-1">
                          {order.items.map((item, idx) => (
                            <li key={idx} className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-800 dark:text-zinc-200">
                                {item.name} · <span className="text-slate-500 dark:text-zinc-400">{item.color}</span> ·{' '}
                                <strong className="font-mono">Size {item.size}</strong>
                              </span>
                              <span className="font-mono font-bold text-slate-900 dark:text-zinc-100 tabular-nums">×{item.quantity}</span>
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
                            {tr('Xác nhận đơn', 'Confirm')}
                          </button>
                        )}
                        {order.status === 'confirmed' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleQuickStatus(order, 'shipping')}
                            className="inline-flex h-8 items-center rounded-lg bg-indigo-600 px-3 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            {tr('Bàn giao vận chuyển', 'Mark Shipping')}
                          </button>
                        )}
                        {order.status === 'shipping' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleQuickStatus(order, 'delivered', 'paid')}
                            className="inline-flex h-8 items-center rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {tr('Đã giao thành công', 'Mark Delivered')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setProofOrder(order)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                        >
                          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                          {tr('Chụp đóng gói', 'Packing Photo')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setLabelA6Orders([order])}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-semibold text-white hover:bg-black dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
                        >
                          <Printer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          {tr('In tem A6', 'Print A6 Label')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintOrders([order])}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-800 hover:border-slate-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                        >
                          <Printer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          {tr('In phiếu A6', 'Print A6 Slip')}
                        </button>
                        <span className="ml-auto text-[10px] text-slate-400 dark:text-zinc-500">
                          {fullStatus}
                        </span>
                      </div>
                    </article>
                  );
                })}
                {filteredOrders.length === 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                    {tr('Không có đơn hàng nào khớp bộ lọc hiện tại.', 'No orders match the current filter.')}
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
              adminName={profile?.displayName || user.displayName || user.email || t('receipt.cashier')}
              notify={notify}
            />
          )}

          {/* Returns Tab */}
          {activeTab === 'returns' && allowedSectionIds.includes('returns') && (
            <section className="space-y-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <h1 className="font-display text-lg font-extrabold text-slate-900 dark:text-zinc-50">
                  {tr('Yêu cầu đổi size / trả hàng', 'Returns & Size Exchanges')}
                </h1>
                <p className="text-xs text-slate-500 dark:text-zinc-400">
                  {tr(
                    'Kiểm tra tình trạng áo, xác nhận size còn kho và chuyển trạng thái hỗ trợ khách.',
                    'Inspect garment condition, verify available stock, and update request status.',
                  )}
                </p>
              </div>
              {returnRequests.map((req) => (
                <div key={req.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-sm font-bold text-[#1D4ED8] dark:text-blue-400">{req.orderCode}</p>
                      <p className="mt-0.5 font-semibold text-slate-900 dark:text-zinc-100">
                        {req.customerName} · {req.customerPhone}
                      </p>
                      <p className="mt-1 text-slate-600 dark:text-zinc-300">{tr('Lý do:', 'Reason:')} {req.reason}</p>
                      {(req.requestedSize || req.itemSummary) && (
                        <p className="mt-0.5 font-medium text-indigo-700 dark:text-indigo-400">
                          {req.itemSummary ? `${req.itemSummary} ` : ''}
                          {req.requestedSize ? tr(`→ Size mong muốn: ${req.requestedSize}`, `→ Requested size: ${req.requestedSize}`) : ''}
                        </p>
                      )}
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 dark:bg-zinc-800 dark:text-zinc-200">
                      {language === 'en' ? RETURN_STATUS_LABELS_EN[req.status] : RETURN_STATUS_LABELS[req.status]}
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
                          {tr('Duyệt đổi/trả', 'Approve')}
                        </button>
                        <button
                          type="button"
                          disabled={busyReturnId === req.id}
                          onClick={() => void handleReturnTransition(req.id, 'rejected')}
                          className="h-8 rounded-lg border border-red-200 bg-red-50 px-3 font-semibold text-red-700 hover:bg-red-100 dark:border-rose-500/30 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
                        >
                          {tr('Từ chối', 'Reject')}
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
                        {tr('Đã nhận & hoàn tất', 'Mark Completed')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {returnRequests.length === 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                  {tr('Hiện chưa có yêu cầu đổi size hoặc trả hàng nào.', 'No return or size exchange requests yet.')}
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
              initialSubTab={hrSubTabTarget}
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
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-xs dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
                <button
                  type="button"
                  onClick={() => setExtSubTab('extensions')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${extSubTab === 'extensions' ? 'bg-[#141413] text-[#D9FF00] dark:bg-zinc-800 dark:ring-1 dark:ring-[#D9FF00]/40' : 'text-slate-600 dark:text-zinc-400 dark:hover:text-zinc-100'}`}
                >
                  {tr('Tính năng mở rộng', 'Extensions')}
                </button>
                <button
                  type="button"
                  onClick={() => setExtSubTab('suite100')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${extSubTab === 'suite100' ? 'bg-[#141413] text-[#D9FF00] dark:bg-zinc-800 dark:ring-1 dark:ring-[#D9FF00]/40' : 'text-slate-600 dark:text-zinc-400 dark:hover:text-zinc-100'}`}
                >
                  {tr('100 tính năng vận hành', '100 Ops Suite')}
                </button>
                <button
                  type="button"
                  onClick={() => setExtSubTab('workspace')}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${extSubTab === 'workspace' ? 'bg-[#141413] text-[#D9FF00] dark:bg-zinc-800 dark:ring-1 dark:ring-[#D9FF00]/40' : 'text-slate-600 dark:text-zinc-400 dark:hover:text-zinc-100'}`}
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

        {/* Tier 3: Native App Shell 5-Tab Bottom Navigation Bar (< lg) */}
        <nav
          aria-label={tr('Điều hướng di động nhân viên', 'Staff mobile navigation')}
          className="z-30 shrink-0 border-t border-slate-200 bg-white pt-2 pb-[max(env(safe-area-inset-bottom,0px),14px)] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 print:hidden lg:hidden"
        >
          <div
            className={`grid items-stretch ${
              mobilePrimaryTabs.length === 4
                ? 'grid-cols-5'
                : mobilePrimaryTabs.length === 3
                  ? 'grid-cols-4'
                  : mobilePrimaryTabs.length === 2
                    ? 'grid-cols-3'
                    : mobilePrimaryTabs.length === 1
                      ? 'grid-cols-2'
                      : 'grid-cols-1'
            }`}
          >
            {mobilePrimaryTabs.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              const badge = getTabBadge(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    if (item.id === 'hr') setHrSubTabTarget(undefined);
                    setActiveTab(item.id);
                    setMobileMoreOpen(false);
                    scrollContentToTop();
                  }}
                  className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-[1.3] transition-colors ${
                    active ? 'font-bold text-[#0F172A] dark:text-zinc-50' : 'font-medium text-slate-500 active:text-slate-800 dark:text-zinc-400 dark:active:text-zinc-200'
                  }`}
                >
                  {active && (
                    <span className="absolute inset-x-3 -top-2 h-[2.5px] rounded-b-full bg-[#0F172A] dark:bg-[#D9FF00]" aria-hidden="true" />
                  )}
                  <span
                    className={`relative inline-flex h-7 w-10 items-center justify-center rounded-xl transition-colors ${
                      active ? 'bg-[#0F172A] text-[#D9FF00] dark:bg-zinc-800' : 'text-slate-500 dark:text-zinc-400'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                    {badge > 0 && (
                      <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold leading-none text-white ring-1 ring-white dark:ring-zinc-900 tabular-nums">
                        {badge > 99 ? '99+' : badge}
                      </span>
                    )}
                  </span>
                  <span className="block max-w-full truncate px-0.5 text-center leading-[1.35] whitespace-nowrap">
                    {getAdminBottomTabShortLabel(item.id, item.shortLabel, language)}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMoreOpen(true)}
              aria-expanded={mobileMoreOpen}
              aria-haspopup="dialog"
              aria-label={tr('Mở thêm mục nhân viên', 'Open more staff modules')}
              className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-[1.3] transition-colors ${
                isMoreTabActive || mobileMoreOpen
                  ? 'font-bold text-[#0F172A] dark:text-zinc-50'
                  : 'font-medium text-slate-500 active:text-slate-800 dark:text-zinc-400 dark:active:text-zinc-200'
              }`}
            >
              {(isMoreTabActive || mobileMoreOpen) && (
                <span className="absolute inset-x-3 -top-2 h-[2.5px] rounded-b-full bg-[#0F172A] dark:bg-[#D9FF00]" aria-hidden="true" />
              )}
              <span
                className={`relative inline-flex h-7 w-10 items-center justify-center rounded-xl transition-colors ${
                  isMoreTabActive || mobileMoreOpen ? 'bg-[#0F172A] text-[#D9FF00] dark:bg-zinc-800' : 'text-slate-500 dark:text-zinc-400'
                }`}
              >
                <LayoutGrid className="h-[18px] w-[18px] shrink-0" strokeWidth={isMoreTabActive || mobileMoreOpen ? 2.2 : 1.8} aria-hidden="true" />
                {moreUnreadTotal > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold leading-none text-white ring-1 ring-white dark:ring-zinc-900 tabular-nums">
                    {moreUnreadTotal > 99 ? '99+' : moreUnreadTotal}
                  </span>
                )}
              </span>
              <span className="block max-w-full truncate px-0.5 text-center leading-[1.35] whitespace-nowrap">
                {t('ops.more')}
              </span>
            </button>
          </div>
        </nav>
      </div>

      {/* Mobile "Thêm" 3-Column Bottom Sheet (< lg) */}
      <MobileSheet
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title={language === 'vi' ? 'Mục khác & Tài khoản' : 'More & Account'}
        subtitle={language === 'vi' ? 'Chạm để mở nhanh tính năng được cấp quyền' : 'Quick access to assigned modules'}
      >
        <div className="grid grid-cols-3 gap-2.5">
          {mobileMoreTabs.slice(0, 4).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge = getTabBadge(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (item.id === 'hr') setHrSubTabTarget(undefined);
                  setActiveTab(item.id);
                  setMobileMoreOpen(false);
                  scrollContentToTop();
                }}
                className={`relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-center transition-colors ${
                  active
                    ? 'border-[#0F172A] bg-[#0F172A] text-white shadow-sm dark:border-zinc-600 dark:bg-zinc-800'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800'
                }`}
              >
                <span
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl ${
                    active
                      ? 'bg-[#D9FF00] text-[#0F172A]'
                      : 'bg-white text-slate-700 shadow-2xs ring-1 ring-slate-200/80 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
                  {badge > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white ring-2 ring-white dark:ring-zinc-900 tabular-nums">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
                <span className={`text-[11px] leading-tight whitespace-nowrap ${active ? 'font-bold text-white' : 'font-semibold text-slate-800 dark:text-zinc-200'}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}

          {/* Tài khoản tile */}
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              setSidebarOpen(true);
            }}
            className="relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 text-center text-slate-800 transition-colors hover:border-slate-300 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white text-slate-700 shadow-2xs ring-1 ring-slate-200/80 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700">
              <User className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="text-[11px] font-semibold leading-tight text-slate-800 dark:text-zinc-200 whitespace-nowrap">
              {tr('Tài khoản', 'Account')}
            </span>
          </button>

          {mobileMoreTabs.slice(4).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const badge = getTabBadge(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (item.id === 'hr') setHrSubTabTarget(undefined);
                  setActiveTab(item.id);
                  setMobileMoreOpen(false);
                  scrollContentToTop();
                }}
                className={`relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-center transition-colors ${
                  active
                    ? 'border-[#0F172A] bg-[#0F172A] text-white shadow-sm dark:border-zinc-600 dark:bg-zinc-800'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800'
                }`}
              >
                <span
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl ${
                    active
                      ? 'bg-[#D9FF00] text-[#0F172A]'
                      : 'bg-white text-slate-700 shadow-2xs ring-1 ring-slate-200/80 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
                  {badge > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white ring-2 ring-white dark:ring-zinc-900 tabular-nums">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
                <span className={`text-[11px] leading-tight whitespace-nowrap ${active ? 'font-bold text-white' : 'font-semibold text-slate-800 dark:text-zinc-200'}`}>
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </MobileSheet>

      {/* Modals */}
      <BatchPrintModal
        open={printOrders.length > 0}
        onClose={() => setPrintOrders([])}
        orders={printOrders}
        shopInfo={shopInfo}
      />
      <ShippingLabelA6Modal
        open={labelA6Orders.length > 0}
        onClose={() => setLabelA6Orders([])}
        orders={labelA6Orders}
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
