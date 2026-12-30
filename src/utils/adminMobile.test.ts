import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_MOBILE_MORE_ORDER,
  ADMIN_MOBILE_PRIMARY_IDS,
  ADMIN_MOBILE_SCROLL_TAB_ORDER,
  buildAdminMobileScrollTabs,
  countOrdersByStatus,
  getAdminBottomTabShortLabel,
  getOrderStatusBadgeClass,
  ORDER_STATUS_SHORT_LABELS,
  ORDER_STATUS_TAB_ORDER,
  partitionMobileBottomNav,
  pickAdminMobileBottomTabs,
  shouldShowAdminStatusBarOnMobile,
  STAFF_MOBILE_MORE_ORDER,
  STAFF_MOBILE_PRIMARY_IDS,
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
  assert.equal(getAdminBottomTabShortLabel('products', 'Sản phẩm & Kho'), 'Kho');
  assert.equal(getAdminBottomTabShortLabel('support', 'Tin nhắn hỗ trợ'), 'Chat');
  assert.equal(getAdminBottomTabShortLabel('custom', 'Khác'), 'Khác');
});

test('buildAdminMobileScrollTabs orders all permitted tabs and provides concise 1-line labels', () => {
  const items = [
    { id: 'shop', label: 'Cài đặt shop' },
    { id: 'kol', label: 'KOL / CTV' },
    { id: 'orders', label: 'Đơn hàng' },
    { id: 'analytics', label: 'Tổng quan & Lãi lỗ' },
    { id: 'products', label: 'Sản phẩm & Kho' },
    { id: 'pos', label: 'Bán tại quầy (POS)' },
    { id: 'custom_extra', label: 'Mục riêng' },
  ];
  const ordered = buildAdminMobileScrollTabs(items);
  assert.deepEqual(
    ordered.map((i) => i.id),
    ['analytics', 'orders', 'products', 'pos', 'kol', 'shop', 'custom_extra'],
  );
  for (const sectionId of ADMIN_MOBILE_SCROLL_TAB_ORDER) {
    const shortLabel = getAdminBottomTabShortLabel(sectionId, 'Fallback');
    assert.notEqual(shortLabel, 'Fallback');
    assert.ok(shortLabel.length <= 12, `Label "${shortLabel}" should be compact for mobile tab`);
  }
});

test('partitionMobileBottomNav splits Admin nav into 4 fixed primary slots plus ordered More sheet items', () => {
  const allItems = ADMIN_MOBILE_SCROLL_TAB_ORDER.map((id) => ({ id }));
  const { primaryItems, moreItems } = partitionMobileBottomNav(
    allItems,
    ADMIN_MOBILE_PRIMARY_IDS,
    ADMIN_MOBILE_MORE_ORDER,
  );
  assert.deepEqual(
    primaryItems.map((i) => i.id),
    ['analytics', 'orders', 'products', 'hr'],
  );
  assert.deepEqual(
    moreItems.slice(0, 9).map((i) => i.id),
    ['pos', 'returns', 'uniforms', 'notifications', 'vouchers', 'crm', 'kol', 'support', 'shop'],
  );
  assert.equal(primaryItems.length + moreItems.length, allItems.length);
});

test('partitionMobileBottomNav splits Staff nav into 4 fixed primary slots plus ordered More sheet items', () => {
  const staffItems = [
    { id: 'analytics' },
    { id: 'orders' },
    { id: 'pos' },
    { id: 'returns' },
    { id: 'uniforms' },
    { id: 'vouchers' },
    { id: 'products' },
    { id: 'hr' },
  ];
  const { primaryItems, moreItems } = partitionMobileBottomNav(
    staffItems,
    STAFF_MOBILE_PRIMARY_IDS,
    STAFF_MOBILE_MORE_ORDER,
  );
  assert.deepEqual(
    primaryItems.map((i) => i.id),
    ['orders', 'pos', 'products', 'hr'],
  );
  assert.deepEqual(
    moreItems.map((i) => i.id),
    ['analytics', 'returns', 'uniforms', 'vouchers'],
  );
});

test('shouldShowAdminStatusBarOnMobile only shows full status bar on Tổng quan and Cài đặt', () => {
  assert.equal(shouldShowAdminStatusBarOnMobile('analytics'), true);
  assert.equal(shouldShowAdminStatusBarOnMobile('shop'), true);
  assert.equal(shouldShowAdminStatusBarOnMobile('orders'), false);
  assert.equal(shouldShowAdminStatusBarOnMobile('products'), false);
  assert.equal(shouldShowAdminStatusBarOnMobile('hr'), false);
});
