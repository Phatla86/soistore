import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  ClipboardList,
  Database,
  Download,
  Eye,
  EyeOff,
  Headphones,
  History,
  ImagePlus,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Plus,
  Printer,
  RotateCcw,
  Send,
  Shield,
  Shirt,
  Sparkles,
  Tag,
  Trash2,
  Upload,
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
import { SEED_PRODUCTS } from '../data/seedCatalog';
import {
  buildOrdersCsv,
  canAccessAdminSection,
  CATEGORY_LABELS,
  computeExtendedAnalytics,
  computeRevenueStats,
  formatVND,
  isSafeImageUrl,
  ORDER_STATUS_LABELS,
  variantStockKey,
} from '../utils/commerce';
import { ProductImage } from './ProductImage';
import type {
  Category,
  DiscountType,
  Order,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductColor,
  ReturnRequestStatus,
  RoleTitle,
  SizeOption,
} from '../types';
import { ToastStack } from './ToastStack';

type AdminSection =
  | 'analytics'
  | 'orders'
  | 'returns'
  | 'products'
  | 'inventory'
  | 'vouchers'
  | 'reviews'
  | 'support'
  | 'audit'
  | 'roles';

const QUICK_REPLIES = [
  {
    label: 'Tư vấn size',
    text: 'Dạ chào bạn! Bạn cho SỢI biết chiều cao và cân nặng để mình tư vấn size áo chuẩn nhất nhé.',
  },
  {
    label: 'Phí ship & Freeship',
    text: 'Dạ SỢI Studio đồng giá ship 30.000₫ toàn quốc và miễn phí vận chuyển cho đơn từ 499.000₫ ạ.',
  },
  {
    label: 'Đổi size 30 ngày',
    text: 'Dạ shop hỗ trợ đổi size miễn phí trong 30 ngày kể từ khi nhận hàng (áo còn nguyên tem mác). Bạn có thể tạo yêu cầu trong mục Tài khoản nhé.',
  },
  {
    label: 'Ưu đãi Combo',
    text: 'Dạ khi mua tự chọn 2 áo bất kỳ sẽ tự giảm ngay 10%, từ 3 áo trở lên giảm 15% trực tiếp trong giỏ hàng ạ!',
  },
];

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
}

const IMAGE_PRESETS = SEED_PRODUCTS.slice(0, 5).map((p) => ({
  label: p.name.replace('Áo Thun ', ''),
  url: p.imageUrl,
}));

