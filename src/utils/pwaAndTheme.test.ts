import fs from 'node:fs';
import path from 'node:path';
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

test('resolvePwaPortalId maps storefront, admin, staff, chamcong, pos, and kol routes accurately', () => {
  assert.equal(resolvePwaPortalId('/'), 'store');
  assert.equal(resolvePwaPortalId('/care/SOI-001'), 'store');
  assert.equal(resolvePwaPortalId('/admin'), 'admin');
  assert.equal(resolvePwaPortalId('/admin/orders?tab=1'), 'admin');
  assert.equal(resolvePwaPortalId('/staff'), 'staff');
  assert.equal(resolvePwaPortalId('/staff/pos'), 'staff');
  assert.equal(resolvePwaPortalId('/pos'), 'pos');
  assert.equal(resolvePwaPortalId('/pos/checkout'), 'pos');
  assert.equal(resolvePwaPortalId('/chamcong'), 'chamcong');
  assert.equal(resolvePwaPortalId('/chamcong/checkin'), 'chamcong');
  assert.equal(resolvePwaPortalId('/cham-cong'), 'chamcong');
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
  assert.equal(admin.title, 'SỢI STORE — Admin');
  assert.equal(admin.shortName, 'SỢI Admin');
  assert.equal(admin.themeColor, '#0f172a');
  assert.equal(admin.appleTouchIcon, '/assets/branding/icon-admin-180.png');

  const staff = resolvePwaPortalMeta('/staff');
  assert.equal(staff.manifestPath, '/manifest-staff.json');
  assert.equal(staff.title, 'SỢI STORE — Staff');
  assert.equal(staff.shortName, 'SỢI Staff');
  assert.equal(staff.themeColor, '#0f766e');
  assert.equal(staff.appleTouchIcon, '/assets/branding/icon-staff-180.png');

  const chamcong = resolvePwaPortalMeta('/chamcong');
  assert.equal(chamcong.manifestPath, '/manifest-chamcong.json');
  assert.equal(chamcong.title, 'SỢI STORE — Chấm Công');
  assert.equal(chamcong.shortName, 'Chấm Công');
  assert.equal(chamcong.themeColor, '#0f766e');
  assert.equal(chamcong.appleTouchIcon, '/assets/branding/icon-staff-180.png');

  const pos = resolvePwaPortalMeta('/pos');
  assert.equal(pos.manifestPath, '/manifest-pos.json');
  assert.equal(pos.title, 'SỢI STORE — POS');
  assert.equal(pos.shortName, 'SỢI POS');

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
  assert.match(adminHtml, /<title>SỢI STORE — Admin<\/title>/);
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

  const chamcongHtml = injectRoutePwaAndThemeHtml(SAMPLE_HTML, {
    pathname: '/chamcong',
    activeTheme: 'y2k',
  });
  assert.match(chamcongHtml, /<link rel="manifest" href="\/manifest-chamcong\.json" \/>/);
  assert.match(chamcongHtml, /<title>SỢI STORE — Chấm Công<\/title>/);
  assert.match(chamcongHtml, /<meta name="apple-mobile-web-app-title" content="Chấm Công" \/>/);

  const posHtml = injectRoutePwaAndThemeHtml(SAMPLE_HTML, {
    pathname: '/pos',
    activeTheme: 'editorial',
  });
  assert.match(posHtml, /<link rel="manifest" href="\/manifest-pos\.json" \/>/);
  assert.match(posHtml, /<title>SỢI STORE — POS<\/title>/);
  assert.match(posHtml, /<meta name="apple-mobile-web-app-title" content="SỢI POS" \/>/);
});

test('public manifests define 5 isolated PWAs with unique id, start_url, and scope', () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  const readManifest = (file: string) =>
    JSON.parse(fs.readFileSync(path.join(publicDir, file), 'utf8')) as {
      id: string;
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
    };

  const store = readManifest('manifest.json');
  const admin = readManifest('manifest-admin.json');
  const staff = readManifest('manifest-staff.json');
  const chamcong = readManifest('manifest-chamcong.json');
  const pos = readManifest('manifest-pos.json');

  assert.equal(store.id, '/shop');
  assert.equal(store.start_url, '/');
  assert.equal(store.scope, '/');

  assert.equal(admin.id, '/admin');
  assert.equal(admin.name, 'SỢI STORE — Admin');
  assert.equal(admin.short_name, 'SỢI Admin');
  assert.equal(admin.start_url, '/admin');
  assert.equal(admin.scope, '/admin');

  assert.equal(staff.id, '/staff');
  assert.equal(staff.name, 'SỢI STORE — Staff');
  assert.equal(staff.short_name, 'SỢI Staff');
  assert.equal(staff.start_url, '/staff');
  assert.equal(staff.scope, '/staff');

  assert.equal(chamcong.id, '/chamcong');
  assert.equal(chamcong.name, 'SỢI STORE — Chấm Công');
  assert.equal(chamcong.short_name, 'Chấm Công');
  assert.equal(chamcong.start_url, '/chamcong');
  assert.equal(chamcong.scope, '/chamcong');

  assert.equal(pos.id, '/pos');
  assert.equal(pos.name, 'SỢI STORE — POS');
  assert.equal(pos.short_name, 'SỢI POS');
  assert.equal(pos.start_url, '/pos');
  assert.equal(pos.scope, '/pos');

  const ids = new Set([store.id, admin.id, staff.id, chamcong.id, pos.id]);
  const startUrls = new Set([store.start_url, admin.start_url, staff.start_url, chamcong.start_url, pos.start_url]);
  const scopes = new Set([store.scope, admin.scope, staff.scope, chamcong.scope, pos.scope]);
  assert.equal(ids.size, 5);
  assert.equal(startUrls.size, 5);
  assert.equal(scopes.size, 5);
});
