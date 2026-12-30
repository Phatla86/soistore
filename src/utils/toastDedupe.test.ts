import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowToast, normalizeToastMessage, TOAST_DEDUPE_WINDOW_MS } from './toastDedupe';

test('normalizeToastMessage trims and collapses whitespace', () => {
  assert.equal(normalizeToastMessage('  Đã lưu   thay đổi  '), 'Đã lưu thay đổi');
});

test('shouldShowToast blocks duplicate message within 3 seconds', () => {
  const history = new Map<string, number>();
  assert.equal(shouldShowToast(history, 'Đã thêm vào giỏ hàng', 1000), true);
  assert.equal(shouldShowToast(history, 'Đã thêm vào giỏ hàng', 2500), false);
  assert.equal(shouldShowToast(history, '  Đã thêm   vào giỏ hàng ', 3999), false);
});

test('shouldShowToast allows same message after 3 seconds window expires', () => {
  const history = new Map<string, number>();
  assert.equal(shouldShowToast(history, 'Đã sao chép mã', 1000), true);
  assert.equal(shouldShowToast(history, 'Đã sao chép mã', 1000 + TOAST_DEDUPE_WINDOW_MS), true);
});

test('shouldShowToast allows distinct messages within 3 seconds and prunes stale entries', () => {
  const history = new Map<string, number>();
  assert.equal(shouldShowToast(history, 'Thông báo A', 1000), true);
  assert.equal(shouldShowToast(history, 'Thông báo B', 1500), true);
  assert.equal(history.size, 2);

  // At t=4500, 'Thông báo A' (1000) is expired (>= 3000ms ago) and pruned, while 'Thông báo B' (1500) is exactly 3000ms ago and pruned
  assert.equal(shouldShowToast(history, 'Thông báo C', 4500), true);
  assert.equal(history.has('Thông báo A'), false);
  assert.equal(history.has('Thông báo B'), false);
  assert.equal(history.has('Thông báo C'), true);
});

test('shouldShowToast rejects empty or whitespace-only messages', () => {
  const history = new Map<string, number>();
  assert.equal(shouldShowToast(history, '   ', 1000), false);
});
