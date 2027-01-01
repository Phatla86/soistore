import type { Order, OrderStatus } from '../types';

export const ORDER_STATUS_SHORT_LABELS: Record<OrderStatus, string> = {
  pending: 'Chờ XN',
  confirmed: 'Đã XN',
  shipping: 'Đang giao',
  delivered: 'Hoàn tất',
  cancelled: 'Đã hủy',
};

export const ORDER_STATUS_SHORT_LABELS_EN: Record<OrderStatus, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipping: 'Shipping',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

export function getOrderStatusShortLabel(status: OrderStatus, language: 'vi' | 'en' = 'vi'): string {
  return language === 'en' ? ORDER_STATUS_SHORT_LABELS_EN[status] : ORDER_STATUS_SHORT_LABELS[status];
}

export const ORDER_STATUS_TAB_ORDER: Array<'all' | OrderStatus> = [
  'all',
  'pending',
  'confirmed',
  'shipping',
  'delivered',
  'cancelled',
];

export type OrderStatusCounts = Record<'all' | OrderStatus, number>;

export function countOrdersByStatus(orders: Pick<Order, 'status'>[]): OrderStatusCounts {
  const counts: OrderStatusCounts = {
    all: orders.length,
    pending: 0,
    confirmed: 0,
    shipping: 0,
    delivered: 0,
    cancelled: 0,
  };
  for (const order of orders) {
    if (order.status in counts) {
      counts[order.status] += 1;
    }
  }
  return counts;
}

export function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'border-slate-200 bg-white text-slate-700';
    case 'confirmed':
      return 'border-slate-200 bg-white text-slate-700';
    case 'shipping':
      return 'border-slate-200 bg-white text-slate-700';
    case 'delivered':
      return 'border-slate-200 bg-white text-slate-800';
    case 'cancelled':
      return 'border-slate-200 bg-white text-slate-500';
  }
}

export function getOrderStatusDotClass(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'bg-amber-500';
    case 'confirmed':
      return 'bg-blue-600';
    case 'shipping':
      return 'bg-indigo-500';
    case 'delivered':
      return 'bg-emerald-600';
    case 'cancelled':
      return 'bg-rose-500';
  }
}

export const ADMIN_MOBILE_SCROLL_TAB_ORDER: readonly string[] = [
  'analytics',
  'orders',
  'products',
  'pos',
  'returns',
  'uniforms',
  'notifications',
  'vouchers',
  'crm',
  'hr',
  'kol',
  'support',
  'gift_cards',
  'homepage',
  'articles',
  'reviews',
  'checklist',
  'extensions',
  'audit',
  'shop',
];

export function pickAdminMobileBottomTabs<T extends { id: string }>(
  navItems: T[],
  preferredIds: readonly string[] = ['analytics', 'orders', 'products', 'support'],
): T[] {
  const byId = new Map(navItems.map((item) => [item.id, item]));
  const picked: T[] = [];
  for (const id of preferredIds) {
    const found = byId.get(id);
    if (found) picked.push(found);
  }
  return picked;
}

export function buildAdminMobileScrollTabs<T extends { id: string }>(
  navItems: T[],
  preferredOrder: readonly string[] = ADMIN_MOBILE_SCROLL_TAB_ORDER,
): T[] {
  const byId = new Map(navItems.map((item) => [item.id, item]));
  const ordered: T[] = [];
  const seen = new Set<string>();
  for (const id of preferredOrder) {
    const found = byId.get(id);
    if (found && !seen.has(id)) {
      ordered.push(found);
      seen.add(id);
    }
  }
  for (const item of navItems) {
    if (!seen.has(item.id)) {
      ordered.push(item);
      seen.add(item.id);
    }
  }
  return ordered;
}

export const ADMIN_MOBILE_PRIMARY_IDS: readonly string[] = [
  'analytics',
  'orders',
  'products',
  'hr',
];

export const ADMIN_MOBILE_MORE_ORDER: readonly string[] = [
  'pos',
  'returns',
  'uniforms',
  'notifications',
  'vouchers',
  'crm',
  'kol',
  'support',
  'shop',
  'homepage',
  'gift_cards',
  'articles',
  'reviews',
  'checklist',
  'extensions',
  'audit',
];

