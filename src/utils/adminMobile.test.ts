import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countOrdersByStatus,
  getAdminBottomTabShortLabel,
  getOrderStatusBadgeClass,
  ORDER_STATUS_SHORT_LABELS,
  ORDER_STATUS_TAB_ORDER,
  pickAdminMobileBottomTabs,
} from './adminMobile';

test('countOrdersByStatus aggregates all order statuses accurately', () => {
  const counts = countOrdersByStatus([
    { status: 'pending' },
    { status: 'pending' },
    { status: 'confirmed' },
    { status: 'shipping' },
    { status: 'delivered' },
    { status: 'cancelled' },
  ]);
  assert.deepEqual(counts, {
    all: 6,
    pending: 2,
    confirmed: 1,
    shipping: 1,
    delivered: 1,
    cancelled: 1,
  });
});

test('ORDER_STATUS_TAB_ORDER covers all plus every short status label', () => {
  assert.equal(ORDER_STATUS_TAB_ORDER[0], 'all');
  for (const key of ORDER_STATUS_TAB_ORDER) {
    if (key === 'all') continue;
    assert.ok(ORDER_STATUS_SHORT_LABELS[key].length > 0);
    assert.ok(getOrderStatusBadgeClass(key).includes('border-'));
  }
});

test('pickAdminMobileBottomTabs preserves role-filtered tabs in priority order', () => {
  const items = [
    { id: 'orders', label: 'Quản lý đơn hàng' },
    { id: 'support', label: 'Tin nhắn hỗ trợ' },
    { id: 'shop', label: 'Thông tin shop' },
  ];
  const picked = pickAdminMobileBottomTabs(items);
  assert.deepEqual(
    picked.map((i) => i.id),
    ['orders', 'support'],
  );
  assert.equal(getAdminBottomTabShortLabel('orders', 'Quản lý đơn hàng'), 'Đơn hàng');
  assert.equal(getAdminBottomTabShortLabel('support', 'Tin nhắn hỗ trợ'), 'Chat');
  assert.equal(getAdminBottomTabShortLabel('custom', 'Khác'), 'Khác');
});