export function AdminPortal({ onExitToStore }: AdminPortalProps) {
  const {
    authReady,
    adminRoleChecked,
    user,
    isAdmin,
    isBootstrapAdmin,
    adminRoleTitle,
    activeDevices,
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
    storedChatRooms,
    flashSale,
    saveFlashSale,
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
    wsConnected,
    seedCatalogToFirestore,
    saveProduct,
    deleteProduct,
    recordInventoryAdjustment,
    updateOrderStatus,
    updateReturnRequestStatus,
    saveVoucher,
    deleteVoucher,
    toggleReviewVisibility,
    deleteReview,
    addAdminMember,
    removeAdminMember,
    notify,
  } = useApp();

  const [section, setSection] = useState<AdminSection>('analytics');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Orders filter & printable invoice
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  // Product form
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodSku, setProdSku] = useState('');
  const [prodCat, setProdCat] = useState<Category>('unisex');
  const [prodPrice, setProdPrice] = useState('349000');
  const [prodStock, setProdStock] = useState('30');
  const [prodMaterial, setProdMaterial] = useState('100% Cotton Organic 280GSM');
  const [prodFit, setProdFit] = useState('Boxy Unisex');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImg, setProdImg] = useState(IMAGE_PRESETS[0].url);
  const [prodSecondaryImg, setProdSecondaryImg] = useState('');
  const [prodColors, setProdColors] = useState<ProductColor[]>([{ name: 'Mặc định', hex: '#232325' }]);
  const [prodSizes, setProdSizes] = useState<SizeOption[]>(['S', 'M', 'L', 'XL']);
  const [prodVariantStock, setProdVariantStock] = useState<Record<string, number>>({});
  const [uploadingImage, setUploadingImage] = useState<'primary' | 'secondary' | null>(null);
  const [imageUploadError, setImageUploadError] = useState('');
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
  const [invType, setInvType] = useState<'restock' | 'adjust' | 'return'>('restock');
  const [invQty, setInvQty] = useState('10');
  const [invReason, setInvReason] = useState('');

  // Return request notes
  const [rmaNoteDrafts, setRmaNoteDrafts] = useState<Record<string, string>>({});

  // Voucher form
  const [vCode, setVCode] = useState('');
  const [vTitle, setVTitle] = useState('');
  const [vType, setVType] = useState<DiscountType>('percent');
  const [vValue, setVValue] = useState('10');
  const [vMin, setVMin] = useState('300000');
  const [vMax, setVMax] = useState('50000');
  const [vLimit, setVLimit] = useState('100');
  const [vExpires, setVExpires] = useState('2028-12-31');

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
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (section === 'support' && selectedRoomId) {
      joinChatRoom(selectedRoomId, 'admin', user?.displayName || 'CSKH SỢI Studio');
    }
  }, [section, selectedRoomId, user?.displayName, joinChatRoom]);

  useEffect(() => {
    if (section === 'support') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, section]);

  // Role form
  const [roleUid, setRoleUid] = useState('');
  const [roleEmail, setRoleEmail] = useState('');
  const [roleName, setRoleName] = useState('');
  const [roleTitle, setRoleTitle] = useState<RoleTitle>('manager');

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

  const stats = useMemo(
    () => computeRevenueStats(adminOrders, adminProducts),
    [adminOrders, adminProducts],
  );
  const extendedStats = useMemo(
    () => computeExtendedAnalytics(adminOrders),
    [adminOrders],
  );
  const lowStockProducts = useMemo(
    () => adminProducts.filter((p) => p.stock <= 10),
    [adminProducts],
  );

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return adminOrders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q)
      );
    });
  }, [adminOrders, orderSearch, orderStatusFilter]);

  const pendingReturnsCount = useMemo(
    () => returnRequests.filter((r) => r.status === 'pending').length,
    [returnRequests],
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

  useEffect(() => {
    if (!isAdmin) return;
    if (!canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, section)) {
      setSection('orders');
    }
  }, [isAdmin, adminRoleTitle, isBootstrapAdmin, section]);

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
      };
      if (!resp.ok || !data.gateToken) {
        setPasscodeError(data.error || 'Không thể lưu mật khẩu cổng quản lý.');
        return;
      }
      sessionStorage.setItem(GATE_STORAGE_KEY, data.gateToken);
      setGateConfigured(true);
      setGateSource('custom');
      setGateUnlocked(true);
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      notify('Đã lưu mật khẩu riêng cổng quản lý thành công.', 'success');
    } catch {
      setPasscodeError('Lỗi kết nối khi lưu mật khẩu.');
    } finally {
      setPasscodeSaving(false);
    }
  };

  // ── Loading gate ──
  if (!authReady || !gateChecked || (user && !adminRoleChecked)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0F172A] text-slate-300">
        <p className="text-sm">Đang xác minh quyền truy cập quản lý...</p>
      </div>
    );
  }

  // ── Layer 1: Separate Passcode Gate (shown BEFORE Google Sign-In) ──
  if (gateConfigured && !gateUnlocked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0F172A] px-4 py-12 text-slate-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#1E293B] p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-white">
            Mở khóa Cổng Quản lý
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Vui lòng nhập mật khẩu bảo mật nội bộ để tiếp tục. Khách hàng không có mật khẩu này sẽ không thể truy cập bước đăng nhập quản trị.
          </p>

          <form onSubmit={handleVerifyPasscode} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-gate-pass" className="mb-1.5 block text-xs font-semibold text-slate-300">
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
                  className="h-12 w-full rounded-lg border border-slate-700 bg-slate-900/80 px-4 pr-11 text-sm text-white placeholder:text-slate-500 focus:border-[#1D4ED8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setGateShow((s) => !s)}
                  aria-label={gateShow ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400 hover:text-white"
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
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {gateLoading ? 'Đang kiểm tra...' : 'Mở khóa quản trị'}
            </button>
          </form>

          <button
            type="button"
            onClick={onExitToStore}
            className="mt-4 w-full text-center text-xs font-medium text-slate-400 hover:text-white"
          >
            ← Quay lại cửa hàng khách
          </button>
        </div>
      </div>
    );
  }

  // ── Layer 2: Isolated Admin Google Login Screen ──
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0F172A] px-4 py-12 text-slate-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#1E293B] p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-white">
            Đăng nhập Quản lý
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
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
            className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-white text-sm font-semibold text-slate-950 transition-colors hover:bg-slate-200"
          >
            Xác thực Google Quản trị
          </button>

          <div className="mt-4 flex items-center justify-between text-xs">
            {gateConfigured && (
              <button
                type="button"
                onClick={handleLockPortal}
                className="font-medium text-slate-400 hover:text-white"
              >
                Khóa lại mật khẩu
              </button>
            )}
            <button
              type="button"
              onClick={onExitToStore}
              className="ml-auto font-medium text-slate-400 hover:text-white"
            >
              ← Quay lại cửa hàng khách
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Unauthorized user rejected cleanly ──
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0F172A] px-4 py-12 text-slate-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-xl border border-red-900/60 bg-[#1E293B] p-8 text-center">
          <Shield className="mx-auto h-10 w-10 text-red-400" aria-hidden="true" />
          <h1 className="mt-4 font-display text-xl font-bold text-white">
            Không có quyền truy cập
          </h1>
          <p className="mt-2 text-sm text-slate-300">
            Tài khoản <strong className="text-white">{user.email}</strong> chưa được cấp quyền quản lý SỢI Studio.
          </p>
          <p className="mt-3 rounded-lg bg-slate-900/70 px-3 py-2 font-mono text-xs text-slate-400 break-all">
            UID: {user.uid}
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={logout}
              className="h-11 flex-1 rounded-lg bg-white text-xs font-semibold text-slate-900 hover:bg-slate-200"
            >
              Đăng xuất
            </button>
            <button
              type="button"
              onClick={onExitToStore}
              className="h-11 flex-1 rounded-lg border border-slate-600 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Về trang bán hàng
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Mandatory first-time passcode setup for verified Owner ──
  if (!gateConfigured && isBootstrapAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0F172A] px-4 py-12 text-slate-100">
        <ToastStack />
        <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#1E293B] p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#1D4ED8] text-white">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-white">
            Tạo mật khẩu riêng cổng quản lý
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Mật khẩu này sẽ khóa lớp ngoài của trang <code className="font-mono text-xs text-white">/admin</code> trước khi hiện nút đăng nhập Google. Mật khẩu được băm bảo mật (scrypt) trên máy chủ.
          </p>
          <form onSubmit={handleSetPasscode} className="mt-6 space-y-3.5">
            <input
              type="password"
              value={newPasscode}
              onChange={(e) => setNewPasscode(e.target.value)}
              placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
              className="h-11 w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-[#1D4ED8] focus:outline-none"
            />
            <input
              type="password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Nhập lại mật khẩu mới"
              className="h-11 w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-[#1D4ED8] focus:outline-none"
            />
            {passcodeError && (
              <p role="alert" className="rounded-lg border border-red-900/70 bg-red-950/60 px-3 py-2 text-xs text-red-200">
                {passcodeError}
              </p>
            )}
            <button
              type="submit"
              disabled={passcodeSaving}
              className="h-11 w-full rounded-lg bg-[#1D4ED8] text-sm font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
            >
              {passcodeSaving ? 'Đang lưu...' : 'Lưu & vào trang quản trị'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const allNavItems: Array<{ id: AdminSection; label: string; icon: typeof BarChart3; badge?: number }> = [
    { id: 'analytics', label: 'Thống kê doanh thu', icon: BarChart3 },
    { id: 'orders', label: 'Quản lý đơn hàng', icon: Package, badge: unreadOrdersCount || stats.pendingOrdersCount || undefined },
    { id: 'returns', label: 'Đổi size / Trả hàng', icon: RotateCcw, badge: pendingReturnsCount || undefined },
    { id: 'products', label: 'Sản phẩm & kho', icon: Shirt, badge: lowStockProducts.length || undefined },
    { id: 'inventory', label: 'Nhập hàng & lịch sử kho', icon: History },
    { id: 'vouchers', label: 'Voucher & Flash Sale', icon: Tag },
    { id: 'reviews', label: 'Đánh giá sản phẩm', icon: MessageSquare },
    { id: 'support', label: 'Tin nhắn hỗ trợ', icon: Headphones, badge: mergedChatThreads.length || undefined },
    { id: 'audit', label: 'Nhật ký quản trị', icon: ClipboardList },
    { id: 'roles', label: 'Phân quyền', icon: Shield },
  ];
  const navItems = allNavItems.filter((item) =>
    canAccessAdminSection(adminRoleTitle, isBootstrapAdmin, item.id),
  );

  const handleExportCsv = () => {
    if (adminOrders.length === 0) {
      notify('Chưa có đơn hàng để xuất CSV.', 'info');
      return;
    }
    const csv = buildOrdersCsv(adminOrders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `soi-studio-doanh-thu-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify('Đã xuất báo cáo doanh thu CSV.', 'success');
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
    setProdStock('30');
    setProdMaterial('100% Cotton Organic 280GSM');
    setProdFit('Boxy Unisex');
    setProdDesc('');
    setProdImg(IMAGE_PRESETS[0].url);
    setProdSecondaryImg('');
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
    setProdStock(String(p.stock));
    setProdMaterial(p.material);
    setProdFit(p.fit);
    setProdDesc(p.description);
    setProdImg(p.imageUrl);
    setProdSecondaryImg(p.secondaryImageUrl || '');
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
    await recordInventoryAdjustment({
      productId: invProductId,
      delta,
      type: invType,
      reason: invReason.trim() || INVENTORY_TYPE_LABELS[invType],
    });
    setInvQty('10');
    setInvReason('');
  };

  const handleUploadImage = async (file: File | undefined, slot: 'primary' | 'secondary') => {
    if (!file) return;
    setImageUploadError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setImageUploadError('Vui lòng chọn ảnh định dạng JPG, PNG hoặc WebP.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setImageUploadError('Dung lượng ảnh tối đa là 4MB.');
      return;
    }

    setUploadingImage(slot);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
        reader.readAsDataURL(file);
      });
      const resp = await fetch('/api/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Tải ảnh lên thất bại.');
      }
      if (slot === 'primary') setProdImg(data.url);
      else setProdSecondaryImg(data.url);
      notify('Đã tải ảnh sản phẩm thành công.', 'success');
    } catch (err) {
      setImageUploadError(err instanceof Error ? err.message : 'Không thể tải ảnh lên.');
    } finally {
      setUploadingImage(null);
      if (slot === 'primary' && primaryFileRef.current) primaryFileRef.current.value = '';
      if (slot === 'secondary' && secondaryFileRef.current) secondaryFileRef.current.value = '';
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

    await saveProduct({
      id,
      sku: prodSku.trim() || 'SOI-NEW',
      name: prodName.trim(),
      category: prodCat,
      price: Math.max(1000, Number(prodPrice) || 0),
      description: prodDesc.trim() || 'Áo thun cotton chất lượng cao từ SỢI Studio.',
      material: prodMaterial.trim() || '100% Cotton',
      fit: prodFit.trim() || 'Relaxed',
      imageUrl: prodImg.trim(),
      secondaryImageUrl: prodSecondaryImg.trim(),
      colors: prodColors.map((c) => ({
        name: c.name.trim() || 'Mặc định',
        hex: c.hex || '#232325',
        ...(c.imageUrl && isSafeImageUrl(c.imageUrl) ? { imageUrl: c.imageUrl.trim() } : {}),
      })),
      sizes: prodSizes,
      stock: totalStock,
      ...(Object.keys(cleanVariantStock).length > 0 ? { variantStock: cleanVariantStock } : {}),
      featured: true,
      active: true,
    });
    setShowProductForm(false);
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = vCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3 || vTitle.trim().length < 2) {
      notify('Vui lòng nhập mã voucher (>=3 ký tự) và tiêu đề.', 'error');
      return;
    }
    await saveVoucher({
      id: `voucher-${code.toLowerCase()}`,
      code,
      title: vTitle.trim(),
      description: vTitle.trim(),
      discountType: vType,
      discountValue: Math.max(0, Number(vValue) || 0),
      minOrderAmount: Math.max(0, Number(vMin) || 0),
      maxDiscountAmount: Math.max(0, Number(vMax) || 0),
      usageLimit: Math.max(1, Number(vLimit) || 100),
      usedCount: 0,
      active: true,
      expiresAt: `${vExpires}T23:59:59Z`,
    });
    setVCode('');
    setVTitle('');
  };

  const handleAddRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleUid.trim() || !roleEmail.trim() || !roleName.trim()) {
      notify('Điền đầy đủ UID, email và họ tên nhân sự.', 'error');
      return;
    }
    await addAdminMember({
      uid: roleUid.trim(),
      email: roleEmail.trim(),
      displayName: roleName.trim(),
      roleTitle,
    });
    setRoleUid('');
    setRoleEmail('');
    setRoleName('');
  };

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      <ToastStack />

      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-[#0F172A] text-slate-200 transition-transform duration-200 print:hidden lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <span className="font-display text-base font-bold text-white whitespace-nowrap">
            SỢI Quản lý
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Đóng menu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3 print:hidden" aria-label="Menu quản trị">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  if (item.id === 'orders') clearUnreadOrders();
                  setSidebarOpen(false);
                }}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#1D4ED8] text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate text-left">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                    active ? 'bg-white text-[#1D4ED8]' : 'bg-rose-500 text-white'
                  }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs">
          <p className="truncate font-semibold text-white">{user.displayName || user.email}</p>
          <p className="truncate text-slate-400">
            {isBootstrapAdmin || adminRoleTitle === 'owner'
              ? 'Chủ sở hữu hệ thống'
              : adminRoleTitle === 'manager'
                ? 'Quản lý'
                : 'Nhân viên'}{' '}
            · {activeDevices} thiết bị đang mở
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={onExitToStore}
              className="flex-1 rounded-md border border-slate-700 py-2 font-medium text-slate-200 hover:bg-slate-800"
            >
              Xem shop
            </button>
            {gateConfigured && (
              <button
                type="button"
                onClick={handleLockPortal}
                title="Khóa cổng quản lý"
                aria-label="Khóa cổng quản lý"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                <KeyRound className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              aria-label="Đăng xuất quản lý"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 print:hidden sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Mở menu quản trị"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="truncate text-sm font-semibold text-slate-900">
              Quản trị / {navItems.find((n) => n.id === section)?.label}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleSound}
              title={soundEnabled ? 'Tắt chuông báo đơn mới' : 'Bật chuông báo đơn mới'}
              aria-label={soundEnabled ? 'Tắt âm báo đơn mới' : 'Bật âm báo đơn mới'}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border text-slate-700 transition-colors ${
                soundEnabled ? 'border-slate-200 bg-white hover:border-slate-400' : 'border-slate-200 bg-slate-100 text-slate-400'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={requestNotificationPermission}
              title={notificationsEnabled ? 'Đã bật thông báo đẩy' : 'Bật thông báo đẩy trên trình duyệt'}
              aria-label="Cấu hình thông báo đơn hàng"
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                notificationsEnabled
                  ? 'border-[#1D4ED8]/30 bg-[#1D4ED8]/5 text-[#1D4ED8]'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'
              }`}
            >
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{notificationsEnabled ? 'Đã bật TB' : 'Thông báo'}</span>
            </button>
            {adminProducts.length === 0 && (
              <button
                type="button"
                onClick={seedCatalogToFirestore}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1D4ED8] px-3.5 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
              >
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                Khởi tạo dữ liệu mẫu
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 print:hidden sm:p-6 lg:p-8">
          {/* 1. Analytics */}
          {section === 'analytics' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">
                  Tổng quan doanh thu, tỷ lệ hủy đơn, sản phẩm bán chạy & khách hàng thân thiết.
                </p>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:border-slate-500 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Xuất CSV doanh thu
                </button>
              </div>

              {lowStockProducts.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                    <span>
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

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {[
                  { label: 'Tổng doanh thu', value: formatVND(stats.totalRevenue), sub: `${stats.paidOrdersCount} đơn hợp lệ` },
                  { label: 'Đơn chờ xác nhận', value: String(stats.pendingOrdersCount), sub: 'Cập nhật tức thì' },
                  { label: 'Giá trị đơn TB', value: formatVND(stats.avgOrderValue), sub: 'Không tính đơn hủy' },
                  { label: 'Áo đã bán', value: String(stats.totalItemsSold), sub: `${adminProducts.length} mẫu đang quản lý` },
                  { label: 'Tỷ lệ hủy đơn', value: `${extendedStats.cancellationRate}%`, sub: `${stats.cancelledOrdersCount} đơn đã hủy` },
                ].map((kpi) => (
                  <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-5">
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="mt-2 font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {kpi.value}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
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

                <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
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
            </div>
          )}

          {/* 2. Orders */}
          {section === 'orders' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="search"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Tìm mã đơn, tên khách, SĐT..."
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm sm:w-64"
                />
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value as 'all' | OrderStatus)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
                >
                  <option value="all">Tất cả trạng thái</option>
                  {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
                    <option key={st} value={st}>{ORDER_STATUS_LABELS[st]}</option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Mã đơn</th>
                      <th className="px-4 py-3">Khách hàng</th>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3 text-right">Tổng tiền</th>
                      <th className="px-4 py-3">Thanh toán</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Ghi chú vận đơn</th>
                      <th className="px-4 py-3 text-right">Phiếu in</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                          Chưa có đơn hàng phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((order) => (
                        <tr key={order.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                            {order.orderCode}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{order.customerName}</p>
                            <p className="text-xs text-slate-500">{order.customerPhone}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {order.items.reduce((s, i) => s + i.quantity, 0)} áo
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                            {formatVND(order.total)}
                          </td>
                          <td className="px-4 py-3">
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
                              className="h-8 rounded border border-slate-200 bg-white px-2 text-xs"
                            >
                              <option value="unpaid">Chưa TT</option>
                              <option value="paid">Đã TT</option>
                              <option value="refunded">Hoàn tiền</option>
                            </select>
                          </td>
                          <td className="px-4 py-3">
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
                              className="h-8 rounded border border-slate-200 bg-white px-2 text-xs font-medium"
                            >
                              {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((st) => (
                                <option key={st} value={st}>{ORDER_STATUS_LABELS[st]}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={trackingDrafts[order.id] ?? order.trackingNote}
                                onChange={(e) =>
                                  setTrackingDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                                }
                                placeholder="Mã vận đơn..."
                                className="h-8 w-36 rounded border border-slate-200 px-2 text-xs"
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
                                className="h-8 rounded bg-slate-900 px-2.5 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                              >
                                Lưu
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => setInvoiceOrder(order)}
                              aria-label={`In phiếu đơn ${order.orderCode}`}
                              className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:border-slate-500"
                            >
                              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                              In
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Products */}
          {section === 'products' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Danh mục sản phẩm ({adminProducts.length})
                </h2>
                <button
                  type="button"
                  onClick={openNewProduct}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Thêm áo thun
                </button>
              </div>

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
                            accept="image/jpeg,image/png,image/webp"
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
                                setProdImg(e.target.value);
                                setImageUploadError('');
                              }}
                              placeholder="Hoặc dán URL ảnh (https://...)"
                              className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 focus:border-[#1D4ED8] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label htmlFor="prod-img-secondary" className="block text-xs font-semibold text-slate-800">
                          Ảnh phụ (tùy chọn — hiển thị ghép đôi cho combo)
                        </label>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          <input
                            ref={secondaryFileRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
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
                              setProdSecondaryImg(e.target.value);
                              setImageUploadError('');
                            }}
                            placeholder="URL ảnh phụ (tùy chọn)"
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
                    <div className="sm:col-span-2 space-y-2">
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
                          Tồn kho biến thể (Màu × Size) & ảnh theo màu
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Để trống nếu muốn dùng tổng tồn kho chung ({prodStock || 0} áo).
                        </span>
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

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Ảnh</th>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3">Sản phẩm</th>
                      <th className="px-4 py-3">Danh mục</th>
                      <th className="px-4 py-3 text-right">Giá bán</th>
                      <th className="px-4 py-3 text-right">Tồn kho</th>
                      <th className="px-4 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminProducts.map((p) => (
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
                        <td className="px-4 py-3 font-medium text-slate-900">{p.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{CATEGORY_LABELS[p.category]}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{formatVND(p.price)}</td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <span className={p.stock <= 10 ? 'font-bold text-amber-700' : ''}>
                            {p.stock}{p.stock <= 10 ? ' ⚠' : ''}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteProduct(p.id)}
                              aria-label={`Xóa ${p.name}`}
                              className="text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. Vouchers & Flash Sale */}
          {section === 'vouchers' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSaveFlashSale}
                className="rounded-xl border border-[#1D4ED8]/25 bg-[#1D4ED8]/5 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Zap className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Cấu hình Flash Sale & Đồng hồ đếm ngược
                    </h2>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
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
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  />
                  <input
                    value={fsLabel}
                    onChange={(e) => setFsLabel(e.target.value)}
                    placeholder="Nhãn giảm (VD: Giảm 15%)"
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  />
                  <input
                    value={fsVoucher}
                    onChange={(e) => setFsVoucher(e.target.value.toUpperCase())}
                    placeholder="Mã voucher kèm theo"
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 font-mono text-xs uppercase"
                  />
                  <div className="flex gap-2">
                    <input
                      type="datetime-local"
                      value={fsEndsAt}
                      onChange={(e) => setFsEndsAt(e.target.value)}
                      className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="h-10 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
                    >
                      Lưu Banner
                    </button>
                  </div>
                </div>
              </form>

              <form
                onSubmit={handleCreateVoucher}
                className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4"
              >
                <input
                  required
                  value={vCode}
                  onChange={(e) => setVCode(e.target.value.toUpperCase())}
                  placeholder="Mã (VD: HE2027)"
                  className="h-10 rounded-lg border border-slate-200 px-3 font-mono text-xs uppercase"
                />
                <input
                  required
                  value={vTitle}
                  onChange={(e) => setVTitle(e.target.value)}
                  placeholder="Tiêu đề ưu đãi"
                  className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                />
                <select
                  value={vType}
                  onChange={(e) => setVType(e.target.value as DiscountType)}
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium"
                >
                  <option value="percent">Giảm %</option>
                  <option value="fixed">Giảm tiền cố định</option>
                  <option value="freeship">Miễn phí ship</option>
                </select>
                <input
                  type="number"
                  value={vValue}
                  onChange={(e) => setVValue(e.target.value)}
                  placeholder="Giá trị giảm"
                  className="h-10 rounded-lg border border-slate-200 px-3 font-mono text-xs"
                />
                <input
                  type="number"
                  value={vMin}
                  onChange={(e) => setVMin(e.target.value)}
                  placeholder="Đơn tối thiểu"
                  className="h-10 rounded-lg border border-slate-200 px-3 font-mono text-xs"
                />
                <input
                  type="number"
                  value={vMax}
                  onChange={(e) => setVMax(e.target.value)}
                  placeholder="Giảm tối đa"
                  className="h-10 rounded-lg border border-slate-200 px-3 font-mono text-xs"
                />
                <input
                  type="number"
                  value={vLimit}
                  onChange={(e) => setVLimit(e.target.value)}
                  placeholder="Giới hạn lượt"
                  className="h-10 rounded-lg border border-slate-200 px-3 font-mono text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={vExpires}
                    onChange={(e) => setVExpires(e.target.value)}
                    className="h-10 flex-1 rounded-lg border border-slate-200 px-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] whitespace-nowrap"
                  >
                    Tạo mã
                  </button>
                </div>
              </form>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Mã</th>
                      <th className="px-4 py-3">Mô tả</th>
                      <th className="px-4 py-3 text-right">Đã dùng</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3 text-right">Xóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminVouchers.map((v) => (
                      <tr key={v.id}>
                        <td className="px-4 py-3 font-mono text-xs font-bold text-[#1D4ED8]">{v.code}</td>
                        <td className="px-4 py-3 text-slate-800">{v.title}</td>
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
                          <button
                            type="button"
                            onClick={() => deleteVoucher(v.id)}
                            aria-label={`Xóa mã ${v.code}`}
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. Reviews */}
          {section === 'reviews' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Khách hàng</th>
                    <th className="px-4 py-3">Số sao</th>
                    <th className="px-4 py-3">Nội dung</th>
                    <th className="px-4 py-3">Hiển thị</th>
                    <th className="px-4 py-3 text-right">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adminReviews.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                        Chưa có đánh giá nào trên cơ sở dữ liệu.
                      </td>
                    </tr>
                  ) : (
                    adminReviews.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.userName}</td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">{r.rating}/5</td>
                        <td className="max-w-sm px-4 py-3 text-xs text-slate-600">{r.comment}</td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => toggleReviewVisibility(r.id, !r.visible)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#1D4ED8]"
                          >
                            {r.visible ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                            {r.visible ? 'Đang hiện' : 'Đang ẩn'}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => deleteReview(r.id)}
                            aria-label="Xóa đánh giá"
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Returns / Exchange (RMA) */}
          {section === 'returns' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Yêu cầu đổi size & trả hàng ({returnRequests.length})
                </h2>
                <span className="text-xs text-slate-500">
                  {pendingReturnsCount} yêu cầu đang chờ duyệt
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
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
                            {req.orderCode}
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
                          </td>
                          <td className="max-w-xs px-4 py-3 text-xs text-slate-600">{req.reason}</td>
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

          {/* Inventory Logs & Quick Restock */}
          {section === 'inventory' && (
            <div className="space-y-6">
              <form
                onSubmit={handleRecordInventory}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Nhập hàng / Điều chỉnh tồn kho nhanh
                  </h2>
                  <span className="text-xs text-slate-500">
                    Với điều chỉnh thủ công, nhập số âm (VD: -2) để trừ kho.
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <select
                    value={invProductId}
                    onChange={(e) => setInvProductId(e.target.value)}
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
                <input
                  value={invReason}
                  onChange={(e) => setInvReason(e.target.value)}
                  placeholder="Lý do / ghi chú lô hàng (VD: Nhập lô xưởng Q12 đợt 3)..."
                  className="h-10 w-full rounded-lg border border-slate-200 px-3 text-xs"
                />
              </form>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[700px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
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

          {/* 6. Live Support Chat Inbox */}
          {section === 'support' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <section className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Cuộc trò chuyện ({mergedChatThreads.length})
                  </h2>
                  <span className="text-[11px] text-slate-500">
                    {wsConnected ? 'Trực tuyến' : 'Mất kết nối'}
                  </span>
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

              <section className="flex h-[520px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-8">
                {!selectedRoomId ? (
                  <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-500">
                    Chọn một cuộc trò chuyện bên trái để bắt đầu tư vấn trực tiếp cho khách hàng.
                  </div>
                ) : (
                  <>
                    <div className="border-b border-slate-100 px-4 py-3">
                      <p className="text-sm font-bold text-slate-900">
                        {mergedChatThreads.find((t) => t.roomId === selectedRoomId)?.customerName || selectedRoomId}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">{selectedRoomId}</p>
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
                    <div className="flex flex-wrap gap-1.5 border-t border-slate-100 bg-slate-50/60 px-3 py-2">
                      {QUICK_REPLIES.map((qr) => (
                        <button
                          key={qr.label}
                          type="button"
                          onClick={() => setChatReply(qr.text)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]"
                        >
                          {qr.label}
                        </button>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!chatReply.trim()) return;
                        sendChatMessage(selectedRoomId, chatReply, 'admin', user.displayName || 'CSKH SỢI Studio');
                        setChatReply('');
                      }}
                      className="flex items-center gap-2 border-t border-slate-100 p-3"
                    >
                      <input
                        value={chatReply}
                        onChange={(e) => setChatReply(e.target.value)}
                        placeholder="Nhập câu trả lời..."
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

          {/* Admin Audit Logs */}
          {section === 'audit' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Nhật ký hoạt động quản trị ({auditLogs.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Tự động lưu các thao tác thêm/sửa sản phẩm, kho, đơn hàng, voucher và phân quyền.
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Nhân sự</th>
                      <th className="px-4 py-3">Hành động</th>
                      <th className="px-4 py-3">Đối tượng</th>
                      <th className="px-4 py-3">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {auditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                          Chưa có nhật ký hoạt động nào.
                        </td>
                      </tr>
                    ) : (
                      auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-3">
                            <p className="text-xs font-semibold text-slate-900">{log.actorName}</p>
                            <p className="text-[11px] text-slate-500">{log.actorEmail}</p>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#1D4ED8]">{log.action}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">{log.targetType}</td>
                          <td className="px-4 py-3 text-xs text-slate-700">{log.summary}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. Admin Roles */}
          {section === 'roles' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Cơ chế phân quyền tách biệt
                </h2>
                <p className="mt-1.5 text-sm text-slate-600">
                  Chủ sở hữu hệ thống được xác thực trực tiếp qua email đã xác minh. Các quản lý và nhân viên phụ chỉ được truy cập Cổng quản lý sau khi có bản ghi hợp lệ trong bảng <code className="font-mono text-xs">/admins</code>.
                </p>
                {isBootstrapAdmin && (
                  <form onSubmit={handleAddRole} className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input
                      value={roleUid}
                      onChange={(e) => setRoleUid(e.target.value)}
                      placeholder="Firebase UID"
                      className="h-10 rounded-lg border border-slate-200 px-3 font-mono text-xs"
                    />
                    <input
                      type="email"
                      value={roleEmail}
                      onChange={(e) => setRoleEmail(e.target.value)}
                      placeholder="Email nhân sự"
                      className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                    />
                    <input
                      value={roleName}
                      onChange={(e) => setRoleName(e.target.value)}
                      placeholder="Họ và tên"
                      className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                    />
                    <div className="flex gap-2">
                      <select
                        value={roleTitle}
                        onChange={(e) => setRoleTitle(e.target.value as RoleTitle)}
                        className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium"
                      >
                        <option value="manager">Quản lý</option>
                        <option value="staff">Nhân viên</option>
                      </select>
                      <button
                        type="submit"
                        className="h-10 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap"
                      >
                        Cấp quyền
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {isBootstrapAdmin && (
                <div className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#1D4ED8]" aria-hidden="true" />
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Mật khẩu riêng Cổng quản lý
                    </h2>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600">
                    {gateSource === 'env'
                      ? 'Mật khẩu hiện đang được quản lý qua biến môi trường ADMIN_PORTAL_PASSCODE.'
                      : 'Lớp khóa bảo mật hiển thị trước bước đăng nhập Google. Khi đổi mật khẩu mới, toàn bộ phiên đang mở trên thiết bị khác sẽ bị khóa lại.'}
                  </p>
                  {gateSource !== 'env' && (
                    <form onSubmit={handleSetPasscode} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <input
                        type="password"
                        value={newPasscode}
                        onChange={(e) => setNewPasscode(e.target.value)}
                        placeholder="Mật khẩu mới (≥6 ký tự)"
                        className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                      />
                      <input
                        type="password"
                        value={confirmPasscode}
                        onChange={(e) => setConfirmPasscode(e.target.value)}
                        placeholder="Xác nhận mật khẩu mới"
                        className="h-10 rounded-lg border border-slate-200 px-3 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={passcodeSaving}
                        className="h-10 rounded-lg bg-[#1D4ED8] px-4 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-60"
                      >
                        {passcodeSaving ? 'Đang cập nhật...' : 'Cập nhật mật khẩu cổng'}
                      </button>
                      {passcodeError && (
                        <p className="sm:col-span-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                          {passcodeError}
                        </p>
                      )}
                    </form>
                  )}
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[540px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Nhân sự</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Vai trò</th>
                      <th className="px-4 py-3 text-right">Thu hồi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {adminMembers.map((m) => (
                      <tr key={m.uid}>
                        <td className="px-4 py-3 font-medium text-slate-900">{m.displayName}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{m.email}</td>
                        <td className="px-4 py-3 text-xs font-medium text-[#1D4ED8]">{m.roleTitle}</td>
                        <td className="px-4 py-3 text-right">
                          {isBootstrapAdmin && (
                            <button
                              type="button"
                              onClick={() => removeAdminMember(m.uid)}
                              className="text-xs font-semibold text-red-600 hover:underline"
                            >
                              Gỡ quyền
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Inline Printable Shipping Label / Invoice Modal (no window.open) */}
      {invoiceOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-white print:p-0"
          role="dialog"
          aria-modal="true"
          onClick={() => setInvoiceOrder(null)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl print:max-w-none print:rounded-none print:border-0 print:shadow-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="font-display text-xl font-bold text-slate-900">SỢI Studio</p>
                <p className="text-xs text-slate-500">Phiếu giao hàng & Hóa đơn bán lẻ</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-base font-bold text-[#1D4ED8]">{invoiceOrder.orderCode}</p>
                <p className="text-xs text-slate-500">{ORDER_STATUS_LABELS[invoiceOrder.status]}</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <p className="font-semibold text-slate-700">Người nhận</p>
                <p className="mt-0.5 text-slate-900">{invoiceOrder.customerName}</p>
                <p className="text-slate-600">{invoiceOrder.customerPhone}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-700">Địa chỉ giao hàng</p>
                <p className="mt-0.5 text-slate-900">{invoiceOrder.shippingAddress}</p>
              </div>
            </div>

            <table className="mt-5 w-full border-y border-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="py-2 pr-2">Sản phẩm</th>
                  <th className="py-2 px-2">Phân loại</th>
                  <th className="py-2 px-2 text-center">SL</th>
                  <th className="py-2 pl-2 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoiceOrder.items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-2 font-medium text-slate-900">{item.name}</td>
                    <td className="py-2 px-2 text-slate-600">{item.color} / {item.size}</td>
                    <td className="py-2 px-2 text-center font-mono">{item.quantity}</td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums">
                      {formatVND(item.price * item.quantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-4 space-y-1 text-right text-xs tabular-nums">
              <p className="text-slate-600">Tạm tính: <span className="font-mono">{formatVND(invoiceOrder.subtotal)}</span></p>
              {(invoiceOrder.comboDiscount ?? 0) > 0 && (
                <p className="text-emerald-700">Giảm giá Combo: <span className="font-mono">-{formatVND(invoiceOrder.comboDiscount || 0)}</span></p>
              )}
              {invoiceOrder.discount > 0 && (
                <p className="text-emerald-700">Giảm giá ({invoiceOrder.voucherCode}): <span className="font-mono">-{formatVND(invoiceOrder.discount)}</span></p>
              )}
              <p className="text-slate-600">Phí vận chuyển: <span className="font-mono">{formatVND(invoiceOrder.shippingFee)}</span></p>
              <p className="pt-1 font-mono text-base font-bold text-slate-900">
                Tổng thu: {formatVND(invoiceOrder.total)}
              </p>
              <p className="text-[11px] text-slate-500">
                Phương thức: {invoiceOrder.paymentMethod.toUpperCase()} ({invoiceOrder.paymentStatus})
              </p>
            </div>

            {invoiceOrder.note && (
              <p className="mt-4 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700">
                Ghi chú khách: {invoiceOrder.note}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setInvoiceOrder(null)}
                className="h-10 rounded-lg border border-slate-200 px-4 text-xs font-semibold text-slate-700"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#141413] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                In / Lưu PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
