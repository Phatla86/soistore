import { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeft,
  Banknote,
  Barcode,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileText,
  Package,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Trophy,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useBranding } from '../contexts/BrandingContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useDemoMode } from '../contexts/DemoContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatOrderStatusLabel } from '../utils/commerce';
import { computeDisplayPricingBreakdown, formatUsdAmount } from '../utils/currency';
import {
  DEMO_ATTENDANCE_LOGS,
  DEMO_KOL_COMMISSIONS,
  DEMO_ORDERS,
  DEMO_REVENUE_SERIES,
  DEMO_SHOWCASE_PRODUCTS,
  type DemoAttendanceRecord,
} from '../utils/demoData';
import type { Order, OrderStatus, Product } from '../types';
import type { AffiliatePayoutRequest, AffiliateStat } from '../utils/features';
import type { OtRequestRecord, PayslipRecord } from '../utils/hrWorkforce';
import {
  generatePosIdempotencyKey,
  type OfflinePosOrder,
} from '../utils/posOfflineQueue';
import { buildVietQrImageUrl, DEFAULT_SHOP_INFO } from '../utils/shopInfo';
import type { AdminCommandItem, AdminNavItemMeta } from '../utils/upgradeFeatures';
import { AdminCommandPaletteModal } from './AdminCommandAndAlerts';
import { AdminCrmRfmSection } from './AdminCrmRfmSection';
import { AdminExecutivePrintReportModal } from './AdminExecutiveExtras';
import { CurrencyToggle } from './CurrencyToggle';
import { LanguageToggle } from './LanguageToggle';
import { PortalThemeToggle } from './PortalThemeToggle';
import { PosBarcodeScannerModal } from './PosBarcodeScannerModal';
import { WeeklyShiftRosterPanel } from './WeeklyShiftRosterPanel';

export type DemoPortalVariant = 'admin' | 'staff' | 'pos' | 'attendance' | 'affiliate';

interface DemoPortalShowcaseProps {
  portal: DemoPortalVariant;
  onExitToStore: () => void;
}

interface DemoLeaderboardEntry {
  rank: number;
  code: string;
  name: string;
  handle: string;
  tierVi: string;
  tierEn: string;
  orders: number;
  revenueVnd: number;
  commissionVnd: number;
}

const DEMO_CREATOR_LEADERBOARD: DemoLeaderboardEntry[] = [
  {
    rank: 1,
    code: 'LINH280',
    name: 'Linh Chi',
    handle: '@linhchi.fits',
    tierVi: 'Bạch Kim',
    tierEn: 'Platinum',
    orders: 64,
    revenueVnd: 22840000,
    commissionVnd: 2740800,
  },
  {
    rank: 2,
    code: 'MINHBOX',
    name: 'Minh Khôi',
    handle: '@minhkhoi.studio',
    tierVi: 'Vàng',
    tierEn: 'Gold',
    orders: 49,
    revenueVnd: 16920000,
    commissionVnd: 1861200,
  },
  {
    rank: 3,
    code: 'VYBASIC',
    name: 'Thảo Vy',
    handle: '@thaovy.daily',
    tierVi: 'Vàng',
    tierEn: 'Gold',
    orders: 38,
    revenueVnd: 12450000,
    commissionVnd: 1245000,
  },
  {
    rank: 4,
    code: 'DEMO10',
    name: 'Creator Demo',
    handle: '@soistore.creator',
    tierVi: 'Bạc',
    tierEn: 'Silver',
    orders: 21,
    revenueVnd: 6840000,
    commissionVnd: 684000,
  },
  {
    rank: 5,
    code: 'KHOATEE',
    name: 'Đức Khoa',
    handle: '@khoa.wardrobe',
    tierVi: 'Bạc',
    tierEn: 'Silver',
    orders: 16,
    revenueVnd: 5120000,
    commissionVnd: 512000,
  },
];

const DEMO_APPROVED_OT_RECORDS: OtRequestRecord[] = [
  {
    id: 'demo-ot-1',
    employeeId: 'demo-staff-1',
    employeeName: 'Minh Anh',
    employeeEmail: 'minh.anh@soistore.demo',
    positionLabel: 'Shift Manager',
    date: '2026-12-29',
    startTime: '21:30',
    endTime: '23:30',
    hours: 2,
    ratePerHour: 50000,
    estimatedPay: 100000,
    workDescription: 'Evening livestream order packing and stock count',
    status: 'approved',
    createdAt: '2026-12-29T15:00:00.000Z',
    updatedAt: '2026-12-29T16:10:00.000Z',
  },
  {
    id: 'demo-ot-2',
    employeeId: 'demo-staff-2',
    employeeName: 'Gia Huy',
    employeeEmail: 'gia.huy@soistore.demo',
    positionLabel: 'POS Cashier',
    date: '2026-12-30',
    startTime: '21:30',
    endTime: '23:00',
    hours: 1.5,
    ratePerHour: 50000,
    estimatedPay: 75000,
    workDescription: 'Carrier handover reconciliation and shelf replenishment',
    status: 'approved',
    createdAt: '2026-12-30T15:00:00.000Z',
    updatedAt: '2026-12-30T16:00:00.000Z',
  },
];

const DEMO_PAYSLIPS: PayslipRecord[] = [
  {
    id: 'demo-slip-1',
    month: '2026-12',
    employeeId: 'demo-staff-1',
    employeeEmail: 'minh.anh@soistore.demo',
    employeeName: 'Minh Anh',
    positionLabel: 'Shift Manager',
    gradeLevel: 3,
    workedDays: 22,
    workedHours: 176,
    overtimeHours: 2,
    overtimeRatePerHour: 50000,
    approvedOtCount: 1,
    lateMinutes: 0,
    basePay: 9500000,
    overtimePay: 100000,
    mealAllowance: 600000,
    kpiBonus: 500000,
    salesCommission: 0,
    latePenalty: 0,
    advanceDeducted: 0,
    grossPay: 10700000,
    netPay: 10700000,
    status: 'published',
    publishedAt: '2026-12-30T10:00:00.000Z',
  },
  {
    id: 'demo-slip-2',
    month: '2026-12',
    employeeId: 'demo-staff-2',
    employeeEmail: 'gia.huy@soistore.demo',
    employeeName: 'Gia Huy',
    positionLabel: 'POS Cashier',
    gradeLevel: 2,
    workedDays: 22,
    workedHours: 172,
    overtimeHours: 1.5,
    overtimeRatePerHour: 50000,
    approvedOtCount: 1,
    lateMinutes: 10,
    basePay: 7200000,
    overtimePay: 75000,
    mealAllowance: 400000,
    kpiBonus: 250000,
    salesCommission: 0,
    latePenalty: 25000,
    advanceDeducted: 0,
    grossPay: 7925000,
    netPay: 7900000,
    status: 'published',
    publishedAt: '2026-12-30T10:00:00.000Z',
  },
];

