import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCareSkuFromPath,
  getPathForRoute,
  isOpsPortalPath,
  isStorefrontDarkPath,
  resolveAppRoute,
} from './routing';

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

test('resolveAppRoute routes /tra-cuu and /track to order tracking page', () => {
  assert.equal(resolveAppRoute('/tra-cuu'), 'track');
  assert.equal(resolveAppRoute('/tra-cuu/'), 'track');
  assert.equal(resolveAppRoute('/tra-cuu/SOI-1234'), 'track');
  assert.equal(resolveAppRoute('/track'), 'track');
  assert.equal(resolveAppRoute('/track-order'), 'track');
  assert.equal(resolveAppRoute('/TRACK'), 'track');
});

test('getPathForRoute returns canonical pathnames', () => {
  assert.equal(getPathForRoute('store'), '/');
  assert.equal(getPathForRoute('admin'), '/admin');
  assert.equal(getPathForRoute('staff'), '/staff');
  assert.equal(getPathForRoute('attendance'), '/cham-cong');
  assert.equal(getPathForRoute('affiliate'), '/affiliate');
  assert.equal(getPathForRoute('care'), '/care');
  assert.equal(getPathForRoute('track'), '/tra-cuu');
});

test('isOpsPortalPath and isStorefrontDarkPath isolate portal and storefront dark scopes strictly', () => {
  assert.equal(isStorefrontDarkPath('/'), true);
  assert.equal(isStorefrontDarkPath('/tra-cuu'), true);
  assert.equal(isStorefrontDarkPath('/tra-cuu/SOI-1234'), true);
  assert.equal(isStorefrontDarkPath('/care'), false);
  assert.equal(isStorefrontDarkPath('/admin'), false);
  assert.equal(isStorefrontDarkPath('/staff'), false);
  assert.equal(isStorefrontDarkPath('/pos'), false);
  assert.equal(isStorefrontDarkPath('/cham-cong'), false);
  assert.equal(isStorefrontDarkPath('/kol'), false);

  assert.equal(isOpsPortalPath('/'), false);
  assert.equal(isOpsPortalPath('/tra-cuu'), false);
  assert.equal(isOpsPortalPath('/care'), false);
  assert.equal(isOpsPortalPath('/admin'), true);
  assert.equal(isOpsPortalPath('/staff'), true);
  assert.equal(isOpsPortalPath('/pos'), true);
  assert.equal(isOpsPortalPath('/cham-cong'), true);
  assert.equal(isOpsPortalPath('/chamcong'), true);
  assert.equal(isOpsPortalPath('/kol'), true);
  assert.equal(isOpsPortalPath('/affiliate'), true);
});

