import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterKolNavItems,
  KOL_NAV_ITEMS,
  normalizeKolTab,
  resolveKolTabBadge,
} from './kolTabs';

test('KOL_NAV_ITEMS defines the 5 requested KOL portal tabs with compact labels', () => {
  assert.deepEqual(
    KOL_NAV_ITEMS.map((t) => t.id),
    ['overview', 'orders', 'payout', 'mediakit', 'settings'],
  );
  assert.deepEqual(
    KOL_NAV_ITEMS.map((t) => t.label),
    ['Tổng quan', 'Đơn hàng', 'Rút tiền', 'Media Kit', 'Cài đặt'],
  );
  assert.deepEqual(
    KOL_NAV_ITEMS.map((t) => t.shortLabel),
    ['Tổng quan', 'Đơn hàng', 'Rút tiền', 'Media', 'Cài đặt'],
  );
  for (const item of KOL_NAV_ITEMS) {
    assert.ok(item.shortLabel.length <= 12, `Short label "${item.shortLabel}" should fit mobile bottom nav`);
  }
});

test('normalizeKolTab maps aliases and falls back to overview', () => {
  assert.equal(normalizeKolTab('orders'), 'orders');
  assert.equal(normalizeKolTab('rut-tien'), 'payout');
  assert.equal(normalizeKolTab('media-kit'), 'mediakit');
  assert.equal(normalizeKolTab('profile'), 'settings');
  assert.equal(normalizeKolTab('unknown'), 'overview');
  assert.equal(normalizeKolTab(null), 'overview');
});

test('filterKolNavItems matches Vietnamese and ASCII queries accurately', () => {
  assert.equal(filterKolNavItems('').length, 5);
  assert.deepEqual(
    filterKolNavItems('rút tiền').map((i) => i.id),
    ['payout'],
  );
  assert.deepEqual(
    filterKolNavItems('csv').map((i) => i.id),
    ['settings'],
  );
  assert.deepEqual(
    filterKolNavItems('caption').map((i) => i.id),
    ['mediakit'],
  );
});

test('resolveKolTabBadge returns safe non-negative counts per tab', () => {
  const counts = {
    ordersCount: 12,
    pendingPayoutsCount: 2,
    mediaKitCount: 5,
    notificationsCount: 3,
  };
  assert.equal(resolveKolTabBadge('overview', counts), 3);
  assert.equal(resolveKolTabBadge('orders', counts), 12);
  assert.equal(resolveKolTabBadge('payout', counts), 2);
  assert.equal(resolveKolTabBadge('mediakit', counts), 5);
  assert.equal(resolveKolTabBadge('settings', counts), 0);
});