const DEMO_AFFILIATES_FOR_REPORT: AffiliateStat[] = DEMO_CREATOR_LEADERBOARD.map((entry) => ({
  code: entry.code,
  displayName: entry.name,
  email: `${entry.code.toLowerCase()}@creator.demo`,
  commissionRatePct: 10,
  clicks: entry.orders * 24,
  orders: entry.orders,
  revenueTotal: entry.revenueVnd,
  commissionTotal: entry.commissionVnd,
  active: true,
  updatedAt: '2026-12-30T10:00:00.000Z',
}));

const DEMO_AFFILIATE_PAYOUTS: AffiliatePayoutRequest[] = [
  {
    id: 'demo-payout-1',
    affiliateCode: 'LINH280',
    displayName: 'Linh Chi',
    amount: 2740800,
    bankInfo: 'Vietcombank ***8821 · LINH CHI',
    note: 'Dec 2026 creator payout',
    status: 'paid',
    createdAt: '2026-12-28T09:00:00.000Z',
  },
];

function localizeAttendanceRole(role: string, language: 'vi' | 'en'): string {
  const key = role.trim().toLowerCase();
  if (key === 'cashier' || key === 'thu ngân pos') {
    return language === 'en' ? 'POS Cashier' : 'Thu ngân POS';
  }
  if (key === 'warehouse' || key === 'nhân viên kho') {
    return language === 'en' ? 'Inventory Specialist' : 'Nhân viên kho';
  }
  if (key === 'support' || key === 'tư vấn viên') {
    return language === 'en' ? 'Style Advisor' : 'Tư vấn viên';
  }
  if (key === 'manager' || key === 'quản lý' || key === 'quản lý ca') {
    return language === 'en' ? 'Shift Manager' : 'Quản lý ca';
  }
  return role;
}

