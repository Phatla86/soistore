import test from 'node:test';
import assert from 'node:assert/strict';
import { extractCareSkuFromPath, getPathForRoute, resolveAppRoute } from './routing';

test('resolveAppRoute routes / and storefront paths to store', () => {
  assert.equal(resolveAppRoute('/'), 'store');
  assert.equal(resolveAppRoute(''), 'store');
  assert.equal(resolveAppRoute('/products'), 'store');
  assert.equal(resolveAppRoute('/admin-info'), 'store');
});

test('resolveAppRoute routes /admin and /admin/* to admin portal', () => {
  assert.equal(resolveAppRoute('/admin'), 'admin');
  assert.equal(resolveAppRoute('/admin/'), 'admin');
  assert.equal(resolveAppRoute('/admin/orders'), 'admin');
  assert.equal(resolveAppRoute('/ADMIN'), 'admin');
});

test('resolveAppRoute routes /staff, /staff/*, and /nhan-vien to staff portal', () => {
  assert.equal(resolveAppRoute('/staff'), 'staff');
  assert.equal(resolveAppRoute('/staff/'), 'staff');
  assert.equal(resolveAppRoute('/staff/orders'), 'staff');
  assert.equal(resolveAppRoute('/STAFF'), 'staff');
  assert.equal(resolveAppRoute('/nhan-vien'), 'staff');
  assert.equal(resolveAppRoute('/staff-info'), 'store');
});

test('resolveAppRoute routes /affiliate and /kol to affiliate dashboard', () => {
  assert.equal(resolveAppRoute('/affiliate'), 'affiliate');
  assert.equal(resolveAppRoute('/affiliate/linhchi'), 'affiliate');
  assert.equal(resolveAppRoute('/kol'), 'affiliate');
  assert.equal(resolveAppRoute('/kol/'), 'affiliate');
  assert.equal(resolveAppRoute('/kol/linhchi'), 'affiliate');
  assert.equal(resolveAppRoute('/AFFILIATE'), 'affiliate');
});

test('resolveAppRoute routes /cham-cong, /chamcong, /attendance, and /checkin to attendance portal', () => {
  assert.equal(resolveAppRoute('/cham-cong'), 'attendance');
  assert.equal(resolveAppRoute('/cham-cong/'), 'attendance');
  assert.equal(resolveAppRoute('/chamcong'), 'attendance');
  assert.equal(resolveAppRoute('/chamcong/'), 'attendance');
  assert.equal(resolveAppRoute('/chamcong/checkin'), 'attendance');
  assert.equal(resolveAppRoute('/attendance'), 'attendance');
  assert.equal(resolveAppRoute('/checkin'), 'attendance');
  assert.equal(resolveAppRoute('/CHAM-CONG'), 'attendance');
  assert.equal(resolveAppRoute('/CHAMCONG'), 'attendance');
});

test('resolveAppRoute routes /care and /care/:sku to care guide page', () => {
  assert.equal(resolveAppRoute('/care'), 'care');
  assert.equal(resolveAppRoute('/care/SOI-001'), 'care');
  assert.equal(resolveAppRoute('/CARE/soi-heavy-280'), 'care');
  assert.equal(extractCareSkuFromPath('/care/soi-001'), 'SOI-001');
  assert.equal(extractCareSkuFromPath('/care/SOI%20002'), 'SOI 002');
  assert.equal(extractCareSkuFromPath('/'), '');
});

test('getPathForRoute returns canonical pathnames', () => {
  assert.equal(getPathForRoute('store'), '/');
  assert.equal(getPathForRoute('admin'), '/admin');
  assert.equal(getPathForRoute('staff'), '/staff');
  assert.equal(getPathForRoute('attendance'), '/cham-cong');
  assert.equal(getPathForRoute('affiliate'), '/affiliate');
  assert.equal(getPathForRoute('care'), '/care');
});
