import type { Order, OrderStatus } from '../types';

export const ORDER_STATUS_SHORT_LABELS: Record<OrderStatus, string> = {
  pending: 'Chờ XN',
  confirmed: 'Đã XN',
  shipping: 'Đang giao',
  delivered: 'Hoàn tất',
  cancelled: 'Đã hủy',
};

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
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'confirmed':
      return 'border-blue-200 bg-blue-50 text-[#1D4ED8]';
    case 'shipping':
      return 'border-indigo-200 bg-indigo-50 text-indigo-700';
    case 'delivered':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'cancelled':
      return 'border-red-200 bg-red-50 text-red-700';
  }
}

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

export function getAdminBottomTabShortLabel(sectionId: string, fallbackLabel: string): string {
  switch (sectionId) {
    case 'analytics':
      return 'Tổng quan';
    case 'orders':
      return 'Đơn hàng';
    case 'products':
      return 'Kho hàng';
    case 'support':
      return 'Chat';
    default:
      return fallbackLabel;
  }
}
