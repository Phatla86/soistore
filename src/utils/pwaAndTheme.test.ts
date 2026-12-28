import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInitialBrandSettings,
  injectRoutePwaAndThemeHtml,
  resolvePwaPortalId,
  resolvePwaPortalMeta,
} from './pwaAndTheme';

const SAMPLE_HTML = `<!doctype html>
<html lang="vi">
  <head>
    <meta charset="UTF-8" />
    <!--SOI_BOOTSTRAP_INJECT-->
    <title>SỢI STORE</title>
    <meta name="theme-color" content="#141413" />
    <meta name="apple-mobile-web-app-title" content="SỢI STORE" />
    <link rel="icon" type="image/png" href="/assets/branding/icon-social.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/manifest.json" />
  </head>
  <body><div id="root"></div></body>
</html>`;

test('resolvePwaPortalId maps storefront, admin, staff/chamcong, and kol routes accurately', () => {
  assert.equal(resolvePwaPortalId('/'), 'store');
  assert.equal(resolvePwaPortalId('/care/SOI-001'), 'store');
  assert.equal(resolvePwaPortalId('/admin'), 'admin');
  assert.equal(resolvePwaPortalId('/admin/orders?tab=1'), 'admin');
  assert.equal(resolvePwaPortalId('/staff'), 'staff');
  assert.equal(resolvePwaPortalId('/staff/pos'), 'staff');
  assert.equal(resolvePwaPortalId('/chamcong'), 'staff');
  assert.equal(resolvePwaPortalId('/cham-cong'), 'staff');
  assert.equal(resolvePwaPortalId('/kol'), 'kol');
  assert.equal(resolvePwaPortalId('/kol/dashboard'), 'kol');
  assert.equal(resolvePwaPortalId('/affiliate'), 'kol');
});

test('resolvePwaPortalMeta returns distinct manifests, titles, and iOS icons per portal', () => {
  const store = resolvePwaPortalMeta('/', { activeTheme: 'editorial' });
  assert.equal(store.manifestPath, '/manifest.json');
  assert.equal(store.shortName, 'SỢI STORE');
  assert.equal(store.favicon, '/assets/branding/icon-editorial.png');

  const admin = resolvePwaPortalMeta('/admin');
  assert.equal(admin.manifestPath, '/manifest-admin.json');
  assert.equal(admin.shortName, 'SỢI Admin');
  assert.equal(admin.themeColor, '#111111');
  assert.equal(admin.appleTouchIcon, '/assets/branding/icon-admin-180.png');

  const staff = resolvePwaPortalMeta('/chamcong');
  assert.equal(staff.manifestPath, '/manifest-staff.json');
  assert.equal(staff.shortName, 'SỢI Staff');
  assert.equal(staff.themeColor, '#0f766e');
  assert.equal(staff.appleTouchIcon, '/assets/branding/icon-staff-180.png');

  const kol = resolvePwaPortalMeta('/kol');
  assert.equal(kol.manifestPath, '/manifest-kol.json');
  assert.equal(kol.shortName, 'SỢI KOL');
  assert.equal(kol.themeColor, '#7c3aed');
  assert.equal(kol.appleTouchIcon, '/assets/branding/icon-kol-180.png');
});

test('injectRoutePwaAndThemeHtml injects data-genz-theme, initial globals, and route manifest safely', () => {
  const brand = buildInitialBrandSettings({
    brandName: 'SỢI STORE </script>',
    defaultTheme: 'vintage',
    allowCustomerThemeSwitch: false,
  });

  const adminHtml = injectRoutePwaAndThemeHtml(SAMPLE_HTML, {
    pathname: '/admin/orders',
    activeTheme: 'vintage',
    brandSettings: brand,
  });

  assert.match(adminHtml, /<html lang="vi" data-genz-theme="vintage">/);
  assert.match(adminHtml, /<link rel="manifest" href="\/manifest-admin\.json" \/>/);
  assert.match(adminHtml, /<title>SỢI Admin — Quản Trị Shop<\/title>/);
  assert.match(adminHtml, /<meta name="apple-mobile-web-app-title" content="SỢI Admin" \/>/);
  assert.match(adminHtml, /<link rel="apple-touch-icon" sizes="180x180" href="\/assets\/branding\/icon-admin-180\.png" \/>/);
  assert.match(adminHtml, /window\.__INITIAL_SHOP_THEME__="vintage"/);
  assert.match(adminHtml, /window\.__INITIAL_BRAND_SETTINGS__=/);
  assert.doesNotMatch(adminHtml, /SỢI STORE <\/script>/);
  assert.match(adminHtml, /\\u003c\/script\\u003e/);

  const staffHtml = injectRoutePwaAndThemeHtml(SAMPLE_HTML, {
    pathname: '/staff',
    activeTheme: 'social',
  });
  assert.match(staffHtml, /<html lang="vi" data-genz-theme="social">/);
  assert.match(staffHtml, /<link rel="manifest" href="\/manifest-staff\.json" \/>/);
  assert.match(staffHtml, /<meta name="theme-color" content="#0f766e" \/>/);
});