export const STAFF_MOBILE_PRIMARY_IDS: readonly string[] = [
  'orders',
  'pos',
  'products',
  'hr',
];

export const STAFF_MOBILE_MORE_ORDER: readonly string[] = [
  'analytics',
  'returns',
  'uniforms',
  'vouchers',
  'support',
  'crm',
  'notifications',
  'kol',
  'gift_cards',
  'articles',
  'reviews',
  'checklist',
  'extensions',
  'audit',
  'shop',
];

export function shouldShowAdminStatusBarOnMobile(section: string): boolean {
  return section === 'analytics' || section === 'shop';
}

export function partitionMobileBottomNav<T extends { id: string }>(
  navItems: T[],
  primaryIds: readonly string[],
  moreOrder: readonly string[],
  maxPrimary = 4,
): { primaryItems: T[]; moreItems: T[] } {
  const byId = new Map(navItems.map((item) => [item.id, item]));
  const primaryItems: T[] = [];
  const picked = new Set<string>();

  for (const id of primaryIds) {
    if (primaryItems.length >= maxPrimary) break;
    const found = byId.get(id);
    if (found && !picked.has(id)) {
      primaryItems.push(found);
      picked.add(id);
    }
  }

  // If role has fewer than maxPrimary of the preferred tabs, backfill from remaining items
  if (primaryItems.length < maxPrimary) {
    for (const item of navItems) {
      if (primaryItems.length >= maxPrimary) break;
      if (!picked.has(item.id)) {
        primaryItems.push(item);
        picked.add(item.id);
      }
    }
  }

  const moreItems: T[] = [];
  for (const id of moreOrder) {
    const found = byId.get(id);
    if (found && !picked.has(id)) {
      moreItems.push(found);
      picked.add(id);
    }
  }
  for (const item of navItems) {
    if (!picked.has(item.id)) {
      moreItems.push(item);
      picked.add(item.id);
    }
  }

  return { primaryItems, moreItems };
}

export function getAdminBottomTabShortLabel(
  sectionId: string,
  fallbackLabel: string,
  language: 'vi' | 'en' = 'vi',
): string {
  if (language === 'en') {
    switch (sectionId) {
      case 'analytics':
        return 'Overview';
      case 'orders':
        return 'Orders';
      case 'products':
        return 'Stock';
      case 'pos':
        return 'POS';
      case 'returns':
        return 'Returns';
      case 'uniforms':
        return 'Uniforms';
      case 'notifications':
        return 'Alerts';
      case 'vouchers':
        return 'Promos';
      case 'gift_cards':
        return 'Gifts';
      case 'crm':
        return 'Clients';
      case 'hr':
        return 'Team';
      case 'kol':
        return 'KOL';
      case 'support':
        return 'Chat';
      case 'homepage':
        return 'Home';
      case 'articles':
        return 'Journal';
      case 'reviews':
        return 'Reviews';
      case 'checklist':
        return 'Tasks';
      case 'extensions':
        return 'Add-ons';
      case 'audit':
        return 'Audit';
      case 'shop':
        return 'Settings';
      default:
        return fallbackLabel;
    }
  }
  switch (sectionId) {
    case 'analytics':
      return 'Tổng quan';
    case 'orders':
      return 'Đơn hàng';
    case 'products':
      return 'Kho';
    case 'pos':
      return 'POS';
    case 'returns':
      return 'Đổi trả';
    case 'uniforms':
      return 'Đồng phục';
    case 'notifications':
      return 'Nhắc hàng';
    case 'vouchers':
      return 'Voucher';
    case 'gift_cards':
      return 'Thẻ quà';
    case 'crm':
      return 'Khách hàng';
    case 'hr':
      return 'Nhân sự';
    case 'kol':
      return 'KOL';
    case 'support':
      return 'Chat';
    case 'homepage':
      return 'Trang chủ';
    case 'articles':
      return 'Tạp chí';
    case 'reviews':
      return 'Đánh giá';
    case 'checklist':
      return 'Checklist';
    case 'extensions':
      return 'Mở rộng';
    case 'audit':
      return 'Nhật ký';
    case 'shop':
      return 'Cài đặt';
    default:
      return fallbackLabel;
  }
}
