import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  Cake,
  Camera,
  Check,
  ChevronDown,
  ClipboardList,
  Database,
  Download,
  Eye,
  EyeOff,
  Gift,
  Globe,
  Headphones,
  History,
  ImagePlus,
  KeyRound,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  ListChecks,
  Lock,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Phone,
  Pin,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Shirt,
  ShoppingBag,
  Sparkles,
  StickyNote,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Truck,
  Upload,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../contexts/AppContext';
import teeObsidianImg from '../assets/images/tee_heavy_obsidian_1797908459396.jpg';
import teeChalkImg from '../assets/images/tee_heavy_chalk_1797908460163.jpg';
import teeCobaltImg from '../assets/images/tee_cobalt_pocket_1797908458336.jpg';
import teeBabyImg from '../assets/images/tee_women_baby_1797908458427.jpg';
import teeSlateImg from '../assets/images/tee_men_slate_1797908459213.jpg';
import {
  buildOrdersCsv,
  canAccessAdminSection,
  CATEGORY_LABELS,
  computeExtendedAnalytics,
  computeProfitAnalytics,
  computeRevenueStats,
  formatPaymentMethodLabel,
  formatVND,
  getOrderTimestampValue,
  isSafeImageUrl,
  normalizePhoneForLookup,
  ORDER_STATUS_LABELS,
  variantStockKey,
} from '../utils/commerce';
import {
  assessCodRisk,
  buildCustomerCrmProfiles,
  COD_RISK_LABELS,
  CUSTOMER_TIER_LABELS,
} from '../utils/crm';
import { aggregateAttributionStats, formatAttributionLabel } from '../utils/attribution';
import { formatCarrierLabel, getCarrierTrackingUrl } from '../utils/shipping';
import { BOOTSTRAP_ADMIN_EMAIL, db } from '../lib/firebase';
import { isPermanentImageUrl, prepareImageDataUrlForUpload, uploadImageDataUrl } from '../utils/mediaUpload';
import {
  ADMIN_MOBILE_MORE_ORDER,
  ADMIN_MOBILE_PRIMARY_IDS,
  countOrdersByStatus,
  getAdminBottomTabShortLabel,
  getOrderStatusBadgeClass,
  ORDER_STATUS_SHORT_LABELS,
  ORDER_STATUS_TAB_ORDER,
  partitionMobileBottomNav,
  shouldShowAdminStatusBarOnMobile,
} from '../utils/adminMobile';
import { BodyPortal } from './BodyPortal';
import { MobileSheet } from './MobileSheet';
import { ProductImage } from './ProductImage';
import type {
  Category,
  CustomerTier,
  DiscountType,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductColor,
  ReturnRequestStatus,
  RoleTitle,
  ShippingCarrier,
  SizeOption,
  UniformRequestStatus,
  Voucher,
} from '../types';
import {
  computeDuplicatePhoneOrdersMap,
  computeExpenseTotals,
  computePerSizeLowStock,
  computeSizeRestockForecast,
  computeTrueNetProfit,
  getNextOrderStatus,
} from '../utils/adminOps';
import { ToastStack } from './ToastStack';
import { AdminShopInfoTab } from './AdminShopInfoTab';
import { AdminTrafficCard } from './AdminTrafficCard';
import { AdminHomepageCmsTab } from './AdminHomepageCmsTab';
import { AdminQuickRepliesTab } from './AdminQuickRepliesTab';
import { QrOrderScannerModal } from './QrOrderScannerModal';
import { BatchPrintModal } from './BatchPrintModal';
import { OrderEmailPanel } from '../features/email/OrderEmailPanel';
import { RestockAlertsTable } from '../features/email/RestockAlertsTable';
import { A6PackingSlipModal } from '../features/print/A6PackingSlipModal';
import { MemberTierBadge } from '../features/loyalty/MemberTierCard';
import { computeMemberTierFromOrders } from '../utils/memberTier';
import {
  CustomerNoteModal,
  DailyDigestCard,
  ExpensesAndStaffPanel,
  InventoryVelocityPanel,
  OrderNoteModal,
  PerSizeLowStockPanel,
} from './AdminOpsExtras';
import { BrandLogo } from './BrandLogo';
import { resolveQuickReplyText } from '../utils/quickReplies';
const AdminExtensionsPanel = lazy(() =>
  import('./AdminExtensionsPanel').then((m) => ({ default: m.AdminExtensionsPanel })),
);
import {
  AdminFollowUpsAndGroupOrdersPanel,
  AdminNetProfitAndDeadStockPanel,
} from './AdminProInsights';
import { computeEnhancedCodRisk } from '../utils/operationsPro';
import { ImageCropperModal } from './ImageCropperModal';
import { GoogleDriveShirtPanel } from './GoogleDriveShirtPanel';
import { PackingProofModal } from './PackingProofModal';
import {
  buildPublicDriveImageUrl,
  buildShirtDriveFileName,
  clearDriveAccessToken,
  connectGoogleDrive,
  DEFAULT_DRIVE_FOLDER_NAME,
  deleteDriveFile,
  DriveAuthError,
  type DriveFileItem,
  type DriveFolderInfo,
  ensureDriveFilePublicImageUrl,
  extractGoogleDriveFileId,
  findOrCreateShirtFolder,
  getDriveAccessToken,
  getDriveUserEmail,
  listFilesInDriveFolder,
  loadDrivePreferences,
  normalizeDriveShareImageUrl,
  saveDrivePreferences,
  uploadImageDataUrlToDrive,
} from '../lib/googleDrive';
import { AdminChecklistTab } from './AdminChecklistTab';
import { AdminSuite100Panel } from './suite100/AdminSuite100Panel';
import { AdminKolManagementTab } from './AdminKolManagementTab';
import { AdminPosTab } from './AdminPosTab';
import { AdminArticlesTab } from './AdminArticlesTab';
import { AdminGiftCardsTab } from './AdminGiftCardsTab';
import { AdminApprovalCenterTab } from './AdminApprovalCenterTab';
const AdminHrWorkforceTab = lazy(() =>
  import('./AdminHrWorkforceTab').then((m) => ({ default: m.AdminHrWorkforceTab })),
);
import { AdminWorkspacePanel } from './AdminWorkspacePanel';
import { PWAInstallButton } from './PWAControls';
import { ProductTagPrintModal } from './ProductTagPrintModal';
import { AdminAbandonedCartsPanel } from './AdminAbandonedCartsPanel';
import {
  AdminCommandPaletteModal,
  AdminMonthlyAccountingCard,
  AdminRealtimeAlertsButton,
  CustomerAutomationComposer,
} from './AdminCommandAndAlerts';
import { StocktakeAndReorderPanel } from './StocktakeAndReorderPanel';
import {
  computeAdminRealtimeAlerts,
  type AdminCommandItem,
} from '../utils/upgradeFeatures';
import type { AffiliatePayoutRequest, AffiliateStat } from '../utils/features';
import type { EmployeeCompProfile, LeaveSwapRequest, PayslipRecord } from '../utils/hrWorkforce';

type AdminSection =
  | 'analytics'
  | 'approvals'
  | 'orders'
  | 'pos'
  | 'hr'
  | 'kol'
  | 'crm'
  | 'uniforms'
  | 'returns'
  | 'products'
  | 'vouchers'
  | 'gift_cards'
  | 'homepage'
  | 'articles'
  | 'notifications'
  | 'reviews'
  | 'support'
  | 'checklist'
  | 'extensions'
  | 'audit'
  | 'shop';

type AdminNavGroupId = 'sales' | 'inventory' | 'customers' | 'content' | 'system';

const ADMIN_NAV_GROUPS: Array<{
  id: AdminNavGroupId;
  label: string;
  sectionIds: AdminSection[];
}> = [
  { id: 'sales', label: 'Bán hàng & Tổng quan', sectionIds: ['analytics', 'approvals', 'orders', 'pos', 'returns'] },
  { id: 'inventory', label: 'Kho & Sản phẩm', sectionIds: ['products', 'uniforms', 'notifications'] },
  { id: 'customers', label: 'Khách hàng & Tăng trưởng', sectionIds: ['crm', 'support', 'vouchers', 'gift_cards', 'kol'] },
  { id: 'content', label: 'Nội dung & Đánh giá', sectionIds: ['homepage', 'articles', 'reviews'] },
  { id: 'system', label: 'Nhân sự & Hệ thống', sectionIds: ['hr', 'checklist', 'extensions', 'audit', 'shop'] },
];

const ADMIN_NAV_KEYWORDS: Record<AdminSection, string> = {
  analytics: 'doanh thu loi nhuan bao cao lai lo bieu do',
  approvals: 'duyet phe duyet telegram ot tam ung kol review kho canh bao',
  orders: 'don hang cod van don ship in hoa don',
  pos: 'ban tai quay thu ngan pos hoa don',
  returns: 'doi size tra hang hoan rma',
  products: 'san pham ton kho nhap hang du bao het hang sku',
  uniforms: 'dong phuc si bao gia so luong lon',
  notifications: 'nhac hang zns email thong bao zalo',
  crm: 'khach hang crm sdt lich su mua',
  support: 'ho tro chat tin nhanh cskh',
  vouchers: 'voucher giam gia flash sale ma khuyen mai',
  gift_cards: 'the qua tang gift card',
  kol: 'kol ctv affiliate hoa hong',
  homepage: 'noi dung trang chu cms hero banner marquee dac quyen bo loc',
  articles: 'bai viet tap chi blog seo',
  reviews: 'danh gia sao binh luan review',
  hr: 'nhan su phan quyen luong phieu luong ca truc cham cong qr gps gmail calendar thiet bi',
  checklist: 'checklist van hanh cong viec ngay',
  extensions: 'mo rong workspace google sheets gmail calendar',
  audit: 'nhat ky lich su thao tac audit',
  shop: 'thong tin shop cai dat ngan hang dia chi',
};

