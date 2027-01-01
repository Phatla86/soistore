export type KolDashboardTabId = 'overview' | 'orders' | 'payout' | 'mediakit' | 'settings';

export interface KolNavItemDefinition {
  id: KolDashboardTabId;
  label: string;
  shortLabel: string;
  description: string;
  keywords: string[];
}

export const KOL_NAV_ITEMS: readonly KolNavItemDefinition[] = [
  {
    id: 'overview',
    label: 'Tổng quan',
    shortLabel: 'Tổng quan',
    description: 'Hồ sơ mã KOL, Link gắn Bio, QR & Ví hoa hồng',
    keywords: ['tong quan', 'bio', 'qr', 'link', 'vi', 'kpi', 'thong bao'],
  },
  {
    id: 'orders',
    label: 'Đơn hàng',
    shortLabel: 'Đơn hàng',
    description: 'Đơn chuyển đổi, trạng thái duyệt & hoa hồng từng đơn',
    keywords: ['don hang', 'chuyen doi', 'hoa hong', 'bang xep hang', 'order'],
  },
  {
    id: 'payout',
    label: 'Rút tiền',
    shortLabel: 'Rút tiền',
    description: 'Gửi yêu cầu rút tiền, ngân hàng & lịch sử thanh toán',
    keywords: ['rut tien', 'thanh toan', 'ngan hang', 'doi soat', 'payout'],
  },
  {
    id: 'mediakit',
    label: 'Media Kit',
    shortLabel: 'Media',
    description: 'Kho ảnh/video quảng bá & mẫu caption tự động gắn link',
    keywords: ['media', 'kit', 'caption', 'anh', 'video', 'mau'],
  },
  {
    id: 'settings',
    label: 'Cài đặt',
    shortLabel: 'Cài đặt',
    description: 'Hạng đối tác, xuất sao kê CSV, tạo mã & đổi mật khẩu',
    keywords: ['cai dat', 'hang', 'csv', 'sao ke', 'mat khau', 'ho so', 'tao ma'],
  },
] as const;

export function normalizeKolTab(raw: string | null | undefined): KolDashboardTabId {
  const cleaned = (raw || '').trim().toLowerCase();
  if (cleaned === 'orders' || cleaned === 'don-hang') return 'orders';
  if (cleaned === 'payout' || cleaned === 'withdraw' || cleaned === 'rut-tien') return 'payout';
  if (cleaned === 'mediakit' || cleaned === 'media-kit' || cleaned === 'media') return 'mediakit';
  if (cleaned === 'settings' || cleaned === 'profile' || cleaned === 'cai-dat') return 'settings';
  return 'overview';
}

function stripVietnameseAccents(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function filterKolNavItems(query: string): KolNavItemDefinition[] {
  const normalized = stripVietnameseAccents(query.trim());
  if (!normalized) return [...KOL_NAV_ITEMS];
  return KOL_NAV_ITEMS.filter((item) => {
    const haystack = stripVietnameseAccents(
      `${item.label} ${item.shortLabel} ${item.description} ${item.keywords.join(' ')}`,
    );
    return haystack.includes(normalized);
  });
}

export function resolveKolTabBadge(
  tabId: KolDashboardTabId,
  counts: {
    ordersCount: number;
    pendingPayoutsCount: number;
    mediaKitCount: number;
    notificationsCount: number;
  },
): number {
  if (tabId === 'orders') return Math.max(0, counts.ordersCount);
  if (tabId === 'payout') return Math.max(0, counts.pendingPayoutsCount);
  if (tabId === 'mediakit') return Math.max(0, counts.mediaKitCount);
  if (tabId === 'overview') return Math.max(0, counts.notificationsCount);
  return 0;
}

const KOL_TAB_LABELS_EN: Record<KolDashboardTabId, { label: string; shortLabel: string }> = {
  overview: { label: 'Overview', shortLabel: 'Overview' },
  orders: { label: 'Orders', shortLabel: 'Orders' },
  payout: { label: 'Payouts', shortLabel: 'Payouts' },
  mediakit: { label: 'Media Kit', shortLabel: 'Media' },
  settings: { label: 'Settings', shortLabel: 'Settings' },
};

export function getKolTabLabel(
  tabId: KolDashboardTabId,
  language: 'vi' | 'en' = 'vi',
  short = false,
): string {
  if (language === 'en') {
    return short ? KOL_TAB_LABELS_EN[tabId].shortLabel : KOL_TAB_LABELS_EN[tabId].label;
  }
  const found = KOL_NAV_ITEMS.find((item) => item.id === tabId);
  if (!found) return tabId;
  return short ? found.shortLabel : found.label;
}