export function DemoPortalShowcase({ portal, onExitToStore }: DemoPortalShowcaseProps) {
  const { branding } = useBranding();
  const { currency, exchangeRate, formatPrice } = useCurrency();
  const { notifyDemoSimulated } = useDemoMode();
  const { language, tr } = useI18n();

  const [demoOrders, setDemoOrders] = useState<Order[]>(() => DEMO_ORDERS);
  const [posCart, setPosCart] = useState<Array<{ product: Product; qty: number }>>(() => [
    { product: DEMO_SHOWCASE_PRODUCTS[0], qty: 1 },
    { product: DEMO_SHOWCASE_PRODUCTS[1], qty: 1 },
  ]);
  const [posPaymentMethod, setPosPaymentMethod] = useState<'cash' | 'vietqr'>('cash');
  const [posCashGiven, setPosCashGiven] = useState<string>('');
  const [previewDoc, setPreviewDoc] = useState<'none' | 'k80' | 'a6'>('none');
  const [adminViewTab, setAdminViewTab] = useState<'overview' | 'crm'>('overview');
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [a4ReportOpen, setA4ReportOpen] = useState(false);
  const [demoScannerOpen, setDemoScannerOpen] = useState(false);
  const [demoOnline, setDemoOnline] = useState(true);
  const [demoOfflineQueue, setDemoOfflineQueue] = useState<OfflinePosOrder[]>([]);
  const [demoRosterCanManage, setDemoRosterCanManage] = useState(true);
  const [attendanceLogs, setAttendanceLogs] = useState<DemoAttendanceRecord[]>(
    () => DEMO_ATTENDANCE_LOGS,
  );
  const [checkedInNow, setCheckedInNow] = useState(false);
  const [creatorQrDataUrl, setCreatorQrDataUrl] = useState<string>('');
  const [downloadingStoryQr, setDownloadingStoryQr] = useState(false);

  const creatorCode = 'DEMO10';
  const creatorReferralUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://soistore.id.vn';
    return `${origin}/?aff=${creatorCode}`;
  }, []);

  useEffect(() => {
    if (portal !== 'affiliate') return;
    let active = true;
    void QRCode.toDataURL(creatorReferralUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#141413', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setCreatorQrDataUrl(url);
      })
      .catch(() => {
        if (active) setCreatorQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [portal, creatorReferralUrl]);

  useEffect(() => {
    if (portal !== 'admin') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      setCommandPaletteOpen((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [portal]);

  const navigateDemoPortal = useCallback((targetPath: string) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.pathname = targetPath;
    url.searchParams.set('demo', '1');
    window.history.pushState({}, '', `${url.pathname}${url.search}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, []);

  const adminCommandSections = useMemo<AdminNavItemMeta[]>(
    () => [
      { id: 'overview', label: tr('Tổng quan & Đơn hàng', 'Overview & Orders'), groupLabel: tr('Quản trị', 'Admin') },
      { id: 'crm', label: tr('Khách hàng & CRM (RFM)', 'CRM & Retention (RFM)'), groupLabel: tr('Quản trị', 'Admin') },
      { id: 'orders', label: tr('Danh sách đơn hàng mẫu', 'Demo Orders Table'), groupLabel: tr('Quản trị', 'Admin') },
      { id: 'products', label: tr('Danh mục sản phẩm mẫu', 'Demo Catalog'), groupLabel: tr('Quản trị', 'Admin') },
      { id: 'report-a4', label: tr('Báo cáo Điều hành A4 (In / PDF)', 'Executive A4 Report (Print / PDF)'), groupLabel: tr('Báo cáo', 'Reports') },
      { id: 'portal:/', label: tr('Cửa hàng Storefront (Demo)', 'Storefront Showcase (Demo)'), groupLabel: tr('6 Cổng Demo', '6 Demo Portals') },
      { id: 'portal:/admin', label: tr('Cổng Quản trị Admin (Demo)', 'Admin Portal (Demo)'), groupLabel: tr('6 Cổng Demo', '6 Demo Portals') },
      { id: 'portal:/pos', label: tr('Quầy thu ngân POS (Demo)', 'POS Terminal (Demo)'), groupLabel: tr('6 Cổng Demo', '6 Demo Portals') },
      { id: 'portal:/staff', label: tr('Cổng Nhân viên Staff (Demo)', 'Staff Portal (Demo)'), groupLabel: tr('6 Cổng Demo', '6 Demo Portals') },
      { id: 'portal:/cham-cong', label: tr('Chấm công Nhân sự (Demo)', 'Attendance Portal (Demo)'), groupLabel: tr('6 Cổng Demo', '6 Demo Portals') },
      { id: 'portal:/kol', label: tr('Cổng KOL / Affiliate (Demo)', 'KOL / Affiliate Portal (Demo)'), groupLabel: tr('6 Cổng Demo', '6 Demo Portals') },
    ],
    [tr],
  );

  const handleSelectAdminCommand = useCallback(
    (item: AdminCommandItem) => {
      if (item.targetSection === 'crm') {
        setAdminViewTab('crm');
        return;
      }
      if (item.targetSection === 'report-a4') {
        setA4ReportOpen(true);
        return;
      }
      if (item.targetSection.startsWith('portal:')) {
        const path = item.targetSection.slice('portal:'.length);
        navigateDemoPortal(path);
        return;
      }
      setAdminViewTab('overview');
    },
    [navigateDemoPortal],
  );

  const revenueStats = useMemo(() => {
    const totalRevenue = DEMO_REVENUE_SERIES.reduce((sum, d) => sum + d.revenue, 0);
    const totalOrders = DEMO_REVENUE_SERIES.reduce((sum, d) => sum + d.orders, 0);
    return {
      totalRevenue,
      totalOrders,
      avgOrder: totalOrders > 0 ? Math.round(totalRevenue / totalOrders) : 0,
    };
  }, []);

  const posSubtotal = posCart.reduce((sum, row) => sum + row.product.price * row.qty, 0);
  const posQty = posCart.reduce((sum, row) => sum + row.qty, 0);
  const posDiscount =
    posQty >= 3 ? Math.round(posSubtotal * 0.1) : posQty === 2 ? Math.round(posSubtotal * 0.05) : 0;
  const posTotal = Math.max(0, posSubtotal - posDiscount);
  const posBreakdown = useMemo(
    () =>
      computeDisplayPricingBreakdown({
        subtotalVnd: posSubtotal,
        discountVnd: posDiscount,
        currency,
        lang: language,
        exchangeRate,
      }),
    [posSubtotal, posDiscount, currency, language, exchangeRate],
  );

  const posCashNum = Number(posCashGiven) || 0;
  const posChangeDueDisplay = useMemo(() => {
    if (currency === 'USD') {
      const diffUsd = Math.max(0, Math.round((posCashNum - posBreakdown.total) * 100) / 100);
      return formatUsdAmount(diffUsd);
    }
    return formatPrice(Math.max(0, posCashNum - posTotal));
  }, [currency, posCashNum, posBreakdown.total, posTotal, formatPrice]);

  const posVietQrUrl = useMemo(
    () =>
      posTotal > 0
        ? buildVietQrImageUrl({
            bankCode: DEFAULT_SHOP_INFO.bankCode,
            accountNumber: DEFAULT_SHOP_INFO.accountNumber,
            accountName: DEFAULT_SHOP_INFO.accountName,
            amount: posTotal,
            transferContent: 'SOI POS DEMO',
          })
        : null,
    [posTotal],
  );

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API may be unavailable in restricted sandboxes
    }
    notifyDemoSimulated(label);
  };

  const handleDownloadStoryQr = async () => {
    if (downloadingStoryQr) return;
    setDownloadingStoryQr(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1920;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#141413';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(64, 64, canvas.width - 128, canvas.height - 128);

      ctx.fillStyle = '#D9FF00';
      ctx.font = '700 32px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('OFFICIAL CREATOR PARTNER', canvas.width / 2, 220);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 84px "Be Vietnam Pro", sans-serif';
      ctx.fillText((branding.brandName || 'SỢI STORE').toUpperCase(), canvas.width / 2, 330);

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '500 36px "Be Vietnam Pro", sans-serif';
      ctx.fillText(
        language === 'en' ? 'Heavyweight 280GSM Combed Cotton Tees' : 'Áo thun Cotton chải kỹ 280GSM đứng phom',
        canvas.width / 2,
        405,
      );

      const cardW = 760;
      const cardH = 860;
      const cardX = (canvas.width - cardW) / 2;
      const cardY = 500;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(cardX, cardY, cardW, cardH);

      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, creatorReferralUrl, {
        width: 580,
        margin: 2,
        color: { dark: '#141413', light: '#FFFFFF' },
      });
      ctx.drawImage(qrCanvas, (canvas.width - 580) / 2, cardY + 70, 580, 580);

      ctx.fillStyle = '#141413';
      ctx.font = '800 48px "JetBrains Mono", monospace';
      ctx.fillText(`CODE: ${creatorCode}`, canvas.width / 2, cardY + 735);

      ctx.fillStyle = '#52525B';
      ctx.font = '600 30px "Be Vietnam Pro", sans-serif';
      ctx.fillText(
        language === 'en' ? 'Scan to shop · 10% Creator Offer' : 'Quét mã mua ngay · Ưu đãi 10%',
        canvas.width / 2,
        cardY + 795,
      );

      ctx.fillStyle = '#E4E4E7';
      ctx.font = '600 30px "JetBrains Mono", monospace';
      ctx.fillText(creatorReferralUrl.replace(/^https?:\/\//, ''), canvas.width / 2, 1520);

      ctx.fillStyle = '#A1A1AA';
      ctx.font = '500 28px "Be Vietnam Pro", sans-serif';
      ctx.fillText(
        language === 'en' ? '7-Day Free Size Exchange · Nationwide Express' : 'Đổi size miễn phí 7 ngày · Giao nhanh toàn quốc',
        canvas.width / 2,
        1620,
      );

      const pngUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `soistore-story-qr-${creatorCode}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      notifyDemoSimulated(
        tr('Đã tải xuống ảnh Story QR PNG (1080×1920)', 'Downloaded Story QR PNG card (1080×1920)'),
      );
    } finally {
      setDownloadingStoryQr(false);
    }
  };

  const handleAdvanceStatus = (orderId: string, nextStatus: OrderStatus) => {
    setDemoOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o)),
    );
    notifyDemoSimulated(formatOrderStatusLabel(nextStatus, language));
  };

  const handleAddPosItem = (product: Product) => {
    setPosCart((prev) => {
      const idx = prev.findIndex((r) => r.product.id === product.id);
      if (idx >= 0) {
        return prev.map((r, i) => (i === idx ? { ...r, qty: r.qty + 1 } : r));
      }
      return [...prev, { product, qty: 1 }];
    });
    notifyDemoSimulated(product.name);
  };

  const handleRemovePosItem = (productId: string) => {
    setPosCart((prev) => prev.filter((r) => r.product.id !== productId));
  };

  const handleSimulateClockAction = () => {
    const nowTime = new Date().toLocaleTimeString(language === 'vi' ? 'vi-VN' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    if (!checkedInNow) {
      setAttendanceLogs((prev) => [
        {
          id: `att-sim-${Date.now()}`,
          staffName: tr('Khách trải nghiệm (Demo)', 'Sandbox Reviewer (Demo)'),
          role: 'manager',
          shift: 'Morning 08:30 – 14:30',
          checkInTime: nowTime,
          checkOutTime: '—',
          status: 'working',
          dateLabel: '31/12/2026',
        },
        ...prev,
      ]);
      setCheckedInNow(true);
      notifyDemoSimulated(tr('Đã chấm công vào ca', 'Shift check-in recorded'));
    } else {
      setAttendanceLogs((prev) =>
        prev.map((row, idx) =>
          idx === 0 ? { ...row, checkOutTime: nowTime, status: 'on_time' } : row,
        ),
      );
      setCheckedInNow(false);
      notifyDemoSimulated(tr('Đã chấm công ra ca', 'Shift check-out recorded'));
    }
  };

  const titleByPortal: Record<DemoPortalVariant, { vi: string; en: string }> = {
    admin: { vi: 'Cổng Quản trị (Sandbox Demo)', en: 'Admin Portal (Sandbox Demo)' },
    staff: { vi: 'Cổng Nhân viên Vận hành (Sandbox Demo)', en: 'Staff Portal (Sandbox Demo)' },
    pos: { vi: 'Quầy thu ngân POS (Sandbox Demo)', en: 'POS Terminal (Sandbox Demo)' },
    attendance: { vi: 'Chấm công Nhân sự (Sandbox Demo)', en: 'Attendance Portal (Sandbox Demo)' },
    affiliate: { vi: 'Bảng điều khiển KOL / CTV (Sandbox Demo)', en: 'Affiliate / KOL Portal (Sandbox Demo)' },
  };

  const activeTitle = titleByPortal[portal];

  return (
    <div className="min-h-screen bg-[#FAF8F4] text-[#141414] dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-[#E4E4E0] bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onExitToStore}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E0] bg-[#FAF8F4] px-3 text-xs font-semibold text-[#141414] hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-950 dark:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {tr('Về cửa hàng', 'Storefront')}
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-bold text-[#141414] dark:text-white">
                {tr(activeTitle.vi, activeTitle.en)}
              </h1>
              <p className="text-[11px] text-[#52525B] dark:text-zinc-400">
                {tr(
                  `${branding.brandName} · Dữ liệu mô phỏng cục bộ, không cần đăng nhập và không ghi vào Firestore.`,
                  `${branding.brandName} · Local showcase data. No credentials required and zero live database writes.`,
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {portal === 'admin' && (
              <>
                <button
                  type="button"
                  data-testid="admin-demo-cmdk-trigger"
                  onClick={() => setCommandPaletteOpen(true)}
                  className="inline-flex h-9 items-center gap-2 rounded-lg border border-zinc-300 bg-zinc-50 px-3 text-xs font-semibold text-zinc-800 transition-colors hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Tìm kiếm · ⌘K', 'Search · ⌘K')}</span>
                </button>
                <button
                  type="button"
                  data-testid="admin-demo-a4-trigger"
                  onClick={() => setA4ReportOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-900 bg-zinc-900 px-3 text-xs font-bold text-white transition-colors hover:bg-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tr('Báo cáo Điều hành A4', 'Executive A4 Report')}</span>
                </button>
              </>
            )}
            <PortalThemeToggle compact />
            <CurrencyToggle compact />
            <LanguageToggle compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-6 px-4 py-6 dark:bg-zinc-950 dark:text-zinc-100 sm:px-6 lg:px-10">
        {portal === 'admin' && (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-[#E4E4E0] pb-3 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setAdminViewTab('overview')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs transition-colors ${
                  adminViewTab === 'overview'
                    ? 'border border-zinc-900 bg-zinc-900 font-semibold text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border border-zinc-200 bg-white font-medium text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-100'
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('Tổng quan & Đơn hàng', 'Overview & Orders')}
              </button>
              <button
                type="button"
                onClick={() => setAdminViewTab('crm')}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs transition-colors ${
                  adminViewTab === 'crm'
                    ? 'border border-zinc-900 bg-zinc-900 font-semibold text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-950'
                    : 'border border-zinc-200 bg-white font-medium text-zinc-600 hover:border-zinc-400 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-100'
                }`}
              >
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {tr('Khách hàng & CRM (RFM)', 'CRM & Retention (RFM)')}
              </button>
            </div>

            {adminViewTab === 'crm' ? (
              <AdminCrmRfmSection orders={demoOrders} vouchers={[]} />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                    <p className="text-xs text-[#52525B] dark:text-zinc-400">{tr('Doanh thu 7 ngày', '7-Day Revenue')}</p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">{formatPrice(revenueStats.totalRevenue)}</p>
                  </div>
                  <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                    <p className="text-xs text-[#52525B] dark:text-zinc-400">{tr('Tổng đơn hàng', 'Total Orders')}</p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">{revenueStats.totalOrders}</p>
                  </div>
                  <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                    <p className="text-xs text-[#52525B] dark:text-zinc-400">{tr('Giá trị đơn TB', 'Avg. Order Value')}</p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">{formatPrice(revenueStats.avgOrder)}</p>
                  </div>
                  <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                    <p className="text-xs text-[#52525B] dark:text-zinc-400">{tr('Tỷ giá USD đang cấu hình', 'Configured USD Rate')}</p>
                    <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">
                      {branding.usdExchangeRate.toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US')}
                    </p>
                  </div>
                </div>

                <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-bold">
                      <TrendingUp className="h-4 w-4" aria-hidden="true" />
                      {tr('Biểu đồ doanh thu tuần (Demo)', 'Weekly Revenue Chart (Demo)')}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setA4ReportOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                        {tr('In Báo cáo A4', 'Print A4 Report')}
                      </button>
                      <button
                        type="button"
                        onClick={() => notifyDemoSimulated(tr('Đã mô phỏng xuất báo cáo CSV', 'Simulated CSV export'))}
                        className="rounded-lg border border-[#E4E4E0] px-3 py-1.5 text-xs font-semibold hover:border-[#141414] dark:border-zinc-700"
                      >
                        {tr('Xuất CSV (Mô phỏng)', 'Export CSV (Simulated)')}
                      </button>
                    </div>
                  </div>
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={DEMO_REVENUE_SERIES.map((item) => ({
                          label: language === 'en' ? item.dayEn : item.day,
                          revenue: item.revenue,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E0" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                        <YAxis
                          tick={{ fontSize: 11 }}
                          width={76}
                          tickFormatter={(v) => {
                            const num = Number(v);
                            if (num <= 0) return formatPrice(0);
                            if (num >= 1000000) return formatPrice(num).replace(/\.00$/, '');
                            return formatPrice(num);
                          }}
                        />
                        <Tooltip
                          formatter={(value) => formatPrice(Number(value))}
                          contentStyle={{
                            backgroundColor: 'var(--ops-surface)',
                            borderColor: 'var(--ops-border)',
                            borderRadius: '0.75rem',
                            color: 'var(--ops-ink)',
                          }}
                          itemStyle={{ color: 'var(--ops-ink)' }}
                          labelStyle={{ color: 'var(--ops-muted)' }}
                        />
                        <Bar dataKey="revenue" fill="#141414" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="overflow-hidden rounded-xl border border-[#E4E4E0] bg-white dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="border-b border-[#E4E4E0] px-5 py-4 dark:border-zinc-800">
                    <h2 className="text-sm font-bold">{tr('Đơn hàng gần đây (Dữ liệu đã ẩn PII)', 'Recent Orders (Anonymized Demo Data)')}</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#E4E4E0] bg-[#FAF8F4] text-[#52525B] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                        <tr>
                          <th className="px-4 py-3 font-semibold">{tr('Mã đơn', 'Order Code')}</th>
                          <th className="px-4 py-3 font-semibold">{tr('Khách hàng', 'Customer')}</th>
                          <th className="px-4 py-3 font-semibold">{tr('Trạng thái', 'Status')}</th>
                          <th className="px-4 py-3 text-right font-semibold">{tr('Tổng tiền', 'Total')}</th>
                          <th className="px-4 py-3 text-right font-semibold">{tr('Mô phỏng', 'Simulate')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECEAE4] dark:divide-zinc-800">
                        {demoOrders.map((order) => (
                          <tr key={order.id}>
                            <td className="px-4 py-3 font-mono font-semibold">{order.orderCode}</td>
                            <td className="px-4 py-3 text-[#52525B] dark:text-zinc-300">{order.customerName}</td>
                            <td className="px-4 py-3 font-medium">{formatOrderStatusLabel(order.status, language)}</td>
                            <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">{formatPrice(order.total)}</td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  handleAdvanceStatus(
                                    order.id,
                                    order.status === 'pending'
                                      ? 'confirmed'
                                      : order.status === 'confirmed'
                                        ? 'shipping'
                                        : 'delivered',
                                  )
                                }
                                className="rounded border border-[#E4E4E0] px-2.5 py-1 text-[11px] font-semibold hover:border-[#141414] dark:border-zinc-700"
                              >
                                {tr('Chuyển bước', 'Advance')}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}

            <AdminCommandPaletteModal
              open={commandPaletteOpen}
              onClose={() => setCommandPaletteOpen(false)}
              sections={adminCommandSections}
              orders={demoOrders}
              products={DEMO_SHOWCASE_PRODUCTS}
              employees={[]}
              affiliates={DEMO_AFFILIATES_FOR_REPORT}
              onSelectCommand={handleSelectAdminCommand}
            />

            <AdminExecutivePrintReportModal
              open={a4ReportOpen}
              onClose={() => setA4ReportOpen(false)}
              brandName={branding.brandName}
              hotline={branding.hotline}
              orders={demoOrders}
              products={DEMO_SHOWCASE_PRODUCTS}
              otRequests={DEMO_APPROVED_OT_RECORDS}
              payslips={DEMO_PAYSLIPS}
              affiliates={DEMO_AFFILIATES_FOR_REPORT}
              affiliatePayouts={DEMO_AFFILIATE_PAYOUTS}
            />
          </>
        )}

        {portal === 'staff' && (
          <section className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="mb-4 flex items-center gap-2 text-sm font-bold">
              <Package className="h-4 w-4" aria-hidden="true" />
              {tr('Hàng đợi đóng gói & bàn giao (Demo)', 'Fulfillment & Packing Queue (Demo)')}
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {demoOrders.map((order) => (
                <article
                  key={order.id}
                  className="rounded-xl border border-[#E4E4E0] bg-[#FAF8F4] p-4 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-sm font-bold">{order.orderCode}</span>
                    <span className="font-semibold text-[#141414] dark:text-zinc-200">
                      {formatOrderStatusLabel(order.status, language)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[#52525B] dark:text-zinc-400">
                    {order.items.map((it) => `${it.name} (${it.size}) ×${it.quantity}`).join(', ')}
                  </p>
                  <p className="mt-2 font-mono font-bold tabular-nums">{formatPrice(order.total)}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleAdvanceStatus(order.id, 'confirmed')}
                      className="rounded-lg border border-[#E4E4E0] bg-white px-3 py-1.5 font-semibold hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    >
                      {tr('Xác nhận đóng gói', 'Mark Packing')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdvanceStatus(order.id, 'shipping')}
                      className="rounded-lg bg-[#141414] px-3 py-1.5 font-semibold text-white hover:bg-[#2A2927] dark:bg-white dark:text-[#141414]"
                    >
                      {tr('Bàn giao vận chuyển', 'Hand to Carrier')}
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <div className="mt-6 border-t border-[#ECEAE4] pt-6 dark:border-zinc-800">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  {tr('Phân ca tuần & Đơn nghỉ phép / Đổi ca (Demo)', 'Weekly Shift Roster & Leave/Swap (Demo)')}
                </span>
                <button
                  type="button"
                  onClick={() => setDemoRosterCanManage((prev) => !prev)}
                  className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-bold text-zinc-800 hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {demoRosterCanManage
                    ? tr('Đang xem: Quản lý (Chỉnh sửa)', 'Viewing as: Manager (Editable)')
                    : tr('Đang xem: Nhân viên (Chỉ xem)', 'Viewing as: Staff (Read-only)')}
                </button>
              </div>
              <WeeklyShiftRosterPanel canManage={demoRosterCanManage} />
            </div>
          </section>
        )}

        {portal === 'pos' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold">{tr('Sản phẩm bán tại quầy (Demo)', 'Quick POS Catalog (Demo)')}</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDemoScannerOpen(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#141413] px-3 text-xs font-bold text-[#D9FF00] hover:bg-zinc-800"
                  >
                    <Barcode className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr('Quét mã vạch / QR', 'Scan Barcode / QR')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDemoOnline((prev) => !prev)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold ${
                      demoOnline
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200'
                        : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200'
                    }`}
                  >
                    {demoOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                    {demoOnline ? tr('Trực tuyến', 'Online') : tr('Ngoại tuyến', 'Offline')}
                  </button>
                  {demoOfflineQueue.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const syncedCount = demoOfflineQueue.length;
                        setDemoOfflineQueue([]);
                        setDemoOnline(true);
                        notifyDemoSimulated(
                          tr(
                            `Đã đồng bộ ${syncedCount} đơn ngoại tuyến (Demo)`,
                            `Synced ${syncedCount} offline order(s) (Demo)`,
                          ),
                        );
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-2.5 text-xs font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr(`Hàng đợi: ${demoOfflineQueue.length} · Đồng bộ`, `Queued: ${demoOfflineQueue.length} · Sync`)}
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {DEMO_SHOWCASE_PRODUCTS.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    data-testid={`pos-demo-product-${prod.sku}`}
                    onClick={() => handleAddPosItem(prod)}
                    className="flex items-start justify-between gap-3 rounded-xl border border-[#E4E4E0] bg-white p-4 text-left transition-colors hover:border-[#141414] dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-white"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-100">
                        {prod.name}
                      </p>
                      <p className="mt-1 font-mono text-xs text-zinc-600 dark:text-zinc-400">
                        {prod.sku} · {tr('Kho:', 'Stock:')} {prod.stock}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                      {formatPrice(prod.price)}
                    </span>
                  </button>
                ))}
              </div>
              <PosBarcodeScannerModal
                open={demoScannerOpen}
                onClose={() => setDemoScannerOpen(false)}
                products={DEMO_SHOWCASE_PRODUCTS}
                onProductScanned={(prod) => handleAddPosItem(prod)}
              />
            </section>

            <section className="space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <h2 className="flex items-center gap-2 text-sm font-bold">
                  <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                  {tr('Giỏ hàng POS', 'POS Cart')} ({posQty})
                </h2>
                <ul className="mt-3 divide-y divide-[#ECEAE4] text-xs dark:divide-zinc-800">
                  {posCart.map((row) => (
                    <li key={row.product.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="line-clamp-2 font-semibold leading-snug">{row.product.name}</p>
                        <p className="font-mono text-[#52525B] dark:text-zinc-400">
                          ×{row.qty} · {formatPrice(row.product.price)}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label={tr(`Xóa ${row.product.name}`, `Remove ${row.product.name}`)}
                        onClick={() => handleRemovePosItem(row.product.id)}
                        className="rounded p-1.5 text-[#52525B] hover:bg-red-50 hover:text-red-600 dark:text-zinc-400 dark:hover:bg-zinc-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 space-y-1.5 border-t border-[#E4E4E0] pt-3 text-xs dark:border-zinc-800">
                  <div className="flex justify-between">
                    <span>{tr('Tạm tính', 'Subtotal')}</span>
                    <span data-testid="pos-demo-subtotal" className="font-mono tabular-nums">
                      {posBreakdown.formattedSubtotal}
                    </span>
                  </div>
                  {posDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>{tr('Ưu đãi Pack', 'Pack Discount')}</span>
                      <span data-testid="pos-demo-discount" className="font-mono tabular-nums">
                        -{posBreakdown.formattedDiscountTotal}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 text-base font-bold">
                    <span>{tr('Thanh toán', 'Total')}</span>
                    <span data-testid="pos-demo-total" className="font-mono tabular-nums">
                      {posBreakdown.formattedTotal}
                    </span>
                  </div>
                </div>

                {/* Payment method & Quick Cash Tender / Dynamic VietQR */}
                <div className="mt-4 space-y-3 border-t border-[#E4E4E0] pt-3 dark:border-zinc-800">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPosPaymentMethod('cash')}
                      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-bold transition-colors ${
                        posPaymentMethod === 'cash'
                          ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                      }`}
                    >
                      <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                      {tr('Tiền mặt', 'Cash')}
                    </button>
                    <button
                      type="button"
                      data-testid="pos-demo-vietqr-tab"
                      onClick={() => setPosPaymentMethod('vietqr')}
                      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-bold transition-colors ${
                        posPaymentMethod === 'vietqr'
                          ? 'border-[#141413] bg-[#141413] text-[#D9FF00] dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                          : 'border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                      }`}
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      VietQR
                    </button>
                  </div>

                  {posPaymentMethod === 'cash' ? (
                    <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="pos-demo-cash-input"
                          className="text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                        >
                          {currency === 'USD'
                            ? tr('Khách đưa (USD):', 'Cash received (USD):')
                            : tr('Khách đưa (₫):', 'Cash received (VND):')}
                        </label>
                        <input
                          id="pos-demo-cash-input"
                          type="number"
                          min={0}
                          step={currency === 'USD' ? '0.01' : '1000'}
                          value={posCashGiven}
                          onChange={(e) => setPosCashGiven(e.target.value)}
                          placeholder={
                            currency === 'USD'
                              ? posBreakdown.total.toFixed(2)
                              : String(posTotal)
                          }
                          className="h-9 w-32 rounded-lg border border-zinc-300 bg-white px-2.5 text-right font-mono text-xs font-bold text-zinc-900 focus:border-[#1D4ED8] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-1.5" data-testid="pos-demo-quick-tender">
                        {(currency === 'USD'
                          ? [
                              { label: '$20', value: '20' },
                              { label: '$50', value: '50' },
                              { label: tr('Đủ tiền', 'Exact'), value: posBreakdown.total.toFixed(2) },
                            ]
                          : [
                              { label: '200K', value: '200000' },
                              { label: '500K', value: '500000' },
                              { label: tr('Đủ tiền', 'Exact'), value: String(posTotal) },
                            ]
                        ).map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setPosCashGiven(preset.value)}
                            className="h-8 rounded-lg border border-zinc-300 bg-white px-2 font-mono text-[11px] font-bold text-zinc-800 transition-colors hover:border-[#141413] hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-zinc-400"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between border-t border-zinc-200 pt-2 text-xs dark:border-zinc-800">
                        <span className="text-zinc-600 dark:text-zinc-400">
                          {tr('Tiền thừa trả khách:', 'Change due:')}
                        </span>
                        <span
                          data-testid="pos-demo-change-due"
                          className="font-mono text-sm font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums"
                        >
                          {posChangeDueDisplay}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div
                      data-testid="pos-demo-vietqr-panel"
                      className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 text-center dark:border-blue-500/35 dark:bg-blue-950/30"
                    >
                      <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                        {tr('Mã VietQR tự động theo đúng tổng tiền', 'Dynamic VietQR matching exact order total')}
                      </p>
                      {posVietQrUrl ? (
                        <img
                          src={posVietQrUrl}
                          alt="VietQR POS Demo"
                          className="mx-auto mt-2 h-36 w-36 rounded-lg border border-zinc-200 bg-white p-1"
                        />
                      ) : null}
                      <p className="mt-1.5 font-mono text-sm font-extrabold text-[#1D4ED8] dark:text-blue-300 tabular-nums">
                        {posBreakdown.formattedTotal}
                      </p>
                      <p className="text-[10px] text-zinc-600 dark:text-zinc-400">
                        {DEFAULT_SHOP_INFO.bankName} · {DEFAULT_SHOP_INFO.accountNumber}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!demoOnline && posCart.length > 0) {
                        const queuedOrder: OfflinePosOrder = {
                          idempotencyKey: generatePosIdempotencyKey(),
                          receiptCode: `POS-OFF-${demoOfflineQueue.length + 1}`,
                          items: posCart.map((r) => ({
                            productId: r.product.id,
                            name: r.product.name,
                            sku: r.product.sku,
                            color: r.product.colors?.[0]?.name || 'Đen',
                            size: r.product.sizes?.[0] || 'M',
                            quantity: r.qty,
                            unitPrice: r.product.price,
                          })),
                          subtotal: posSubtotal,
                          discount: posDiscount,
                          total: posTotal,
                          paymentMethod: posPaymentMethod,
                          customerPhone: '',
                          note: 'Demo offline order',
                          cashierName: 'Demo Cashier',
                          createdAt: new Date().toISOString(),
                          attempts: 0,
                        };
                        setDemoOfflineQueue((prev) => [queuedOrder, ...prev]);
                        notifyDemoSimulated(
                          tr('Đã lưu tạm đơn ngoại tuyến & mở bill K80', 'Queued offline order & opened K80 receipt'),
                        );
                      } else {
                        notifyDemoSimulated(tr('Xem trước bill K80', 'K80 receipt preview'));
                      }
                      setPreviewDoc('k80');
                    }}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#E4E4E0] text-xs font-semibold hover:border-[#141414] dark:border-zinc-700"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    {demoOnline ? tr('Xem bill K80', 'K80 Preview') : tr('Lưu ngoại tuyến & In K80', 'Queue & Print K80')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewDoc(previewDoc === 'a6' ? 'none' : 'a6');
                      notifyDemoSimulated(tr('Xem trước tem A6', 'A6 label preview'));
                    }}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#141414] text-xs font-semibold text-white hover:bg-[#2A2927] dark:bg-white dark:text-[#141414]"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    {tr('Xem tem A6', 'A6 Label')}
                  </button>
                </div>
              </div>

              {previewDoc === 'k80' && (
                <div className="mx-auto max-w-[300px] rounded-lg border border-dashed border-zinc-400 bg-white p-4 font-mono text-[11px] text-black">
                  <p className="text-center font-bold">{branding.brandName}</p>
                  <p className="text-center text-[10px]">{branding.address}</p>
                  <p className="my-2 border-t border-dashed border-zinc-400" />
                  <p className="text-center font-bold">{tr('HÓA ĐƠN BÁN HÀNG (K80 DEMO)', 'SALES RECEIPT (K80 DEMO)')}</p>
                  <p className="mt-1">{tr('Mã đơn:', 'Order:')} SOI-POS-DEMO</p>
                  <p className="my-2 border-t border-dashed border-zinc-400" />
                  {posCart.map((r) => (
                    <div key={r.product.id} className="flex justify-between">
                      <span className="truncate pr-2">
                        {r.qty}x {r.product.name}
                      </span>
                      <span className="tabular-nums">{formatPrice(r.product.price * r.qty)}</span>
                    </div>
                  ))}
                  <p className="my-2 border-t border-dashed border-zinc-400" />
                  <div className="flex justify-between font-bold">
                    <span>{tr('TỔNG', 'TOTAL')}</span>
                    <span className="tabular-nums">{posBreakdown.formattedTotal}</span>
                  </div>
                </div>
              )}

              {previewDoc === 'a6' && (
                <div className="mx-auto max-w-[340px] rounded-lg border-2 border-black bg-white p-4 font-mono text-[11px] text-black">
                  <div className="flex justify-between border-b border-black pb-2">
                    <span className="font-bold">{branding.brandName}</span>
                    <span className="font-bold">A6 · GHN</span>
                  </div>
                  <p className="mt-2 font-bold">{tr('MÃ VẬN ĐƠN:', 'WAYBILL:')} GHN-DEMO8812</p>
                  <p className="mt-1">{tr('Người nhận:', 'Recipient:')} Demo Buyer A (***0088)</p>
                  <p>{tr('Địa chỉ:', 'Address:')} ***, District 1, HCMC</p>
                  <div className="mt-3 border-t border-black pt-2 text-center font-bold">
                    COD: {posBreakdown.formattedTotal}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {portal === 'attendance' && (
          <section className="space-y-4 rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold">
                  <Clock className="h-4 w-4" aria-hidden="true" />
                  {tr('Bảng chấm công ca làm (Demo)', 'Shift Attendance Log (Demo)')}
                </h2>
                <p className="mt-0.5 text-xs text-[#52525B] dark:text-zinc-400">
                  {tr('Nhấn nút để mô phỏng chấm công vào/ra ca.', 'Click below to simulate checking in or out of a shift.')}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSimulateClockAction}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#141414] px-4 text-xs font-semibold text-white hover:bg-[#2A2927] dark:bg-white dark:text-[#141414]"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                {checkedInNow ? tr('Mô phỏng Ra ca', 'Simulate Check Out') : tr('Mô phỏng Vào ca', 'Simulate Check In')}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E4E4E0] bg-[#FAF8F4] text-[#52525B] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{tr('Nhân sự', 'Staff')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Vai trò', 'Role')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Ca làm', 'Shift')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Vào ca', 'In')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Ra ca', 'Out')}</th>
                    <th className="px-4 py-3 font-semibold">{tr('Trạng thái', 'Status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE4] dark:divide-zinc-800">
                  {attendanceLogs.map((row) => (
                    <tr key={row.id}>
                      <td className="px-4 py-3 font-semibold">{row.staffName}</td>
                      <td className="px-4 py-3">{localizeAttendanceRole(row.role, language)}</td>
                      <td className="px-4 py-3">{row.shift}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{row.checkInTime}</td>
                      <td className="px-4 py-3 font-mono tabular-nums">{row.checkOutTime}</td>
                      <td className="px-4 py-3">
                        {row.status === 'on_time'
                          ? tr('Đúng giờ', 'On Time')
                          : row.status === 'late'
                            ? tr('Đi muộn', 'Late')
                            : tr('Đang làm', 'On Shift')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-[#ECEAE4] pt-5 dark:border-zinc-800">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  {tr('Lịch phân ca tuần & Đơn nghỉ phép / Đổi ca', 'Weekly Shift Roster & Leave/Swap')}
                </span>
                <button
                  type="button"
                  onClick={() => setDemoRosterCanManage((prev) => !prev)}
                  className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-bold text-zinc-800 hover:border-[#141414] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  {demoRosterCanManage
                    ? tr('Đang xem: Quản lý (Chỉnh sửa)', 'Viewing as: Manager (Editable)')
                    : tr('Đang xem: Nhân viên (Chỉ xem)', 'Viewing as: Staff (Read-only)')}
                </button>
              </div>
              <WeeklyShiftRosterPanel canManage={demoRosterCanManage} />
            </div>
          </section>
        )}

        {portal === 'affiliate' && (
          <section className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <p className="text-xs text-[#52525B] dark:text-zinc-400">{tr('Lượt nhấp (Demo)', 'Clicks (Demo)')}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">1,428</p>
              </div>
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <p className="text-xs text-[#52525B] dark:text-zinc-400">{tr('Doanh số giới thiệu', 'Attributed Revenue')}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">{formatPrice(1680200)}</p>
              </div>
              <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <p className="text-xs text-[#52525B] dark:text-zinc-400">{tr('Hoa hồng tích lũy (10%)', 'Accrued Commission (10%)')}</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">{formatPrice(168020)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* 1-Tap Creator Card */}
              <div
                data-testid="kol-demo-creator-card"
                className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-7"
              >
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-500 dark:text-zinc-400">
                        {tr('THẺ ĐỐI TÁC SÁNG TẠO 1 CHẠM', '1-TAP CREATOR CARD')}
                      </p>
                      <h2 className="mt-1 text-base font-bold text-zinc-900 dark:text-zinc-100">
                        {tr('Chia sẻ link cá nhân, mã voucher & Story QR', 'Share Personal Link, Voucher & Story QR')}
                      </h2>
                    </div>

                    <div className="space-y-2">
                      <div>
                        <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                          {tr('Liên kết giới thiệu cá nhân', 'Personal referral link')}
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <code className="min-w-0 flex-1 truncate rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
                            {creatorReferralUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                creatorReferralUrl,
                                tr('Đã sao chép liên kết giới thiệu', 'Referral link copied'),
                              )
                            }
                            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            {tr('Sao chép', 'Copy')}
                          </button>
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                          {tr('Mã voucher riêng (Giảm 10%)', 'Personal voucher code (10% off)')}
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <span className="inline-flex h-9 items-center rounded-lg border border-zinc-300 bg-zinc-50 px-3.5 font-mono text-sm font-extrabold tracking-wider text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
                            {creatorCode}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                creatorCode,
                                tr('Đã sao chép mã voucher DEMO10', 'Voucher code DEMO10 copied'),
                              )
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-xs font-semibold text-zinc-800 hover:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            {tr('Copy mã', 'Copy Code')}
                          </button>
                          <button
                            type="button"
                            data-testid="kol-demo-download-qr"
                            disabled={downloadingStoryQr}
                            onClick={() => void handleDownloadStoryQr()}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            {downloadingStoryQr
                              ? tr('Đang tạo PNG...', 'Generating PNG...')
                              : tr('Tải Story QR', 'Download Story QR')}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-center rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950">
                    {creatorQrDataUrl ? (
                      <img
                        src={creatorQrDataUrl}
                        alt={`QR ${creatorCode}`}
                        className="h-32 w-32 rounded-lg border border-zinc-200 bg-white p-1"
                      />
                    ) : (
                      <div className="flex h-32 w-32 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-400">
                        <QrCode className="h-8 w-8" aria-hidden="true" />
                      </div>
                    )}
                    <span className="mt-2 font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
                      {creatorCode} · 9:16 PNG
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Top Creators Leaderboard */}
              <div
                data-testid="kol-demo-leaderboard"
                className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-zinc-800">
                  <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    <Trophy className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    {tr('Bảng xếp hạng Top Creators', 'Top Creators Leaderboard')}
                  </h2>
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    {tr('Tháng 12', 'Dec 2026')}
                  </span>
                </div>
                <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
                  {DEMO_CREATOR_LEADERBOARD.map((creator) => {
                    const isCurrentDemo = creator.code === creatorCode;
                    return (
                      <li
                        key={creator.code}
                        className={`flex items-center justify-between gap-3 py-2.5 text-xs ${
                          isCurrentDemo
                            ? '-mx-2 rounded-lg bg-blue-50/70 px-2 dark:bg-blue-950/40'
                            : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                              creator.rank === 1
                                ? 'bg-[#141413] text-[#D9FF00] dark:bg-zinc-100 dark:text-zinc-900'
                                : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                            }`}
                          >
                            {creator.rank}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-bold text-zinc-900 dark:text-zinc-100">
                                {creator.name}
                              </span>
                              <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[9px] font-bold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                                {tr(creator.tierVi, creator.tierEn)}
                              </span>
                            </div>
                            <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                              {creator.handle} · {creator.orders} {tr('đơn', 'orders')}
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono tabular-nums">
                          <p className="font-bold text-zinc-900 dark:text-zinc-100">
                            {formatPrice(creator.revenueVnd)}
                          </p>
                          <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            +{formatPrice(creator.commissionVnd)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            <div className="rounded-xl border border-[#E4E4E0] bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E0] pb-4 dark:border-zinc-800">
                <div>
                  <h2 className="text-sm font-bold">{tr('Lịch sử đơn hoa hồng (Demo)', 'Commission Ledger (Demo)')}</h2>
                  <p className="mt-0.5 text-xs text-[#52525B] dark:text-zinc-400">
                    {tr('Mã giới thiệu mẫu:', 'Sample referral code:')}{' '}
                    <code className="font-mono font-semibold">{creatorCode}</code>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      creatorReferralUrl,
                      tr('Đã sao chép liên kết giới thiệu mẫu', 'Sample referral link copied'),
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E0] px-3 text-xs font-semibold hover:border-[#141414] dark:border-zinc-700"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {tr('Sao chép link mẫu', 'Copy Sample Link')}
                </button>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#E4E4E0] bg-[#FAF8F4] text-[#52525B] dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{tr('Mã đơn', 'Order')}</th>
                      <th className="px-4 py-3 font-semibold">{tr('Ngày', 'Date')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{tr('Giá trị đơn', 'Order Total')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{tr('Hoa hồng', 'Commission')}</th>
                      <th className="px-4 py-3 font-semibold">{tr('Trạng thái', 'Status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE4] dark:divide-zinc-800">
                    {DEMO_KOL_COMMISSIONS.map((row) => (
                      <tr key={row.orderCode}>
                        <td className="px-4 py-3 font-mono font-semibold">{row.orderCode}</td>
                        <td className="px-4 py-3">{row.dateLabel}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">{formatPrice(row.orderTotalVnd)}</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                          {formatPrice(row.commissionVnd)}
                        </td>
                        <td className="px-4 py-3">
                          {row.status === 'unlocked'
                            ? tr('Sẵn sàng rút', 'Unlocked')
                            : row.status === 'holding'
                              ? tr('Đang đối soát', 'Holding')
                              : tr('Chờ xác nhận', 'Pending')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