function normalizeViSearch(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

function getInitials(name: string): string {
  const parts = (name || 'SỢI').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const UNIFORM_STATUS_LABELS: Record<UniformRequestStatus, string> = {
  pending: 'Chờ báo giá',
  quoted: 'Đã gửi báo giá',
  approved: 'Đã duyệt mẫu',
  completed: 'Đã hoàn tất',
  cancelled: 'Đã hủy',
};

const RETURN_STATUS_LABELS: Record<ReturnRequestStatus, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  completed: 'Hoàn tất',
};

const INVENTORY_TYPE_LABELS: Record<'restock' | 'sale' | 'adjust' | 'return', string> = {
  restock: 'Nhập hàng',
  sale: 'Bán hàng',
  adjust: 'Điều chỉnh',
  return: 'Hoàn kho',
};

const PIE_COLORS = ['#1D4ED8', '#0F172A', '#64748B', '#94A3B8'];

interface AdminPortalProps {
  onExitToStore: () => void;
  onGoStaff?: () => void;
}

const IMAGE_PRESETS = [
  { label: 'Obsidian Boxy', url: teeObsidianImg },
  { label: 'Chalk Heavy', url: teeChalkImg },
  { label: 'Cobalt Pocket', url: teeCobaltImg },
  { label: 'Baby Tee Nữ', url: teeBabyImg },
  { label: 'Slate Cổ Tròn', url: teeSlateImg },
];

export function AdminPortal({ onExitToStore, onGoStaff }: AdminPortalProps) {
  const {
    authReady,
    adminRoleChecked,
    user,
    isAdmin,
    isBootstrapAdmin,
    adminRoleTitle,
    adminAllowedSections,
    activeDevices,
    getAdminAuthHeaders,
    signInWithGoogle,
    logout,
    adminProducts,
    adminVouchers,
    adminOrders,
    adminReviews,
    adminMembers,
    returnRequests,
    inventoryLogs,
    auditLogs,
    adminExpenses,
    orderInternalMetaMap,
    customerInternalNotesMap,
    storedChatRooms,
    uniformRequests,
    restockAlerts,
    customerNotifications,
    notifyServiceConfig,
    refreshAdminOpsData,
    flashSale,
    saveFlashSale,
    shopInfo,
    quickReplies,
    chatMessages,
    chatThreads,
    joinChatRoom,
    sendChatMessage,
    soundEnabled,
    toggleSound,
    unreadOrdersCount,
    clearUnreadOrders,
    notificationsEnabled,
    requestNotificationPermission,
    inAppNotifications,
    markInAppNotificationsRead,
    wsConnected,
    saveProduct,
    deleteProduct,
    recordInventoryAdjustment,
    updateOrderStatus,
    deleteOrder,
    createOrderWaybill,
    syncOrderWaybillStatus,
    updateReturnRequestStatus,
    updateUniformRequestStatus,
    notifyRestockAlerts,
    deleteRestockAlert,
    sendCustomerNotification,
    saveVoucher,
    deleteVoucher,
    toggleReviewVisibility,
    deleteReview,
    addAdminMember,
    removeAdminMember,
    addAdminExpense,
    deleteAdminExpense,
    saveOrderInternalMeta,
    saveCustomerInternalNote,
    sendDailyDigestAlert,
    notify,
  } = useApp();

  const [section, setSection] = useState<AdminSection>('analytics');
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
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('soi_admin_nav_groups');
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [productsSubTab, setProductsSubTab] = useState<'list' | 'inventory' | 'stocktake'>('list');
  const [supportSubTab, setSupportSubTab] = useState<'chat' | 'quick_replies' | 'automation'>('chat');
  const [extSubTab, setExtSubTab] = useState<'extensions' | 'suite100' | 'workspace'>('extensions');
  const [restockingOrderId, setRestockingOrderId] = useState<string | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [storageHealth, setStorageHealth] = useState<{
    storageMode: 'firestore' | 'local_fallback';
    firestoreConnected: boolean;
    projectId: string;
    databaseId: string;
    resendConfigured: boolean;
    resendFrom: string;
    emailProvider: string;
    emailDepartments?: Record<'orders' | 'hr' | 'kol', { label: string; fromHeader: string; fromEmail: string; replyTo: string }>;
    lastError: string | null;
  } | null>(null);
  const [quickTestMailOpen, setQuickTestMailOpen] = useState(false);
  const [quickTestMailTo, setQuickTestMailTo] = useState('');
  const [quickTestMailSender, setQuickTestMailSender] = useState<'donhang@soistore.id.vn' | 'hr@soistore.id.vn' | 'kol@soistore.id.vn'>('donhang@soistore.id.vn');
  const [quickTestMailBusy, setQuickTestMailBusy] = useState(false);
  const [quickTestMailRes, setQuickTestMailRes] = useState<{
    ok: boolean;
    id?: string;
    from?: string;
    replyTo?: string;
    to?: string;
    error?: string;
  } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('soi_admin_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [openOrderMenuId, setOpenOrderMenuId] = useState<string | null>(null);
  const [birthdayChecking, setBirthdayChecking] = useState(false);

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('soi_admin_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!openOrderMenuId) return;
    const closeMenu = () => setOpenOrderMenuId(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenOrderMenuId(null);
    };
    window.addEventListener('click', closeMenu);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('keydown', onKey);
    };
  }, [openOrderMenuId]);

  const handleCheckBirthdaysToday = async () => {
    if (birthdayChecking) return;
    setBirthdayChecking(true);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/cron/birthday-check', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        dateKey?: string;
        customersMatched?: number;
        customersSent?: number;
        employeesMatched?: number;
        employeesReminded?: number;
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        notify(json.error || `Không thể kiểm tra sinh nhật (HTTP ${resp.status}).`, 'error');
        return;
      }
      const custCount = json.customersSent ?? 0;
      const empCount = json.employeesReminded ?? 0;
      if (custCount === 0 && empCount === 0) {
        notify(`Hôm nay (${json.dateKey || ''}) chưa có khách hàng hoặc nhân viên nào cần gửi chúc mừng sinh nhật mới.`, 'info');
      } else {
        notify(
          `Sinh nhật hôm nay: đã gửi ${custCount} email voucher 15% cho khách & nhắc Telegram ${empCount} nhân viên.`,
          'success',
        );
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Lỗi kết nối kiểm tra sinh nhật.', 'error');
    } finally {
      setBirthdayChecking(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadHealth = async () => {
      try {
        const resp = await fetch('/api/system/storage-health');
        if (!resp.ok || !active) return;
        const json = await resp.json();
        if (active) setStorageHealth(json);
      } catch {
        // non-blocking health indicator
      }
    };
    void loadHealth();
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const handleQuickAdminTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = (quickTestMailTo || user?.email || shopInfo.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setQuickTestMailRes({ ok: false, error: 'Vui lòng nhập email người nhận hợp lệ.' });
      return;
    }
    setQuickTestMailBusy(true);
    setQuickTestMailRes(null);
    try {
      const headers = await getAdminAuthHeaders();
      const resp = await fetch('/api/admin/test-email', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: targetEmail, senderEmail: quickTestMailSender }),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        id?: string;
        from?: string;
        replyTo?: string;
        to?: string;
        error?: string;
      };
      if (!resp.ok || !json.ok) {
        setQuickTestMailRes({
          ok: false,
          from: json.from,
          replyTo: json.replyTo,
          error: json.error || `Gửi mail thất bại (HTTP ${resp.status}).`,
        });
      } else {
        setQuickTestMailRes({
          ok: true,
          id: json.id,
          from: json.from,
          replyTo: json.replyTo,
          to: json.to || targetEmail,
        });
      }
    } catch (err) {
      setQuickTestMailRes({
        ok: false,
        error: err instanceof Error ? err.message : 'Lỗi kết nối máy chủ gửi email.',
      });
    } finally {
      setQuickTestMailBusy(false);
    }
  };
  const [opsSummary, setOpsSummary] = useState<{
    employees: EmployeeCompProfile[];
    leaveSwapRequests: LeaveSwapRequest[];
    payslips: PayslipRecord[];
    affiliates: AffiliateStat[];
    affiliatePayouts: AffiliatePayoutRequest[];
    posReceipts: Array<{ total: number; createdAt?: string }>;
    loading: boolean;
  }>({
    employees: [],
    leaveSwapRequests: [],
    payslips: [],
    affiliates: [],
    affiliatePayouts: [],
    posReceipts: [],
    loading: false,
  });

  // Orders filter & printable invoice
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [orderCodRiskOnly, setOrderCodRiskOnly] = useState(false);
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [invoiceLayout, setInvoiceLayout] = useState<'a5' | 'a6'>('a5');
  const [invoiceQrDataUrl, setInvoiceQrDataUrl] = useState('');
  const [checkedPickItems, setCheckedPickItems] = useState<Record<number, boolean>>({});
  const [waybillCreatingId, setWaybillCreatingId] = useState<string | null>(null);
  const [waybillSyncingId, setWaybillSyncingId] = useState<string | null>(null);
  const [orderCarrierDrafts, setOrderCarrierDrafts] = useState<Record<string, ShippingCarrier>>({});
  const [tagPrintTarget, setTagPrintTarget] = useState<{
    product: Product;
    color?: string;
    size?: SizeOption;
    quantity?: number;
  } | null>(null);
  const [lastRestockTagPrompt, setLastRestockTagPrompt] = useState<{
    product: Product;
    color?: string;
    size?: SizeOption;
    quantity: number;
  } | null>(null);
  const [notifyingOrderId, setNotifyingOrderId] = useState<string | null>(null);
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState<string | null>(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  const [batchPrintOpen, setBatchPrintOpen] = useState(false);
  const [a6PrintOrders, setA6PrintOrders] = useState<Order[]>([]);
  const [packingOrder, setPackingOrder] = useState<Order | null>(null);
  const [noteTargetOrder, setNoteTargetOrder] = useState<Order | null>(null);
  const [noteTargetCustomer, setNoteTargetCustomer] = useState<{
    phoneKey: string;
    name: string;
    phone: string;
  } | null>(null);

  useEffect(() => {
    if (!invoiceOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInvoiceOrder(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [invoiceOrder]);

  useEffect(() => {
    setCheckedPickItems({});
    if (!invoiceOrder) {
      setInvoiceQrDataUrl('');
      return;
    }
    const codVal = invoiceOrder.paymentStatus === 'paid' ? 0 : Math.round(invoiceOrder.total);
    const payload = `SOI:${invoiceOrder.orderCode}|${invoiceOrder.waybillCode || ''}|COD:${codVal}`;
    let cancelled = false;
    QRCode.toDataURL(payload, { width: 128, margin: 1 })
      .then((url) => {
        if (!cancelled) setInvoiceQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setInvoiceQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [invoiceOrder]);

  // CRM, Uniforms & Notifications state
  const [crmSearch, setCrmSearch] = useState('');
  const [crmTierFilter, setCrmTierFilter] = useState<'all' | CustomerTier>('all');
  const [uniformNoteDrafts, setUniformNoteDrafts] = useState<Record<string, string>>({});
  // Restock alert notification state is managed inside RestockAlertsTable

  // Product form
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCat, setProdCat] = useState<Category>('unisex');
  const [prodPrice, setProdPrice] = useState('349000');
  const [prodCostPrice, setProdCostPrice] = useState('150000');
  const [prodStock, setProdStock] = useState('30');
  const [prodMaterial, setProdMaterial] = useState('100% Cotton Organic 280GSM');
  const [prodFit, setProdFit] = useState('Boxy Unisex');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImg, setProdImg] = useState(IMAGE_PRESETS[0].url);
  const [prodSecondaryImg, setProdSecondaryImg] = useState('');
  const [prodModelInfo, setProdModelInfo] = useState('');
  const [prodVideoUrl, setProdVideoUrl] = useState('');
  const [prodColors, setProdColors] = useState<ProductColor[]>([{ name: 'Mặc định', hex: '#232325' }]);
  const [prodSizes, setProdSizes] = useState<SizeOption[]>(['S', 'M', 'L', 'XL']);
  const [prodVariantStock, setProdVariantStock] = useState<Record<string, number>>({});
  const [uploadingImage, setUploadingImage] = useState<'primary' | 'secondary' | null>(null);
  const [imageUploadError, setImageUploadError] = useState('');
  const [drivePrefs, setDrivePrefs] = useState(() => loadDrivePreferences());
  const [driveConnected, setDriveConnected] = useState(() => Boolean(getDriveAccessToken()));
  const [driveConnecting, setDriveConnecting] = useState(false);
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(() => getDriveUserEmail());
  const [driveFolder, setDriveFolder] = useState<DriveFolderInfo | null>(() => loadDrivePreferences().cachedFolder || null);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveLoadingFiles, setDriveLoadingFiles] = useState(false);
  const [driveError, setDriveError] = useState('');
  const [cropState, setCropState] = useState<{ open: boolean; slot: 'primary' | 'secondary'; dataUrl: string }>({
    open: false,
    slot: 'primary',
    dataUrl: '',
  });
  const [showProductForm, setShowProductForm] = useState(false);
  const [copyLoading, setCopyLoading] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [generatedCopy, setGeneratedCopy] = useState<{
    description: string;
    facebookCaption: string;
    tiktokCaption: string;
    hashtags: string[];
  } | null>(null);
  const primaryFileRef = useRef<HTMLInputElement | null>(null);
  const secondaryFileRef = useRef<HTMLInputElement | null>(null);

  // Inventory adjustment form
  const [invProductId, setInvProductId] = useState('');
  const [invVariantKey, setInvVariantKey] = useState('ALL');
  const [invType, setInvType] = useState<'restock' | 'adjust' | 'return'>('restock');
  const [invQty, setInvQty] = useState('10');
  const [invReason, setInvReason] = useState('');

  // Return request notes
  const [rmaNoteDrafts, setRmaNoteDrafts] = useState<Record<string, string>>({});

  // Voucher form
  const [editingVoucherId, setEditingVoucherId] = useState<string | null>(null);
  const [vCode, setVCode] = useState('');
  const [vTitle, setVTitle] = useState('');
  const [vDescription, setVDescription] = useState('');
  const [vType, setVType] = useState<DiscountType>('percent');
  const [vValue, setVValue] = useState('10');
  const [vMin, setVMin] = useState('300000');
  const [vMax, setVMax] = useState('50000');
  const [vLimit, setVLimit] = useState('100');
  const [vPerUserLimit, setVPerUserLimit] = useState('0');
  const [vScopeCategory, setVScopeCategory] = useState<'all' | Category>('all');
  const [vScopeProductIds, setVScopeProductIds] = useState<string[]>([]);
  const [vExpires, setVExpires] = useState('2028-12-31');
  const voucherFormRef = useRef<HTMLFormElement | null>(null);

  // Reviews filter & inline shop reply state
  const [reviewStarFilter, setReviewStarFilter] = useState<'all' | '5' | '4' | '3' | '2' | '1'>('all');
  const [reviewReplyDrafts, setReviewReplyDrafts] = useState<Record<string, string>>({});
  const [savingReviewReplyId, setSavingReviewReplyId] = useState<string | null>(null);

  // Audit log filters
  const [auditActorFilter, setAuditActorFilter] = useState('all');
  const [auditModuleFilter, setAuditModuleFilter] = useState('all');
  const [auditActionFilter, setAuditActionFilter] = useState('');

  // Flash Sale form
  const [fsEnabled, setFsEnabled] = useState(false);
  const [fsTitle, setFsTitle] = useState('Flash Sale Cuối Tuần');
  const [fsVoucher, setFsVoucher] = useState('SOI10');
  const [fsLabel, setFsLabel] = useState('Giảm 10% toàn bộ');
  const [fsEndsAt, setFsEndsAt] = useState('');

  useEffect(() => {
    if (flashSale) {
      setFsEnabled(flashSale.enabled);
      setFsTitle(flashSale.title || '');
      setFsVoucher(flashSale.voucherCode || '');
      setFsLabel(flashSale.discountLabel || '');
      if (flashSale.endsAt) {
        const dt = new Date(flashSale.endsAt);
        if (!Number.isNaN(dt.getTime())) {
          setFsEndsAt(dt.toISOString().slice(0, 16));
        }
      }
    }
  }, [flashSale]);

  // Support chat inbox
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [chatReply, setChatReply] = useState('');
  const [autoSendQuickReply, setAutoSendQuickReply] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const slashQuery = chatReply.startsWith('/') ? chatReply.slice(1).trim().toLowerCase() : null;
  const slashMatches = useMemo(() => {
    if (slashQuery === null) return [];
    return quickReplies.filter(
      (qr) =>
        qr.shortcut.toLowerCase().includes(`/${slashQuery}`) ||
        qr.label.toLowerCase().includes(slashQuery) ||
        qr.text.toLowerCase().includes(slashQuery),
    );
  }, [slashQuery, quickReplies]);

  useEffect(() => {
    if (section === 'support' && selectedRoomId) {
      joinChatRoom(selectedRoomId, 'admin', user?.displayName || `CSKH ${shopInfo.brandName}`);
    }
  }, [section, selectedRoomId, user?.displayName, shopInfo.brandName, joinChatRoom]);

  useEffect(() => {
    if (section === 'support') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, section]);

  useEffect(() => {
    if (isAdmin && (section === 'notifications' || section === 'uniforms' || section === 'orders' || section === 'products')) {
      void refreshAdminOpsData();
    }
  }, [isAdmin, section, refreshAdminOpsData]);

  // Separate Admin Portal passcode gate (Layer 1 before Google Auth + RBAC)
  const GATE_STORAGE_KEY = 'soi_studio_admin_gate_v1';
  const [gateChecked, setGateChecked] = useState(false);
  const [gateConfigured, setGateConfigured] = useState(false);
  const [gateSource, setGateSource] = useState<'env' | 'custom' | 'none'>('none');
  const [gateUnlocked, setGateUnlocked] = useState(false);
  const [gateInput, setGateInput] = useState('');
  const [gateShow, setGateShow] = useState(false);
  const [gateLoading, setGateLoading] = useState(false);
  const [gateError, setGateError] = useState('');

  // Owner setup / change passcode form
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const [passcodeError, setPasscodeError] = useState('');

  useEffect(() => {
    let active = true;
    const savedToken = sessionStorage.getItem(GATE_STORAGE_KEY) || '';
    fetch('/api/admin/passcode/status', {
      headers: savedToken ? { 'X-Admin-Gate-Token': savedToken } : {},
    })
      .then((r) => r.json())
      .then((data: { configured?: boolean; source?: 'env' | 'custom' | 'none'; unlocked?: boolean }) => {
        if (!active) return;
        const configured = Boolean(data.configured);
        setGateConfigured(configured);
        setGateSource(data.source || 'none');
        setGateUnlocked(Boolean(data.unlocked));
        if (configured && !data.unlocked && savedToken) {
          sessionStorage.removeItem(GATE_STORAGE_KEY);
        }
      })
      .catch(() => {
        if (!active) return;
        setGateError('Không kiểm tra được trạng thái khóa cổng quản lý.');
      })
      .finally(() => {
        if (active) setGateChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!gateChecked || gateConfigured || !isBootstrapAdmin || !user?.emailVerified) return;
    let active = true;
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'adminConfig', 'passcode'));
        if (!active || !snap.exists()) return;
        const d = snap.data() as {
          salt?: string;
          hash?: string;
          updatedAtMs?: number;
          updatedByEmail?: string;
        };
        if (!d.salt || !d.hash) return;
        const idToken = await user.getIdToken();
        const resp = await fetch('/api/admin/passcode/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            salt: d.salt,
            hash: d.hash,
            updatedAtMs: d.updatedAtMs,
            updatedByEmail: d.updatedByEmail,
          }),
        });
        const res = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          restored?: boolean;
          gateToken?: string;
        };
        if (!active || !resp.ok || !res.ok) return;
        if (res.gateToken) {
          sessionStorage.setItem(GATE_STORAGE_KEY, res.gateToken);
          setGateUnlocked(true);
        }
        setGateConfigured(true);
        setGateSource('custom');
        if (res.restored) {
          notify('Đã tự động khôi phục mật khẩu cổng quản lý từ sao lưu Cloud.', 'info');
        }
      } catch {
        // non-fatal: owner can still set passcode if restore fails
      }
    })();
    return () => {
      active = false;
    };
  }, [gateChecked, gateConfigured, isBootstrapAdmin, user, notify]);

  useEffect(() => {
    const onSessionRevoked = () => {
      sessionStorage.removeItem(GATE_STORAGE_KEY);
      setGateUnlocked(false);
      setGateInput('');
      setGateError('Phiên đăng nhập trên thiết bị này đã bị quản trị viên thu hồi từ xa.');
    };
    window.addEventListener('soi:admin-session-revoked', onSessionRevoked);
    return () => window.removeEventListener('soi:admin-session-revoked', onSessionRevoked);
  }, []);

  useEffect(() => {
    if (!isAdmin || !user || (gateConfigured && !gateUnlocked)) return;
    let cancelled = false;
    const pingSession = async () => {
      try {
        const headers = {
          'Content-Type': 'application/json',
          ...(await getAdminAuthHeaders()),
        };
        const resp = await fetch('/api/hr/sessions/heartbeat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            displayName: user.displayName || user.email || 'Quản trị viên',
            email: user.email || '',
            roleTitle: adminRoleTitle,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
            activeSection: section,
          }),
        });
        if (cancelled) return;
        if (resp.status === 401) {
          const payload = (await resp.json().catch(() => ({}))) as {
            revoked?: boolean;
            error?: string;
          };
          if (payload.revoked) {
            sessionStorage.removeItem(GATE_STORAGE_KEY);
            setGateUnlocked(false);
            setGateError(payload.error || 'Phiên thiết bị đã bị đăng xuất từ xa.');
            notify('Phiên đăng nhập trên thiết bị này đã bị thu hồi từ xa.', 'error');
            await logout();
          }
        }
      } catch {
        // ignore transient network errors
      }
    };
    void pingSession();
    const timer = window.setInterval(() => void pingSession(), 25000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isAdmin, user, gateConfigured, gateUnlocked, adminRoleTitle, section, getAdminAuthHeaders, logout, notify]);

  // Global Ctrl/Cmd+K shortcut for Command Palette inside unlocked Admin workspace
  useEffect(() => {
    const gateSatisfied = !gateConfigured || gateUnlocked;
    if (!isAdmin || !gateSatisfied) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAdmin, gateConfigured, gateUnlocked]);

  // Load lightweight HR, KOL & POS operational summary for Command Palette, Live Alerts, and Monthly P&L
  useEffect(() => {
    const gateSatisfied = !gateConfigured || gateUnlocked;
    if (!isAdmin || !user || !gateSatisfied) return;
    let active = true;
    setOpsSummary((prev) => ({ ...prev, loading: true }));
    const loadOpsSummary = async () => {
      try {
        const headers = await getAdminAuthHeaders();
        const [hrRes, featRes] = await Promise.all([
          fetch('/api/hr/state', { headers }),
          fetch('/api/features/admin', { headers }),
        ]);
        if (!active) return;
        const hrData = hrRes.ok
          ? ((await hrRes.json()) as {
              employees?: EmployeeCompProfile[];
              leaveSwapRequests?: LeaveSwapRequest[];
              payslips?: PayslipRecord[];
            })
          : {};
        const featData = featRes.ok
          ? ((await featRes.json()) as {
              affiliates?: AffiliateStat[];
              affiliatePayouts?: AffiliatePayoutRequest[];
              posReceipts?: Array<{ total: number; createdAt?: string }>;
            })
          : {};
        if (!active) return;
        setOpsSummary({
          employees: Array.isArray(hrData.employees) ? hrData.employees : [],
          leaveSwapRequests: Array.isArray(hrData.leaveSwapRequests) ? hrData.leaveSwapRequests : [],
          payslips: Array.isArray(hrData.payslips) ? hrData.payslips : [],
          affiliates: Array.isArray(featData.affiliates) ? featData.affiliates : [],
          affiliatePayouts: Array.isArray(featData.affiliatePayouts) ? featData.affiliatePayouts : [],
          posReceipts: Array.isArray(featData.posReceipts) ? featData.posReceipts : [],
          loading: false,
        });
      } catch {
        if (active) setOpsSummary((prev) => ({ ...prev, loading: false }));
      }
    };
    void loadOpsSummary();
    return () => {
      active = false;
    };
  }, [isAdmin, user, gateConfigured, gateUnlocked, section, getAdminAuthHeaders]);

  const stats = useMemo(
    () => computeRevenueStats(adminOrders, adminProducts),
    [adminOrders, adminProducts],
  );
  const extendedStats = useMemo(
    () => computeExtendedAnalytics(adminOrders),
    [adminOrders],
  );
  const profitStats = useMemo(
    () => computeProfitAnalytics(adminOrders, adminProducts),
    [adminOrders, adminProducts],
  );
  const crmProfiles = useMemo(
    () => buildCustomerCrmProfiles(adminOrders),
    [adminOrders],
  );
  const highRiskCrmCount = useMemo(
    () => crmProfiles.filter((c) => c.codRisk.level === 'high').length,
    [crmProfiles],
  );
  const filteredCrmProfiles = useMemo(() => {
    const q = crmSearch.trim().toLowerCase();
    const list = crmProfiles.filter((c) => {
      if (crmTierFilter !== 'all' && c.tier !== crmTierFilter) return false;
      if (!q) return true;
      const phoneKey = normalizePhoneForLookup(c.phone);
      const cNote = phoneKey ? customerInternalNotesMap[phoneKey] : undefined;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        Boolean(cNote?.note?.toLowerCase().includes(q)) ||
        Boolean(cNote?.usualSize?.toLowerCase().includes(q)) ||
        Boolean(cNote?.tags?.some((t) => t.toLowerCase().includes(q)))
      );
    });
    return [...list].sort((a, b) => {
      const aKey = normalizePhoneForLookup(a.phone);
      const bKey = normalizePhoneForLookup(b.phone);
      const aPin = aKey && customerInternalNotesMap[aKey]?.pinned ? 1 : 0;
      const bPin = bKey && customerInternalNotesMap[bKey]?.pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return b.totalSpent - a.totalSpent;
    });
  }, [crmProfiles, crmSearch, crmTierFilter, customerInternalNotesMap]);

  const attributionStats = useMemo(
    () => aggregateAttributionStats(adminOrders),
    [adminOrders],
  );
  const lowStockProducts = useMemo(
    () => adminProducts.filter((p) => p.stock <= 10),
    [adminProducts],
  );
  const perSizeLowStock = useMemo(
    () => computePerSizeLowStock(adminProducts, 5),
    [adminProducts],
  );
  const canManageExpenses = isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager';
  const canDeleteOrders = isBootstrapAdmin || adminRoleTitle === 'owner' || adminRoleTitle === 'manager';
  const expenseTotals = useMemo(() => computeExpenseTotals(adminExpenses), [adminExpenses]);
  const trueProfit = useMemo(
    () => computeTrueNetProfit(profitStats.netProductRevenue, profitStats.totalCogs, expenseTotals.grandTotal),
    [profitStats.netProductRevenue, profitStats.totalCogs, expenseTotals.grandTotal],
  );
  const todayDigestStats = useMemo(() => {
    const todayKey = new Date().toLocaleDateString('vi-VN');
    let todayOrdersCount = 0;
    let todayRevenue = 0;
    let highRiskCodCount = 0;
    for (const o of adminOrders) {
      if (o.status !== 'cancelled') {
        const ts = getOrderTimestampValue(o);
        if (ts > 0 && new Date(ts).toLocaleDateString('vi-VN') === todayKey) {
          todayOrdersCount += 1;
          todayRevenue += o.total;
        }
        if (o.paymentMethod === 'cod') {
          const r = computeEnhancedCodRisk(adminOrders, o);
          if (r.level === 'high' || r.requiresCallConfirm) highRiskCodCount += 1;
        }
      }
    }
    return { todayOrdersCount, todayRevenue, highRiskCodCount };
  }, [adminOrders]);

  const duplicatePhoneMap = useMemo(
    () => computeDuplicatePhoneOrdersMap(adminOrders),
    [adminOrders],
  );

  const restockForecast = useMemo(
    () => computeSizeRestockForecast(adminProducts, adminOrders),
    [adminProducts, adminOrders],
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    const list = adminOrders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderCodRiskOnly) {
        const risk = computeEnhancedCodRisk(adminOrders, o);
        const dup = duplicatePhoneMap[normalizePhoneForLookup(o.customerPhone || '')];
        if (o.paymentMethod !== 'cod' || (risk.level === 'low' && !dup?.isDuplicateRisk)) return false;
      }
      if (!q) return true;
      const meta = orderInternalMetaMap[o.id];
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        Boolean(meta?.internalNote?.toLowerCase().includes(q))
      );
    });
    return [...list].sort((a, b) => {
      const aPin = orderInternalMetaMap[a.id]?.internalPinned ? 1 : 0;
      const bPin = orderInternalMetaMap[b.id]?.internalPinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return getOrderTimestampValue(b) - getOrderTimestampValue(a);
    });
  }, [adminOrders, orderSearch, orderStatusFilter, orderCodRiskOnly, orderInternalMetaMap, duplicatePhoneMap]);

  const selectedOrders = useMemo(
    () => adminOrders.filter((o) => selectedOrderIds.includes(o.id)),
    [adminOrders, selectedOrderIds],
  );
  const allFilteredSelected =
    filteredOrders.length > 0 && filteredOrders.every((o) => selectedOrderIds.includes(o.id));

  const toggleOrderSelected = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId],
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const visibleSet = new Set(filteredOrders.map((o) => o.id));
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const next = new Set(selectedOrderIds);
      for (const o of filteredOrders) next.add(o.id);
      setSelectedOrderIds(Array.from(next));
    }
  };

  const runBulkStatus = async (targetStatus: OrderStatus) => {
    if (selectedOrders.length === 0) return;
    setBulkBusy(targetStatus);
    try {
      let okCount = 0;
      for (const ord of selectedOrders) {
        if (ord.status === targetStatus || ord.status === 'cancelled') continue;
        await updateOrderStatus(ord.id, targetStatus, ord.paymentStatus, ord.trackingNote);
        okCount += 1;
      }
      if (okCount > 0) {
        notify(`Đã cập nhật ${okCount} đơn sang "${ORDER_STATUS_LABELS[targetStatus]}".`, 'success');
      }
      setSelectedOrderIds([]);
    } finally {
      setBulkBusy(null);
    }
  };

  const runBulkWaybills = async () => {
    const candidates = selectedOrders.filter((o) => !o.waybillCode && o.status !== 'cancelled');
    if (candidates.length === 0) {
      notify('Các đơn đã chọn đều đã có mã vận đơn hoặc đã hủy.', 'info');
      return;
    }
    setBulkBusy('waybill');
    try {
      let created = 0;
      for (const ord of candidates) {
        const code = await createOrderWaybill(ord);
        if (code) created += 1;
      }
      notify(`Đã tạo thành công ${created}/${candidates.length} vận đơn.`, 'success');
      setSelectedOrderIds([]);
    } finally {
      setBulkBusy(null);
    }
  };

  const handleCopyDigestText = (text: string) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => notify('Đã sao chép báo cáo để dán vào Zalo / Telegram.', 'success'))
        .catch(() => notify('Không thể sao chép tự động, vui lòng thử lại.', 'error'));
    } else {
      notify('Trình duyệt không hỗ trợ sao chép tự động.', 'error');
    }
  };

  const orderStatusCounts = useMemo(
    () => countOrdersByStatus(adminOrders),
    [adminOrders],
  );

  const pendingReturnsCount = useMemo(
    () => returnRequests.filter((r) => r.status === 'pending').length,
    [returnRequests],
  );
  const pendingUniformsCount = useMemo(
    () => uniformRequests.filter((u) => u.status === 'pending').length,
    [uniformRequests],
  );
  const waitingRestockCount = useMemo(
    () => restockAlerts.filter((a) => a.status === 'waiting').length,
    [restockAlerts],
  );

  const mergedChatThreads = useMemo(() => {
    const map = new Map<string, { roomId: string; customerName: string; lastMessage: string; lastTimestamp: number }>();
    for (const r of storedChatRooms) {
      map.set(r.roomId, {
        roomId: r.roomId,
        customerName: r.customerName,
        lastMessage: r.lastMessage,
        lastTimestamp: r.lastTimestamp || 0,
      });
    }
    for (const t of chatThreads) {
      const prev = map.get(t.roomId);
      if (!prev || (t.lastTimestamp || 0) >= prev.lastTimestamp) {
        map.set(t.roomId, {
          roomId: t.roomId,
          customerName: t.customerName,
          lastMessage: t.lastMessage,
          lastTimestamp: t.lastTimestamp || 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastTimestamp - a.lastTimestamp);
  }, [chatThreads, storedChatRooms]);

  const pendingReviewsCount = useMemo(
    () => adminReviews.filter((r) => !r.visible && r.status !== 'hidden').length,
    [adminReviews],
  );
  const [approvalsBadgeCount, setApprovalsBadgeCount] = useState(0);

  const navItems = useMemo(() => {
    const allNavItems: Array<{ id: AdminSection; label: string; icon: typeof BarChart3; badge?: number }> = [
      { id: 'analytics', label: 'Tổng quan & Lãi lỗ', icon: BarChart3 },
      {
        id: 'approvals',
        label: 'Trung tâm duyệt',
        icon: Zap,
        badge:
          approvalsBadgeCount ||
          stats.pendingOrdersCount + pendingReturnsCount + pendingUniformsCount + pendingReviewsCount ||
          undefined,
      },
      { id: 'orders', label: 'Đơn hàng', icon: Package, badge: unreadOrdersCount || stats.pendingOrdersCount || undefined },
      { id: 'pos', label: 'Bán tại quầy (POS)', icon: ShoppingBag },
      { id: 'returns', label: 'Đổi size / Trả hàng', icon: RotateCcw, badge: pendingReturnsCount || undefined },
      { id: 'products', label: 'Sản phẩm & Kho', icon: Shirt, badge: lowStockProducts.length || undefined },
      { id: 'uniforms', label: 'Đồng phục & Sỉ', icon: Layers, badge: pendingUniformsCount || undefined },
      { id: 'notifications', label: 'Nhắc hàng & ZNS', icon: BellRing, badge: waitingRestockCount || undefined },
      { id: 'crm', label: 'Khách hàng (CRM)', icon: Users, badge: highRiskCrmCount || undefined },
      { id: 'support', label: 'Hỗ trợ & Tin nhanh', icon: Headphones, badge: mergedChatThreads.length || undefined },
      { id: 'vouchers', label: 'Voucher & Flash Sale', icon: Tag },
      { id: 'gift_cards', label: 'Thẻ quà tặng', icon: Gift },
      { id: 'kol', label: 'KOL / CTV', icon: Award },
      { id: 'homepage', label: 'Nội dung trang chủ', icon: LayoutTemplate },
      { id: 'articles', label: 'Tạp chí & Bài viết', icon: BookOpen },
      { id: 'reviews', label: 'Đánh giá sản phẩm', icon: MessageSquare, badge: pendingReviewsCount || undefined },
      { id: 'hr', label: adminRoleTitle === 'staff' ? 'Nhân sự & Ca' : 'Nhân sự & Phân quyền', icon: Shield },
      { id: 'checklist', label: 'Checklist vận hành', icon: ListChecks },
      { id: 'extensions', label: 'Tiện ích & Workspace', icon: Sparkles },
      { id: 'audit', label: 'Nhật ký quản trị', icon: ClipboardList },
      { id: 'shop', label: 'Cài đặt shop', icon: Store },
    ];
    return allNavItems.filter((item) =>
      canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, item.id, adminAllowedSections),
    );
  }, [
    approvalsBadgeCount,
    unreadOrdersCount,
    stats.pendingOrdersCount,
    highRiskCrmCount,
    pendingUniformsCount,
    pendingReturnsCount,
    pendingReviewsCount,
    lowStockProducts.length,
    waitingRestockCount,
    mergedChatThreads.length,
    adminRoleTitle,
    adminAllowedSections,
    isBootstrapAdmin,
  ]);

  const groupedNav = useMemo(() => {
    const q = normalizeViSearch(sidebarSearch);
    const byId = new Map(navItems.map((item) => [item.id, item]));
    return ADMIN_NAV_GROUPS.map((group) => {
      const items = group.sectionIds
        .map((id) => byId.get(id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .filter((item) => {
          if (!q) return true;
          const haystack = normalizeViSearch(`${item.label} ${group.label} ${ADMIN_NAV_KEYWORDS[item.id] || ''}`);
          return haystack.includes(q);
        });
      const badgeTotal = items.reduce((sum, it) => sum + (it.badge || 0), 0);
      return { ...group, items, badgeTotal };
    }).filter((group) => group.items.length > 0);
  }, [navItems, sidebarSearch]);

  const activeNavGroup = useMemo(
    () => ADMIN_NAV_GROUPS.find((g) => g.sectionIds.includes(section)) || ADMIN_NAV_GROUPS[0],
    [section],
  );

  const realtimeAlerts = useMemo(
    () =>
      computeAdminRealtimeAlerts({
        orders: adminOrders,
        returnRequests,
        uniformRequests,
        pendingPayouts: opsSummary.affiliatePayouts,
        leaveSwapRequests: opsSummary.leaveSwapRequests,
        lowStockVariantCount: perSizeLowStock.length,
        allowedSections: navItems.map((n) => n.id),
      }),
    [
      adminOrders,
      returnRequests,
      uniformRequests,
      opsSummary.affiliatePayouts,
      opsSummary.leaveSwapRequests,
      perSizeLowStock.length,
      navItems,
    ],
  );

  const handleSelectCommandItem = (item: AdminCommandItem) => {
    setSection(item.targetSection as AdminSection);
    if (item.kind === 'order' && item.searchHint) {
      setOrderStatusFilter('all');
      setOrderSearch(item.searchHint);
    } else if (item.kind === 'product') {
      setProductsSubTab('list');
    }
    setSidebarOpen(false);
  };

  const toggleNavGroup = (groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        localStorage.setItem('soi_admin_nav_groups', JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!isAdmin) return;
    if (navItems.length > 0 && !navItems.some((item) => item.id === section)) {
      setSection(navItems[0].id);
    }
  }, [isAdmin, navItems, section]);

  useEffect(() => {
    if (!invProductId && adminProducts.length > 0) {
      setInvProductId(adminProducts[0].id);
    }
  }, [adminProducts, invProductId]);

  const handleVerifyPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    if (!gateInput.trim()) {
      setGateError('Vui lòng nhập mật khẩu riêng của cổng quản lý.');
      return;
    }
    setGateLoading(true);
    try {
      const resp = await fetch('/api/admin/passcode/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: gateInput }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        gateToken?: string;
        error?: string;
      };
      if (!resp.ok || !data.gateToken) {
        setGateError(data.error || 'Mật khẩu không chính xác.');
        return;
      }
      sessionStorage.setItem(GATE_STORAGE_KEY, data.gateToken);
      setGateUnlocked(true);
      setGateInput('');
      setGateError('');
    } catch {
      setGateError('Lỗi kết nối máy chủ khi kiểm tra mật khẩu.');
    } finally {
      setGateLoading(false);
    }
  };

  const handleLockPortal = () => {
    sessionStorage.removeItem(GATE_STORAGE_KEY);
    setGateUnlocked(false);
    setGateInput('');
    setGateError('');
    notify('Đã khóa cổng quản lý.', 'info');
  };

  const handleSetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError('');
    if (!user) return;
    if (newPasscode.trim().length < 6) {
      setPasscodeError('Mật khẩu riêng phải có ít nhất 6 ký tự.');
      return;
    }
    if (newPasscode.trim() !== confirmPasscode.trim()) {
      setPasscodeError('Mật khẩu xác nhận không khớp.');
      return;
    }
    setPasscodeSaving(true);
    try {
      const idToken = await user.getIdToken();
      const gateToken = sessionStorage.getItem(GATE_STORAGE_KEY) || '';
      const resp = await fetch('/api/admin/passcode/set', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(gateToken ? { 'X-Admin-Gate-Token': gateToken } : {}),
        },
        body: JSON.stringify({
          currentPasscode,
          newPasscode: newPasscode.trim(),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        gateToken?: string;
        error?: string;
        backup?: {
          salt: string;
          hash: string;
          updatedAtMs: number;
          updatedByEmail: string;
        };
      };
      if (!resp.ok || !data.gateToken) {
        setPasscodeError(data.error || 'Không thể lưu mật khẩu cổng quản lý.');
        return;
      }
      if (isBootstrapAdmin && data.backup) {
        try {
          await setDoc(doc(db, 'adminConfig', 'passcode'), {
            id: 'passcode',
            salt: data.backup.salt,
            hash: data.backup.hash,
            updatedAtMs: data.backup.updatedAtMs,
            updatedByEmail: data.backup.updatedByEmail,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // non-fatal: passcode is already saved on server
        }
      }
      sessionStorage.setItem(GATE_STORAGE_KEY, data.gateToken);
      setGateConfigured(true);
      setGateSource('custom');
      setGateUnlocked(true);
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      notify('Đã lưu mật khẩu riêng cổng quản lý thành công (đã sao lưu Cloud).', 'success');
    } catch {
      setPasscodeError('Lỗi kết nối khi lưu mật khẩu.');
    } finally {
      setPasscodeSaving(false);
    }
  };

  // ── Loading gate ──
  if (!authReady || !gateChecked || (user && !adminRoleChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#141413] text-zinc-300">
        <p className="text-sm font-medium">Đang xác minh quyền truy cập quản lý...</p>
      </div>
    );
  }

  // ── Layer 1: Separate Passcode Gate (shown BEFORE Google Sign-In) ──
  if (gateConfigured && !gateUnlocked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#111113] px-4 py-12 text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#1A1A1D] p-8 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo brandName={shopInfo.brandName || 'SỢI STORE'} size="default" onDarkSurface />
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#D9FF00]/15 px-2.5 py-1 text-[11px] font-semibold text-[#D9FF00]">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Bảo mật nội bộ
            </span>
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-white">
            Mở khóa Cổng Quản lý
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Vui lòng nhập mật khẩu bảo mật nội bộ để tiếp tục. Khách hàng không có mật khẩu này sẽ không thể truy cập bước đăng nhập quản trị.
          </p>

          <form onSubmit={handleVerifyPasscode} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-gate-pass" className="mb-1.5 block text-xs font-semibold text-zinc-300">
                Mật khẩu riêng
              </label>
              <div className="relative">
                <input
                  id="admin-gate-pass"
                  type={gateShow ? 'text' : 'password'}
                  value={gateInput}
                  onChange={(e) => setGateInput(e.target.value)}
                  autoComplete="off"
                  autoFocus
                  placeholder="Nhập mật khẩu cổng quản lý..."
                  className="h-12 w-full rounded-xl border border-white/10 bg-[#111113] px-4 pr-11 text-sm text-white placeholder:text-zinc-500 focus:border-[#D9FF00]/70 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setGateShow((s) => !s)}
                  aria-label={gateShow ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-zinc-400 hover:text-white"
                >
                  {gateShow ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {gateError && (
              <p role="alert" className="rounded-lg border border-red-900/70 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                {gateError}
              </p>
            )}

            <button
              type="submit"
              disabled={gateLoading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#D9FF00] text-sm font-bold text-[#111113] transition-colors hover:bg-[#e4ff47] disabled:opacity-60"
            >
              {gateLoading ? 'Đang kiểm tra...' : 'Mở khóa quản trị'}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <PWAInstallButton portal="admin" variant="dark" compact iconOnlyOnMobile={false} />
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

  // ── Layer 2: Isolated Admin Google Login Screen ──
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#111113] px-4 py-12 text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#1A1A1D] p-8 shadow-2xl">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#D9FF00] text-[#111113]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-white">
            Đăng nhập Quản lý
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Cổng quản trị nội bộ dành riêng cho chủ cửa hàng và nhân sự được phân quyền. Dữ liệu đơn hàng và doanh thu tách biệt hoàn toàn khỏi trang khách hàng.
          </p>
          {!gateConfigured && (
            <p className="mt-3 rounded-lg border border-amber-700/60 bg-amber-950/50 px-3 py-2 text-xs text-amber-200">
              Chưa thiết lập mật khẩu riêng. Chủ sở hữu vui lòng xác thực Google để tạo mật khẩu khóa cổng quản lý.
            </p>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-white text-sm font-bold text-[#141413] transition-colors hover:bg-zinc-200"
          >
            Xác thực Google Quản trị
          </button>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <PWAInstallButton portal="admin" variant="dark" compact iconOnlyOnMobile={false} />
            <div className="ml-auto flex items-center gap-3">
              {gateConfigured && (
                <button
                  type="button"
                  onClick={handleLockPortal}
                  className="font-medium text-zinc-400 hover:text-white"
                >
                  Khóa lại mật khẩu
                </button>
              )}
              <button
                type="button"
                onClick={onExitToStore}
                className="font-medium text-zinc-400 hover:text-white"
              >
                ← Quay lại cửa hàng khách
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Unauthorized user rejected cleanly ──
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#111113] px-4 py-12 text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#1A1A1D] p-8 text-center shadow-2xl">
          <Shield className="mx-auto h-10 w-10 text-rose-400" aria-hidden="true" />
          <h1 className="mt-4 font-display text-xl font-bold text-white">
            Không có quyền truy cập
          </h1>
          <p className="mt-2 text-sm text-zinc-300">
            Tài khoản <strong className="text-white">{user.email}</strong> chưa được cấp quyền quản lý {shopInfo.brandName || 'SỢI STORE'}.
          </p>
          <p className="mt-3 rounded-xl border border-white/10 bg-[#111113] px-3 py-2 font-mono text-xs text-zinc-400 break-all">
            UID: {user.uid}
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={logout}
              className="h-11 flex-1 rounded-xl bg-white text-xs font-bold text-[#111113] hover:bg-zinc-200"
            >
              Đăng xuất
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="h-11 flex-1 rounded-xl border border-white/15 text-xs font-semibold text-white hover:bg-white/10"
            >
              Về trang bán hàng
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Dedicated /staff portal separation for plain staff accounts ──
  if (!isBootstrapAdmin && adminRoleTitle === 'staff') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#111113] px-4 py-12 text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1A1A1D] p-8 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#D9FF00] text-[#111113]">
            <Shield className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-display text-xl font-bold text-white">
            Khu vực dành cho Chủ sở hữu &amp; Quản lý
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Tài khoản <strong className="text-white">{user.email}</strong> có vai trò <strong>Nhân viên vận hành</strong>. Vui lòng sử dụng cổng làm việc riêng tại <code className="font-mono text-[#D9FF00]">/staff</code> để truy cập toàn bộ các mục đã được phân quyền.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (onGoStaff) onGoStaff();
                else window.location.assign('/staff');
              }}
              className="h-11 w-full rounded-xl bg-[#D9FF00] text-sm font-extrabold text-[#111113] hover:bg-[#c8eb00]"
            >
              Mở Cổng Nhân Viên (/staff)
            </button>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={onExitToStore}
                className="h-10 flex-1 rounded-xl border border-white/15 text-xs font-semibold text-zinc-200 hover:bg-white/10"
              >
                Về trang bán hàng
              </button>
              <button
                type="button"
                onClick={logout}
                className="h-10 flex-1 rounded-xl border border-white/15 text-xs font-semibold text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                Đăng xuất
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Mandatory first-time passcode setup for verified Owner ──
  if (!gateConfigured && isBootstrapAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#111113] px-4 py-12 text-zinc-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#1A1A1D] p-8 shadow-2xl">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#D9FF00] text-[#111113]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-white">
            Tạo mật khẩu riêng cổng quản lý
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Mật khẩu này sẽ khóa lớp ngoài của trang <code className="font-mono text-xs text-white">/admin</code> trước khi hiện nút đăng nhập Google. Mật khẩu được băm bảo mật (scrypt) trên máy chủ.
          </p>
          <form onSubmit={handleSetPasscode} className="mt-6 space-y-3.5">
            <input
              type="password"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
              className="h-11 w-full rounded-xl border border-white/10 bg-[#111113] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#D9FF00]/70 focus:outline-none"
            />
            <input
              type="password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Nhập lại mật khẩu mới"
              className="h-11 w-full rounded-xl border border-white/10 bg-[#111113] px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-[#D9FF00]/70 focus:outline-none"
            />
            {passcodeError && (
              <p role="alert" className="rounded-xl border border-red-900/70 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                {passcodeError}
              </p>
            )}
            <button
              type="submit"
              disabled={passcodeSaving}
              className="h-11 w-full rounded-xl bg-[#D9FF00] text-sm font-bold text-[#111113] hover:bg-[#e4ff47] disabled:opacity-60"
            >
              {passcodeSaving ? 'Đang lưu...' : 'Lưu & vào trang quản trị'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const { primaryItems: mobilePrimaryTabs, moreItems: mobileMoreTabs } = partitionMobileBottomNav(
    navItems,
    ADMIN_MOBILE_PRIMARY_IDS,
    ADMIN_MOBILE_MORE_ORDER,
    4,
  );
  const isMoreTabActive = mobileMoreTabs.some((item) => item.id === section);
  const moreUnreadTotal = mobileMoreTabs.reduce((sum, item) => sum + (item.badge || 0), 0);
  const showStatusBarOnMobile = shouldShowAdminStatusBarOnMobile(section);
  const activeNavItem = navItems.find((n) => n.id === section);

  const handleExportCsv = () => {
    if (adminOrders.length === 0) {
      notify('Chưa có đơn hàng để xuất CSV.', 'info');
      return;
    }
    const csv = buildOrdersCsv(adminOrders, adminProducts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `soi-studio-doanh-thu-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('Đã xuất báo cáo doanh thu & lợi nhuận CSV.', 'success');
  };

  const handleSaveFlashSale = async (e: React.FormEvent) => {
    e.preventDefault();
    const isoEnd = fsEndsAt
      ? new Date(fsEndsAt).toISOString()
      : new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    await saveFlashSale({
      enabled: fsEnabled,
      title: fsTitle.trim() || 'Flash Sale Cuối Tuần',
      voucherCode: fsVoucher.trim().toUpperCase(),
      discountLabel: fsLabel.trim(),
      endsAt: isoEnd,
    });
  };

  const openNewProduct = () => {
    setEditingProductId(null);
    setProdName('');
    setProdSku(`SOI-${Math.floor(100 + Math.random() * 899)}`);
    setProdCat('unisex');
    setProdPrice('349000');
    setProdCostPrice('150000');
    setProdStock('30');
    setProdMaterial('100% Cotton Organic 280GSM');
    setProdFit('Boxy Unisex');
    setProdDesc('');
    setProdImg(IMAGE_PRESETS[0].url);
    setProdSecondaryImg('');
    setProdModelInfo('');
    setProdVideoUrl('');
    setProdColors([{ name: 'Mặc định', hex: '#232325' }]);
    setProdSizes(['S', 'M', 'L', 'XL']);
    setProdVariantStock({});
    setImageUploadError('');
    setCopyError('');
    setGeneratedCopy(null);
    setShowProductForm(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProductId(p.id);
    setProdName(p.name);
    setProdSku(p.sku);
    setProdCat(p.category);
    setProdPrice(String(p.price));
    setProdCostPrice(String(p.costPrice ?? 0));
    setProdStock(String(p.stock));
    setProdMaterial(p.material);
    setProdFit(p.fit);
    setProdDesc(p.description);
    setProdImg(p.imageUrl);
    setProdSecondaryImg(p.secondaryImageUrl || '');
    setProdModelInfo(p.modelInfo || '');
    setProdVideoUrl(p.videoUrl || '');
    setProdColors(p.colors.length > 0 ? p.colors : [{ name: 'Mặc định', hex: '#232325' }]);
    setProdSizes(p.sizes.length > 0 ? p.sizes : ['S', 'M', 'L', 'XL']);
    setProdVariantStock(p.variantStock ? { ...p.variantStock } : {});
    setImageUploadError('');
    setCopyError('');
    setGeneratedCopy(null);
    setShowProductForm(true);
  };

  const handleGenerateProductCopy = async () => {
    setCopyError('');
    if (prodName.trim().length < 2) {
      setCopyError('Vui lòng nhập tên sản phẩm trước khi tạo nội dung AI.');
      return;
    }
    setCopyLoading(true);
    try {
      const resp = await fetch('/api/ai/product-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: prodName.trim(),
          category: prodCat,
          material: prodMaterial.trim(),
          fit: prodFit.trim(),
          price: Number(prodPrice) || 0,
          colors: prodColors.map((c) => c.name).filter(Boolean),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        description?: string;
        facebookCaption?: string;
        tiktokCaption?: string;
        hashtags?: string[] | string;
        error?: string;
      };
      if (!resp.ok || !data.description) {
        throw new Error(data.error || 'Không thể tạo nội dung bằng AI lúc này.');
      }
      const normalizedTags = Array.isArray(data.hashtags)
        ? data.hashtags.filter((t): t is string => typeof t === 'string' && Boolean(t.trim()))
        : typeof data.hashtags === 'string'
          ? data.hashtags.split(/\s+/).filter(Boolean)
          : [];
      setProdDesc(data.description);
      setGeneratedCopy({
        description: data.description,
        facebookCaption: data.facebookCaption || '',
        tiktokCaption: data.tiktokCaption || '',
        hashtags: normalizedTags,
      });
      notify('Đã tạo mô tả sản phẩm & caption mạng xã hội bằng AI.', 'success');
    } catch (err) {
      setCopyError(err instanceof Error ? err.message : 'Lỗi kết nối trợ lý AI.');
    } finally {
      setCopyLoading(false);
    }
  };

  const handleRecordInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invProductId) {
      notify('Vui lòng chọn sản phẩm.', 'error');
      return;
    }
    const rawQty = Number(invQty);
    if (!Number.isFinite(rawQty) || rawQty === 0) {
      notify('Vui lòng nhập số lượng khác 0.', 'error');
      return;
    }
    const delta = invType === 'adjust' ? Math.round(rawQty) : Math.abs(Math.round(rawQty));
    const restockedProduct = adminProducts.find((p) => p.id === invProductId) || null;
    const chosenVariantKey = invVariantKey && invVariantKey !== 'ALL' ? invVariantKey : '';
    await recordInventoryAdjustment({
      productId: invProductId,
      delta,
      type: invType,
      reason: invReason.trim() || INVENTORY_TYPE_LABELS[invType],
      ...(chosenVariantKey ? { variantKey: chosenVariantKey } : {}),
    });
    if (restockedProduct && delta > 0) {
      let parsedColor: string | undefined;
      let parsedSize: SizeOption | undefined;
      if (chosenVariantKey.includes('__')) {
        const [cPart, sPart] = chosenVariantKey.split('__');
        parsedColor = cPart || undefined;
        parsedSize = (sPart as SizeOption) || undefined;
      } else if (chosenVariantKey) {
        parsedSize = chosenVariantKey as SizeOption;
      }
      setLastRestockTagPrompt({
        product: restockedProduct,
        color: parsedColor,
        size: parsedSize,
        quantity: Math.min(100, Math.max(1, delta)),
      });
    }
    setInvQty('10');
    setInvReason('');
    setInvVariantKey('ALL');
  };

  const syncDriveFolderAndFiles = async (accessToken: string) => {
    const folder = await findOrCreateShirtFolder(accessToken, drivePrefs.folderName || DEFAULT_DRIVE_FOLDER_NAME);
    setDriveFolder(folder);
    const nextPrefs = { ...drivePrefs, cachedFolder: folder };
    setDrivePrefs(nextPrefs);
    saveDrivePreferences(nextPrefs);
    const files = await listFilesInDriveFolder(accessToken, folder.id);
    setDriveFiles(files);
    return folder;
  };

  const handleConnectDrive = async () => {
    setDriveConnecting(true);
    setDriveError('');
    try {
      const { accessToken, user: driveUser } = await connectGoogleDrive();
      setDriveConnected(true);
      setDriveUserEmail(driveUser.email || null);
      setDriveLoadingFiles(true);
      const folder = await syncDriveFolderAndFiles(accessToken);
      notify(`Đã kết nối Google Drive & sẵn sàng thư mục "${folder.name}".`, 'success');
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveConnected(false);
        setDriveError(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : 'Chưa thể kết nối Google Drive. Vui lòng thử lại.');
      }
    } finally {
      setDriveConnecting(false);
      setDriveLoadingFiles(false);
    }
  };

  const handleDisconnectDrive = () => {
    clearDriveAccessToken();
    setDriveConnected(false);
    setDriveUserEmail(null);
    setDriveFiles([]);
    setDriveError('');
    notify('Đã ngắt phiên kết nối Google Drive.', 'info');
  };

  const handleToggleDriveAutoUpload = (enabled: boolean) => {
    const nextPrefs = { ...drivePrefs, autoUpload: enabled };
    setDrivePrefs(nextPrefs);
    saveDrivePreferences(nextPrefs);
  };

  const handleRefreshDrive = async () => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      setDriveError('Phiên kết nối Google Drive đã hết hạn. Vui lòng kết nối lại.');
      return;
    }
    setDriveLoadingFiles(true);
    setDriveError('');
    try {
      await syncDriveFolderAndFiles(token);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveConnected(false);
        setDriveError(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : 'Không thể làm mới thư mục Drive.');
      }
    } finally {
      setDriveLoadingFiles(false);
    }
  };

  const handleDeleteDriveFile = async (file: DriveFileItem) => {
    const token = getDriveAccessToken();
    if (!token) {
      setDriveConnected(false);
      setDriveError('Phiên kết nối Google Drive đã hết hạn. Vui lòng kết nối lại.');
      return;
    }
    try {
      await deleteDriveFile(token, file.id);
      setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
      notify(`Đã xóa "${file.name}" khỏi Google Drive.`, 'info');
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveConnected(false);
        setDriveError(err.message);
      } else {
        notify(err instanceof Error ? err.message : 'Không thể xóa ảnh trên Google Drive.', 'error');
      }
    }
  };

  const syncEditedProductImageUrl = async (
    slot: 'primary' | 'secondary',
    nextUrl: string,
  ): Promise<boolean> => {
    if (!editingProductId) return false;
    const existingProd = adminProducts.find((item) => item.id === editingProductId);
    if (!existingProd) return false;
    const rawColors = prodColors.length > 0 ? prodColors : existingProd.colors;
    const sanitizedColors = rawColors.slice(0, 8).map((c) => {
      const cleanColorImg = c.imageUrl ? normalizeDriveShareImageUrl(c.imageUrl) : '';
      return {
        name: c.name.trim().slice(0, 40) || 'Mặc định',
        hex: c.hex || '#232325',
        ...(cleanColorImg && isSafeImageUrl(cleanColorImg) && cleanColorImg.length <= 500
          ? { imageUrl: cleanColorImg }
          : {}),
      };
    });
    const rawSku = (prodSku.trim() || existingProd.sku || 'SOI-ITEM').slice(0, 40);
    const safeSku = rawSku.length >= 2 ? rawSku : 'SOI-ITEM';
    const rawName = (prodName.trim() || existingProd.name || 'Sản phẩm').slice(0, 120);
    const safeName = rawName.length >= 2 ? rawName : 'Sản phẩm';
    await saveProduct({
      id: existingProd.id,
      sku: safeSku,
      name: safeName,
      category: prodCat || existingProd.category,
      price: Math.min(50000000, Math.max(1000, Math.round(Number(prodPrice) || existingProd.price))),
      costPrice: Math.min(50000000, Math.max(0, Math.round(Number(prodCostPrice) || existingProd.costPrice || 0))),
      compareAtPrice: Math.min(50000000, Math.max(0, Math.round(existingProd.compareAtPrice || 0))),
      description: (prodDesc.trim() || existingProd.description).slice(0, 1200),
      material: (prodMaterial.trim() || existingProd.material || '100% Cotton').slice(0, 160),
      fit: (prodFit.trim() || existingProd.fit || 'Relaxed').slice(0, 80),
      imageUrl: (slot === 'primary' ? nextUrl : (normalizeDriveShareImageUrl(prodImg) || existingProd.imageUrl)).slice(0, 500),
      secondaryImageUrl: (
        slot === 'secondary'
          ? nextUrl
          : (normalizeDriveShareImageUrl(prodSecondaryImg) || existingProd.secondaryImageUrl || '')
      ).slice(0, 500),
      colors: sanitizedColors.length > 0 ? sanitizedColors : [{ name: 'Đen', hex: '#232325' }],
      sizes: (prodSizes.length > 0 ? prodSizes : existingProd.sizes).slice(0, 6),
      stock: Math.min(100000, Math.max(0, Math.floor(existingProd.stock))),
      ...(existingProd.variantStock ? { variantStock: existingProd.variantStock } : {}),
      featured: existingProd.featured,
      active: existingProd.active,
    });
    return true;
  };

  const uploadPreparedDataUrl = async (
    uploadDataUrl: string,
    slot: 'primary' | 'secondary',
    options?: { forceDriveToken?: string; preferDrive?: boolean },
  ) => {
    setUploadingImage(slot);
    setImageUploadError('');
    try {
      const activeDriveToken = options?.forceDriveToken || getDriveAccessToken();
      const shouldUseDrive = Boolean(
        activeDriveToken && (options?.preferDrive ?? drivePrefs.autoUpload),
      );
      let driveFallbackNote = '';

      if (shouldUseDrive && activeDriveToken) {
        try {
          const targetFolder =
            driveFolder ||
            (await findOrCreateShirtFolder(
              activeDriveToken,
              drivePrefs.folderName || DEFAULT_DRIVE_FOLDER_NAME,
            ));
          if (!driveFolder) {
            setDriveFolder(targetFolder);
            const nextPrefs = { ...drivePrefs, cachedFolder: targetFolder };
            setDrivePrefs(nextPrefs);
            saveDrivePreferences(nextPrefs);
          }
          const fileName = buildShirtDriveFileName(
            prodName.trim() || 'ao-thun',
            slot,
            'image/jpeg',
          );
          const savedFile = await uploadImageDataUrlToDrive(activeDriveToken, {
            dataUrl: uploadDataUrl,
            fileName,
            folderId: targetFolder.id,
            makePublic: true,
          });
          const publicUrl = savedFile.publicImageUrl || buildPublicDriveImageUrl(savedFile.id);
          if (slot === 'primary') setProdImg(publicUrl);
          else setProdSecondaryImg(publicUrl);
          setDriveFiles((prev) => [
            savedFile,
            ...prev.filter((item) => item.id !== savedFile.id),
          ]);
          const synced = await syncEditedProductImageUrl(slot, publicUrl);
          notify(
            `Đã lưu ảnh lên Google Drive "${targetFolder.name}" & tự đổi thành link ảnh cố định${
              synced ? ' (đã đồng bộ lên web)' : ''
            }.`,
            'success',
          );
          return;
        } catch (driveErr) {
          if (driveErr instanceof DriveAuthError) {
            setDriveConnected(false);
            setDriveError(driveErr.message);
            driveFallbackNote = ' (Phiên Drive vừa hết hạn, đã chuyển sang lưu dự phòng.)';
          } else {
            const msg =
              driveErr instanceof Error ? driveErr.message : 'Không thể lưu lên Google Drive.';
            setDriveError(msg);
            driveFallbackNote = ' (Chưa lưu được lên Drive, đã chuyển sang lưu dự phòng.)';
          }
        }
      }

      const uploaded = await uploadImageDataUrl(uploadDataUrl);
      if (slot === 'primary') setProdImg(uploaded.url);
      else setProdSecondaryImg(uploaded.url);
      const syncedFallback =
        uploaded.provider === 'cloudinary'
          ? await syncEditedProductImageUrl(slot, uploaded.url)
          : false;

      notify(
        (uploaded.provider === 'cloudinary'
          ? `Đã cắt khung 4:3 và lưu ảnh vĩnh viễn lên Cloudinary${syncedFallback ? ' (đã đồng bộ lên web)' : ''}.`
          : 'Đã tải ảnh lên bộ nhớ tạm (/uploads/). Để giữ ảnh vĩnh viễn khi tải lại trang, hãy kết nối Google Drive ở khung trên.') +
          driveFallbackNote,
        uploaded.provider === 'cloudinary' ? 'success' : 'info',
      );
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : 'Không thể tải ảnh lên.');
    } finally {
      setUploadingImage(null);
      if (slot === 'primary' && primaryFileRef.current) primaryFileRef.current.value = '';
      if (slot === 'secondary' && secondaryFileRef.current) secondaryFileRef.current.value = '';
    }
  };

  const handleConnectDriveAndUpload = async (
    croppedDataUrl: string,
    slot: 'primary' | 'secondary',
  ) => {
    // Call connectGoogleDrive immediately inside click handler so Safari iOS allows the auth popup.
    const driveAuthPromise = connectGoogleDrive();
    setDriveConnecting(true);
    setDriveError('');
    setImageUploadError('');
    setUploadingImage(slot);
    try {
      const { accessToken, user: driveUser } = await driveAuthPromise;
      setDriveConnected(true);
      setDriveUserEmail(driveUser.email || null);
      if (!drivePrefs.autoUpload) {
        const nextPrefs = { ...drivePrefs, autoUpload: true };
        setDrivePrefs(nextPrefs);
        saveDrivePreferences(nextPrefs);
      }
      await uploadPreparedDataUrl(croppedDataUrl, slot, {
        forceDriveToken: accessToken,
        preferDrive: true,
      });
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveConnected(false);
        setDriveError(err.message);
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : 'Chưa thể kết nối Google Drive. Vui lòng thử lại.';
        setDriveError(msg);
        setImageUploadError(msg);
      }
    } finally {
      setDriveConnecting(false);
      setUploadingImage(null);
    }
  };

  const resolveDriveFilePublicUrl = async (file: DriveFileItem): Promise<string> => {
    if (file.shared && file.publicImageUrl) {
      return file.publicImageUrl;
    }
    let token = getDriveAccessToken();
    if (!token) {
      // Trigger popup synchronously before await when token is missing.
      const authRes = await connectGoogleDrive();
      token = authRes.accessToken;
      setDriveConnected(true);
      setDriveUserEmail(authRes.user.email || null);
    }
    const publicUrl = await ensureDriveFilePublicImageUrl(token, file.id);
    setDriveFiles((prev) =>
      prev.map((item) =>
        item.id === file.id ? { ...item, shared: true, publicImageUrl: publicUrl } : item,
      ),
    );
    return publicUrl;
  };

  const handleUseDriveFile = async (file: DriveFileItem, slot: 'primary' | 'secondary') => {
    try {
      const publicUrl = await resolveDriveFilePublicUrl(file);
      if (slot === 'primary') setProdImg(publicUrl);
      else setProdSecondaryImg(publicUrl);
      setImageUploadError('');
      setShowProductForm(true);
      const synced = await syncEditedProductImageUrl(slot, publicUrl);
      notify(
        `Đã gắn link ảnh Google Drive vào ${slot === 'primary' ? 'Ảnh chính' : 'Ảnh phụ'}${
          synced ? ' & đồng bộ lên web' : ''
        }.`,
        'success',
      );
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveConnected(false);
        setDriveError(err.message);
      }
      notify(
        err instanceof Error ? err.message : 'Không thể bật link công khai cho ảnh Drive này.',
        'error',
      );
    }
  };

  const handleCopyDriveFileLink = async (file: DriveFileItem) => {
    try {
      const publicUrl = await resolveDriveFilePublicUrl(file);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(publicUrl);
      }
      notify('Đã sao chép link ảnh công khai từ Google Drive.', 'success');
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setDriveConnected(false);
        setDriveError(err.message);
      }
      notify(
        err instanceof Error ? err.message : 'Không thể sao chép link ảnh Google Drive.',
        'error',
      );
    }
  };

  const handleUploadImage = async (file: File | undefined, slot: 'primary' | 'secondary') => {
    if (!file) return;
    setImageUploadError('');
    setUploadingImage(slot);
    try {
      const preparedDataUrl = await prepareImageDataUrlForUpload(file, { maxDim: 1600, quality: 0.88 });
      setCropState({ open: true, slot, dataUrl: preparedDataUrl });
      if (slot === 'primary' && primaryFileRef.current) primaryFileRef.current.value = '';
      if (slot === 'secondary' && secondaryFileRef.current) secondaryFileRef.current.value = '';
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : 'Không thể tải ảnh lên.');
    } finally {
      setUploadingImage(null);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prodName.trim().length < 2) {
      notify('Vui lòng nhập tên sản phẩm.', 'error');
      return;
    }
    if (!isSafeImageUrl(prodImg)) {
      setImageUploadError('Vui lòng tải ảnh lên hoặc nhập đường dẫn http(s):// /uploads/ hợp lệ.');
      return;
    }
    if (prodSecondaryImg.trim() && !isSafeImageUrl(prodSecondaryImg)) {
      setImageUploadError('Đường dẫn ảnh phụ không hợp lệ.');
      return;
    }
    const id =
      editingProductId ||
      `tee-${prodName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}-${Date.now().toString(36)}`;
    const cleanVariantStock: Record<string, number> = {};
    for (const [k, v] of Object.entries(prodVariantStock)) {
      if (Number.isFinite(v) && v >= 0) cleanVariantStock[k] = Math.floor(v);
    }
    const variantSum = Object.values(cleanVariantStock).reduce((s, n) => s + n, 0);
    const totalStock =
      Object.keys(cleanVariantStock).length > 0
        ? variantSum
        : Math.max(0, Number(prodStock) || 0);

    const normalizedPrimaryImg = normalizeDriveShareImageUrl(prodImg);
    const normalizedSecondaryImg = normalizeDriveShareImageUrl(prodSecondaryImg);
    if (normalizedPrimaryImg.length > 500) {
      setImageUploadError('Đường dẫn ảnh chính quá dài (tối đa 500 ký tự).');
      return;
    }
    if (normalizedSecondaryImg.length > 500) {
      setImageUploadError('Đường dẫn ảnh phụ quá dài (tối đa 500 ký tự).');
      return;
    }

    const existingProd = editingProductId
      ? adminProducts.find((item) => item.id === editingProductId)
      : undefined;
    const rawSku = (prodSku.trim() || existingProd?.sku || 'SOI-NEW').slice(0, 40);
    const safeSku = rawSku.length >= 2 ? rawSku : 'SOI-NEW';
    const safeName = prodName.trim().slice(0, 120);
    const safePrice = Math.min(50000000, Math.max(1000, Math.round(Number(prodPrice) || 0)));
    const safeCostPrice = Math.min(50000000, Math.max(0, Math.round(Number(prodCostPrice) || 0)));
    const safeCompareAtPrice = Math.min(50000000, Math.max(0, Math.round(existingProd?.compareAtPrice || 0)));
    const safeStock = Math.min(100000, Math.max(0, Math.floor(totalStock)));
    const safeColors = prodColors.slice(0, 8).map((c) => {
      const cleanColorImg = c.imageUrl ? normalizeDriveShareImageUrl(c.imageUrl) : '';
      return {
        name: c.name.trim().slice(0, 40) || 'Mặc định',
        hex: c.hex || '#232325',
        ...(cleanColorImg && isSafeImageUrl(cleanColorImg) && cleanColorImg.length <= 500
          ? { imageUrl: cleanColorImg }
          : {}),
      };
    });
    const safeSizes = (prodSizes.length > 0 ? prodSizes : existingProd?.sizes || ['M', 'L']).slice(0, 6);

    await saveProduct({
      id,
      sku: safeSku,
      name: safeName,
      category: prodCat,
      price: safePrice,
      costPrice: safeCostPrice,
      compareAtPrice: safeCompareAtPrice,
      description: (prodDesc.trim() || `Áo thun cotton chất lượng cao từ ${shopInfo.brandName || 'SỢI STORE'}.`).slice(0, 1200),
      material: (prodMaterial.trim() || '100% Cotton').slice(0, 160),
      fit: (prodFit.trim() || 'Relaxed').slice(0, 80),
      imageUrl: normalizedPrimaryImg,
      secondaryImageUrl: normalizedSecondaryImg,
      modelInfo: prodModelInfo.trim().slice(0, 200),
      videoUrl: prodVideoUrl.trim().slice(0, 500),
      colors: safeColors.length > 0 ? safeColors : [{ name: 'Đen', hex: '#232325' }],
      sizes: safeSizes,
      stock: safeStock,
      ...(Object.keys(cleanVariantStock).length > 0 ? { variantStock: cleanVariantStock } : {}),
      featured: existingProd ? existingProd.featured : true,
      active: existingProd ? existingProd.active : true,
    });
    setShowProductForm(false);
  };

  const resetVoucherForm = () => {
    setEditingVoucherId(null);
    setVCode('');
    setVTitle('');
    setVDescription('');
    setVType('percent');
    setVValue('10');
    setVMin('300000');
    setVMax('50000');
    setVLimit('100');
    setVPerUserLimit('0');
    setVScopeCategory('all');
    setVScopeProductIds([]);
    setVExpires('2028-12-31');
  };

  const openEditVoucher = (v: Voucher) => {
    setEditingVoucherId(v.id);
    setVCode(v.code);
    setVTitle(v.title);
    setVDescription(v.description || v.title);
    setVType(v.discountType);
    setVValue(String(v.discountValue));
    setVMin(String(v.minOrderAmount));
    setVMax(String(v.maxDiscountAmount));
    setVLimit(String(v.usageLimit));
    setVPerUserLimit(String(v.perUserLimit ?? 0));
    setVScopeCategory(v.scopeCategory || 'all');
    setVScopeProductIds(Array.isArray(v.scopeProductIds) ? v.scopeProductIds : []);
    const datePart = typeof v.expiresAt === 'string' && v.expiresAt.length >= 10
      ? v.expiresAt.slice(0, 10)
      : '2028-12-31';
    setVExpires(datePart);
    voucherFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSaveVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = vCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3 || vTitle.trim().length < 2) {
      notify('Vui lòng nhập mã voucher (>=3 ký tự) và tiêu đề.', 'error');
      return;
    }
    const existingById = editingVoucherId
      ? adminVouchers.find((item) => item.id === editingVoucherId)
      : undefined;
    const duplicateCode = adminVouchers.find(
      (item) => item.code.toUpperCase() === code && item.id !== editingVoucherId,
    );
    if (duplicateCode) {
      notify(`Mã voucher "${code}" đã tồn tại. Vui lòng chọn mã khác.`, 'error');
      return;
    }
    const targetId = editingVoucherId || `voucher-${code.toLowerCase()}`;
    const cleanTitle = vTitle.trim().slice(0, 100);
    const cleanDescription = (vDescription.trim() || cleanTitle).slice(0, 300);
    const safeExpiresDate = /^\d{4}-\d{2}-\d{2}$/.test(vExpires) ? vExpires : '2028-12-31';
    const numericValue = Math.max(0, Number(vValue) || 0);
    const clampedValue = vType === 'percent' ? Math.min(100, numericValue) : Math.min(10000000, numericValue);
    const safePerUser = Math.min(1000, Math.max(0, Math.round(Number(vPerUserLimit) || 0)));
    await saveVoucher({
      id: targetId,
      code,
      title: cleanTitle,
      description: cleanDescription,
      discountType: vType,
      discountValue: clampedValue,
      minOrderAmount: Math.min(50000000, Math.max(0, Number(vMin) || 0)),
      maxDiscountAmount: Math.min(50000000, Math.max(0, Number(vMax) || 0)),
      usageLimit: Math.min(1000000, Math.max(1, Number(vLimit) || 100)),
      usedCount: existingById ? existingById.usedCount : 0,
      ...(safePerUser > 0 ? { perUserLimit: safePerUser } : {}),
      ...(vScopeCategory !== 'all' ? { scopeCategory: vScopeCategory } : {}),
      ...(vScopeProductIds.length > 0 ? { scopeProductIds: vScopeProductIds } : {}),
      active: existingById ? existingById.active : true,
      expiresAt: `${safeExpiresDate}T23:59:59Z`,
    });
    resetVoucherForm();
  };

  const handleSaveReviewReply = async (reviewId: string) => {
    const text = (reviewReplyDrafts[reviewId] || '').trim();
    if (!text) {
      notify('Vui lòng nhập nội dung phản hồi của shop.', 'error');
      return;
    }
    setSavingReviewReplyId(reviewId);
    try {
      await updateDoc(doc(db, 'reviews', reviewId), {
        shopReply: text.slice(0, 600),
        shopRepliedAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
      notify('Đã lưu phản hồi của shop cho đánh giá này.', 'success');
    } catch {
      notify('Không thể lưu phản hồi. Vui lòng thử lại.', 'error');
    } finally {
      setSavingReviewReplyId(null);
    }
  };

  const sidebarInner = (
    <>
        {/* Brand header */}
        <div className="shrink-0 border-b border-white/[0.08] pt-[env(safe-area-inset-top,0px)] lg:pt-0">
          <div className={`flex min-h-[64px] items-center justify-between gap-2.5 px-4 ${sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''}`}>
            <div className="flex min-w-0 items-center gap-2.5">
              {sidebarCollapsed && (
                <button
                  type="button"
                  onClick={toggleSidebarCollapsed}
                  title="Mở rộng thanh điều hướng"
                  aria-label="Mở rộng thanh điều hướng"
                  className="hidden h-9 w-9 items-center justify-center rounded-xl bg-[#D9FF00] font-display text-xs font-black text-[#111113] lg:inline-flex"
                >
                  SỢI
                </button>
              )}
              <div className={`flex min-w-0 items-center gap-2.5 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                <BrandLogo brandName={shopInfo.brandName || 'SỢI STORE'} size="sm" onDarkSurface />
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-[11px] font-medium text-zinc-400">
                    {adminRoleTitle === 'staff'
                      ? 'Cổng nhân viên'
                      : adminRoleTitle === 'manager'
                        ? 'Cổng quản lý'
                        : 'Cổng quản trị'}
                  </p>
                </div>
              </div>
            </div>
            {!sidebarCollapsed && (
              <button
                type="button"
                onClick={toggleSidebarCollapsed}
                title="Thu gọn thanh điều hướng"
                aria-label="Thu gọn thanh điều hướng"
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white lg:inline-flex"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Đóng menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:bg-white/10 hover:text-white lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Quick Search */}
        <div className={`shrink-0 px-3 pt-3 pb-2 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={sidebarSearch}
              onChange={(e) => setSidebarSearch(e.target.value)}
              placeholder="Tìm nhanh mục..."
              aria-label="Tìm nhanh mục quản trị"
              className="h-9 w-full rounded-xl border border-white/[0.09] bg-white/[0.06] pr-8 pl-8 text-xs text-white placeholder:text-zinc-500 focus:border-[#D9FF00]/60 focus:bg-white/[0.09] focus:outline-none"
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

        <div className="shrink-0 px-3 pb-2 lg:hidden">
          <button
            type="button"
            onClick={onExitToStore}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.06] px-3 text-xs font-semibold text-white transition-colors hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Quay lại cửa hàng
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav
          className={`admin-dark-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain touch-pan-y py-2 print:hidden ${sidebarCollapsed ? 'lg:px-2 px-3' : 'px-3'}`}
          aria-label="Menu quản trị"
        >
          {groupedNav.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-zinc-500">
              Không tìm thấy mục phù hợp với &ldquo;{sidebarSearch}&rdquo;.
            </div>
          ) : (
            groupedNav.map((group) => {
              const hasActiveItem = group.items.some((it) => it.id === section);
              const isSearching = Boolean(sidebarSearch.trim());
              const isCollapsed = !sidebarCollapsed && !isSearching && !hasActiveItem && Boolean(collapsedGroups[group.id]);
              return (
                <div key={group.id} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => toggleNavGroup(group.id)}
                    aria-expanded={!isCollapsed}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[11px] font-semibold tracking-wide text-zinc-400 transition-colors hover:text-zinc-200 ${sidebarCollapsed ? 'lg:hidden' : ''}`}
                  >
                    <span className="truncate">{group.label}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {isCollapsed && group.badgeTotal > 0 && (
                        <span className="inline-flex h-4 min-w-[18px] items-center justify-center rounded bg-rose-500/90 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                          {group.badgeTotal}
                        </span>
                      )}
                      <ChevronDown
                        className={`h-3.5 w-3.5 text-zinc-500 transition-transform duration-150 ${
                          isCollapsed ? '-rotate-90' : 'rotate-0'
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="space-y-0.5 pt-0.5">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = section === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            title={sidebarCollapsed ? item.label : undefined}
                            onClick={() => {
                              setSection(item.id);
                              if (item.id === 'orders') clearUnreadOrders();
                              setSidebarOpen(false);
                              scrollContentToTop();
                            }}
                            aria-current={active ? 'page' : undefined}
                            className={`group relative flex min-h-[38px] w-full items-center rounded-xl text-[13px] transition-colors ${
                              sidebarCollapsed ? 'lg:justify-center lg:px-0 gap-2.5 px-2.5' : 'gap-2.5 px-2.5'
                            } ${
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
                            <span className={`flex-1 truncate text-left ${sidebarCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                            {item.badge !== undefined && item.badge > 0 && (
                              <span
                                className={`inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-md px-1.5 font-mono text-[10px] font-bold tabular-nums ${
                                  sidebarCollapsed ? 'lg:absolute lg:-right-0.5 lg:-top-0.5 lg:h-4 lg:min-w-[16px] lg:px-1 lg:text-[9px]' : ''
                                } ${
                                  active
                                    ? 'bg-[#D9FF00] text-[#111113]'
                                    : 'bg-rose-500/90 text-white'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {/* Profile Footer */}
        <div className={`shrink-0 border-t border-white/[0.08] bg-[#0B0B0D] pb-safe text-xs ${sidebarCollapsed ? 'lg:p-2 p-3.5' : 'p-3.5'}`}>
          <div className={`flex items-center gap-2.5 ${sidebarCollapsed ? 'lg:justify-center' : ''}`}>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 font-display text-[11px] font-bold text-[#D9FF00]">
              {getInitials(user.displayName || user.email || 'AD')}
            </div>
            <div className={`min-w-0 leading-snug ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
              <p className="truncate text-[13px] font-semibold text-white">
                {user.displayName || user.email}
              </p>
              <p className="truncate text-[11px] text-zinc-400">
                {isBootstrapAdmin || adminRoleTitle === 'owner'
                  ? 'Chủ sở hữu'
                  : adminRoleTitle === 'manager'
                    ? 'Quản lý'
                    : 'Nhân viên'}{' '}
                · {activeDevices} thiết bị
              </p>
            </div>
          </div>
          <div className={`mt-3 flex items-center gap-1.5 ${sidebarCollapsed ? 'lg:flex-col' : ''}`}>
            <button
              type="button"
              onClick={onExitToStore}
              title="Xem shop"
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] text-xs font-semibold text-zinc-100 transition-colors hover:bg-white/10 ${
                sidebarCollapsed ? 'lg:w-9 lg:px-0 flex-1 px-2.5' : 'flex-1 px-2.5'
              }`}
            >
              <Store className="h-3.5 w-3.5 shrink-0 text-[#D9FF00]" aria-hidden="true" />
              <span className={sidebarCollapsed ? 'lg:hidden' : ''}>Xem shop</span>
            </button>
            {gateConfigured && (
              <button
                type="button"
                onClick={handleLockPortal}
                title="Khóa cổng quản lý"
                aria-label="Khóa cổng quản lý"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              title="Đăng xuất quản lý"
              aria-label="Đăng xuất quản lý"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-zinc-300 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
          {onGoStaff && (
            <button
              type="button"
              onClick={onGoStaff}
              className={`mt-2 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-zinc-300 transition-colors hover:bg-white/10 hover:text-[#D9FF00] ${sidebarCollapsed ? 'lg:hidden' : ''}`}
            >
              Mở cổng Nhân viên (/staff)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              window.history.pushState({}, '', '/cham-cong');
              window.dispatchEvent(new PopStateEvent('popstate'));
              window.scrollTo({ top: 0 });
            }}
            className={`mt-1.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#D9FF00]/25 bg-[#D9FF00]/10 px-2.5 text-[11px] font-semibold text-[#D9FF00] transition-colors hover:bg-[#D9FF00] hover:text-[#141413] ${sidebarCollapsed ? 'lg:hidden' : ''}`}
          >
            Web Chấm Công (/cham-cong)
          </button>
        </div>
    </>
  );

  return (
    <div className="portal-sticky-tables fixed inset-0 flex h-[100dvh] flex-col overflow-hidden bg-[#F4F5F7] text-[#141413] print:static print:h-auto print:overflow-visible lg:static lg:h-auto lg:min-h-screen lg:flex-row lg:overflow-visible">
      <ToastStack />

      {/* Desktop Sticky Sidebar (lg:+) */}
      <aside
        className={`hidden flex-col overflow-hidden border-r border-white/[0.07] bg-[#111113] text-zinc-200 transition-all duration-200 print:hidden lg:sticky lg:top-0 lg:z-30 lg:flex lg:h-screen lg:shrink-0 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[264px]'
        }`}
      >
        {sidebarInner}
      </aside>

      {/* Mobile/Tablet Slide-Out Sidebar Drawer (< lg) portaled to document.body */}
      {sidebarOpen && (
        <BodyPortal>
          <div
            data-drawer="edge"
            role="dialog"
            aria-modal="true"
            aria-label="Menu quản trị"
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

      {/* Main Content */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:overflow-x-clip lg:overflow-y-visible">
        {/* Tier 1: Mobile & Tablet Dark Header (< lg) */}
        <header className="z-30 shrink-0 border-b border-slate-800 bg-[#0f172a] pt-[env(safe-area-inset-top,0px)] text-white print:hidden lg:hidden">
          <div className="flex min-h-[56px] items-center justify-between gap-2 pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D9FF00] font-display text-xs font-black tracking-tight text-[#0f172a]">
                AD
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <p className="truncate font-display text-sm font-extrabold leading-tight text-white">
                    {shopInfo.brandName || 'SỢI STORE'} · Admin
                  </p>
                  {storageHealth && (
                    <span
                      role="status"
                      title={
                        storageHealth.firestoreConnected
                          ? 'Firestore đang kết nối Live'
                          : `Lỗi kết nối Firestore${storageHealth.lastError ? `: ${storageHealth.lastError}` : ''}`
                      }
                      aria-label={storageHealth.firestoreConnected ? 'Firestore Live' : 'Lỗi kết nối Firestore'}
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        storageHealth.firestoreConnected ? 'bg-emerald-400' : 'bg-rose-500'
                      }`}
                    />
                  )}
                </div>
                <p className="truncate text-[11px] font-medium leading-tight text-slate-300">
                  {activeNavItem?.label || 'Tổng quan'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <PWAInstallButton portal="admin" variant="dark" compact iconOnlyOnMobile />
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="Tìm kiếm nhanh"
                title="Tìm kiếm nhanh"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
              <AdminRealtimeAlertsButton
                variant="dark-icon"
                alerts={realtimeAlerts}
                inAppNotifications={inAppNotifications}
                onMarkNotificationsRead={markInAppNotificationsRead}
                onJumpToSection={(target) => {
                  setSection(target as AdminSection);
                  setSidebarOpen(false);
                }}
              />
              <button
                type="button"
                onClick={onExitToStore}
                aria-label="Xem cửa hàng"
                title="Xem cửa hàng"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Store className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Mở menu quản trị và đăng xuất"
                title="Menu quản trị"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {/* Desktop Header */}
        <header className="sticky top-0 z-30 hidden min-h-[64px] shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-6 pt-[env(safe-area-inset-top,0px)] shadow-[0_1px_2px_rgba(15,23,42,0.03)] backdrop-blur-md print:hidden lg:flex lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
              aria-label={sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm">
                <span className="truncate text-xs font-medium text-slate-500">
                  {activeNavGroup?.label}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  /
                </span>
                <h1 className="truncate font-display text-[15px] font-extrabold tracking-tight text-slate-900">
                  {activeNavItem?.label}
                </h1>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className={`hidden items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold xl:inline-flex ${
                wsConnected
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-700'
                  : 'border-amber-200 bg-amber-50/80 text-amber-700'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              {wsConnected ? 'Đồng bộ Live' : 'Đang đồng bộ'}
            </span>
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              title="Tìm nhanh (Ctrl/Cmd + K)"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#1D4ED8] hover:bg-white whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
              <span>Tìm nhanh</span>
              <span className="rounded-md border border-slate-200 bg-white px-1 py-0.5 font-mono text-[10px] text-slate-500">
                ⌘K
              </span>
            </button>
            <AdminRealtimeAlertsButton
              alerts={realtimeAlerts}
              inAppNotifications={inAppNotifications}
              onMarkNotificationsRead={markInAppNotificationsRead}
              onJumpToSection={(target) => {
                setSection(target as AdminSection);
                setSidebarOpen(false);
              }}
            />
            <button
              type="button"
              onClick={toggleSound}
              title={soundEnabled ? 'Tắt chuông báo đơn mới' : 'Bật chuông báo đơn mới'}
              aria-label={soundEnabled ? 'Tắt âm báo đơn mới' : 'Bật âm báo đơn mới'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                soundEnabled
                  ? 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
                  : 'border-slate-200 bg-slate-100 text-slate-400'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <PWAInstallButton portal="admin" variant="dark" compact iconOnlyOnMobile />
            <button
              type="button"
              onClick={requestNotificationPermission}
              title={notificationsEnabled ? 'Đã bật thông báo đẩy' : 'Bật thông báo đẩy trên trình duyệt'}
              aria-label="Cấu hình thông báo đơn hàng"
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                notificationsEnabled
                  ? 'border-[#111113] bg-[#111113] text-[#D9FF00]'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400'
              }`}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{notificationsEnabled ? 'Đã bật thông báo' : 'Thông báo'}</span>
            </button>
          </div>
        </header>

        {/* Single-line slim status bar (on mobile only shown in Tổng quan & Cài đặt; always shown md:+) */}
        {storageHealth && (
          <div
            className={`${
              showStatusBarOnMobile ? 'flex' : 'hidden md:flex'
            } shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/95 px-3 py-1.5 text-[11px] print:hidden sm:px-6 lg:px-8`}
          >
            <button
              type="button"
              onClick={() => {
                setQuickTestMailTo(user?.email || shopInfo.email || '');
                setQuickTestMailRes(null);
                setQuickTestMailOpen(true);
              }}
              title={storageHealth.lastError || `${storageHealth.projectId} / ${storageHealth.databaseId} · ${storageHealth.resendFrom}`}
              className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left font-medium text-slate-700 hover:text-slate-950"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  storageHealth.firestoreConnected ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
                aria-hidden="true"
              />
              <span className={`shrink-0 font-semibold ${storageHealth.firestoreConnected ? 'text-emerald-700' : 'text-rose-700'}`}>
                {storageHealth.firestoreConnected ? 'Firestore Live' : 'Firestore Fallback'}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className={`truncate font-semibold ${storageHealth.resendConfigured ? 'text-sky-700' : 'text-amber-700'}`}>
                {storageHealth.resendConfigured ? 'Resend OK' : 'Chưa cấu hình Mail'}
              </span>
              {storageHealth.resendConfigured && storageHealth.resendFrom && (
                <span className="hidden truncate font-mono text-[10px] font-normal text-slate-500 md:inline">
                  ({storageHealth.resendFrom})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setQuickTestMailTo(user?.email || shopInfo.email || '');
                setQuickTestMailRes(null);
                setQuickTestMailOpen(true);
              }}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-800 whitespace-nowrap transition-colors hover:border-[#0f172a] hover:bg-[#0f172a] hover:text-white"
            >
              <Send className="h-3 w-3 shrink-0" aria-hidden="true" />
              Test mail
            </button>
          </div>
        )}

        <main
          ref={mainScrollRef}
          className="ios-scroll-pane min-h-0 w-full min-w-0 max-w-full flex-1 overflow-x-clip overflow-y-auto overscroll-y-contain p-3 pb-6 print:hidden sm:p-6 lg:overflow-x-clip lg:overflow-y-visible lg:p-8"
        >
          {/* 1. Analytics */}
          {section === 'analytics' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">
                  Tổng quan doanh thu, tỷ lệ hủy đơn, sản phẩm bán chạy & khách hàng thân thiết.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={birthdayChecking}
                    onClick={() => void handleCheckBirthdaysToday()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-pink-200 bg-pink-50 px-3.5 text-xs font-semibold text-pink-700 hover:bg-pink-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Cake className="h-3.5 w-3.5" aria-hidden="true" />
                    {birthdayChecking ? 'Đang kiểm tra...' : 'Kiểm tra sinh nhật hôm nay'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:border-slate-500 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Xuất CSV doanh thu
                  </button>
                </div>
              </div>

              {lowStockProducts.length > 0 && (
                <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900 sm:px-4">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words leading-relaxed">
                      <strong>{lowStockProducts.length} mẫu áo sắp hết hàng</strong> (tồn ≤ 10):{' '}
                      {lowStockProducts.map((p) => `${p.name} (${p.stock})`).join(', ')}.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('products')}
                    className="font-semibold underline hover:text-amber-700"
                  >
                    Cập nhật kho →
                  </button>
                </div>
              )}

              <AdminTrafficCard
                orders={adminOrders}
                shopInfo={shopInfo}
                getAuthHeaders={getAdminAuthHeaders}
                onOpenShopSettings={
                  canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'shop', adminAllowedSections)
                    ? () => setSection('shop')
                    : undefined
                }
              />

              <DailyDigestCard
                brandName={shopInfo.brandName}
                todayOrdersCount={todayDigestStats.todayOrdersCount}
                todayRevenue={todayDigestStats.todayRevenue}
                totalExpenses={expenseTotals.grandTotal}
                trueNetProfit={trueProfit.trueNetProfit}
                pendingOrdersCount={stats.pendingOrdersCount}
                highRiskCodCount={todayDigestStats.highRiskCodCount}
                pendingUniformsCount={pendingUniformsCount}
                lowStockVariantCount={perSizeLowStock.length}
                onSendDigest={sendDailyDigestAlert}
                onCopyText={handleCopyDigestText}
                getAuthHeaders={getAdminAuthHeaders}
                initialAutoEnabled={shopInfo.enableAutoDailyReport !== false}
                initialLastReportDate={shopInfo.lastDailyReportDate || ''}
                onNotify={notify}
              />

              <PerSizeLowStockPanel
                items={perSizeLowStock}
                onQuickRestock={recordInventoryAdjustment}
              />

              <AdminNetProfitAndDeadStockPanel
                onJumpToProducts={() => setSection('products')}
              />

              <AdminMonthlyAccountingCard
                brandName={shopInfo.brandName}
                orders={adminOrders}
                products={adminProducts}
                posReceipts={opsSummary.posReceipts}
                expenses={adminExpenses}
                affiliatePayouts={opsSummary.affiliatePayouts}
                payslips={opsSummary.payslips}
                loading={opsSummary.loading}
                onExportSuccess={() => notify('Đã xuất file P&L kế toán tháng (.csv).', 'success')}
              />

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {[
                  { label: 'Tổng doanh thu', value: formatVND(stats.totalRevenue), sub: `${stats.paidOrdersCount} đơn hợp lệ` },
                  { label: 'Đơn chờ xác nhận', value: String(stats.pendingOrdersCount), sub: 'Cập nhật tức thì' },
                  { label: 'Giá trị đơn TB', value: formatVND(stats.avgOrderValue), sub: 'Không tính đơn hủy' },
                  { label: 'Áo đã bán', value: String(stats.totalItemsSold), sub: `${adminProducts.length} mẫu đang quản lý` },
                  { label: 'Tỷ lệ hủy đơn', value: `${extendedStats.cancellationRate}%`, sub: `${stats.cancelledOrdersCount} đơn đã hủy`, spanFullMobile: true },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className={`rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs ${
                      kpi.spanFullMobile ? 'col-span-2 lg:col-span-1' : ''
                    }`}
                  >
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {kpi.value}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              {/* Net Profit & Margin KPI Row */}
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/70 p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-emerald-800">Lợi nhuận ròng thực tế</p>
                    <TrendingUp className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  </div>
                  <p className="mt-2 font-mono text-xl font-bold text-emerald-900 tabular-nums">
                    {formatVND(profitStats.netProfit)}
                  </p>
                  <p className="mt-1 text-xs text-emerald-700">
                    Biên lãi ròng: <strong className="font-mono">{profitStats.profitMarginPct}%</strong>
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <p className="text-xs font-medium text-slate-500">Doanh thu thuần (sau giảm giá)</p>
                  <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                    {formatVND(profitStats.netProductRevenue)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Tổng giảm giá: -{formatVND(profitStats.totalDiscounts)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <p className="text-xs font-medium text-slate-500">Tổng giá vốn nhập (COGS)</p>
                  <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                    {formatVND(profitStats.totalCogs)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Độ phủ giá vốn: {profitStats.ordersWithCostCoveragePct}% đơn hàng
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
                  <p className="text-xs font-medium text-slate-500">Phí ship thu khách</p>
                  <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                    {formatVND(profitStats.totalShippingCollected)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Khách sỉ/VIP: {crmProfiles.filter((c) => c.tier === 'wholesale' || c.tier === 'vip').length} khách
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-7">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Doanh thu theo ngày
                  </h2>
                  {stats.dailySeries.length === 0 ? (
                    <div className="flex h-64 items-center justify-center text-sm text-slate-500">
                      Chưa có dữ liệu đơn hàng để hiển thị biểu đồ.
                    </div>
                  ) : (
                    <div className="mt-4 h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={stats.dailySeries}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                          <Tooltip formatter={(val) => formatVND(Number(val))} />
                          <Bar dataKey="revenue" name="Doanh thu" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-5">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Doanh thu theo danh mục
                  </h2>
                  {stats.categoryRevenue.length === 0 ? (
                    <div className="flex h-64 items-center justify-center text-sm text-slate-500">
                      Chưa có dữ liệu phân bổ danh mục.
                    </div>
                  ) : (
                    <div className="mt-4 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
                      <div className="h-52 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={stats.categoryRevenue}
                              dataKey="revenue"
                              nameKey="category"
                              innerRadius={45}
                              outerRadius={78}
                              paddingAngle={2}
                            >
                              {stats.categoryRevenue.map((entry, idx) => (
                                <Cell key={entry.category} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip formatter={(val) => formatVND(Number(val))} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <ul className="space-y-2 text-xs">
                        {stats.categoryRevenue.map((entry, idx) => (
                          <li key={entry.category} className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 text-slate-700">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                              />
                              {entry.category}
                            </span>
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {formatVND(entry.revenue)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Top sản phẩm bán chạy
                  </h2>
                  {extendedStats.topProducts.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">Chưa có dữ liệu bán hàng.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 text-xs">
                      {extendedStats.topProducts.map((item) => (
                        <li key={item.productId} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{item.name}</p>
                            <p className="text-slate-500">{item.quantity} áo đã bán</p>
                          </div>
                          <span className="font-mono font-semibold text-slate-900 tabular-nums">
                            {formatVND(item.revenue)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Khách hàng thân thiết
                  </h2>
                  {extendedStats.loyalCustomers.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">Chưa có dữ liệu khách hàng.</p>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100 text-xs">
                      {extendedStats.loyalCustomers.map((c) => (
                        <li key={c.customerKey} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{c.name}</p>
                            <p className="text-slate-500">{c.phone} · {c.ordersCount} đơn</p>
                          </div>
                          <span className="font-mono font-semibold text-[#1D4ED8] tabular-nums">
                            {formatVND(c.spent)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-3">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Trạng thái đơn hàng
                  </h2>
                  <dl className="mt-4 divide-y divide-slate-100 text-sm">
                    {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
                      <div key={st} className="flex items-center justify-between py-2">
                        <dt className="text-xs text-slate-600">{ORDER_STATUS_LABELS[st]}</dt>
                        <dd className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {stats.byStatus[st] || 0}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </div>

              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Hiệu quả nguồn đơn &amp; Chiến dịch (UTM)
                    </h2>
                    <p className="text-xs text-slate-500">
                      Phân tích doanh thu theo nguồn truy cập (Facebook, TikTok, Google, Zalo hoặc Trực tiếp).
                    </p>
                  </div>
                </div>
                {attributionStats.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">Chưa có dữ liệu nguồn đơn hàng.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="pb-2 pr-4 font-semibold">Nguồn / Chiến dịch</th>
                          <th className="pb-2 px-4 text-right font-semibold">Số đơn</th>
                          <th className="pb-2 px-4 text-right font-semibold">Doanh thu</th>
                          <th className="pb-2 pl-4 font-semibold">Tỷ trọng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {attributionStats.map((row) => {
                          const maxRev = Math.max(1, ...attributionStats.map((r) => r.revenue));
                          const widthPct = Math.round((row.revenue / maxRev) * 100);
                          return (
                            <tr key={row.key}>
                              <td className="py-2.5 pr-4 font-semibold text-slate-900">{row.label}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">{row.ordersCount}</td>
                              <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-[#1D4ED8]">
                                {formatVND(row.revenue)}
                              </td>
                              <td className="py-2.5 pl-4 w-44">
                                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full rounded-full bg-[#1D4ED8]"
                                    style={{ width: `${Math.max(4, widthPct)}%` }}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Product Profit & Margin Breakdown */}
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <h2 className="font-display text-base font-bold text-slate-900 break-words">
                      Biên lợi nhuận theo sản phẩm (Gross Margin)
                    </h2>
                    <p className="text-xs text-slate-500 break-words">
                      Tính trên giá vốn nhập kho đã cài đặt cho từng mẫu áo (cập nhật trong tab Sản phẩm & kho).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('products')}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Cập nhật giá vốn sản phẩm →
                  </button>
                </div>
                {profitStats.productProfits.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">Chưa có dữ liệu bán hàng để tính biên lợi nhuận.</p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="pb-2 pr-4 font-semibold">Sản phẩm</th>
                          <th className="pb-2 px-3 text-right font-semibold">Đã bán</th>
                          <th className="pb-2 px-3 text-right font-semibold">Giá vốn/áo</th>
                          <th className="pb-2 px-3 text-right font-semibold">Doanh thu gộp</th>
                          <th className="pb-2 px-3 text-right font-semibold">Tổng giá vốn</th>
                          <th className="pb-2 px-3 text-right font-semibold">Lãi gộp</th>
                          <th className="pb-2 pl-3 text-right font-semibold">Margin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {profitStats.productProfits.map((row) => (
                          <tr key={row.productId}>
                            <td className="py-2.5 pr-4 font-semibold text-slate-900">
                              {row.name}
                              {row.missingCost && (
                                <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 border border-amber-200">
                                  Chưa nhập giá vốn
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{row.soldQty}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                              {row.unitCostPrice > 0 ? formatVND(row.unitCostPrice) : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatVND(row.grossRevenue)}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">{formatVND(row.cogs)}</td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                              {formatVND(row.grossProfit)}
                            </td>
                            <td className="py-2.5 pl-3 text-right font-mono font-bold tabular-nums text-[#1D4ED8]">
                              {row.marginPct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <ExpensesAndStaffPanel
                canManageExpenses={canManageExpenses}
                netProductRevenue={profitStats.netProductRevenue}
                totalCogs={profitStats.totalCogs}
                expenses={adminExpenses}
                orders={adminOrders}
                orderMetaMap={orderInternalMetaMap}
                onAddExpense={addAdminExpense}
                onDeleteExpense={deleteAdminExpense}
              />
            </div>
          )}

          {/* 2. Orders */}
          {section === 'orders' && (
            <div className="space-y-4">
              {/* Swipeable Order Status Tabs with safe 16px horizontal padding */}
              <div
                role="tablist"
                aria-label="Lọc đơn hàng theo trạng thái"
                className="no-scrollbar -mx-3 flex flex-nowrap gap-2 overflow-x-auto px-4 pb-1.5 scroll-px-4 touch-pan-x overscroll-x-contain sm:mx-0 sm:px-0"
              >
                {ORDER_STATUS_TAB_ORDER.map((key) => {
                  const active = orderStatusFilter === key;
                  const count = orderStatusCounts[key] ?? 0;
                  const label = key === 'all' ? 'Tất cả' : ORDER_STATUS_SHORT_LABELS[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={(e) => {
                        setOrderStatusFilter(key);
                        e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
                      }}
                      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                        active
                          ? 'border-[#0f172a] bg-[#0f172a] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <span>{label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                          active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Tìm mã đơn, tên khách, SĐT, ghi chú..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm sm:w-64"
                />
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={orderCodRiskOnly}
                    onChange={(e) => setOrderCodRiskOnly(e.target.checked)}
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                  Chỉ COD rủi ro
                </label>
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={toggleSelectAllFiltered}
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                  Chọn tất cả ({filteredOrders.length})
                </label>
                <button
                  type="button"
                  onClick={() => setQrScannerOpen(true)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  Quét QR vận đơn
                </button>
              </div>

              {selectedOrders.length > 0 && (
                <div className="sticky -top-3 z-20 -mx-3 flex flex-col gap-2 rounded-none border-b border-blue-200 bg-blue-50 px-3 py-2.5 shadow-sm sm:-top-6 sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:top-[var(--app-header-offset)] lg:mx-0 lg:rounded-xl lg:border lg:px-4">
                  <p className="text-xs font-bold text-[#1D4ED8]">
                    Đã chọn <span className="font-mono">{selectedOrders.length}</span> đơn hàng
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={bulkBusy !== null}
                      onClick={() => void runBulkStatus('confirmed')}
                      className="h-8 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-800 border border-slate-200 hover:border-[#1D4ED8] disabled:opacity-50"
                    >
                      {bulkBusy === 'confirmed' ? '...' : 'Xác nhận'}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy !== null}
                      onClick={() => void runBulkStatus('shipping')}
                      className="h-8 rounded-lg bg-white px-2.5 text-xs font-semibold text-slate-800 border border-slate-200 hover:border-[#1D4ED8] disabled:opacity-50"
                    >
                      {bulkBusy === 'shipping' ? '...' : 'Đang giao'}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy !== null}
                      onClick={() => void runBulkStatus('delivered')}
                      className="h-8 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {bulkBusy === 'delivered' ? '...' : 'Hoàn tất'}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy !== null}
                      onClick={() => void runBulkWaybills()}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#1D4ED8] px-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                    >
                      <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                      {bulkBusy === 'waybill' ? '...' : 'Lên vận đơn'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBatchPrintOpen(true)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#141413] px-2.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      In hàng loạt
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedOrderIds([])}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
              )}

              {/* Mobile Orders Card View */}
              <div className="space-y-3 md:hidden">
                {filteredOrders.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
                    Chưa có đơn hàng phù hợp.
                  </div>
                ) : (
                  filteredOrders.map((order) => {
                    const attrLabel = formatAttributionLabel(order.attribution);
                    const trackUrl = order.waybillCode
                      ? getCarrierTrackingUrl(order.shippingCarrier, order.waybillCode)
                      : '';
                    const codRisk = assessCodRisk(
                      adminOrders,
                      order.customerPhone,
                      order.paymentMethod,
                      order.id,
                    );
                    const enhancedCod = computeEnhancedCodRisk(adminOrders, order);
                    const showCodWarn =
                      order.paymentMethod === 'cod' &&
                      (enhancedCod.level === 'high' ||
                        enhancedCod.requiresCallConfirm ||
                        codRisk.level === 'high' ||
                        codRisk.requiresConfirmation);
                    const dupStats = duplicatePhoneMap[normalizePhoneForLookup(order.customerPhone || '')];
                    const showDupCod =
                      order.paymentMethod === 'cod' && Boolean(dupStats && dupStats.openCodCount >= 2);
                    const showDupCancelled = Boolean(dupStats && dupStats.cancelledCount >= 2);
                    const meta = orderInternalMetaMap[order.id];
                    const nextStep = getNextOrderStatus(order.status);
                    const isSelected = selectedOrderIds.includes(order.id);
                    return (
                      <article
                        key={order.id}
                        className={`space-y-3 rounded-xl border p-3.5 shadow-xs ${
                          meta?.internalPinned
                            ? 'border-amber-300 bg-amber-50/30'
                            : isSelected
                              ? 'border-[#1D4ED8] bg-blue-50/20'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleOrderSelected(order.id)}
                              aria-label={`Chọn đơn ${order.orderCode}`}
                              className="mt-0.5 h-4 w-4 shrink-0 accent-[#1D4ED8]"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {meta?.internalPinned && (
                                  <Pin className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                                )}
                                <p className="font-mono text-xs font-bold text-slate-900">{order.orderCode}</p>
                              </div>
                              <div className="mt-1 flex flex-wrap gap-1">
                                <span
                                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${getOrderStatusBadgeClass(order.status)}`}
                                >
                                  {ORDER_STATUS_SHORT_LABELS[order.status]}
                                </span>
                                {showCodWarn && (
                                  <span
                                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                      codRisk.level === 'high'
                                        ? 'border-red-200 bg-red-50 text-red-700'
                                        : 'border-amber-200 bg-amber-50 text-amber-800'
                                    }`}
                                  >
                                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                    COD {COD_RISK_LABELS[codRisk.level]}
                                  </span>
                                )}
                                {showDupCod && dupStats && (
                                  <span
                                    title={`SĐT này đang có ${dupStats.openCodCount} đơn COD chưa hoàn tất`}
                                    className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900"
                                  >
                                    <Phone className="h-3 w-3" aria-hidden="true" />
                                    Trùng {dupStats.openCodCount} COD mở
                                  </span>
                                )}
                                {showDupCancelled && dupStats && (
                                  <span
                                    title={`SĐT này từng hủy ${dupStats.cancelledCount} đơn trước đây`}
                                    className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-800"
                                  >
                                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                    Từng hủy {dupStats.cancelledCount} đơn
                                  </span>
                                )}
                                {order.isGuest && (
                                  <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    Vãng lai
                                  </span>
                                )}
                                {order.attribution && attrLabel !== 'Trực tiếp' && (
                                  <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                    {attrLabel}
                                  </span>
                                )}
                                {meta?.processedByName && (
                                  <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                    XL: {meta.processedByName}
                                  </span>
                                )}
                                {order.packingProofUrl && (
                                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    Đã chụp đóng gói
                                  </span>
                                )}
                              </div>
                              {(meta?.internalNote || meta?.followUpAt) && (
                                <p className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                                  {meta.internalNote && <span>{meta.internalNote}</span>}
                                  {meta.followUpAt && (
                                    <span className="ml-1.5 font-mono text-[10px] font-semibold text-amber-700">
                                      (Hẹn: {meta.followUpAt})
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-mono text-sm font-bold text-[#1D4ED8] tabular-nums">
                              {formatVND(order.total)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {order.items.reduce((s, i) => s + i.quantity, 0)} áo
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{order.customerName}</p>
                            <p className="truncate text-[11px] text-slate-500">
                              {order.customerPhone}
                              {order.customerEmail ? ` · ${order.customerEmail}` : ''}
                            </p>
                          </div>
                          <a
                            href={`tel:${order.customerPhone}`}
                            aria-label={`Gọi ${order.customerName}`}
                            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700"
                          >
                            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                            Gọi
                          </a>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Thanh toán
                            </label>
                            <select
                              aria-label={`Trạng thái thanh toán ${order.orderCode}`}
                              value={order.paymentStatus}
                              onChange={(e) =>
                                updateOrderStatus(
                                  order.id,
                                  order.status,
                                  e.target.value as PaymentStatus,
                                  order.trackingNote,
                                )
                              }
                              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
                            >
                              <option value="unpaid">Chưa TT</option>
                              <option value="paid">Đã TT</option>
                              <option value="refunded">Hoàn tiền</option>
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              Trạng thái đơn
                            </label>
                            <select
                              aria-label={`Trạng thái đơn ${order.orderCode}`}
                              value={order.status}
                              onChange={(e) =>
                                updateOrderStatus(
                                  order.id,
                                  e.target.value as OrderStatus,
                                  order.paymentStatus,
                                  order.trackingNote,
                                )
                              }
                              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                            >
                              {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  disabled={
                                    st === 'cancelled' &&
                                    order.status !== 'pending' &&
                                    order.status !== 'cancelled' &&
                                    !isBootstrapAdmin &&
                                    adminRoleTitle !== 'owner'
                                  }
                                >
                                  {ORDER_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {(order.shippingCarrier || order.waybillCode) && (
                          <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]">
                            {order.shippingCarrier && (
                              <span className="font-semibold text-slate-700">
                                {formatCarrierLabel(order.shippingCarrier)}
                              </span>
                            )}
                            {order.waybillCode && (
                              trackUrl ? (
                                <a
                                  href={trackUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-mono font-bold text-[#1D4ED8] hover:underline"
                                >
                                  {order.waybillCode}
                                </a>
                              ) : (
                                <span className="font-mono font-bold text-slate-800">{order.waybillCode}</span>
                              )
                            )}
                          </div>
                        )}

                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={trackingDrafts[order.id] ?? order.trackingNote}
                            onChange={(e) =>
                              setTrackingDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                            }
                            placeholder="Ghi chú / mã vận đơn..."
                            className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateOrderStatus(
                                order.id,
                                order.status,
                                order.paymentStatus,
                                trackingDrafts[order.id] ?? order.trackingNote,
                              )
                            }
                            className="h-10 shrink-0 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                          >
                            Lưu
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                          {nextStep && (
                            <button
                              type="button"
                              onClick={() =>
                                updateOrderStatus(order.id, nextStep.status, order.paymentStatus, order.trackingNote)
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 text-xs font-bold text-white hover:bg-[#1E40AF]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              {nextStep.label}
                            </button>
                          )}
                          {(isBootstrapAdmin || adminRoleTitle === 'owner') &&
                            (order.status === 'confirmed' || order.status === 'shipping') && (
                            <button
                              type="button"
                              onClick={() =>
                                updateOrderStatus(
                                  order.id,
                                  'cancelled',
                                  order.paymentStatus,
                                  'Giao không thành công — tự động hoàn kho',
                                )
                              }
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Giao thất bại
                            </button>
                          )}
                          {(isBootstrapAdmin || adminRoleTitle === 'owner') &&
                            order.status === 'cancelled' &&
                            order.inventoryApplied &&
                            !order.stockRestored && (
                            <button
                              type="button"
                              disabled={restockingOrderId === order.id}
                              onClick={async () => {
                                setRestockingOrderId(order.id);
                                try {
                                  await updateOrderStatus(
                                    order.id,
                                    'cancelled',
                                    order.paymentStatus,
                                    order.trackingNote || 'Admin hoàn kho cho đơn đã hủy',
                                  );
                                } finally {
                                  setRestockingOrderId(null);
                                }
                              }}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              {restockingOrderId === order.id ? 'Đang hoàn...' : 'Hoàn kho'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setNoteTargetOrder(order)}
                            className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                              meta?.internalPinned || meta?.internalNote
                                ? 'border-amber-300 bg-amber-50 text-amber-800'
                                : 'border-slate-200 text-slate-700'
                            }`}
                          >
                            <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                            Ghi chú
                          </button>
                          {!order.waybillCode && order.status !== 'cancelled' && (
                            <div className="inline-flex items-center gap-1">
                              <select
                                aria-label={`Chọn hãng vận chuyển đơn ${order.orderCode}`}
                                value={
                                  orderCarrierDrafts[order.id] ||
                                  (order.shippingCarrier && order.shippingCarrier !== 'standard'
                                    ? order.shippingCarrier
                                    : shopInfo.defaultCarrier && shopInfo.defaultCarrier !== 'standard'
                                      ? shopInfo.defaultCarrier
                                      : 'ghn')
                                }
                                onChange={(e) =>
                                  setOrderCarrierDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: e.target.value as ShippingCarrier,
                                  }))
                                }
                                className="h-9 rounded-lg border border-blue-200 bg-white px-2 text-xs font-semibold text-slate-800"
                              >
                                <option value="ghn">GHN</option>
                                <option value="ghtk">GHTK</option>
                                <option value="vtp">Viettel Post</option>
                              </select>
                              <button
                                type="button"
                                disabled={waybillCreatingId === order.id}
                                onClick={async () => {
                                  const chosenCarrier =
                                    orderCarrierDrafts[order.id] ||
                                    (order.shippingCarrier && order.shippingCarrier !== 'standard'
                                      ? order.shippingCarrier
                                      : shopInfo.defaultCarrier && shopInfo.defaultCarrier !== 'standard'
                                        ? shopInfo.defaultCarrier
                                        : 'ghn');
                                  setWaybillCreatingId(order.id);
                                  try {
                                    await createOrderWaybill(order, chosenCarrier);
                                  } finally {
                                    setWaybillCreatingId(null);
                                  }
                                }}
                                className="inline-flex h-9 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-[#1D4ED8] disabled:opacity-50"
                              >
                                <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                                {waybillCreatingId === order.id ? 'Đang đẩy...' : 'Đẩy vận đơn'}
                              </button>
                            </div>
                          )}
                          {order.waybillCode && order.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={waybillSyncingId === order.id}
                              onClick={async () => {
                                setWaybillSyncingId(order.id);
                                try {
                                  await syncOrderWaybillStatus(order);
                                } finally {
                                  setWaybillSyncingId(null);
                                }
                              }}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-semibold text-sky-700 disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${waybillSyncingId === order.id ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                              />
                              {waybillSyncingId === order.id ? 'Đang đồng bộ...' : 'Đồng bộ giao'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={notifyingOrderId === order.id}
                            onClick={async () => {
                              setNotifyingOrderId(order.id);
                              try {
                                await sendCustomerNotification({
                                  event: order.waybillCode ? 'shipping_waybill' : 'order_confirmed',
                                  recipientPhone: order.customerPhone,
                                  recipientEmail: order.customerEmail,
                                  recipientName: order.customerName,
                                  orderCode: order.orderCode,
                                  waybillCode: order.waybillCode,
                                  total: order.total,
                                });
                              } finally {
                                setNotifyingOrderId(null);
                              }
                            }}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 disabled:opacity-50"
                          >
                            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                            {notifyingOrderId === order.id ? 'Đang gửi...' : 'Gửi TB'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPackingOrder(order)}
                            className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold ${
                              order.packingProofUrl
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                            {order.packingProofUrl ? 'Ảnh gói ✓' : 'Chụp gói'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setA6PrintOrders([order])}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-900 bg-slate-900 px-2.5 text-xs font-semibold text-white"
                          >
                            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                            In phiếu A6
                          </button>
                          <button
                            type="button"
                            onClick={() => setInvoiceOrder(order)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700"
                          >
                            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                            Chi tiết &amp; Mail
                          </button>
                          {canDeleteOrders && (
                            confirmDeleteOrderId === order.id ? (
                              <div className="ml-auto inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingOrderId === order.id}
                                  onClick={async () => {
                                    setDeletingOrderId(order.id);
                                    try {
                                      await deleteOrder(order.id);
                                      setConfirmDeleteOrderId(null);
                                    } finally {
                                      setDeletingOrderId(null);
                                    }
                                  }}
                                  className="inline-flex h-9 items-center rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  {deletingOrderId === order.id ? '...' : 'Xác nhận'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteOrderId(null)}
                                  className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-2 text-xs text-slate-600"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteOrderId(order.id)}
                                aria-label={`Xóa đơn ${order.orderCode}`}
                                className="ml-auto inline-flex h-9 items-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2.5 text-xs font-semibold text-red-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Xóa
                              </button>
                            )
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>

              <div className="hidden rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full table-fixed text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="w-[26%] px-3 py-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={toggleSelectAllFiltered}
                            aria-label="Chọn tất cả đơn đang hiển thị"
                            className="h-4 w-4 shrink-0 accent-[#1D4ED8]"
                          />
                          <span>Đơn hàng &amp; Khách</span>
                        </div>
                      </th>
                      <th className="w-[17%] px-3 py-3">Tổng tiền &amp; Vận chuyển</th>
                      <th className="w-[19%] px-3 py-3">Trạng thái &amp; Thanh toán</th>
                      <th className="w-[21%] px-3 py-3">Ghi chú xử lý</th>
                      <th className="w-[17%] px-3 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                          Chưa có đơn hàng phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((order) => {
                        const attrLabel = formatAttributionLabel(order.attribution);
                        const trackUrl = order.waybillCode
                          ? getCarrierTrackingUrl(order.shippingCarrier, order.waybillCode)
                          : '';
                        const codRisk = assessCodRisk(
                          adminOrders,
                          order.customerPhone,
                          order.paymentMethod,
                          order.id,
                        );
                        const enhancedCod = computeEnhancedCodRisk(adminOrders, order);
                        const showCodWarn =
                          order.paymentMethod === 'cod' &&
                          (enhancedCod.level === 'high' ||
                            enhancedCod.requiresCallConfirm ||
                            codRisk.level === 'high' ||
                            codRisk.requiresConfirmation);
                        const dupStats = duplicatePhoneMap[normalizePhoneForLookup(order.customerPhone || '')];
                        const showDupCod =
                          order.paymentMethod === 'cod' && Boolean(dupStats && dupStats.openCodCount >= 2);
                        const showDupCancelled = Boolean(dupStats && dupStats.cancelledCount >= 2);
                        const meta = orderInternalMetaMap[order.id];
                        const nextStep = getNextOrderStatus(order.status);
                        const isSelected = selectedOrderIds.includes(order.id);
                        const menuOpen = openOrderMenuId === order.id;
                        const totalItemsQty = order.items.reduce((s, i) => s + i.quantity, 0);
                        const chosenCarrier =
                          orderCarrierDrafts[order.id] ||
                          (order.shippingCarrier && order.shippingCarrier !== 'standard'
                            ? order.shippingCarrier
                            : shopInfo.defaultCarrier && shopInfo.defaultCarrier !== 'standard'
                              ? shopInfo.defaultCarrier
                              : 'ghn');
                        return (
                          <tr
                            key={order.id}
                            onClick={(e) => {
                              const target = e.target as HTMLElement;
                              if (target.closest('button, input, select, a, label, [data-order-menu]')) return;
                              setInvoiceOrder(order);
                            }}
                            className={`cursor-pointer transition-colors ${
                              meta?.internalPinned
                                ? 'bg-amber-50/35 hover:bg-amber-50/60'
                                : isSelected
                                  ? 'bg-blue-50/30 hover:bg-blue-50/50'
                                  : 'hover:bg-slate-50/80'
                            }`}
                          >
                            {/* Col 1: Đơn hàng & Khách */}
                            <td className="px-3 py-3 align-top">
                              <div className="flex items-start gap-2">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleOrderSelected(order.id)}
                                  aria-label={`Chọn đơn ${order.orderCode}`}
                                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#1D4ED8]"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    {meta?.internalPinned && (
                                      <Pin className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                                    )}
                                    <span className="truncate font-mono text-xs font-bold text-slate-900">
                                      {order.orderCode}
                                    </span>
                                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                      {totalItemsQty} áo
                                    </span>
                                  </div>
                                  <p className="mt-1 truncate text-xs font-semibold text-slate-800">
                                    {order.customerName}
                                  </p>
                                  <p className="truncate font-mono text-[11px] text-slate-500">
                                    {order.customerPhone}
                                  </p>
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {showCodWarn && (
                                      <span
                                        title={codRisk.reasons.join(' ')}
                                        className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                          codRisk.level === 'high'
                                            ? 'border-red-200 bg-red-50 text-red-700'
                                            : 'border-amber-200 bg-amber-50 text-amber-800'
                                        }`}
                                      >
                                        <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                                        COD {COD_RISK_LABELS[codRisk.level]}
                                      </span>
                                    )}
                                    {showDupCod && dupStats && (
                                      <span className="inline-flex items-center gap-0.5 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                        Trùng {dupStats.openCodCount} COD
                                      </span>
                                    )}
                                    {showDupCancelled && dupStats && (
                                      <span className="inline-flex items-center gap-0.5 rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                                        Hủy {dupStats.cancelledCount} đơn
                                      </span>
                                    )}
                                    {order.isGuest && (
                                      <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                        Vãng lai
                                      </span>
                                    )}
                                    {order.attribution && attrLabel !== 'Trực tiếp' && (
                                      <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                        {attrLabel}
                                      </span>
                                    )}
                                    {order.packingProofUrl && (
                                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                        Ảnh gói ✓
                                      </span>
                                    )}
                                  </div>
                                  {(meta?.internalNote || meta?.followUpAt) && (
                                    <p className="mt-1 truncate text-[11px] font-medium text-amber-800" title={meta.internalNote}>
                                      {meta.internalNote || `Hẹn: ${meta.followUpAt}`}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Col 2: Tổng tiền & Vận chuyển */}
                            <td className="px-3 py-3 align-top">
                              <p className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                                {formatVND(order.total)}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                {formatPaymentMethodLabel(order.paymentMethod)}
                              </p>
                              {(order.shippingCarrier || order.waybillCode) ? (
                                <div className="mt-1.5 flex flex-col gap-0.5 text-[11px]">
                                  {order.shippingCarrier && (
                                    <span className="w-fit rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                      {formatCarrierLabel(order.shippingCarrier)}
                                    </span>
                                  )}
                                  {order.waybillCode && (
                                    trackUrl ? (
                                      <a
                                        href={trackUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="truncate font-mono text-[11px] font-bold text-[#1D4ED8] hover:underline"
                                      >
                                        {order.waybillCode}
                                      </a>
                                    ) : (
                                      <span className="truncate font-mono text-[11px] font-bold text-slate-800">
                                        {order.waybillCode}
                                      </span>
                                    )
                                  )}
                                </div>
                              ) : (
                                <p className="mt-1 text-[11px] text-slate-400">Chưa có vận đơn</p>
                              )}
                            </td>

                            {/* Col 3: Trạng thái & Thanh toán */}
                            <td className="px-3 py-3 align-top">
                              <div className="flex flex-col gap-1.5">
                                <select
                                  aria-label={`Trạng thái đơn ${order.orderCode}`}
                                  value={order.status}
                                  onChange={(e) =>
                                    updateOrderStatus(
                                      order.id,
                                      e.target.value as OrderStatus,
                                      order.paymentStatus,
                                      order.trackingNote,
                                    )
                                  }
                                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-900"
                                >
                                  {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
                                    <option
                                      key={st}
                                      value={st}
                                      disabled={
                                        st === 'cancelled' &&
                                        order.status !== 'pending' &&
                                        order.status !== 'cancelled' &&
                                        !isBootstrapAdmin &&
                                        adminRoleTitle !== 'owner'
                                      }
                                    >
                                      {ORDER_STATUS_LABELS[st]}
                                    </option>
                                  ))}
                                </select>
                                <select
                                  aria-label={`Trạng thái thanh toán ${order.orderCode}`}
                                  value={order.paymentStatus}
                                  onChange={(e) =>
                                    updateOrderStatus(
                                      order.id,
                                      order.status,
                                      e.target.value as PaymentStatus,
                                      order.trackingNote,
                                    )
                                  }
                                  className={`h-7 w-full rounded-lg border px-2 text-[11px] font-semibold ${
                                    order.paymentStatus === 'paid'
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                      : order.paymentStatus === 'refunded'
                                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                                        : 'border-slate-200 bg-slate-50 text-slate-700'
                                  }`}
                                >
                                  <option value="unpaid">Chưa thanh toán</option>
                                  <option value="paid">Đã thanh toán</option>
                                  <option value="refunded">Đã hoàn tiền</option>
                                </select>
                              </div>
                            </td>

                            {/* Col 4: Ghi chú xử lý */}
                            <td className="px-3 py-3 align-top">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={trackingDrafts[order.id] ?? order.trackingNote}
                                  onChange={(e) =>
                                    setTrackingDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                                  }
                                  placeholder="Mã vận đơn / ghi chú..."
                                  className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateOrderStatus(
                                      order.id,
                                      order.status,
                                      order.paymentStatus,
                                      trackingDrafts[order.id] ?? order.trackingNote,
                                    )
                                  }
                                  className="h-8 shrink-0 rounded-lg bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                                >
                                  Lưu
                                </button>
                              </div>
                              {order.updatedBy && (
                                <p className="mt-1 truncate text-[10px] text-slate-400">
                                  Cập nhật bởi: {order.updatedBy}
                                </p>
                              )}
                            </td>

                            {/* Col 5: Thao tác (Primary + Print A6 + "⋯ Thao tác" dropdown) */}
                            <td className="px-3 py-3 align-top text-right">
                              <div className="flex flex-wrap items-center justify-end gap-1.5" data-order-menu>
                                {nextStep && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateOrderStatus(order.id, nextStep.status, order.paymentStatus, order.trackingNote)
                                    }
                                    className="inline-flex h-8 items-center rounded-lg bg-[#1D4ED8] px-2.5 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
                                  >
                                    {nextStep.label}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setA6PrintOrders([order])}
                                  aria-label={`In phiếu A6 đơn ${order.orderCode}`}
                                  title="In phiếu A6 (100×150mm)"
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
                                >
                                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                <div className="relative">
                                  <button
                                    type="button"
                                    aria-haspopup="menu"
                                    aria-expanded={menuOpen}
                                    aria-label={`Thao tác khác cho đơn ${order.orderCode}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenOrderMenuId(menuOpen ? null : order.id);
                                    }}
                                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 hover:border-slate-400 hover:bg-slate-50"
                                  >
                                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                                  </button>

                                  {menuOpen && (
                                    <div
                                      role="menu"
                                      onClick={(e) => e.stopPropagation()}
                                      className="absolute right-0 top-9 z-40 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-left shadow-xl"
                                    >
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setInvoiceOrder(order);
                                          setOpenOrderMenuId(null);
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
                                      >
                                        <Eye className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                                        Chi tiết đơn &amp; Lịch sử Mail
                                      </button>

                                      {!order.waybillCode && order.status !== 'cancelled' && (
                                        <div className="my-1 rounded-lg border border-blue-100 bg-blue-50/50 p-1.5">
                                          <div className="flex items-center gap-1">
                                            <select
                                              aria-label={`Chọn hãng vận chuyển đơn ${order.orderCode}`}
                                              value={chosenCarrier}
                                              onChange={(e) =>
                                                setOrderCarrierDrafts((prev) => ({
                                                  ...prev,
                                                  [order.id]: e.target.value as ShippingCarrier,
                                                }))
                                              }
                                              className="h-7 flex-1 rounded border border-blue-200 bg-white px-1.5 text-[11px] font-semibold text-slate-800"
                                            >
                                              <option value="ghn">GHN</option>
                                              <option value="ghtk">GHTK</option>
                                              <option value="vtp">Viettel Post</option>
                                            </select>
                                            <button
                                              type="button"
                                              disabled={waybillCreatingId === order.id}
                                              onClick={async () => {
                                                setWaybillCreatingId(order.id);
                                                try {
                                                  await createOrderWaybill(order, chosenCarrier);
                                                  setOpenOrderMenuId(null);
                                                } finally {
                                                  setWaybillCreatingId(null);
                                                }
                                              }}
                                              className="inline-flex h-7 items-center gap-1 rounded bg-[#1D4ED8] px-2 text-[11px] font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                                            >
                                              <Truck className="h-3 w-3" aria-hidden="true" />
                                              {waybillCreatingId === order.id ? '...' : 'Đẩy đơn'}
                                            </button>
                                          </div>
                                        </div>
                                      )}

                                      {order.waybillCode && order.status !== 'cancelled' && (
                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={waybillSyncingId === order.id}
                                          onClick={async () => {
                                            setWaybillSyncingId(order.id);
                                            try {
                                              await syncOrderWaybillStatus(order);
                                              setOpenOrderMenuId(null);
                                            } finally {
                                              setWaybillSyncingId(null);
                                            }
                                          }}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-sky-700 hover:bg-sky-50 disabled:opacity-50"
                                        >
                                          <RefreshCw
                                            className={`h-3.5 w-3.5 ${waybillSyncingId === order.id ? 'animate-spin' : ''}`}
                                            aria-hidden="true"
                                          />
                                          {waybillSyncingId === order.id ? 'Đang đồng bộ...' : 'Đồng bộ trạng thái giao'}
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setPackingOrder(order);
                                          setOpenOrderMenuId(null);
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                                      >
                                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                                        {order.packingProofUrl ? 'Xem / Chụp lại ảnh gói ✓' : 'Chụp ảnh đóng gói'}
                                      </button>

                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          setNoteTargetOrder(order);
                                          setOpenOrderMenuId(null);
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-50"
                                      >
                                        <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                                        Ghi chú nội bộ &amp; Hẹn gọi
                                      </button>

                                      <button
                                        type="button"
                                        role="menuitem"
                                        disabled={notifyingOrderId === order.id}
                                        onClick={async () => {
                                          setNotifyingOrderId(order.id);
                                          try {
                                            await sendCustomerNotification({
                                              event: order.waybillCode ? 'shipping_waybill' : 'order_confirmed',
                                              recipientPhone: order.customerPhone,
                                              recipientEmail: order.customerEmail,
                                              recipientName: order.customerName,
                                              orderCode: order.orderCode,
                                              waybillCode: order.waybillCode,
                                              total: order.total,
                                            });
                                            setOpenOrderMenuId(null);
                                          } finally {
                                            setNotifyingOrderId(null);
                                          }
                                        }}
                                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                                      >
                                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                                        {notifyingOrderId === order.id ? 'Đang gửi...' : 'Gửi Email / ZNS cho khách'}
                                      </button>

                                      {(isBootstrapAdmin || adminRoleTitle === 'owner') &&
                                        (order.status === 'confirmed' || order.status === 'shipping') && (
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            void updateOrderStatus(
                                              order.id,
                                              'cancelled',
                                              order.paymentStatus,
                                              'Giao không thành công — tự động hoàn kho',
                                            );
                                            setOpenOrderMenuId(null);
                                          }}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                        >
                                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                          Giao thất bại &amp; Hoàn kho
                                        </button>
                                      )}

                                      {(isBootstrapAdmin || adminRoleTitle === 'owner') &&
                                        order.status === 'cancelled' &&
                                        order.inventoryApplied &&
                                        !order.stockRestored && (
                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={restockingOrderId === order.id}
                                          onClick={async () => {
                                            setRestockingOrderId(order.id);
                                            try {
                                              await updateOrderStatus(
                                                order.id,
                                                'cancelled',
                                                order.paymentStatus,
                                                order.trackingNote || 'Admin hoàn kho cho đơn đã hủy',
                                              );
                                              setOpenOrderMenuId(null);
                                            } finally {
                                              setRestockingOrderId(null);
                                            }
                                          }}
                                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                                        >
                                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                          {restockingOrderId === order.id ? 'Đang hoàn...' : 'Hoàn kho thủ công'}
                                        </button>
                                      )}

                                      {canDeleteOrders && (
                                        <div className="mt-1 border-t border-slate-100 pt-1">
                                          {confirmDeleteOrderId === order.id ? (
                                            <div className="flex items-center gap-1 px-1.5 py-1">
                                              <button
                                                type="button"
                                                disabled={deletingOrderId === order.id}
                                                onClick={async () => {
                                                  setDeletingOrderId(order.id);
                                                  try {
                                                    await deleteOrder(order.id);
                                                    setConfirmDeleteOrderId(null);
                                                    setOpenOrderMenuId(null);
                                                  } finally {
                                                    setDeletingOrderId(null);
                                                  }
                                                }}
                                                className="flex-1 rounded bg-red-600 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                                              >
                                                {deletingOrderId === order.id ? 'Đang xóa...' : 'Xác nhận xóa'}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setConfirmDeleteOrderId(null)}
                                                className="rounded border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
                                              >
                                                Hủy
                                              </button>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              onClick={() => setConfirmDeleteOrderId(order.id)}
                                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                              Xóa đơn hàng
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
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
          )}

          {/* CRM & COD Risk Assessment */}
          {section === 'crm' && (
            <div className="space-y-5">
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="w-full min-w-0 flex-1">
                  <h2 className="text-sm font-bold text-slate-900 break-words">Chăm sóc khách hàng &amp; Chúc mừng sinh nhật tự động</h2>
                  <p className="text-xs text-slate-500 break-words">Hệ thống tự động tặng Voucher 15% (hiệu lực 7 ngày) vào ngày sinh nhật khách và nhắc Telegram sinh nhật nhân viên.</p>
                </div>
                <button
                  type="button"
                  disabled={birthdayChecking}
                  onClick={() => void handleCheckBirthdaysToday()}
                  className="inline-flex h-9 self-start items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50 whitespace-nowrap sm:shrink-0"
                >
                  <Cake className="h-3.5 w-3.5" aria-hidden="true" />
                  {birthdayChecking ? 'Đang kiểm tra...' : 'Kiểm tra sinh nhật hôm nay'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Tổng khách hàng định danh</p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">{crmProfiles.length}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Hạng Silver (≥1tr) &amp; Gold (≥3tr)</p>
                  <p className="mt-1 font-mono text-xl font-bold text-[#1D4ED8] tabular-nums">
                    {crmProfiles.filter((c) => {
                      const mt = computeMemberTierFromOrders(adminOrders, { phone: c.phone, email: c.email });
                      return mt.tier === 'silver' || mt.tier === 'gold';
                    }).length}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Khách sỉ (≥5 áo/đơn hoặc ≥10 áo)</p>
                  <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                    {crmProfiles.filter((c) => c.tier === 'wholesale').length}
                  </p>
                </div>
                <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
                  <p className="text-xs font-semibold text-red-800">SĐT cảnh báo rủi ro COD</p>
                  <p className="mt-1 font-mono text-xl font-bold text-red-700 tabular-nums">
                    {crmProfiles.filter((c) => c.codRisk.level !== 'low').length}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={crmSearch}
                  onChange={(e) => setCrmSearch(e.target.value)}
                  placeholder="Tìm theo tên, SĐT, email..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm sm:w-64"
                />
                <select
                  value={crmTierFilter}
                  onChange={(e) => setCrmTierFilter(e.target.value as 'all' | CustomerTier)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  <option value="all">Tất cả phân hạng</option>
                  {(Object.keys(CUSTOMER_TIER_LABELS) as CustomerTier[]).map((t) => (
                    <option key={t} value={t}>{CUSTOMER_TIER_LABELS[t]}</option>
                  ))}
                </select>
              </div>

              {/* Mobile CRM Card View */}
              <div className="space-y-2.5 md:hidden">
                {filteredCrmProfiles.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
                    Chưa có dữ liệu khách hàng phù hợp.
                  </div>
                ) : (
                  filteredCrmProfiles.map((prof) => {
                    const phoneKey = normalizePhoneForLookup(prof.phone);
                    const cNote = phoneKey ? customerInternalNotesMap[phoneKey] : undefined;
                    return (
                      <article
                        key={prof.customerKey}
                        className={`space-y-2 rounded-xl border p-3.5 ${
                          cNote?.pinned ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {cNote?.pinned && (
                                <Pin className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                              )}
                              <p className="truncate font-semibold text-slate-900">{prof.name}</p>
                            </div>
                            <p className="font-mono text-xs text-slate-500">{prof.phone}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {phoneKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  setNoteTargetCustomer({ phoneKey, name: prof.name, phone: prof.phone })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"
                              >
                                <StickyNote className="h-3 w-3" aria-hidden="true" />
                                Note
                              </button>
                            )}
                            <a
                              href={`tel:${prof.phone}`}
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700"
                            >
                              <Phone className="h-3 w-3" aria-hidden="true" />
                              Gọi
                            </a>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {(() => {
                            const mt = computeMemberTierFromOrders(adminOrders, { phone: prof.phone, email: prof.email });
                            return (
                              <>
                                <MemberTierBadge tier={mt.tier} />
                                <span className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-mono font-semibold text-stone-700">
                                  {mt.points.toLocaleString('vi-VN')} điểm
                                </span>
                              </>
                            );
                          })()}
                          <span
                            className={`rounded border px-1.5 py-0.5 font-bold ${
                              prof.tier === 'wholesale'
                                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                                : prof.tier === 'vip'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : prof.tier === 'loyal'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {prof.tierLabel}
                          </span>
                          <span
                            className={`rounded border px-1.5 py-0.5 font-semibold ${
                              prof.codRisk.level === 'high'
                                ? 'border-red-200 bg-red-50 text-red-700'
                                : prof.codRisk.level === 'medium'
                                  ? 'border-amber-200 bg-amber-50 text-amber-800'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            COD: {COD_RISK_LABELS[prof.codRisk.level]}
                          </span>
                          {cNote?.usualSize && (
                            <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-semibold text-[#1D4ED8]">
                              Size quen: {cNote.usualSize}
                            </span>
                          )}
                          {cNote?.tags?.map((tag) => (
                            <span
                              key={tag}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                        {cNote?.note && (
                          <p className="rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                            {cNote.note}
                          </p>
                        )}
                        <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                          <span className="text-slate-600">
                            {prof.validOrders} đơn{prof.cancelledOrders > 0 ? ` (${prof.cancelledOrders} hủy)` : ''} · {prof.totalItemsBought} áo
                          </span>
                          <span className="font-mono font-bold text-[#1D4ED8] tabular-nums">
                            {formatVND(prof.totalSpent)}
                          </span>
                        </div>
                        {prof.codRisk.reasons.length > 0 && (
                          <p className="text-[11px] text-slate-500">{prof.codRisk.reasons[0]}</p>
                        )}
                      </article>
                    );
                  })
                )}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Khách hàng</th>
                      <th className="px-4 py-3">Phân hạng</th>
                      <th className="px-4 py-3 text-right">Đơn hợp lệ / Hủy</th>
                      <th className="px-4 py-3 text-right">Số áo đã mua</th>
                      <th className="px-4 py-3 text-right">Tổng chi tiêu</th>
                      <th className="px-4 py-3">Đánh giá rủi ro COD</th>
                      <th className="px-4 py-3 text-right">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCrmProfiles.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                          Chưa có dữ liệu khách hàng phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredCrmProfiles.map((prof) => {
                        const phoneKey = normalizePhoneForLookup(prof.phone);
                        const cNote = phoneKey ? customerInternalNotesMap[phoneKey] : undefined;
                        return (
                          <tr
                            key={prof.customerKey}
                            className={cNote?.pinned ? 'bg-amber-50/35 hover:bg-amber-50/60' : 'hover:bg-slate-50/70'}
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                {cNote?.pinned && (
                                  <Pin className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                                )}
                                <p className="font-semibold text-slate-900">{prof.name}</p>
                              </div>
                              <p className="font-mono text-xs text-slate-600">{prof.phone}</p>
                              {prof.email && <p className="text-[11px] text-slate-400">{prof.email}</p>}
                              {(cNote?.usualSize || (cNote?.tags && cNote.tags.length > 0)) && (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {cNote.usualSize && (
                                    <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8]">
                                      Size {cNote.usualSize}
                                    </span>
                                  )}
                                  {cNote.tags?.map((tag) => (
                                    <span
                                      key={tag}
                                      className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {cNote?.note && (
                                <p className="mt-1 max-w-[240px] truncate text-[11px] text-amber-800" title={cNote.note}>
                                  {cNote.note}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {(() => {
                                const mt = computeMemberTierFromOrders(adminOrders, { phone: prof.phone, email: prof.email });
                                return (
                                  <div className="flex flex-col items-start gap-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <MemberTierBadge tier={mt.tier} />
                                      <span
                                        className={`inline-block rounded px-2 py-0.5 text-[11px] font-bold border ${
                                          prof.tier === 'wholesale'
                                            ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                                            : prof.tier === 'vip'
                                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                                              : prof.tier === 'loyal'
                                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                : 'border-slate-200 bg-slate-50 text-slate-700'
                                        }`}
                                      >
                                        {prof.tierLabel}
                                      </span>
                                    </div>
                                    <span className="font-mono text-[11px] text-slate-500">
                                      {mt.points.toLocaleString('vi-VN')} điểm · Đã hoàn thành {formatVND(mt.totalSpent)}
                                    </span>
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                              <span className="font-semibold text-slate-900">{prof.validOrders}</span>
                              {prof.cancelledOrders > 0 && (
                                <span className="ml-1.5 text-red-600">/ {prof.cancelledOrders} hủy</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                              {prof.totalItemsBought} áo
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-xs font-bold text-[#1D4ED8] tabular-nums">
                              {formatVND(prof.totalSpent)}
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <span
                                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold border ${
                                  prof.codRisk.level === 'high'
                                    ? 'border-red-200 bg-red-50 text-red-700'
                                    : prof.codRisk.level === 'medium'
                                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {COD_RISK_LABELS[prof.codRisk.level]}
                              </span>
                              {prof.codRisk.reasons.length > 0 && (
                                <p className="mt-1 text-[11px] text-slate-600">{prof.codRisk.reasons[0]}</p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {phoneKey && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNoteTargetCustomer({ phoneKey, name: prof.name, phone: prof.phone })
                                  }
                                  className={`inline-flex h-8 items-center gap-1 rounded border px-2.5 text-xs font-semibold ${
                                    cNote?.pinned || cNote?.note
                                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                                  }`}
                                >
                                  <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                                  Ghi chú
                                </button>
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
          )}

          {/* Uniform & Wholesale Requests */}
          {section === 'uniforms' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="w-full min-w-0 flex-1">
                  <h2 className="font-display text-lg font-bold text-slate-900 break-words">
                    Yêu cầu đặt đồng phục &amp; Giá sỉ ({uniformRequests.length})
                  </h2>
                  <p className="text-xs text-slate-500 break-words">
                    Danh sách khách gửi file logo đặt in áo nhóm, lớp, công ty kèm phân bổ size và chiết khấu sỉ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshAdminOpsData()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-500"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Làm mới
                </button>
              </div>

              {/* Mobile Uniforms Card View */}
              <div className="space-y-3 md:hidden">
                {uniformRequests.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
                    Chưa có yêu cầu đặt đồng phục nào.
                  </div>
                ) : (
                  uniformRequests.map((req) => (
                    <article
                      key={req.id}
                      className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-mono font-bold text-[#1D4ED8]">{req.requestCode}</p>
                            {(req.requestType === 'custom_print' || req.requestCode.startsWith('IN-')) && (
                              <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                                In riêng
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-semibold text-slate-900">{req.organizationName || req.customerName}</p>
                          <p className="text-slate-500">{req.customerName} · {req.customerPhone}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">{formatVND(req.estimatedTotal)}</p>
                          <p className="text-[11px] text-emerald-700">Giảm {req.estimatedDiscountPct}%</p>
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-2.5 text-slate-700">
                        <p className="font-medium text-slate-900">{req.productName} ({req.color}) · {req.totalQty} áo</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {Object.entries(req.sizeBreakdown || {})
                            .filter(([, count]) => count > 0)
                            .map(([sz, count]) => `${sz}:${count}`)
                            .join(' · ')}
                        </p>
                        {req.logoUrl && isSafeImageUrl(req.logoUrl) && (
                          <a
                            href={req.logoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1D4ED8] underline"
                          >
                            Xem mockup / file in
                          </a>
                        )}
                      </div>
                      <select
                        aria-label={`Trạng thái YC ${req.requestCode}`}
                        value={req.status}
                        onChange={(e) =>
                          void updateUniformRequestStatus(
                            req.id,
                            e.target.value as UniformRequestStatus,
                            uniformNoteDrafts[req.id] ?? req.adminNote,
                          )
                        }
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
                      >
                        {(Object.keys(UNIFORM_STATUS_LABELS) as UniformRequestStatus[]).map((st) => (
                          <option key={st} value={st}>{UNIFORM_STATUS_LABELS[st]}</option>
                        ))}
                      </select>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={uniformNoteDrafts[req.id] ?? req.adminNote}
                          onChange={(e) =>
                            setUniformNoteDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Ghi chú báo giá..."
                          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            void updateUniformRequestStatus(
                              req.id,
                              req.status,
                              uniformNoteDrafts[req.id] ?? req.adminNote,
                            )
                          }
                          className="h-10 shrink-0 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white"
                        >
                          Lưu
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Mã YC / Logo</th>
                      <th className="px-4 py-3">Khách / Đơn vị</th>
                      <th className="px-4 py-3">Áo &amp; Chi tiết size</th>
                      <th className="px-4 py-3 text-right">Ước tính sỉ</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Ghi chú báo giá</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {uniformRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                          Chưa có yêu cầu đặt đồng phục nào.
                        </td>
                      </tr>
                    ) : (
                      uniformRequests.map((req) => (
                        <tr key={req.id} className="align-top hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-mono text-xs font-bold text-[#1D4ED8]">{req.requestCode}</p>
                              {(req.requestType === 'custom_print' || req.requestCode.startsWith('IN-')) && (
                                <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-bold text-[#1D4ED8]">
                                  In riêng
                                </span>
                              )}
                            </div>
                            {req.logoUrl && isSafeImageUrl(req.logoUrl) ? (
                              <a
                                href={req.logoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 hover:text-[#1D4ED8]"
                              >
                                <img src={req.logoUrl} alt="Mockup / Logo in" className="h-12 w-12 rounded border border-slate-200 object-contain bg-white" />
                                <span className="underline">Xem mockup / file</span>
                              </a>
                            ) : (
                              <p className="mt-1 text-[11px] text-slate-400">Chưa đính kèm hình</p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-semibold text-slate-900">{req.organizationName || req.customerName}</p>
                            <p className="text-slate-600">{req.customerName} · {req.customerPhone}</p>
                            {req.customerEmail && <p className="text-slate-400">{req.customerEmail}</p>}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-medium text-slate-900">
                              {req.productName} ({req.color})
                            </p>
                            {req.customText && (
                              <p className="mt-0.5 text-[11px] text-[#1D4ED8]">
                                Chữ in: <strong>"{req.customText}"</strong>
                                {req.customPrintScale ? ` (${req.customPrintScale}%)` : ''}
                              </p>
                            )}
                            <p className="mt-0.5 text-slate-600">
                              Vị trí in: <strong>{req.printPosition === 'both' ? '2 mặt' : req.printPosition === 'back' ? 'Lưng' : 'Trước'}</strong> · Tổng <strong>{req.totalQty} áo</strong>
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {Object.entries(req.sizeBreakdown || {})
                                .filter(([, count]) => count > 0)
                                .map(([sz, count]) => `${sz}:${count}`)
                                .join(' · ')}
                            </p>
                            {req.note && <p className="mt-1 italic text-slate-500">{req.note}</p>}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            <p className="font-bold text-slate-900">{formatVND(req.estimatedTotal)}</p>
                            <p className="text-[11px] text-emerald-700">Giảm {req.estimatedDiscountPct}%</p>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              aria-label={`Trạng thái YC ${req.requestCode}`}
                              value={req.status}
                              onChange={(e) =>
                                void updateUniformRequestStatus(
                                  req.id,
                                  e.target.value as UniformRequestStatus,
                                  uniformNoteDrafts[req.id] ?? req.adminNote,
                                )
                              }
                              className="h-8 rounded border border-slate-200 bg-white px-2 text-xs font-medium"
                            >
                              {(Object.keys(UNIFORM_STATUS_LABELS) as UniformRequestStatus[]).map((st) => (
                                <option key={st} value={st}>{UNIFORM_STATUS_LABELS[st]}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={uniformNoteDrafts[req.id] ?? req.adminNote}
                                onChange={(e) =>
                                  setUniformNoteDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                                }
                                placeholder="Ghi chú báo giá..."
                                className="h-8 w-40 rounded border border-slate-200 px-2 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  void updateUniformRequestStatus(
                                    req.id,
                                    req.status,
                                    uniformNoteDrafts[req.id] ?? req.adminNote,
                                  )
                                }
                                className="h-8 rounded bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                              >
                                Lưu
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Products & Inventory (consolidated) */}
          {section === 'products' && (
            <div className="space-y-5">
              <div className="no-scrollbar flex w-full max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 text-xs sm:inline-flex sm:w-auto sm:flex-wrap">
                <button
                  type="button"
                  onClick={() => setProductsSubTab('list')}
                  className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    productsSubTab === 'list'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Shirt className="h-3.5 w-3.5" aria-hidden="true" />
                  Sản phẩm &amp; Tồn kho ({adminProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setProductsSubTab('inventory')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    productsSubTab === 'inventory'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  Nhập hàng &amp; lịch sử kho ({inventoryLogs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setProductsSubTab('stocktake')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    productsSubTab === 'stocktake'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  Kiểm kho QR &amp; Gợi ý nhập
                </button>
              </div>
              {productsSubTab === 'list' && (
                <>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <h2 className="min-w-0 flex-1 font-display text-lg font-bold text-slate-900 break-words">
                  Danh mục sản phẩm ({adminProducts.length})
                </h2>
                <button
                  type="button"
                  onClick={openNewProduct}
                  className="inline-flex h-10 self-start items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] sm:shrink-0"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Thêm áo thun
                </button>
              </div>

              <PerSizeLowStockPanel
                items={perSizeLowStock}
                onQuickRestock={recordInventoryAdjustment}
              />

              <GoogleDriveShirtPanel
                connected={driveConnected}
                connecting={driveConnecting}
                userEmail={driveUserEmail}
                folder={driveFolder}
                autoUpload={drivePrefs.autoUpload}
                files={driveFiles}
                loadingFiles={driveLoadingFiles}
                error={driveError}
                onConnect={handleConnectDrive}
                onDisconnect={handleDisconnectDrive}
                onToggleAutoUpload={handleToggleDriveAutoUpload}
                onRefresh={handleRefreshDrive}
                onDeleteFile={handleDeleteDriveFile}
                onUseAsPrimary={(file) => handleUseDriveFile(file, 'primary')}
                onUseAsSecondary={(file) => handleUseDriveFile(file, 'secondary')}
                onCopyPublicLink={handleCopyDriveFileLink}
              />

              {showProductForm && (
                <form
                  onSubmit={handleSaveProduct}
                  className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {editingProductId ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm mới'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowProductForm(false)}
                      aria-label="Đóng biểu mẫu sản phẩm"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Image Management Section */}
                  <div className="grid grid-cols-1 gap-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 lg:grid-cols-12">
                    <div className="lg:col-span-4">
                      <span className="block text-xs font-semibold text-slate-800">
                        Xem trước ảnh sản phẩm
                      </span>
                      <div className="mt-2 aspect-[4/3] overflow-hidden rounded-lg border border-slate-200 bg-white">
                        <ProductImage
                          src={prodImg}
                          secondarySrc={prodSecondaryImg || undefined}
                          alt={prodName || 'Ảnh xem trước'}
                          className="h-full w-full"
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        Khuyên dùng tỉ lệ 4:3, JPG/PNG/WebP tối đa 4MB.
                      </p>
                    </div>

                    <div className="space-y-4 lg:col-span-8">
                      <div>
                        <label htmlFor="prod-img-url" className="block text-xs font-semibold text-slate-800">
                          Ảnh chính sản phẩm *
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          <input
                            ref={primaryFileRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                            onChange={(e) => handleUploadImage(e.target.files?.[0], 'primary')}
                            className="sr-only"
                            id="prod-img-file"
                          />
                          <button
                            type="button"
                            disabled={uploadingImage === 'primary'}
                            onClick={() => primaryFileRef.current?.click()}
                            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50 whitespace-nowrap"
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            {uploadingImage === 'primary' ? 'Đang tải...' : 'Tải ảnh từ máy'}
                          </button>
                          <div className="relative flex-1 min-w-[200px]">
                            <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                            <input
                              id="prod-img-url"
                              type="text"
                              value={prodImg}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setProdImg(
                                  nextVal.includes('drive.google.com')
                                    ? normalizeDriveShareImageUrl(nextVal)
                                    : nextVal,
                                );
                                setImageUploadError('');
                              }}
                              onBlur={(e) => {
                                const normalized = normalizeDriveShareImageUrl(e.target.value);
                                if (normalized !== prodImg) setProdImg(normalized);
                              }}
                              placeholder="Hoặc dán URL ảnh (https://... hoặc link Google Drive)"
                              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>
                        </div>
                        {prodImg.trim().startsWith('/uploads/') && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
                            <span>
                              Ảnh <span className="font-mono">/uploads/</span> chỉ lưu tạm nên dễ mất khi tải lại máy chủ. Hãy tải ảnh lên sau khi kết nối Google Drive để tự động chuyển sang link cố định.
                            </span>
                            {!driveConnected && (
                              <button
                                type="button"
                                disabled={driveConnecting}
                                onClick={() => void handleConnectDrive()}
                                className="rounded-md bg-[#1D4ED8] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60 whitespace-nowrap"
                              >
                                {driveConnecting ? 'Đang kết nối...' : 'Kết nối Drive ngay'}
                              </button>
                            )}
                          </div>
                        )}
                        {isPermanentImageUrl(prodImg) && (
                          <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800">
                            {extractGoogleDriveFileId(prodImg)
                              ? 'Đang đồng bộ bằng link ảnh Google Drive công khai — giữ nguyên khi tải lại trang và hiển thị ổn định trên iPhone.'
                              : 'Đang dùng link ảnh HTTPS cố định — an toàn khi khởi động lại và hiển thị ổn định trên iPhone.'}
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="prod-img-secondary" className="block text-xs font-semibold text-slate-800">
                          Ảnh phụ (tùy chọn — hiển thị ghép đôi cho combo)
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          <input
                            ref={secondaryFileRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                            onChange={(e) => handleUploadImage(e.target.files?.[0], 'secondary')}
                            className="sr-only"
                            id="prod-img-secondary-file"
                          />
                          <button
                            type="button"
                            disabled={uploadingImage === 'secondary'}
                            onClick={() => secondaryFileRef.current?.click()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-500 disabled:opacity-50 whitespace-nowrap"
                          >
                            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                            {uploadingImage === 'secondary' ? 'Đang tải...' : 'Thêm ảnh phụ'}
                          </button>
                          <input
                            id="prod-img-secondary"
                            type="text"
                            value={prodSecondaryImg}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setProdSecondaryImg(
                                nextVal.includes('drive.google.com')
                                  ? normalizeDriveShareImageUrl(nextVal)
                                  : nextVal,
                              );
                              setImageUploadError('');
                            }}
                            onBlur={(e) => {
                              const normalized = normalizeDriveShareImageUrl(e.target.value);
                              if (normalized !== prodSecondaryImg) setProdSecondaryImg(normalized);
                            }}
                            placeholder="URL ảnh phụ hoặc link Google Drive (tùy chọn)"
                            className="h-9 flex-1 min-w-[180px] rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
                          />
                          {prodSecondaryImg && (
                            <button
                              type="button"
                              onClick={() => setProdSecondaryImg('')}
                              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-500 hover:text-red-600"
                            >
                              Gỡ
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <span className="block text-[11px] font-medium text-slate-500">
                          Hoặc chọn nhanh ảnh có sẵn trong kho mẫu
                        </span>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {IMAGE_PRESETS.map((preset) => {
                            const selected = prodImg === preset.url;
                            return (
                              <button
                                key={preset.url}
                                type="button"
                                onClick={() => {
                                  setProdImg(preset.url);
                                  setImageUploadError('');
                                }}
                                title={preset.label}
                                className={`h-14 w-16 overflow-hidden rounded-md border-2 transition-all ${
                                  selected ? 'border-[#1D4ED8] ring-2 ring-[#1D4ED8]/20' : 'border-slate-200 opacity-80 hover:opacity-100'
                                }`}
                              >
                                <img
                                  src={preset.url}
                                  alt={preset.label}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {imageUploadError && (
                        <p className="text-xs font-medium text-red-600">{imageUploadError}</p>
                      )}
                    </div>
                  </div>

                  {/* Product metadata fields */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label htmlFor="prod-name" className="mb-1 block text-xs font-semibold text-slate-700">Tên sản phẩm *</label>
                      <input
                        id="prod-name"
                        required
                        value={prodName}
                        onChange={(e) => setProdName(e.target.value)}
                        placeholder="VD: Áo Thun Boxy Trắng Phấn"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-sku" className="mb-1 block text-xs font-semibold text-slate-700">Mã SKU</label>
                      <input
                        id="prod-sku"
                        value={prodSku}
                        onChange={(e) => setProdSku(e.target.value)}
                        placeholder="Mã SKU"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-cat" className="mb-1 block text-xs font-semibold text-slate-700">Danh mục</label>
                      <select
                        id="prod-cat"
                        value={prodCat}
                        onChange={(e) => setProdCat(e.target.value as Category)}
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                      >
                        <option value="unisex">Unisex</option>
                        <option value="men">Nam</option>
                        <option value="women">Nữ</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="prod-price" className="mb-1 block text-xs font-semibold text-slate-700">Giá bán (VNĐ)</label>
                      <input
                        id="prod-price"
                        type="number"
                        min={1000}
                        value={prodPrice}
                        onChange={(e) => setProdPrice(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-cost-price" className="mb-1 block text-xs font-semibold text-slate-700">
                        Giá vốn nhập kho (VNĐ)
                      </label>
                      <input
                        id="prod-cost-price"
                        type="number"
                        min={0}
                        value={prodCostPrice}
                        onChange={(e) => setProdCostPrice(e.target.value)}
                        placeholder="VD: 150000"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                      {Number(prodPrice) > 0 && Number(prodCostPrice) > 0 && (
                        <p className="mt-1 text-[11px] font-medium text-emerald-700">
                          Lãi gộp/áo: {formatVND(Number(prodPrice) - Number(prodCostPrice))} (
                          {Math.round(((Number(prodPrice) - Number(prodCostPrice)) / Number(prodPrice)) * 100)}%)
                        </p>
                      )}
                    </div>
                    <div>
                      <label htmlFor="prod-stock" className="mb-1 block text-xs font-semibold text-slate-700">Tồn kho</label>
                      <input
                        id="prod-stock"
                        type="number"
                        min={0}
                        value={prodStock}
                        onChange={(e) => setProdStock(e.target.value)}
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 font-mono text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-fit" className="mb-1 block text-xs font-semibold text-slate-700">Phom dáng</label>
                      <input
                        id="prod-fit"
                        value={prodFit}
                        onChange={(e) => setProdFit(e.target.value)}
                        placeholder="Boxy Unisex"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-material" className="mb-1 block text-xs font-semibold text-slate-700">Chất liệu</label>
                      <input
                        id="prod-material"
                        value={prodMaterial}
                        onChange={(e) => setProdMaterial(e.target.value)}
                        placeholder="100% Cotton Organic 280GSM"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-model-info" className="mb-1 block text-xs font-semibold text-slate-700">
                        Thông số người mẫu mặc (tùy chọn)
                      </label>
                      <input
                        id="prod-model-info"
                        value={prodModelInfo}
                        onChange={(e) => setProdModelInfo(e.target.value)}
                        maxLength={200}
                        placeholder="VD: Mẫu cao 1m72 · 65kg · Mặc size L (Oversize)"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="prod-video-url" className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                        <Video className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
                        Link Video review 9:16 (MP4 / YouTube Shorts / TikTok — tùy chọn)
                      </label>
                      <input
                        id="prod-video-url"
                        type="url"
                        value={prodVideoUrl}
                        onChange={(e) => setProdVideoUrl(e.target.value)}
                        maxLength={500}
                        placeholder="https://youtube.com/shorts/... hoặc link MP4 trực tiếp"
                        className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="prod-desc" className="block text-xs font-semibold text-slate-700">Mô tả sản phẩm</label>
                        <button
                          type="button"
                          onClick={handleGenerateProductCopy}
                          disabled={copyLoading}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-[11px] font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          {copyLoading ? 'Đang viết...' : 'AI viết mô tả & caption'}
                        </button>
                      </div>
                      <textarea
                        id="prod-desc"
                        rows={3}
                        value={prodDesc}
                        onChange={(e) => setProdDesc(e.target.value)}
                        placeholder="Chi tiết chất vải, đường may, hướng dẫn chọn size..."
                        className="w-full rounded-lg border border-slate-200 p-3 text-sm"
                      />
                      {copyError && (
                        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                          {copyError}
                        </p>
                      )}
                      {generatedCopy && (
                        <div className="space-y-2 rounded-lg border border-[#1D4ED8]/20 bg-[#1D4ED8]/5 p-3 text-xs">
                          <p className="font-semibold text-[#1D4ED8]">Nội dung mạng xã hội gợi ý từ AI</p>
                          {generatedCopy.facebookCaption && (
                            <div className="rounded border border-slate-200 bg-white p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-700">Facebook Caption</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(
                                      `${generatedCopy.facebookCaption}\n${generatedCopy.hashtags.join(' ')}`.trim(),
                                    );
                                    notify('Đã sao chép caption Facebook.', 'success');
                                  }}
                                  className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                                >
                                  Sao chép
                                </button>
                              </div>
                              <p className="mt-1 whitespace-pre-line text-slate-600">{generatedCopy.facebookCaption}</p>
                            </div>
                          )}
                          {generatedCopy.tiktokCaption && (
                            <div className="rounded border border-slate-200 bg-white p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-700">TikTok Caption</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(
                                      `${generatedCopy.tiktokCaption}\n${generatedCopy.hashtags.join(' ')}`.trim(),
                                    );
                                    notify('Đã sao chép caption TikTok.', 'success');
                                  }}
                                  className="text-[11px] font-semibold text-[#1D4ED8] hover:underline"
                                >
                                  Sao chép
                                </button>
                              </div>
                              <p className="mt-1 whitespace-pre-line text-slate-600">{generatedCopy.tiktokCaption}</p>
                            </div>
                          )}
                          {generatedCopy.hashtags.length > 0 && (
                            <p className="font-mono text-[11px] text-slate-600">
                              {generatedCopy.hashtags.join(' ')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Variant Stock & Color Image Matrix */}
                  {prodColors.length > 0 && prodSizes.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-800">
                          Tồn kho biến thể (Màu × Size) &amp; ảnh theo màu
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const zeroed: Record<string, number> = {};
                              for (const c of prodColors) {
                                for (const s of prodSizes) {
                                  zeroed[variantStockKey(c.name, s)] = 0;
                                }
                              }
                              setProdVariantStock(zeroed);
                              setProdStock('0');
                            }}
                            className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            Đặt hết hàng (0)
                          </button>
                          {Object.keys(prodVariantStock).length > 0 && (
                            <button
                              type="button"
                              onClick={() => setProdVariantStock({})}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-slate-500"
                            >
                              Dùng tồn kho chung
                            </button>
                          )}
                          <span className="text-[11px] text-slate-500">
                            Để trống nếu dùng tổng tồn kho ({prodStock || 0} áo).
                          </span>
                        </div>
                      </div>
                      <div className="space-y-3">
                        {prodColors.map((col, cIdx) => (
                          <div key={`${col.name}-${cIdx}`} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="h-4 w-4 rounded-full border border-black/15"
                                style={{ backgroundColor: col.hex }}
                              />
                              <span className="text-xs font-semibold text-slate-800">{col.name}</span>
                              <input
                                type="text"
                                value={col.imageUrl || ''}
                                onChange={(e) => {
                                  const next = [...prodColors];
                                  next[cIdx] = { ...col, imageUrl: e.target.value };
                                  setProdColors(next);
                                }}
                                placeholder="URL ảnh riêng cho màu này (tùy chọn)"
                                className="h-8 flex-1 min-w-[200px] rounded border border-slate-200 px-2.5 text-[11px]"
                              />
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {prodSizes.map((sz) => {
                                const vk = variantStockKey(col.name, sz);
                                const val = vk in prodVariantStock ? String(prodVariantStock[vk]) : '';
                                return (
                                  <label key={sz} className="flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]">
                                    <span className="font-mono font-semibold text-slate-700">{sz}</span>
                                    <input
                                      type="number"
                                      min={0}
                                      value={val}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        setProdVariantStock((prev) => {
                                          const copy = { ...prev };
                                          if (raw === '') delete copy[vk];
                                          else copy[vk] = Math.max(0, Math.floor(Number(raw) || 0));
                                          return copy;
                                        });
                                      }}
                                      placeholder="-"
                                      className="w-12 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-center font-mono text-[11px]"
                                    />
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2 border-t border-slate-100 pt-4">
                    <button
                      type="submit"
                      disabled={uploadingImage !== null}
                      className="h-10 rounded-lg bg-[#141413] px-5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                    >
                      {editingProductId ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowProductForm(false)}
                      className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-600"
                    >
                      Hủy
                    </button>
                  </div>
                </form>
              )}

              {/* Mobile Products Card View */}
              <div className="space-y-2.5 md:hidden">
                {adminProducts.map((p) => {
                  const cost = p.costPrice || 0;
                  const marginPct = p.price > 0 && cost > 0 ? Math.round(((p.price - cost) / p.price) * 100) : null;
                  const waitingCnt = restockAlerts.filter((a) => a.status === 'waiting' && a.productId === p.id).length;
                  return (
                    <article
                      key={p.id}
                      className="space-y-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs"
                    >
                      {/* Tier 1: Thumbnail + Name + SKU + Stock badge */}
                      <div className="flex items-start gap-3">
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                          <ProductImage
                            src={p.imageUrl}
                            secondarySrc={p.secondaryImageUrl}
                            alt={p.name}
                            className="h-full w-full"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="min-w-0 flex-1 break-words text-sm font-bold leading-snug text-slate-900 line-clamp-2">
                              {p.name}
                              {p.imageUrl.trim().startsWith('/uploads/') && (
                                <span className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-amber-800">
                                  Link tạm
                                </span>
                              )}
                            </p>
                            <span
                              className={`shrink-0 rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold whitespace-nowrap tabular-nums ${
                                p.stock <= 10
                                  ? 'border border-amber-200 bg-amber-50 text-amber-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              Kho: {p.stock}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                            {p.sku} · {CATEGORY_LABELS[p.category]}
                          </p>
                          {p.variantStock && Object.keys(p.variantStock).length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {Object.entries(p.variantStock).slice(0, 6).map(([vk, q]) => (
                                <span
                                  key={vk}
                                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                    q <= 5 ? 'border border-amber-200 bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {vk.replace('__', '/')}:{q}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Tier 2: Price + Margin + 3 full-width evenly spaced action buttons */}
                      <div className="space-y-2.5 border-t border-slate-100 pt-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            <span className="font-mono text-sm font-extrabold text-[#1D4ED8] tabular-nums">
                              {formatVND(p.price)}
                            </span>
                            {marginPct !== null && (
                              <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                                ({marginPct}% lãi)
                              </span>
                            )}
                          </div>
                          {waitingCnt > 0 && (
                            <button
                              type="button"
                              onClick={() => void notifyRestockAlerts({ productId: p.id })}
                              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 whitespace-nowrap"
                            >
                              <BellRing className="h-3 w-3 shrink-0" aria-hidden="true" />
                              Báo ({waitingCnt})
                            </button>
                          )}
                        </div>
                        <div className="grid w-full grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => setTagPrintTarget({ product: p })}
                            aria-label={`In tem tag QR cho ${p.name}`}
                            className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2 text-xs font-semibold text-indigo-700 whitespace-nowrap hover:bg-indigo-100"
                          >
                            <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Tem QR</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-[#1D4ED8] whitespace-nowrap hover:border-[#1D4ED8] hover:bg-blue-50"
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Sửa</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProduct(p.id)}
                            aria-label={`Xóa ${p.name}`}
                            className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-2 text-xs font-semibold text-rose-600 whitespace-nowrap hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Ảnh</th>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Sản phẩm & Biến thể</th>
                      <th className="px-4 py-3">Danh mục</th>
                      <th className="px-4 py-3 text-right">Giá vốn</th>
                      <th className="px-4 py-3 text-right">Giá bán</th>
                      <th className="px-4 py-3 text-right">Biên lãi</th>
                      <th className="px-4 py-3 text-right">Tồn kho</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminProducts.map((p) => {
                      const cost = p.costPrice || 0;
                      const marginPct = p.price > 0 && cost > 0 ? Math.round(((p.price - cost) / p.price) * 100) : null;
                      const variantEntries = p.variantStock ? Object.entries(p.variantStock) : [];
                      return (
                        <tr key={p.id}>
                          <td className="px-4 py-2.5">
                            <div className="h-12 w-14 overflow-hidden rounded-md border border-slate-200 bg-slate-100">
                              <ProductImage
                                src={p.imageUrl}
                                secondarySrc={p.secondaryImageUrl}
                                alt={p.name}
                                className="h-full w-full"
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.sku}</td>
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">
                              {p.name}
                              {p.imageUrl.trim().startsWith('/uploads/') && (
                                <span className="ml-1.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                  Link tạm
                                </span>
                              )}
                            </div>
                            {variantEntries.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {variantEntries.slice(0, 8).map(([vk, q]) => (
                                  <span
                                    key={vk}
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                                      q <= 5 ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {vk.replace('__', '/')}:{q}
                                  </span>
                                ))}
                                {variantEntries.length > 8 && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                                    +{variantEntries.length - 8}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">{CATEGORY_LABELS[p.category]}</td>
                          <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                            {cost > 0 ? formatVND(cost) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {formatVND(p.price)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums">
                            {marginPct !== null ? `${marginPct}%` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            <span className={p.stock <= 10 ? 'font-bold text-amber-700' : ''}>
                              {p.stock}{p.stock <= 10 ? ' ⚠' : ''}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              {restockAlerts.some((a) => a.status === 'waiting' && a.productId === p.id) && (
                                <button
                                  type="button"
                                  onClick={() => void notifyRestockAlerts({ productId: p.id })}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 whitespace-nowrap"
                                >
                                  <BellRing className="h-3 w-3" aria-hidden="true" />
                                  Báo hàng ({restockAlerts.filter((a) => a.status === 'waiting' && a.productId === p.id).length})
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setTagPrintTarget({ product: p })}
                                title="In tem mã vạch / QR dán túi zip & tag áo (50×30mm / K80 / A4)"
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 whitespace-nowrap"
                              >
                                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                                In tem tag / QR
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditProduct(p)}
                                className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#1D4ED8] hover:border-[#1D4ED8] hover:bg-blue-50"
                              >
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteProduct(p.id)}
                                aria-label={`Xóa ${p.name}`}
                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
                </>
              )}
            </div>
          )}

          {/* 4. Vouchers & Flash Sale */}
          {section === 'vouchers' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveFlashSale}
                className="rounded-xl border border-[#1D4ED8]/25 bg-[#1D4ED8]/5 p-5 space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex w-full min-w-0 flex-1 items-start gap-2">
                    <Zap className="mt-0.5 h-4 w-4 shrink-0 text-[#1D4ED8]" aria-hidden="true" />
                    <h2 className="min-w-0 flex-1 font-display text-base font-bold text-slate-900 break-words">
                      Cấu hình Flash Sale & Đồng hồ đếm ngược
                    </h2>
                  </div>
                  <label className="inline-flex cursor-pointer self-start items-center gap-2 text-xs font-semibold text-slate-800 sm:shrink-0">
                    <input
                      type="checkbox"
                      checked={fsEnabled}
                      onChange={(e) => setFsEnabled(e.target.checked)}
                      className="h-4 w-4 rounded accent-[#1D4ED8]"
                    />
                    Hiển thị banner trên cửa hàng
                  </label>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <input
                    value={fsTitle}
                    onChange={(e) => setFsTitle(e.target.value)}
                    placeholder="Tiêu đề (VD: Flash Sale Cuối Tuần)"
                    className="h-10 min-w-0 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  />
                  <input
                    value={fsLabel}
                    onChange={(e) => setFsLabel(e.target.value)}
                    placeholder="Nhãn giảm (VD: Giảm 15%)"
                    className="h-10 min-w-0 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  />
                  <input
                    value={fsVoucher}
                    onChange={(e) => setFsVoucher(e.target.value.toUpperCase())}
                    placeholder="Mã voucher kèm theo"
                    className="h-10 min-w-0 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs uppercase"
                  />
                  <div className="flex min-w-0">
                    <input
                      type="datetime-local"
                      value={fsEndsAt}
                      onChange={(e) => setFsEndsAt(e.target.value)}
                      className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                  </div>
                  <div className="col-span-full flex justify-end">
                    <button
                      type="submit"
                      className="h-10 w-full rounded-lg bg-[#1D4ED8] px-5 text-xs font-semibold text-white hover:bg-[#1E40AF] sm:w-auto whitespace-nowrap"
                    >
                      Lưu Banner
                    </button>
                  </div>
                </div>
              </form>

              <form
                ref={voucherFormRef}
                onSubmit={handleSaveVoucher}
                className={`rounded-xl border p-4 sm:p-5 space-y-4 transition-colors ${
                  editingVoucherId
                    ? 'border-[#1D4ED8]/50 bg-[#EFF6FF]/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <h2 className="font-display text-base font-bold text-slate-900 break-words">
                      {editingVoucherId ? `Chỉnh sửa mã voucher ${vCode}` : 'Tạo mã voucher mới'}
                    </h2>
                    <p className="text-[11px] text-slate-500 break-words">
                      Ngưỡng Freeship chung từ Cài đặt shop: <strong className="font-mono text-slate-800">{formatVND(shopInfo.freeShipThreshold || 499000)}</strong> (tự đồng bộ cho mã <code className="font-mono">FREESHIP</code>).
                    </p>
                  </div>
                  {editingVoucherId && (
                    <button
                      type="button"
                      onClick={resetVoucherForm}
                      className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:h-8"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      Hủy chỉnh sửa
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Mã voucher *</span>
                    <input
                      required
                      value={vCode}
                      onChange={(e) => setVCode(e.target.value.toUpperCase())}
                      placeholder="VD: HE2027"
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base uppercase md:h-10 md:text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Tiêu đề ưu đãi *</span>
                    <input
                      required
                      value={vTitle}
                      onChange={(e) => setVTitle(e.target.value)}
                      placeholder="Tiêu đề ưu đãi"
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Loại giảm giá</span>
                    <select
                      value={vType}
                      onChange={(e) => {
                        const next = e.target.value as DiscountType;
                        setVType(next);
                        if (next === 'freeship') {
                          setVMin(String(shopInfo.freeShipThreshold || 499000));
                        }
                      }}
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-base font-medium md:h-10 md:text-xs"
                    >
                      <option value="percent">Giảm %</option>
                      <option value="fixed">Giảm tiền cố định</option>
                      <option value="freeship">Miễn phí ship</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Giá trị giảm {vType === 'percent' ? '(%)' : '(₫)'}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={vType === 'percent' ? 100 : 10000000}
                      value={vValue}
                      onChange={(e) => setVValue(e.target.value)}
                      placeholder="Giá trị giảm"
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Đơn tối thiểu (₫)</span>
                    <input
                      type="number"
                      min={0}
                      value={vMin}
                      onChange={(e) => setVMin(e.target.value)}
                      placeholder="Đơn tối thiểu"
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Giảm tối đa (₫)</span>
                    <input
                      type="number"
                      min={0}
                      value={vMax}
                      onChange={(e) => setVMax(e.target.value)}
                      placeholder="Giảm tối đa"
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Tổng lượt dùng</span>
                    <input
                      type="number"
                      min={1}
                      value={vLimit}
                      onChange={(e) => setVLimit(e.target.value)}
                      placeholder="Tổng lượt"
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Giới hạn lượt / khách (0 = không giới hạn)</span>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={vPerUserLimit}
                      onChange={(e) => setVPerUserLimit(e.target.value)}
                      placeholder="VD: 1"
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Phạm vi danh mục</span>
                    <select
                      value={vScopeCategory}
                      onChange={(e) => setVScopeCategory(e.target.value as 'all' | Category)}
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-base font-medium md:h-10 md:text-xs"
                    >
                      <option value="all">Toàn bộ danh mục</option>
                      <option value="men">Áo thun Nam</option>
                      <option value="women">Áo thun Nữ</option>
                      <option value="unisex">Áo thun Unisex</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-600">Hạn sử dụng</span>
                    <input
                      type="date"
                      value={vExpires}
                      onChange={(e) => setVExpires(e.target.value)}
                      className="h-11 w-full max-w-full min-w-0 box-border rounded-lg border border-slate-200 bg-white px-2.5 text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <div className="space-y-1 sm:col-span-2">
                    <span className="block text-[11px] font-semibold text-slate-600">
                      Áp dụng riêng cho sản phẩm (để trống = toàn bộ theo danh mục)
                    </span>
                    <select
                      multiple
                      value={vScopeProductIds}
                      onChange={(e) =>
                        setVScopeProductIds(Array.from(e.target.selectedOptions).map((o) => o.value))
                      }
                      className="h-24 w-full rounded-lg border border-slate-200 bg-white p-2 text-base md:h-20 md:p-1.5 md:text-xs"
                    >
                      {adminProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <label className="block space-y-1 sm:col-span-2 lg:col-span-4">
                    <span className="text-[11px] font-semibold text-slate-600">Mô tả chi tiết (tùy chọn)</span>
                    <input
                      value={vDescription}
                      onChange={(e) => setVDescription(e.target.value)}
                      maxLength={300}
                      placeholder="VD: Áp dụng cho toàn bộ áo thun Cotton 280GSM..."
                      className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-base md:h-10 md:text-xs"
                    />
                  </label>
                  <div className="col-span-full flex justify-end pt-1">
                    <button
                      type="submit"
                      className="h-11 w-full rounded-lg bg-[#1D4ED8] px-5 text-sm font-semibold text-white hover:bg-[#1E40AF] sm:w-auto md:h-10 md:text-xs whitespace-nowrap"
                    >
                      {editingVoucherId ? 'Lưu thay đổi' : 'Tạo mã voucher'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="space-y-3 md:hidden">
                {adminVouchers.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-xs text-slate-500">
                    Chưa có mã voucher nào.
                  </div>
                ) : (
                  adminVouchers.map((v) => {
                    const isEditing = editingVoucherId === v.id;
                    const isFreeshipCode = v.code.toUpperCase() === 'FREESHIP';
                    const effectiveMin =
                      isFreeshipCode
                        ? shopInfo.freeShipThreshold || v.minOrderAmount
                        : v.minOrderAmount;
                    const displayTitle =
                      isFreeshipCode && effectiveMin > 0
                        ? `Freeship đơn từ ${formatVND(effectiveMin)}`
                        : v.title;
                    const discountSummary =
                      v.discountType === 'freeship'
                        ? `Freeship tối đa ${formatVND(v.maxDiscountAmount || 30000)}`
                        : v.discountType === 'percent'
                          ? `Giảm ${v.discountValue}%${v.maxDiscountAmount > 0 ? ` (tối đa ${formatVND(v.maxDiscountAmount)})` : ''}`
                          : `Giảm ${formatVND(v.discountValue)}`;
                    const expiryText =
                      typeof v.expiresAt === 'string' && v.expiresAt.length >= 10
                        ? v.expiresAt.slice(0, 10)
                        : '—';
                    const usagePct =
                      v.usageLimit > 0
                        ? Math.min(100, Math.round((v.usedCount / v.usageLimit) * 100))
                        : 0;
                    return (
                      <div
                        key={v.id}
                        className={`rounded-xl border p-4 space-y-3 ${
                          isEditing
                            ? 'border-[#1D4ED8]/50 bg-[#EFF6FF]/50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-sm font-extrabold text-[#1D4ED8] break-all">
                              {v.code}
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-slate-900 break-words">
                              {displayTitle}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                              v.active
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-slate-200 bg-slate-100 text-slate-600'
                            }`}
                          >
                            {v.active ? 'Đang bật' : 'Tạm ngưng'}
                          </span>
                        </div>

                        <div className="space-y-1.5 text-xs text-slate-600">
                          <p className="font-medium text-slate-800 break-words">
                            {discountSummary}
                            {effectiveMin > 0 ? ` · Đơn tối thiểu ${formatVND(effectiveMin)}` : ''}
                          </p>
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            {v.perUserLimit && v.perUserLimit > 0 && (
                              <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">
                                Tối đa {v.perUserLimit} lượt/khách
                              </span>
                            )}
                            {v.scopeCategory && v.scopeCategory !== 'all' && (
                              <span className="rounded bg-violet-50 px-2 py-0.5 font-semibold text-violet-700">
                                Danh mục: {CATEGORY_LABELS[v.scopeCategory]}
                              </span>
                            )}
                            {v.scopeProductIds && v.scopeProductIds.length > 0 && (
                              <span className="rounded bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
                                {v.scopeProductIds.length} SP áp dụng
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5 rounded-lg bg-slate-50 p-2.5">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-slate-500">
                              Hạn dùng: <strong className="font-mono text-slate-800">{expiryText}</strong>
                            </span>
                            <span className="font-mono font-bold text-slate-800 tabular-nums">
                              {v.usedCount}/{v.usageLimit}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full transition-all ${
                                usagePct >= 90 ? 'bg-rose-500' : 'bg-[#1D4ED8]'
                              }`}
                              style={{ width: `${usagePct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => saveVoucher({ ...v, active: !v.active })}
                            className={`inline-flex h-9 flex-1 items-center justify-center rounded-lg border px-3 text-xs font-semibold transition-colors ${
                              v.active
                                ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {v.active ? 'Tạm ngưng' : 'Bật lại'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditVoucher(v)}
                            aria-label={`Chỉnh sửa mã ${v.code}`}
                            className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (editingVoucherId === v.id) resetVoucherForm();
                              void deleteVoucher(v.id);
                            }}
                            aria-label={`Xóa mã ${v.code}`}
                            className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Xóa
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Mã</th>
                      <th className="px-4 py-3">Mô tả & Mức giảm</th>
                      <th className="px-4 py-3">Hạn dùng</th>
                      <th className="px-4 py-3 text-right">Đã dùng</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminVouchers.map((v) => {
                      const isEditing = editingVoucherId === v.id;
                      const isFreeshipCode = v.code.toUpperCase() === 'FREESHIP';
                      const effectiveMin =
                        isFreeshipCode
                          ? shopInfo.freeShipThreshold || v.minOrderAmount
                          : v.minOrderAmount;
                      const displayTitle =
                        isFreeshipCode && effectiveMin > 0
                          ? `Freeship đơn từ ${formatVND(effectiveMin)}`
                          : v.title;
                      const discountSummary =
                        v.discountType === 'freeship'
                          ? `Freeship tối đa ${formatVND(v.maxDiscountAmount || 30000)}`
                          : v.discountType === 'percent'
                            ? `Giảm ${v.discountValue}%${v.maxDiscountAmount > 0 ? ` (tối đa ${formatVND(v.maxDiscountAmount)})` : ''}`
                            : `Giảm ${formatVND(v.discountValue)}`;
                      return (
                        <tr key={v.id} className={isEditing ? 'bg-[#EFF6FF]/60' : undefined}>
                          <td className="px-4 py-3 font-mono text-xs font-bold text-[#1D4ED8]">{v.code}</td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800">{displayTitle}</p>
                            <p className="text-[11px] text-slate-500">
                              {discountSummary}
                              {effectiveMin > 0 ? ` · Đơn từ ${formatVND(effectiveMin)}` : ''}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                              {v.perUserLimit && v.perUserLimit > 0 && (
                                <span className="rounded bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-700">
                                  Tối đa {v.perUserLimit} lượt/khách
                                </span>
                              )}
                              {v.scopeCategory && v.scopeCategory !== 'all' && (
                                <span className="rounded bg-violet-50 px-1.5 py-0.5 font-semibold text-violet-700">
                                  Danh mục: {CATEGORY_LABELS[v.scopeCategory]}
                                </span>
                              )}
                              {v.scopeProductIds && v.scopeProductIds.length > 0 && (
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">
                                  {v.scopeProductIds.length} SP áp dụng
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {typeof v.expiresAt === 'string' && v.expiresAt.length >= 10 ? v.expiresAt.slice(0, 10) : '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {v.usedCount}/{v.usageLimit}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => saveVoucher({ ...v, active: !v.active })}
                              className="text-xs font-semibold text-slate-700 underline"
                            >
                              {v.active ? 'Đang bật' : 'Đã tạm ngưng'}
                            </button>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openEditVoucher(v)}
                                aria-label={`Chỉnh sửa mã ${v.code}`}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Sửa
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editingVoucherId === v.id) resetVoucherForm();
                                  void deleteVoucher(v.id);
                                }}
                                aria-label={`Xóa mã ${v.code}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Customer Notifications & Restock Queue */}
          {section === 'notifications' && (
            <div className="space-y-6">
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="w-full min-w-0 flex-1">
                  <h2 className="font-display text-base font-bold text-slate-900 break-words">
                    Kênh gửi thông báo tự động (Zalo ZNS / Email / Webhook)
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 break-words">
                    {notifyServiceConfig?.zaloZnsConfigured ||
                    notifyServiceConfig?.emailConfigured ||
                    notifyServiceConfig?.webhookConfigured
                      ? `Đang bật gửi Live qua: ${[
                          notifyServiceConfig?.zaloZnsConfigured ? 'Zalo ZNS' : '',
                          notifyServiceConfig?.emailConfigured
                          ? notifyServiceConfig?.emailProvider === 'gmail'
                            ? `Gmail SMTP${notifyServiceConfig.resolvedFromEmail ? ` (${notifyServiceConfig.resolvedFromEmail})` : ''}`
                            : 'Resend Email'
                          : '',
                          notifyServiceConfig?.webhookConfigured ? 'Webhook' : '',
                        ]
                          .filter(Boolean)
                          .join(', ')}`
                      : 'Chưa gắn API key gửi thật — các sự kiện thông báo đang được ghi nhận nhật ký đầy đủ trên máy chủ.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSection('shop')}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-slate-500"
                  >
                    Cài đặt kênh
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshAdminOpsData()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Làm mới
                  </button>
                </div>
              </div>

              {/* Abandoned Cart Recovery */}
              <AdminAbandonedCartsPanel
                shopInfo={shopInfo}
                vouchers={adminVouchers}
                notify={notify}
              />

              {/* Restock Alert Queue (Resend Email + Batch by Product/Size) */}
              <RestockAlertsTable
                alerts={restockAlerts}
                products={adminProducts}
                getAuthHeaders={getAdminAuthHeaders}
                onAlertsUpdated={() => void refreshAdminOpsData()}
                onDeleteAlert={(alertId) => void deleteRestockAlert(alertId)}
                onNotify={notify}
              />

              <AdminFollowUpsAndGroupOrdersPanel />

              <CustomerAutomationComposer
                brandName={shopInfo.brandName}
                orders={adminOrders}
                notify={notify}
              />

              {/* Customer Notification Audit Log */}
              <div className="space-y-3">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Nhật ký thông báo đã gửi tới khách ({customerNotifications.length})
                </h3>
                {customerNotifications.length === 0 ? (
                  <div className="w-full rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">
                    Chưa có thông báo khách hàng nào được gửi.
                  </div>
                ) : (
                  <>
                    {/* Mobile vertical card list */}
                    <div className="space-y-3 md:hidden">
                      {customerNotifications.map((log) => {
                        const channelLabel =
                          log.channel === 'zalo_zns'
                            ? 'Zalo'
                            : log.channel === 'both'
                              ? 'Email & Zalo'
                              : 'Email';
                        const statusLabel =
                          log.status === 'failed'
                            ? 'Lỗi'
                            : log.status === 'sent' || log.deliveryMode === 'live'
                              ? 'Thành công'
                              : 'Đã ghi nhận';
                        const vnTime = (() => {
                          const parsed = Date.parse(log.createdAt);
                          if (!Number.isFinite(parsed)) return log.createdAt || '—';
                          return new Date(parsed).toLocaleString('vi-VN', {
                            timeZone: 'Asia/Ho_Chi_Minh',
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          });
                        })();
                        const recipientContact = [log.recipientPhone, log.recipientEmail].filter(Boolean).join(' · ') || '—';
                        return (
                          <article
                            key={log.id}
                            className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="break-words font-mono text-xs font-bold text-[#1D4ED8]">
                                  {log.event}
                                </p>
                                {log.orderCode && (
                                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                                    Mã đơn: {log.orderCode}
                                  </p>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                    log.channel === 'zalo_zns'
                                      ? 'border-sky-200 bg-sky-50 text-sky-700'
                                      : log.channel === 'both'
                                        ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                                        : 'border-slate-200 bg-slate-50 text-slate-700'
                                  }`}
                                >
                                  {channelLabel}
                                </span>
                                <span
                                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                    log.status === 'failed'
                                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                                      : log.status === 'sent' || log.deliveryMode === 'live'
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                        : 'border-amber-200 bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {statusLabel}
                                </span>
                              </div>
                            </div>

                            <div className="space-y-0.5 border-t border-slate-100 pt-2 text-xs text-slate-600">
                              <p className="break-words font-semibold text-slate-900">
                                {log.recipientName || 'Khách hàng'}
                              </p>
                              <p className="break-all font-mono text-[11px] text-slate-500">
                                {recipientContact}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Thời gian (VN): <span className="font-mono">{vnTime}</span>
                              </p>
                            </div>

                            <div className="space-y-1 border-t border-slate-100 pt-2 text-xs">
                              <p className="break-words font-semibold text-slate-900">
                                {log.subject}
                              </p>
                              <p className="break-words leading-relaxed text-slate-600">
                                {log.message}
                              </p>
                              {log.fromEmail && (
                                <p className="break-all font-mono text-[10px] text-slate-500">
                                  From: {log.fromEmail}
                                </p>
                              )}
                              {log.errorMessage && (
                                <p className="mt-1.5 break-words rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-mono text-[11px] text-rose-700">
                                  Lỗi gửi: {log.errorMessage}
                                </p>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>

                    {/* Desktop balanced table */}
                    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-xs md:block">
                      <table className="w-full min-w-[780px] text-left text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="w-[160px] whitespace-nowrap px-4 py-3">Sự kiện</th>
                            <th className="w-[200px] whitespace-nowrap px-4 py-3">Người nhận</th>
                            <th className="px-4 py-3">Nội dung</th>
                            <th className="w-[170px] whitespace-nowrap px-4 py-3">Kênh / Trạng thái</th>
                            <th className="w-[140px] whitespace-nowrap px-4 py-3 text-right">Thời gian (VN)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {customerNotifications.map((log) => {
                            const channelLabel =
                              log.channel === 'zalo_zns'
                                ? 'Zalo'
                                : log.channel === 'both'
                                  ? 'Email & Zalo'
                                  : 'Email';
                            const statusLabel =
                              log.status === 'failed'
                                ? 'Lỗi'
                                : log.status === 'sent' || log.deliveryMode === 'live'
                                  ? 'Thành công'
                                  : 'Đã ghi nhận';
                            const vnTime = (() => {
                              const parsed = Date.parse(log.createdAt);
                              if (!Number.isFinite(parsed)) return log.createdAt || '—';
                              return new Date(parsed).toLocaleString('vi-VN', {
                                timeZone: 'Asia/Ho_Chi_Minh',
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              });
                            })();
                            return (
                              <tr key={log.id} className="align-top hover:bg-slate-50/70">
                                <td className="px-4 py-3 text-xs">
                                  <p className="font-mono font-semibold text-[#1D4ED8]">{log.event}</p>
                                  {log.orderCode && (
                                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">{log.orderCode}</p>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-xs">
                                  <p className="font-semibold text-slate-900">{log.recipientName || 'Khách hàng'}</p>
                                  <p className="mt-0.5 break-all font-mono text-[11px] text-slate-500">
                                    {[log.recipientPhone, log.recipientEmail].filter(Boolean).join(' · ') || '—'}
                                  </p>
                                </td>
                                <td className="px-4 py-3 text-xs text-slate-700">
                                  <p className="font-semibold text-slate-900">{log.subject}</p>
                                  <p className="mt-0.5 break-words text-slate-600">{log.message}</p>
                                  {log.errorMessage && (
                                    <p className="mt-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 font-mono text-[11px] text-rose-700">
                                      Lỗi gửi: {log.errorMessage}
                                    </p>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-xs">
                                  <div className="flex flex-wrap gap-1">
                                    <span
                                      className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                        log.channel === 'zalo_zns'
                                          ? 'border-sky-200 bg-sky-50 text-sky-700'
                                          : log.channel === 'both'
                                            ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                                            : 'border-slate-200 bg-slate-50 text-slate-700'
                                      }`}
                                    >
                                      {channelLabel}
                                    </span>
                                    <span
                                      className={`inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                                        log.status === 'failed'
                                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                                          : log.status === 'sent' || log.deliveryMode === 'live'
                                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                            : 'border-amber-200 bg-amber-50 text-amber-800'
                                      }`}
                                    >
                                      {statusLabel}
                                    </span>
                                  </div>
                                  {log.fromEmail && (
                                    <p className="mt-1 break-all font-mono text-[10px] text-slate-500">
                                      From: {log.fromEmail}
                                    </p>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[11px] text-slate-500">
                                  {vnTime}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 5. Reviews */}
          {section === 'reviews' && (() => {
            const filteredReviews = adminReviews.filter((r) =>
              reviewStarFilter === 'all' ? true : Math.round(r.rating) === Number(reviewStarFilter),
            );
            return (
              <div className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <h2 className="font-display text-lg font-bold text-slate-900 break-words">
                      Đánh giá sản phẩm ({filteredReviews.length}/{adminReviews.length})
                    </h2>
                    <p className="text-xs text-slate-500 break-words">
                      Kiểm duyệt hiển thị, xem ảnh thực tế và gửi phản hồi chính thức từ {shopInfo.brandName || 'SỢI STORE'}.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['all', '5', '4', '3', '2', '1'] as const).map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewStarFilter(star)}
                        className={`h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          reviewStarFilter === star
                            ? 'border-[#141413] bg-[#141413] text-[#D9FF00]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {star === 'all' ? 'Tất cả' : `${star} ★`}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Sản phẩm</th>
                        <th className="px-4 py-3">Khách hàng</th>
                        <th className="px-4 py-3">Số sao</th>
                        <th className="px-4 py-3">Ảnh thực tế</th>
                        <th className="px-4 py-3">Nội dung & Phản hồi shop</th>
                        <th className="px-4 py-3">Hiển thị</th>
                        <th className="px-4 py-3 text-right">Xóa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredReviews.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                            Không có đánh giá phù hợp bộ lọc hiện tại.
                          </td>
                        </tr>
                      ) : (
                        filteredReviews.map((r) => {
                          const prod = adminProducts.find((p) => p.id === r.productId);
                          const draft = reviewReplyDrafts[r.id] ?? r.shopReply ?? '';
                          return (
                            <tr key={r.id} className="align-top">
                              <td className="px-4 py-3">
                                <p className="font-semibold text-slate-900 text-xs">
                                  {prod ? prod.name : r.productId}
                                </p>
                                {prod && (
                                  <p className="font-mono text-[11px] text-slate-500">
                                    {prod.sku} · Size {r.sizePurchased}
                                  </p>
                                )}
                              </td>
                              <td className="px-4 py-3 font-medium text-xs text-slate-900">{r.userName}</td>
                              <td className="px-4 py-3 font-mono text-xs font-bold text-amber-600 tabular-nums whitespace-nowrap">
                                {'★'.repeat(Math.max(1, Math.min(5, Math.round(r.rating))))} ({r.rating}/5)
                              </td>
                              <td className="px-4 py-3">
                                {r.imageUrl && isSafeImageUrl(r.imageUrl) ? (
                                  <a
                                    href={r.imageUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="block h-12 w-12 overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                                  >
                                    <img
                                      src={r.imageUrl}
                                      alt={`Ảnh đánh giá từ ${r.userName}`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full object-cover"
                                    />
                                  </a>
                                ) : (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </td>
                              <td className="min-w-[260px] max-w-md px-4 py-3 text-xs text-slate-700 space-y-2">
                                <p>{r.comment}</p>
                                {r.shopReply && (
                                  <div className="rounded-lg border border-blue-100 bg-blue-50/70 p-2 text-[11px] text-blue-900">
                                    <span className="font-bold">Phản hồi của {shopInfo.brandName || 'SỢI STORE'}: </span>
                                    {r.shopReply}
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={draft}
                                    onChange={(e) =>
                                      setReviewReplyDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                                    }
                                    maxLength={600}
                                    placeholder="Nhập phản hồi của shop..."
                                    className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingReviewReplyId === r.id}
                                    onClick={() => void handleSaveReviewReply(r.id)}
                                    className="inline-flex h-8 shrink-0 items-center rounded-lg bg-[#141413] px-3 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                                  >
                                    {savingReviewReplyId === r.id ? 'Lưu...' : 'Trả lời'}
                                  </button>
                                </div>
                              </td>
                              <td className="px-4 py-3 space-y-1.5">
                                {(() => {
                                  const isPendingRev = !r.visible && r.status !== 'hidden';
                                  return (
                                    <>
                                      {isPendingRev && (
                                        <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                          Chờ duyệt
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => toggleReviewVisibility(r.id, !r.visible)}
                                        className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                                          isPendingRev
                                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                            : 'border-slate-200 bg-white text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                                        }`}
                                      >
                                        {r.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                                        {r.visible ? 'Đang hiện' : isPendingRev ? 'Hiện lên web' : 'Đang ẩn'}
                                      </button>
                                    </>
                                  );
                                })()}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => deleteReview(r.id)}
                                  aria-label="Xóa đánh giá"
                                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* Returns / Exchange (RMA) */}
          {section === 'returns' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <h2 className="min-w-0 flex-1 font-display text-lg font-bold text-slate-900 break-words">
                  Yêu cầu đổi size & trả hàng ({returnRequests.length})
                </h2>
                <span className="self-start text-xs text-slate-500 sm:shrink-0">
                  {pendingReturnsCount} yêu cầu đang chờ duyệt
                </span>
              </div>
              {/* Mobile Returns Card View */}
              <div className="space-y-3 md:hidden">
                {returnRequests.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
                    Chưa có yêu cầu đổi size hoặc trả hàng nào.
                  </div>
                ) : (
                  returnRequests.map((req) => (
                    <article
                      key={req.id}
                      className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono font-bold text-slate-900">{req.orderCode}</p>
                          <p className="font-semibold text-slate-800">{req.customerName} · {req.customerPhone}</p>
                        </div>
                        <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                          {req.type === 'exchange' ? 'Đổi size' : 'Trả hàng'}
                          {req.requestedSize ? ` → ${req.requestedSize}` : ''}
                        </span>
                      </div>
                      <p className="text-slate-600">{req.reason}</p>
                      <select
                        aria-label={`Trạng thái RMA ${req.orderCode}`}
                        value={req.status}
                        onChange={(e) =>
                          updateReturnRequestStatus(
                            req.id,
                            e.target.value as ReturnRequestStatus,
                            rmaNoteDrafts[req.id] ?? req.adminNote,
                          )
                        }
                        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
                      >
                        {(Object.keys(RETURN_STATUS_LABELS) as ReturnRequestStatus[]).map((st) => (
                          <option key={st} value={st}>{RETURN_STATUS_LABELS[st]}</option>
                        ))}
                      </select>
                      {req.status === 'pending' && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateReturnRequestStatus(req.id, 'approved', rmaNoteDrafts[req.id] ?? req.adminNote)
                            }
                            className="h-9 rounded-lg bg-emerald-600 font-semibold text-white"
                          >
                            Duyệt nhanh
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateReturnRequestStatus(req.id, 'completed', rmaNoteDrafts[req.id] ?? req.adminNote)
                            }
                            className="h-9 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700"
                          >
                            Hoàn tất
                          </button>
                        </div>
                      )}
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={rmaNoteDrafts[req.id] ?? req.adminNote}
                          onChange={(e) =>
                            setRmaNoteDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                          placeholder="Ghi chú xử lý..."
                          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateReturnRequestStatus(req.id, req.status, rmaNoteDrafts[req.id] ?? req.adminNote)
                          }
                          className="h-10 shrink-0 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white"
                        >
                          Lưu
                        </button>
                      </div>
                    </article>
                  ))
                )}
              </div>

              <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Đơn hàng</th>
                      <th className="px-4 py-3">Khách hàng</th>
                      <th className="px-4 py-3">Loại yêu cầu</th>
                      <th className="px-4 py-3">Lý do</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Phản hồi CSKH</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {returnRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                          Chưa có yêu cầu đổi size hoặc trả hàng nào.
                        </td>
                      </tr>
                    ) : (
                      returnRequests.map((req) => (
                        <tr key={req.id} className="align-top hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                            <p>{req.orderCode}</p>
                            {req.isGuest && (
                              <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-600">
                                Khách vãng lai
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-xs font-semibold text-slate-900">{req.customerName}</p>
                            <p className="text-[11px] text-slate-500">{req.customerPhone}</p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className="font-semibold text-slate-800">
                              {req.type === 'exchange' ? 'Đổi size' : 'Trả hàng'}
                            </span>
                            {req.requestedSize && (
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px]">
                                → {req.requestedSize}
                              </span>
                            )}
                            {req.itemSummary && (
                              <p className="mt-1 text-[11px] text-slate-500">{req.itemSummary}</p>
                            )}
                          </td>
                          <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                            <p>{req.reason}</p>
                            {req.imageUrl && isSafeImageUrl(req.imageUrl) && (
                              <a
                                href={req.imageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#1D4ED8] hover:underline"
                              >
                                <img
                                  src={req.imageUrl}
                                  alt="Ảnh lỗi/đổi trả"
                                  className="h-10 w-10 rounded border border-slate-200 object-cover bg-white"
                                />
                                <span>Xem ảnh</span>
                              </a>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              aria-label={`Trạng thái RMA ${req.orderCode}`}
                              value={req.status}
                              onChange={(e) =>
                                updateReturnRequestStatus(
                                  req.id,
                                  e.target.value as ReturnRequestStatus,
                                  rmaNoteDrafts[req.id] ?? req.adminNote,
                                )
                              }
                              className="h-8 rounded border border-slate-200 bg-white px-2 text-xs font-medium"
                            >
                              {(Object.keys(RETURN_STATUS_LABELS) as ReturnRequestStatus[]).map((st) => (
                                <option key={st} value={st}>{RETURN_STATUS_LABELS[st]}</option>
                              ))}
                            </select>
                            {req.status === 'pending' && (
                              <div className="mt-1.5 flex gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateReturnRequestStatus(
                                      req.id,
                                      'approved',
                                      rmaNoteDrafts[req.id] ?? req.adminNote,
                                    )
                                  }
                                  className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  Duyệt nhanh
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateReturnRequestStatus(
                                      req.id,
                                      'completed',
                                      rmaNoteDrafts[req.id] ?? req.adminNote,
                                    )
                                  }
                                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-slate-900"
                                >
                                  Hoàn tất
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={rmaNoteDrafts[req.id] ?? req.adminNote}
                                onChange={(e) =>
                                  setRmaNoteDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                                }
                                placeholder="Ghi chú xử lý..."
                                className="h-8 w-44 rounded border border-slate-200 px-2 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateReturnRequestStatus(
                                    req.id,
                                    req.status,
                                    rmaNoteDrafts[req.id] ?? req.adminNote,
                                  )
                                }
                                className="h-8 rounded bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                              >
                                Lưu
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Stocktake QR & 30-day Smart Reorder (subtab of products) */}
          {section === 'products' && productsSubTab === 'stocktake' && (
            <StocktakeAndReorderPanel
              products={adminProducts}
              orders={adminOrders}
              onRecordAdjustment={recordInventoryAdjustment}
              notify={notify}
            />
          )}

          {/* Inventory Logs & Quick Restock (subtab of products) */}
          {section === 'products' && productsSubTab === 'inventory' && (
            <div className="space-y-6">
              {/* Restock Forecast Panel (14-day sales velocity -> 21-day cover) */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <h2 className="font-display text-base font-bold text-slate-900 break-words">
                      Dự báo hết hàng &amp; Gợi ý nhập lại (14 ngày)
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 break-words">
                      Tính theo tốc độ bán 14 ngày gần nhất (bỏ qua đơn hủy), gợi ý lượng nhập để đủ bán 21 ngày tới.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start text-[11px] font-semibold sm:shrink-0">
                    <span className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-rose-700">
                      Cạn sớm: {restockForecast.filter((f) => f.urgency === 'critical').length}
                    </span>
                    <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800">
                      Cần nhập: {restockForecast.filter((f) => f.urgency === 'soon').length}
                    </span>
                  </div>
                </div>
                {restockForecast.length === 0 ? (
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800">
                    Tồn kho theo size hiện tại đang an toàn — chưa có mã nào sắp cạn hàng trong 14 ngày tới.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="py-2 pr-3">Mức độ</th>
                          <th className="py-2 px-3">Sản phẩm / SKU</th>
                          <th className="py-2 px-3">Size</th>
                          <th className="py-2 px-3 text-right">Bán 14n</th>
                          <th className="py-2 px-3 text-right">Tốc độ</th>
                          <th className="py-2 px-3 text-right">Tồn hiện tại</th>
                          <th className="py-2 px-3 text-right">Đủ bán</th>
                          <th className="py-2 px-3 text-right">Gợi ý nhập</th>
                          <th className="py-2 pl-3 text-right">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {restockForecast.slice(0, 12).map((item) => (
                          <tr key={`${item.productId}-${item.size}`} className="hover:bg-slate-50/70">
                            <td className="py-2 pr-3">
                              {item.urgency === 'critical' ? (
                                <span className="inline-flex rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 whitespace-nowrap">
                                  Cạn sớm
                                </span>
                              ) : item.urgency === 'soon' ? (
                                <span className="inline-flex rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 whitespace-nowrap">
                                  Cần nhập
                                </span>
                              ) : (
                                <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 whitespace-nowrap">
                                  An toàn
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              <p className="font-semibold text-slate-900">{item.productName}</p>
                              <p className="font-mono text-[10px] text-slate-500">{item.sku}</p>
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-slate-900">{item.size}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">{item.soldWindow}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                              {item.dailyVelocity}/ngày
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">{item.stock}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {item.daysLeft >= 999 ? '∞' : `${item.daysLeft} ngày`}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-[#1D4ED8] tabular-nums">
                              {item.suggestedReorderQty > 0 ? `+${item.suggestedReorderQty}` : '—'}
                            </td>
                            <td className="py-2 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  const targetProd = adminProducts.find((p) => p.id === item.productId);
                                  const matchingKeys = targetProd?.variantStock
                                    ? Object.keys(targetProd.variantStock).filter((k) =>
                                        k.endsWith(`__${item.size}`),
                                      )
                                    : [];
                                  setInvProductId(item.productId);
                                  setInvVariantKey(matchingKeys.length === 1 ? matchingKeys[0] : 'ALL');
                                  setInvType('restock');
                                  setInvQty(String(Math.max(10, item.suggestedReorderQty || 10)));
                                  setInvReason(`Gợi ý nhập lại theo dự báo 14 ngày (Size ${item.size})`);
                                  document
                                    .getElementById('quick-restock-form')
                                    ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                }}
                                className="inline-flex h-7 items-center rounded border border-[#1D4ED8] bg-[#EFF6FF] px-2.5 text-[11px] font-semibold text-[#1D4ED8] hover:bg-[#1D4ED8] hover:text-white whitespace-nowrap"
                              >
                                Nhập nhanh
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <form
                id="quick-restock-form"
                onSubmit={handleRecordInventory}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <h2 className="min-w-0 flex-1 font-display text-base font-bold text-slate-900 break-words">
                    Nhập hàng / Điều chỉnh tồn kho nhanh
                  </h2>
                  <span className="self-start text-xs text-slate-500 sm:shrink-0">
                    Với điều chỉnh thủ công, nhập số âm (VD: -2) để trừ kho.
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <select
                    value={invProductId}
                    onChange={(e) => {
                      setInvProductId(e.target.value);
                      setInvVariantKey('ALL');
                    }}
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium lg:col-span-2"
                  >
                    {adminProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} (tồn {p.stock})
                      </option>
                    ))}
                  </select>
                  <select
                    value={invType}
                    onChange={(e) => setInvType(e.target.value as 'restock' | 'adjust' | 'return')}
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
                  >
                    <option value="restock">Nhập hàng (+)</option>
                    <option value="return">Hoàn kho (+)</option>
                    <option value="adjust">Điều chỉnh (+/-)</option>
                  </select>
                  <input
                    type="number"
                    value={invQty}
                    onChange={(e) => setInvQty(e.target.value)}
                    placeholder="Số lượng"
                    className="h-10 rounded-lg border border-slate-200 px-3 font-mono text-sm"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                  >
                    Ghi nhận kho
                  </button>
                </div>
                {(() => {
                  const selProd = adminProducts.find((p) => p.id === invProductId) || adminProducts[0];
                  if (!selProd) return null;
                  const colors = selProd.colors?.length ? selProd.colors.map((c) => c.name) : ['Mặc định'];
                  const sizes = selProd.sizes?.length ? selProd.sizes : (['S', 'M', 'L', 'XL'] as SizeOption[]);
                  const [curColor, curSize] = invVariantKey !== 'ALL' && invVariantKey.includes('__')
                    ? invVariantKey.split('__')
                    : ['', ''];
                  return (
                    <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-3">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600">Màu sắc biến thể</span>
                        <select
                          aria-label="Chọn màu sắc nhập kho"
                          value={curColor || 'ALL'}
                          onChange={(e) => {
                            const nextColor = e.target.value;
                            if (nextColor === 'ALL') {
                              setInvVariantKey('ALL');
                            } else {
                              setInvVariantKey(variantStockKey(nextColor, curSize || sizes[0]));
                            }
                          }}
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
                        >
                          <option value="ALL">Tất cả màu (chia đều)</option>
                          {colors.map((cName) => (
                            <option key={cName} value={cName}>{cName}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-semibold text-slate-600">Size cụ thể</span>
                        <select
                          aria-label="Chọn size nhập kho"
                          value={curSize || 'ALL'}
                          onChange={(e) => {
                            const nextSize = e.target.value;
                            if (nextSize === 'ALL') {
                              setInvVariantKey('ALL');
                            } else {
                              setInvVariantKey(variantStockKey(curColor || colors[0], nextSize));
                            }
                          }}
                          className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium"
                        >
                          <option value="ALL">Tất cả size (chia đều)</option>
                          {sizes.map((sz) => {
                            const cRef = curColor || colors[0];
                            const qty = selProd.variantStock?.[variantStockKey(cRef, sz)];
                            return (
                              <option key={sz} value={sz}>
                                Size {sz}{typeof qty === 'number' ? ` (còn ${qty})` : ''}
                              </option>
                            );
                          })}
                        </select>
                      </label>
                      <div className="flex items-end">
                        <p className="text-[11px] text-slate-500">
                          {invVariantKey === 'ALL'
                            ? 'Cộng vào tổng kho & chia đều các size hết hàng.'
                            : `Cập nhật riêng: ${invVariantKey.replace('__', ' · Size ')} (hiện còn ${selProd.variantStock?.[invVariantKey] ?? 0})`}
                        </p>
                      </div>
                    </div>
                  );
                })()}
                <input
                  value={invReason}
                  onChange={(e) => setInvReason(e.target.value)}
                  placeholder="Lý do / ghi chú lô hàng (VD: Nhập lô xưởng Q12 đợt 3)..."
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs"
                />
              </form>

              {lastRestockTagPrompt && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <QrCode className="h-4 w-4 shrink-0 text-indigo-700" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-indigo-950">
                        Vừa nhập +{lastRestockTagPrompt.quantity} áo · {lastRestockTagPrompt.product.name}
                        {lastRestockTagPrompt.size ? ` (Size ${lastRestockTagPrompt.size})` : ''}
                      </p>
                      <p className="text-[11px] text-indigo-700">
                        In ngay tem tag / QR kép (SKU quét POS + QR hướng dẫn giặt / đổi size) để dán túi zip cho lô hàng mới.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTagPrintTarget(lastRestockTagPrompt)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-indigo-700 px-3 text-xs font-semibold text-white hover:bg-indigo-800"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      In tem tag / QR ({lastRestockTagPrompt.quantity} tem)
                    </button>
                    <button
                      type="button"
                      onClick={() => setLastRestockTagPrompt(null)}
                      aria-label="Đóng gợi ý in tem"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <InventoryVelocityPanel
                products={adminProducts}
                orders={adminOrders}
                onSelectProductForRestock={(productId) => {
                  setInvProductId(productId);
                  setInvVariantKey('ALL');
                  notify('Đã chọn mẫu áo vào biểu mẫu điều chỉnh kho.', 'info');
                }}
              />

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3">Loại</th>
                      <th className="px-4 py-3 text-right">Biến động</th>
                      <th className="px-4 py-3 text-right">Tồn mới</th>
                      <th className="px-4 py-3">Lý do</th>
                      <th className="px-4 py-3">Người thực hiện</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {inventoryLogs.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                          Chưa có lịch sử biến động kho.
                        </td>
                      </tr>
                    ) : (
                      inventoryLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">{log.sku}</td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-900">{log.productName}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">{INVENTORY_TYPE_LABELS[log.type] || log.type}</td>
                          <td
                            className={`px-4 py-3 text-right font-mono text-xs font-bold tabular-nums ${
                              log.delta >= 0 ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            {log.delta >= 0 ? `+${log.delta}` : log.delta}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {log.newStock}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">{log.reason}</td>
                          <td className="px-4 py-3 text-xs text-slate-500">{log.actorName}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. Live Support Chat Inbox & Quick Replies (consolidated) */}
          {section === 'support' && (
            <div className="space-y-5">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSupportSubTab('chat')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    supportSubTab === 'chat'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                  Hội thoại ({mergedChatThreads.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSupportSubTab('quick_replies')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    supportSubTab === 'quick_replies'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                  Tin nhắn nhanh ({quickReplies.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSupportSubTab('automation')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    supportSubTab === 'automation'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Soạn CSKH Zalo/Email
                </button>
              </div>
              {supportSubTab === 'chat' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <section
                className={`rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 lg:block ${
                  selectedRoomId ? 'hidden' : 'block'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-100 pb-3">
                  <h2 className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
                    Cuộc trò chuyện ({mergedChatThreads.length})
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`whitespace-nowrap text-[11px] font-semibold ${wsConnected ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {wsConnected ? 'Trực tuyến' : 'Mất kết nối'}
                    </span>
                    {!wsConnected && (
                      <button
                        type="button"
                        onClick={() => {
                          window.dispatchEvent(new CustomEvent('soi:ws-reconnect'));
                          notify('Đang thử kết nối lại máy chủ hội thoại...', 'info');
                        }}
                        className="inline-flex min-h-[28px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                        Thử kết nối lại
                      </button>
                    )}
                  </div>
                </div>
                {mergedChatThreads.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">
                    Chưa có khách hàng nhắn tin.
                  </p>
                ) : (
                  <div className="mt-2 space-y-1.5 max-h-[430px] overflow-y-auto">
                    {mergedChatThreads.map((t) => {
                      const active = selectedRoomId === t.roomId;
                      return (
                        <button
                          key={t.roomId}
                          type="button"
                          onClick={() => setSelectedRoomId(t.roomId)}
                          className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[#1D4ED8] bg-[#1D4ED8]/5'
                              : 'border-slate-100 hover:bg-slate-50'
                          }`}
                        >
                          <p className="truncate text-xs font-semibold text-slate-900">{t.customerName}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">{t.lastMessage}</p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section
                className={`h-[calc(100dvh-165px)] min-h-[420px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-8 lg:flex lg:h-[520px] ${
                  selectedRoomId ? 'flex' : 'hidden'
                }`}
              >
                {!selectedRoomId ? (
                  <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-500">
                    Chọn một cuộc trò chuyện bên trái để bắt đầu tư vấn trực tiếp cho khách hàng.
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 sm:px-4 sm:py-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedRoomId('')}
                          aria-label="Quay lại danh sách trò chuyện"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 lg:hidden"
                        >
                          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {mergedChatThreads.find((t) => t.roomId === selectedRoomId)?.customerName || selectedRoomId}
                          </p>
                          <p className="truncate font-mono text-[11px] text-slate-500">{selectedRoomId}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSupportSubTab('quick_replies')}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                      >
                        <Zap className="h-3 w-3 text-[#1D4ED8]" aria-hidden="true" />
                        <span className="hidden sm:inline">
                          {isBootstrapAdmin || adminRoleTitle !== 'staff' ? 'Cài đặt tin nhắn nhanh' : 'Xem tin nhắn nhanh'}
                        </span>
                        <span className="sm:hidden">Mẫu nhanh</span>
                      </button>
                    </div>
                    <div className="flex-1 space-y-2.5 overflow-y-auto bg-slate-50 p-4 text-xs">
                      {chatMessages
                        .filter((m) => m.roomId === selectedRoomId)
                        .map((m) => {
                          const mine = m.senderRole === 'admin';
                          return (
                            <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                              <span className="mb-0.5 text-[10px] text-slate-500">{m.senderName}</span>
                              <div
                                className={`max-w-[80%] rounded-2xl px-3.5 py-2 leading-relaxed ${
                                  mine ? 'bg-[#1D4ED8] text-white' : 'border border-slate-200 bg-white text-slate-900'
                                }`}
                              >
                                {m.text}
                              </div>
                            </div>
                          );
                        })}
                      <div ref={chatEndRef} />
                    </div>
                    <div className="relative border-t border-slate-100 bg-slate-50/70">
                      {slashMatches.length > 0 && (
                        <div className="absolute right-3 bottom-full left-3 z-20 mb-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                          <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Chọn nhanh bằng lệnh (nhấn Enter hoặc bấm chọn)
                          </p>
                          {slashMatches.map((qr) => {
                            const resolved = resolveQuickReplyText(qr, shopInfo);
                            return (
                              <button
                                key={qr.id}
                                type="button"
                                onClick={() => {
                                  if (autoSendQuickReply) {
                                    sendChatMessage(selectedRoomId, resolved, 'admin', user.displayName || `CSKH ${shopInfo.brandName}`);
                                    setChatReply('');
                                  } else {
                                    setChatReply(resolved);
                                  }
                                }}
                                className="flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-slate-50"
                              >
                                <div className="min-w-0 flex-1">
                                  <span className="text-xs font-bold text-slate-900">{qr.label}</span>
                                  <p className="truncate text-[11px] text-slate-500">{resolved}</p>
                                </div>
                                {qr.shortcut && (
                                  <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                    {qr.shortcut}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 px-3 pt-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          Tin nhắn nhanh (hoặc gõ /lệnh)
                        </span>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                          <input
                            type="checkbox"
                            checked={autoSendQuickReply}
                            onChange={(e) => setAutoSendQuickReply(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#1D4ED8]"
                          />
                          Tự gửi ngay khi bấm
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-1.5 px-3 py-2">
                        {quickReplies.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => setSupportSubTab('quick_replies')}
                            className="text-[11px] font-medium text-[#1D4ED8] hover:underline"
                          >
                            + Tạo mẫu tin nhắn nhanh đầu tiên
                          </button>
                        ) : (
                          quickReplies.map((qr) => {
                            const resolved = resolveQuickReplyText(qr, shopInfo);
                            return (
                              <button
                                key={qr.id}
                                type="button"
                                title={resolved}
                                onClick={() => {
                                  if (autoSendQuickReply) {
                                    sendChatMessage(selectedRoomId, resolved, 'admin', user.displayName || `CSKH ${shopInfo.brandName}`);
                                    setChatReply('');
                                  } else {
                                    setChatReply(resolved);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                              >
                                {qr.shortcut && (
                                  <span className="font-mono text-[10px] font-bold text-[#1D4ED8]">{qr.shortcut}</span>
                                )}
                                <span>{qr.label}</span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = chatReply.trim();
                        if (!trimmed) return;
                        if (trimmed.startsWith('/')) {
                          const exact = quickReplies.find((qr) => qr.shortcut.toLowerCase() === trimmed.toLowerCase());
                          if (exact) {
                            const resolved = resolveQuickReplyText(exact, shopInfo);
                            if (autoSendQuickReply) {
                              sendChatMessage(selectedRoomId, resolved, 'admin', user.displayName || `CSKH ${shopInfo.brandName}`);
                              setChatReply('');
                            } else {
                              setChatReply(resolved);
                            }
                            return;
                          }
                        }
                        sendChatMessage(selectedRoomId, trimmed, 'admin', user.displayName || `CSKH ${shopInfo.brandName}`);
                        setChatReply('');
                      }}
                      className="flex items-center gap-2 border-t border-slate-100 p-3"
                    >
                      <input
                        value={chatReply}
                        onChange={(e) => setChatReply(e.target.value)}
                        placeholder="Nhập câu trả lời hoặc gõ / để chọn tin nhắn nhanh..."
                        maxLength={600}
                        className="h-10 flex-1 rounded-lg border border-slate-200 px-3 text-xs focus:border-[#1D4ED8] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!chatReply.trim()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-40"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        Gửi
                      </button>
                    </form>
                  </>
                )}
              </section>
            </div>
              )}
              {supportSubTab === 'quick_replies' && <AdminQuickRepliesTab />}
              {supportSubTab === 'automation' && (
                <CustomerAutomationComposer
                  brandName={shopInfo.brandName}
                  orders={adminOrders}
                  notify={notify}
                />
              )}
            </div>
          )}

          {/* Admin Audit Logs */}
          {section === 'audit' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'audit', adminAllowedSections) && (() => {
            const formatAuditTime = (ts: unknown): string => {
              if (!ts) return '—';
              let d: Date | null = null;
              if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
                d = (ts as { toDate: () => Date }).toDate();
              } else if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
                d = new Date((ts as { seconds: number }).seconds * 1000);
              } else if (typeof ts === 'string' || typeof ts === 'number') {
                d = new Date(ts);
              }
              if (!d || Number.isNaN(d.getTime())) return '—';
              return d.toLocaleString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });
            };
            const actorOptions = Array.from(new Set(auditLogs.map((l) => l.actorEmail).filter(Boolean)));
            const moduleOptions = Array.from(new Set(auditLogs.map((l) => l.targetType).filter(Boolean)));
            const qAction = auditActionFilter.trim().toLowerCase();
            const filteredAuditLogs = auditLogs.filter((l) => {
              if (auditActorFilter !== 'all' && l.actorEmail !== auditActorFilter) return false;
              if (auditModuleFilter !== 'all' && l.targetType !== auditModuleFilter) return false;
              if (qAction && !`${l.action} ${l.summary}`.toLowerCase().includes(qAction)) return false;
              return true;
            });
            const handleExportAuditCsv = () => {
              const esc = (v: string) => `"${String(v || '').replace(/"/g, '""')}"`;
              const rows = [
                ['Thoi gian', 'Nhan su', 'Email', 'Phan he', 'Hanh dong', 'Chi tiet'].map(esc).join(','),
                ...filteredAuditLogs.map((l) =>
                  [formatAuditTime(l.createdAt), l.actorName, l.actorEmail, l.targetType, l.action, l.summary]
                    .map(esc)
                    .join(','),
                ),
              ];
              const blob = new Blob(['\uFEFF' + rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `nhat-ky-quan-tri-${new Date().toISOString().slice(0, 10)}.csv`;
              a.click();
              URL.revokeObjectURL(url);
              notify('Đã xuất Nhật ký quản trị (.csv).', 'success');
            };
            return (
              <div className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="w-full min-w-0 flex-1">
                    <h2 className="font-display text-lg font-bold text-slate-900 break-words">
                      Nhật ký hoạt động quản trị ({filteredAuditLogs.length}/{auditLogs.length})
                    </h2>
                    <p className="text-xs text-slate-500 break-words">
                      Tự động lưu thời gian và chi tiết thao tác thêm/sửa sản phẩm, kho, đơn hàng, voucher và phân quyền.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportAuditCsv}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Xuất CSV
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-3">
                  <select
                    aria-label="Lọc theo nhân sự"
                    value={auditActorFilter}
                    onChange={(e) => setAuditActorFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="all">Tất cả nhân sự</option>
                    {actorOptions.map((email) => (
                      <option key={email} value={email}>{email}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Lọc theo phân hệ"
                    value={auditModuleFilter}
                    onChange={(e) => setAuditModuleFilter(e.target.value)}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  >
                    <option value="all">Tất cả phân hệ</option>
                    {moduleOptions.map((mod) => (
                      <option key={mod} value={mod}>{mod}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={auditActionFilter}
                    onChange={(e) => setAuditActionFilter(e.target.value)}
                    placeholder="Lọc theo hành động hoặc từ khóa..."
                    className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs"
                  />
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[780px] text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Thời gian</th>
                        <th className="px-4 py-3">Nhân sự</th>
                        <th className="px-4 py-3">Phân hệ</th>
                        <th className="px-4 py-3">Hành động</th>
                        <th className="px-4 py-3">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAuditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                            Không tìm thấy nhật ký hoạt động phù hợp.
                          </td>
                        </tr>
                      ) : (
                        filteredAuditLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap tabular-nums">
                              {formatAuditTime(log.createdAt)}
                            </td>
                            <td className="px-4 py-3">
                              <p className="text-xs font-semibold text-slate-900">{log.actorName}</p>
                              <p className="text-[11px] text-slate-500">{log.actorEmail}</p>
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-600">{log.targetType}</td>
                            <td className="px-4 py-3 font-mono text-xs text-[#1D4ED8]">{log.action}</td>
                            <td className="px-4 py-3 text-xs text-slate-700">{log.summary}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {/* Unified Telegram 1-Tap Approval Center */}
          {section === 'approvals' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'approvals', adminAllowedSections) && (
            <AdminApprovalCenterTab onPendingCountChange={setApprovalsBadgeCount} />
          )}

          {/* POS, KOL, Content & Extensions Tabs */}
          {section === 'pos' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'pos', adminAllowedSections) && (
            <AdminPosTab
              products={adminProducts}
              shopInfo={shopInfo}
              adminName={user.displayName || user.email || 'Thu ngân'}
              notify={notify}
            />
          )}
          {section === 'kol' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'kol', adminAllowedSections) && (
            <AdminKolManagementTab
              orders={adminOrders}
              notify={notify}
              adminRoleTitle={adminRoleTitle}
              isBootstrapAdmin={isBootstrapAdmin}
            />
          )}
          {section === 'homepage' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'homepage', adminAllowedSections) && (
            <AdminHomepageCmsTab
              products={adminProducts}
              getAuthHeaders={getAdminAuthHeaders}
              onOpenVouchers={() => setSection('vouchers')}
              notify={notify}
            />
          )}
          {section === 'articles' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'articles', adminAllowedSections) && (
            <AdminArticlesTab notify={notify} />
          )}
          {section === 'gift_cards' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'gift_cards', adminAllowedSections) && (
            <AdminGiftCardsTab notify={notify} />
          )}
          {section === 'hr' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'hr', adminAllowedSections) && (
            <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Đang tải phân hệ Nhân sự & Phân quyền...</div>}>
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
                gateSource={gateSource}
                newPasscode={newPasscode}
                confirmPasscode={confirmPasscode}
                passcodeSaving={passcodeSaving}
                passcodeError={passcodeError}
                onNewPasscodeChange={setNewPasscode}
                onConfirmPasscodeChange={setConfirmPasscode}
                onSavePasscode={handleSetPasscode}
              />
            </Suspense>
          )}
          {section === 'checklist' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'checklist', adminAllowedSections) && (
            <AdminChecklistTab />
          )}
          {section === 'extensions' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'extensions', adminAllowedSections) && (
            <div className="space-y-5">
              <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setExtSubTab('extensions')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    extSubTab === 'extensions'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Tính năng mở rộng
                </button>
                <button
                  type="button"
                  onClick={() => setExtSubTab('suite100')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    extSubTab === 'suite100'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  100 tính năng vận hành
                </button>
                <button
                  type="button"
                  onClick={() => setExtSubTab('workspace')}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 font-semibold transition-colors whitespace-nowrap ${
                    extSubTab === 'workspace'
                      ? 'bg-[#141413] text-[#D9FF00]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                  Google Workspace
                </button>
              </div>
              {extSubTab === 'extensions' && (
                <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Đang tải Tiện ích mở rộng...</div>}>
                  <AdminExtensionsPanel />
                </Suspense>
              )}
              {extSubTab === 'suite100' && <AdminSuite100Panel />}
              {extSubTab === 'workspace' && <AdminWorkspacePanel />}
            </div>
          )}

          {section === 'shop' && canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, 'shop', adminAllowedSections) && <AdminShopInfoTab />}
        </main>

        {/* Tier 3: Native App Shell 5-Tab Bottom Navigation Bar (< lg) */}
        <nav
          aria-label="Điều hướng nhanh quản trị"
          className="z-30 shrink-0 border-t border-slate-200 bg-white pt-2 pb-[max(env(safe-area-inset-bottom,0px),14px)] print:hidden lg:hidden"
        >
          <div
            className={`grid items-stretch ${
              mobileMoreTabs.length > 0 && mobilePrimaryTabs.length === 4
                ? 'grid-cols-5'
                : mobilePrimaryTabs.length + (mobileMoreTabs.length > 0 ? 1 : 0) === 4
                  ? 'grid-cols-4'
                  : mobilePrimaryTabs.length + (mobileMoreTabs.length > 0 ? 1 : 0) === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-5'
            }`}
          >
            {mobilePrimaryTabs.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              const shortLabel = getAdminBottomTabShortLabel(item.id, item.label);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    setSection(item.id);
                    setMobileMoreOpen(false);
                    if (item.id === 'orders') clearUnreadOrders();
                    scrollContentToTop();
                  }}
                  className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-[1.3] transition-colors ${
                    active
                      ? 'font-bold text-[#0f172a]'
                      : 'font-medium text-slate-500 active:text-slate-800'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 -top-2 h-[2.5px] rounded-b-full bg-[#0f172a]"
                    />
                  )}
                  <span
                    className={`relative inline-flex h-7 w-10 items-center justify-center rounded-xl transition-colors ${
                      active ? 'bg-[#0f172a] text-[#D9FF00]' : 'text-slate-500'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white ring-1 ring-white tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </span>
                  <span className="block max-w-full truncate px-0.5 text-center leading-[1.35] whitespace-nowrap">
                    {shortLabel}
                  </span>
                </button>
              );
            })}

            {mobileMoreTabs.length > 0 && (
              <button
                type="button"
                onClick={() => setMobileMoreOpen(true)}
                aria-expanded={mobileMoreOpen}
                aria-haspopup="dialog"
                aria-label="Mở thêm mục quản trị"
                className={`relative flex min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 px-1 text-[11px] leading-[1.3] transition-colors ${
                  isMoreTabActive || mobileMoreOpen
                    ? 'font-bold text-[#0f172a]'
                    : 'font-medium text-slate-500 active:text-slate-800'
                }`}
              >
                {(isMoreTabActive || mobileMoreOpen) && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 -top-2 h-[2.5px] rounded-b-full bg-[#0f172a]"
                  />
                )}
                <span
                  className={`relative inline-flex h-7 w-10 items-center justify-center rounded-xl transition-colors ${
                    isMoreTabActive || mobileMoreOpen ? 'bg-[#0f172a] text-[#D9FF00]' : 'text-slate-500'
                  }`}
                >
                  <LayoutGrid className="h-[18px] w-[18px] shrink-0" strokeWidth={isMoreTabActive || mobileMoreOpen ? 2.2 : 1.8} aria-hidden="true" />
                  {moreUnreadTotal > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white ring-1 ring-white tabular-nums">
                      {moreUnreadTotal > 99 ? '99+' : moreUnreadTotal}
                    </span>
                  )}
                </span>
                <span className="block max-w-full truncate px-0.5 text-center leading-[1.35] whitespace-nowrap">
                  Thêm
                </span>
              </button>
            )}
          </div>
        </nav>
      </div>

      {/* Mobile "Thêm" 3-Column Bottom Sheet (< lg) */}
      <MobileSheet
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title="Mục quản trị khác"
        subtitle="Chạm để chuyển nhanh phân hệ"
      >
        <div className="grid grid-cols-3 gap-2.5">
          {mobileMoreTabs.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const shortLabel = getAdminBottomTabShortLabel(item.id, item.label);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setSection(item.id);
                  setMobileMoreOpen(false);
                  scrollContentToTop();
                }}
                className={`relative flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2.5 text-center transition-colors ${
                  active
                    ? 'border-[#0f172a] bg-[#0f172a] text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-300 hover:bg-white'
                }`}
              >
                <span
                  className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl ${
                    active ? 'bg-[#D9FF00] text-[#0f172a]' : 'bg-white text-slate-700 shadow-2xs ring-1 ring-slate-200/80'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2} aria-hidden="true" />
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold text-white ring-2 ring-white tabular-nums">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span className={`text-[11px] leading-tight whitespace-nowrap ${active ? 'font-bold text-white' : 'font-semibold text-slate-800'}`}>
                  {shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </MobileSheet>

      {/* Inline Printable QR Packing Slip & Shipping Label Modal (A5 / A6) */}
      {invoiceOrder && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/55 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] print:static print:bg-white print:p-0"
          role="dialog"
          aria-modal="true"
          aria-label="Phiếu gói hàng & Tem vận đơn QR"
          onClick={() => setInvoiceOrder(null)}
        >
          <div
            className={`my-auto max-h-[94vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl print:max-h-none print:max-w-none print:rounded-none print:border-0 print:p-2 print:shadow-none ${
              invoiceLayout === 'a6' ? 'w-full max-w-[390px]' : 'w-full max-w-2xl'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Screen-only toolbar: A5 vs A6 toggle & picking count */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 print:hidden">
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setInvoiceLayout('a5')}
                  className={`rounded-md px-3 py-1.5 font-semibold ${
                    invoiceLayout === 'a5' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Phiếu giao A5
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceLayout('a6')}
                  className={`rounded-md px-3 py-1.5 font-semibold ${
                    invoiceLayout === 'a6' ? 'bg-slate-900 text-white' : 'text-slate-600'
                  }`}
                >
                  Tem gói hàng A6
                </button>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-600">
                Đã soạn:{' '}
                <strong className="text-[#1D4ED8]">
                  {invoiceOrder.items.filter((_, idx) => checkedPickItems[idx]).length}/{invoiceOrder.items.length}
                </strong>{' '}
                dòng
              </span>
            </div>

            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="min-w-0 flex-1">
                <p className="font-display text-xl font-bold text-slate-900">{shopInfo.brandName}</p>
                <p className="text-xs text-slate-500">
                  {invoiceLayout === 'a6' ? 'Tem gói hàng QR · Kiện chuẩn' : 'Phiếu soạn hàng (Picking Slip) & Hóa đơn QR'}
                </p>
                {(shopInfo.address || shopInfo.hotline) && (
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {[shopInfo.address, shopInfo.hotline ? `ĐT: ${shopInfo.hotline}` : '', shopInfo.email].filter(Boolean).join(' · ')}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#1D4ED8]">{invoiceOrder.orderCode}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {ORDER_STATUS_LABELS[invoiceOrder.status]}
                  </span>
                </div>
              </div>
              {invoiceQrDataUrl && (
                <div className="shrink-0 rounded-lg border border-slate-200 bg-white p-1 text-center">
                  <img
                    src={invoiceQrDataUrl}
                    alt={`Mã QR đơn ${invoiceOrder.orderCode}`}
                    className={invoiceLayout === 'a6' ? 'h-20 w-20' : 'h-24 w-24'}
                  />
                  <p className="mt-0.5 font-mono text-[9px] font-semibold text-slate-500">QUÉT ĐỐI SOÁT</p>
                </div>
              )}
            </div>

            {(invoiceOrder.shippingCarrier || invoiceOrder.waybillCode) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs">
                <div>
                  <span className="text-slate-500">ĐVVC: </span>
                  <strong className="text-slate-900">
                    {formatCarrierLabel(invoiceOrder.shippingCarrier || 'standard')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Vận đơn: </span>
                  <strong className="font-mono text-sm tracking-wide text-[#1D4ED8]">
                    {invoiceOrder.waybillCode || 'Chưa cấp mã'}
                  </strong>
                </div>
              </div>
            )}

            <div className={`mt-4 grid gap-3 text-xs ${invoiceLayout === 'a6' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="font-semibold text-slate-500">Người nhận</p>
                <p className="mt-0.5 text-sm font-bold text-slate-900">{invoiceOrder.customerName}</p>
                <p className="font-mono text-slate-700">{invoiceOrder.customerPhone}</p>
              </div>
              <div className="rounded-lg border border-slate-200 p-2.5">
                <p className="font-semibold text-slate-500">Địa chỉ giao hàng</p>
                <p className="mt-0.5 text-slate-900">{invoiceOrder.shippingAddress}</p>
              </div>
            </div>

            {invoiceOrder.giftWrap && (
              <div className="mt-3 rounded-lg border border-[#1D4ED8]/35 bg-[#EFF6FF] p-3 text-xs">
                <p className="font-bold text-[#1D4ED8]">
                  YÊU CẦU GÓI HỘP QUÀ + THIỆP VIẾT TAY
                </p>
                {invoiceOrder.giftMessage ? (
                  <p className="mt-1 italic text-slate-900">Lời nhắn thiệp: "{invoiceOrder.giftMessage}"</p>
                ) : (
                  <p className="mt-1 text-slate-600">Đính kèm thiệp {shopInfo.brandName || 'SỢI STORE'} tiêu chuẩn (không có lời nhắn riêng).</p>
                )}
              </div>
            )}

            <table className="mt-4 w-full border-y border-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="w-8 py-2 pl-2 print:w-6">Soạn</th>
                  <th className="py-2 pr-2">Sản phẩm</th>
                  <th className="py-2 px-2">Màu / Size</th>
                  <th className="py-2 px-2 text-center">SL</th>
                  {invoiceLayout === 'a5' && (
                    <th className="py-2 pl-2 text-right">Thành tiền</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoiceOrder.items.map((item, idx) => {
                  const checked = Boolean(checkedPickItems[idx]);
                  return (
                    <tr key={idx} className={checked ? 'bg-emerald-50/50' : ''}>
                      <td className="py-2 pl-2 align-middle">
                        <button
                          type="button"
                          onClick={() =>
                            setCheckedPickItems((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          aria-label={`Đánh dấu đã soạn ${item.name}`}
                          className={`inline-flex h-5 w-5 items-center justify-center rounded border ${
                            checked
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white text-transparent'
                          }`}
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      </td>
                      <td className="py-2 pr-2 font-medium text-slate-900">{item.name}</td>
                      <td className="py-2 px-2 text-slate-600">{item.color} / {item.size}</td>
                      <td className="py-2 px-2 text-center font-mono font-bold">{item.quantity}</td>
                      {invoiceLayout === 'a5' && (
                        <td className="py-2 pl-2 text-right font-mono tabular-nums">
                          {formatVND(item.price * item.quantity)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className={`mt-4 flex flex-col justify-between gap-3 ${invoiceLayout === 'a6' ? '' : 'sm:flex-row sm:items-end'}`}>
              <div className="rounded-lg border-2 border-dashed border-slate-400 bg-slate-50 px-3.5 py-2.5 text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">Tiền thu hộ (COD)</p>
                <p className="mt-0.5 font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                  {invoiceOrder.paymentStatus === 'paid'
                    ? '0₫ (ĐÃ THANH TOÁN)'
                    : formatVND(invoiceOrder.total)}
                </p>
              </div>
              {invoiceLayout === 'a5' && (
                <div className="space-y-1 text-right text-xs tabular-nums">
                  <p className="text-slate-600">Tạm tính: <span className="font-mono">{formatVND(invoiceOrder.subtotal)}</span></p>
                  {(invoiceOrder.comboDiscount ?? 0) > 0 && (
                    <p className="text-emerald-700">Giảm giá Combo: <span className="font-mono">-{formatVND(invoiceOrder.comboDiscount || 0)}</span></p>
                  )}
                  {(invoiceOrder.wholesaleDiscount ?? 0) > 0 && (
                    <p className="text-emerald-700">Chiết khấu giá sỉ: <span className="font-mono">-{formatVND(invoiceOrder.wholesaleDiscount || 0)}</span></p>
                  )}
                  {invoiceOrder.discount > 0 && (
                    <p className="text-emerald-700">Giảm giá ({invoiceOrder.voucherCode}): <span className="font-mono">-{formatVND(invoiceOrder.discount)}</span></p>
                  )}
                  {(invoiceOrder.giftFee ?? 0) > 0 && (
                    <p className="text-slate-600">Gói hộp quà &amp; thiệp: <span className="font-mono">{formatVND(invoiceOrder.giftFee || 0)}</span></p>
                  )}
                  <p className="text-slate-600">Phí vận chuyển: <span className="font-mono">{formatVND(invoiceOrder.shippingFee)}</span></p>
                  <p className="pt-1 font-mono text-base font-bold text-slate-900">
                    Tổng giá trị đơn: {formatVND(invoiceOrder.total)}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Phương thức: {formatPaymentMethodLabel(invoiceOrder.paymentMethod)} ({invoiceOrder.paymentStatus})
                  </p>
                </div>
              )}
            </div>

            {invoiceOrder.note && (
              <p className="mt-4 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                Ghi chú khách: {invoiceOrder.note}
              </p>
            )}

            {shopInfo.invoiceFooter && (
              <p className="mt-4 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-500">
                {shopInfo.invoiceFooter}
              </p>
            )}

            <div className="mt-5 print:hidden">
              <OrderEmailPanel
                order={invoiceOrder}
                getAuthHeaders={getAdminAuthHeaders}
                onLogsUpdated={(orderId, nextLogs) => {
                  setInvoiceOrder((prev) => (prev && prev.id === orderId ? { ...prev, emailLogs: nextLogs } : prev));
                  if (!orderId.startsWith('guest-')) {
                    updateDoc(doc(db, 'orders', orderId), {
                      emailLogs: nextLogs.slice(0, 30),
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                  }
                }}
                onNotify={notify}
              />
            </div>

            <div className="mt-6 flex flex-wrap justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setInvoiceOrder(null)}
                className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = invoiceOrder;
                  setInvoiceOrder(null);
                  setA6PrintOrders([target]);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-900 bg-white px-4 text-xs font-bold text-slate-900 hover:bg-slate-100"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                In phiếu A6 chuẩn (100×150mm)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                In phiếu {invoiceLayout.toUpperCase()} / Lưu PDF
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      <QrOrderScannerModal
        open={qrScannerOpen}
        onClose={() => setQrScannerOpen(false)}
        orders={adminOrders}
        onUpdateStatus={updateOrderStatus}
        onOpenInvoice={(ord) => {
          setQrScannerOpen(false);
          setInvoiceOrder(ord);
        }}
        onOpenPackingProof={(ord) => {
          setQrScannerOpen(false);
          setPackingOrder(ord);
        }}
      />

      <PackingProofModal
        order={packingOrder}
        open={Boolean(packingOrder)}
        onClose={() => setPackingOrder(null)}
      />

      <BatchPrintModal
        open={batchPrintOpen}
        onClose={() => setBatchPrintOpen(false)}
        orders={selectedOrders}
        shopInfo={shopInfo}
      />

      <A6PackingSlipModal
        orders={a6PrintOrders}
        shopInfo={shopInfo}
        onClose={() => setA6PrintOrders([])}
      />

      <ProductTagPrintModal
        open={Boolean(tagPrintTarget)}
        product={tagPrintTarget?.product || null}
        shopInfo={shopInfo}
        initialColor={tagPrintTarget?.color}
        initialSize={tagPrintTarget?.size}
        initialQuantity={tagPrintTarget?.quantity}
        onClose={() => setTagPrintTarget(null)}
        notify={notify}
      />

      <OrderNoteModal
        order={noteTargetOrder}
        meta={noteTargetOrder ? orderInternalMetaMap[noteTargetOrder.id] : undefined}
        onClose={() => setNoteTargetOrder(null)}
        onSave={saveOrderInternalMeta}
      />

      <CustomerNoteModal
        customer={noteTargetCustomer}
        noteData={noteTargetCustomer ? customerInternalNotesMap[noteTargetCustomer.phoneKey] : undefined}
        onClose={() => setNoteTargetCustomer(null)}
        onSave={saveCustomerInternalNote}
      />

      <ImageCropperModal
        open={cropState.open}
        dataUrl={cropState.dataUrl}
        driveConnected={driveConnected}
        driveAutoUpload={drivePrefs.autoUpload}
        driveConnecting={driveConnecting}
        onConnectDriveAndConfirm={(croppedDataUrl) => {
          const slot = cropState.slot;
          setCropState((p) => ({ ...p, open: false, dataUrl: '' }));
          void handleConnectDriveAndUpload(croppedDataUrl, slot);
        }}
        onClose={() => setCropState((p) => ({ ...p, open: false, dataUrl: '' }))}
        onConfirm={(croppedDataUrl) => {
          const slot = cropState.slot;
          setCropState((p) => ({ ...p, open: false, dataUrl: '' }));
          void uploadPreparedDataUrl(croppedDataUrl, slot);
        }}
      />

      <AdminCommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        sections={navItems.map((item) => ({
          id: item.id,
          label: item.label,
          groupLabel: ADMIN_NAV_GROUPS.find((g) => g.sectionIds.includes(item.id))?.label,
        }))}
        orders={adminOrders}
        products={adminProducts}
        employees={opsSummary.employees}
        affiliates={opsSummary.affiliates}
        onSelectCommand={handleSelectCommandItem}
      />

      {quickTestMailOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[60] box-border flex max-w-[100vw] items-center justify-center overflow-x-hidden bg-black/50 px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] pt-[calc(1rem+env(safe-area-inset-top,0px))] backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-test-mail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQuickTestMailOpen(false);
          }}
        >
          <div className="box-border w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 id="quick-test-mail-title" className="break-words font-display text-base font-extrabold text-slate-900">
                  Trạng thái Hệ thống &amp; Test Email
                </h3>
                <p className="mt-1 break-words text-xs text-slate-500">
                  Người gửi đang chọn:{' '}
                  <strong className="font-mono text-slate-800">
                    {quickTestMailSender === 'hr@soistore.id.vn'
                      ? storageHealth?.emailDepartments?.hr?.fromHeader || 'SỢI STORE — Nhân sự <hr@soistore.id.vn>'
                      : quickTestMailSender === 'kol@soistore.id.vn'
                        ? storageHealth?.emailDepartments?.kol?.fromHeader || 'SỢI STORE — Đối tác <kol@soistore.id.vn>'
                        : storageHealth?.emailDepartments?.orders?.fromHeader || storageHealth?.resendFrom || 'SỢI STORE <donhang@soistore.id.vn>'}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuickTestMailOpen(false)}
                aria-label="Đóng hộp thoại gửi mail test"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {storageHealth && (
              <div className="mt-3 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Cloud Firestore</span>
                  <span className={`font-semibold ${storageHealth.firestoreConnected ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {storageHealth.firestoreConnected ? 'Đã kết nối Live' : 'Fallback cục bộ'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">Resend Email</span>
                  <span className={`font-semibold ${storageHealth.resendConfigured ? 'text-sky-700' : 'text-amber-700'}`}>
                    {storageHealth.resendConfigured ? 'Sẵn sàng gửi' : 'Chưa cấu hình API Key'}
                  </span>
                </div>
                {!storageHealth.firestoreConnected && storageHealth.lastError && (
                  <p className="break-all font-mono text-[10px] text-rose-600">{storageHealth.lastError}</p>
                )}
              </div>
            )}
            <form onSubmit={(e) => void handleQuickAdminTestEmail(e)} className="mt-4 space-y-3">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Địa chỉ gửi thử (theo bộ phận)
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {(
                    [
                      { value: 'donhang@soistore.id.vn', label: 'Đơn hàng, Đổi trả & CSKH' },
                      { value: 'hr@soistore.id.vn', label: 'Nhân sự & Phiếu lương' },
                      { value: 'kol@soistore.id.vn', label: 'Đối tác KOL / Affiliate' },
                    ] as const
                  ).map((opt) => {
                    const active = quickTestMailSender === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setQuickTestMailSender(opt.value)}
                        className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                          active
                            ? 'border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
                        }`}
                      >
                        <span className="font-semibold">{opt.label}</span>
                        <span className="truncate font-mono text-[10px] opacity-85">{opt.value}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label htmlFor="quick-test-mail-input" className="mb-1 block text-xs font-semibold text-slate-700">
                  Email người nhận thử
                </label>
                <input
                  id="quick-test-mail-input"
                  type="email"
                  required
                  value={quickTestMailTo}
                  onChange={(e) => setQuickTestMailTo(e.target.value)}
                  placeholder="nhap-email-cua-ban@gmail.com"
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:outline-none"
                />
              </div>
              {quickTestMailRes && (
                <div
                  className={`rounded-xl border px-3 py-2.5 text-xs ${
                    quickTestMailRes.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-red-200 bg-red-50 text-red-800'
                  }`}
                >
                  {quickTestMailRes.ok ? (
                    <div className="space-y-0.5 break-words">
                      <p className="font-bold">Gửi email thử thành công!</p>
                      <p>Tới: {quickTestMailRes.to}</p>
                      {quickTestMailRes.from && <p>From: {quickTestMailRes.from}</p>}
                      {quickTestMailRes.replyTo && <p>Reply-To: {quickTestMailRes.replyTo}</p>}
                      {quickTestMailRes.id && <p className="font-mono text-[11px]">ID: {quickTestMailRes.id}</p>}
                    </div>
                  ) : (
                    <p className="break-words font-semibold">{quickTestMailRes.error}</p>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setQuickTestMailOpen(false)}
                  className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={quickTestMailBusy}
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0f172a] px-3 text-xs font-bold text-[#D9FF00] hover:bg-[#1D4ED8] hover:text-white disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {quickTestMailBusy ? 'Đang gửi...' : 'Gửi ngay'}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
