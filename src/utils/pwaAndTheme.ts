import { BRAND_ASSETS, GENZ_THEMES, getGenZThemeById, type GenZThemeId } from './genzThemes';

export type PwaPortalId = 'store' | 'admin' | 'staff' | 'pos' | 'chamcong' | 'kol';

export interface PwaPortalMeta {
  id: PwaPortalId;
  manifestPath: string;
  title: string;
  shortName: string;
  installButtonLabel: string;
  themeColor: string;
  backgroundColor: string;
  appleTouchIcon: string;
  favicon: string;
  icon512: string;
}

export interface InitialBrandSettings {
  brandName: string;
  defaultTheme: GenZThemeId;
  allowCustomerThemeSwitch: boolean;
  logoUrl: string;
  iconUrl: string;
  primaryColor: string;
}

export function normalizePathname(rawPath: string): string {
  const withoutQuery = (rawPath || '/').split('?')[0].split('#')[0] || '/';
  const collapsed = withoutQuery.replace(/\/{2,}/g, '/');
  return collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed;
}

export function resolvePwaPortalId(pathname: string): PwaPortalId {
  const p = normalizePathname(pathname).toLowerCase();
  if (p.startsWith('/admin')) return 'admin';
  if (p === '/pos' || p.startsWith('/pos/')) return 'pos';
  if (p.startsWith('/staff')) return 'staff';
  if (p.startsWith('/chamcong') || p.startsWith('/cham-cong')) return 'chamcong';
  if (p === '/kol' || p.startsWith('/kol/') || p === '/affiliate' || p.startsWith('/affiliate/')) {
    return 'kol';
  }
  return 'store';
}

export function resolvePwaPortalMeta(
  pathname: string,
  opts?: { brandName?: string; activeTheme?: GenZThemeId },
): PwaPortalMeta {
  const portalId = resolvePwaPortalId(pathname);
  const theme = getGenZThemeById(opts?.activeTheme);
  const storeBrand = (opts?.brandName || '').trim() || 'SỢI STORE';
  const storeIcon = BRAND_ASSETS[theme.id]?.icon || '/assets/branding/icon-social.png';

  if (portalId === 'admin') {
    return {
      id: 'admin',
      manifestPath: '/manifest-admin.json',
      title: 'SỢI STORE — Admin',
      shortName: 'SỢI Admin',
      installButtonLabel: 'Cài App Admin',
      themeColor: '#0f172a',
      backgroundColor: '#0f172a',
      appleTouchIcon: '/assets/branding/icon-admin-180.png',
      favicon: '/assets/branding/icon-admin-192.png',
      icon512: '/assets/branding/icon-admin-512.png',
    };
  }

  if (portalId === 'pos') {
    return {
      id: 'pos',
      manifestPath: '/manifest-pos.json',
      title: 'SỢI STORE — POS',
      shortName: 'SỢI POS',
      installButtonLabel: 'Cài App POS',
      themeColor: '#141413',
      backgroundColor: '#F4F5F7',
      appleTouchIcon: '/assets/branding/icon-staff-180.png',
      favicon: '/assets/branding/icon-staff-192.png',
      icon512: '/assets/branding/icon-staff-512.png',
    };
  }

  if (portalId === 'staff') {
    return {
      id: 'staff',
      manifestPath: '/manifest-staff.json',
      title: 'SỢI STORE — Staff',
      shortName: 'SỢI Staff',
      installButtonLabel: 'Cài App Staff',
      themeColor: '#0f766e',
      backgroundColor: '#ffffff',
      appleTouchIcon: '/assets/branding/icon-staff-180.png',
      favicon: '/assets/branding/icon-staff-192.png',
      icon512: '/assets/branding/icon-staff-512.png',
    };
  }

  if (portalId === 'chamcong') {
    return {
      id: 'chamcong',
      manifestPath: '/manifest-chamcong.json',
      title: 'SỢI STORE — Chấm Công',
      shortName: 'Chấm Công',
      installButtonLabel: 'Cài App Chấm Công',
      themeColor: '#0f766e',
      backgroundColor: '#ffffff',
      appleTouchIcon: '/assets/branding/icon-staff-180.png',
      favicon: '/assets/branding/icon-staff-192.png',
      icon512: '/assets/branding/icon-staff-512.png',
    };
  }

  if (portalId === 'kol') {
    return {
      id: 'kol',
      manifestPath: '/manifest-kol.json',
      title: 'SỢI KOL — Cổng Đối Tác',
      shortName: 'SỢI KOL',
      installButtonLabel: 'Cài App KOL',
      themeColor: '#7c3aed',
      backgroundColor: '#ffffff',
      appleTouchIcon: '/assets/branding/icon-kol-180.png',
      favicon: '/assets/branding/icon-kol-192.png',
      icon512: '/assets/branding/icon-kol-512.png',
    };
  }

  return {
    id: 'store',
    manifestPath: '/manifest.json',
    title: `${storeBrand} — Áo Thun Thời Trang Nam Nữ`,
    shortName: 'SỢI STORE',
    installButtonLabel: 'Cài ứng dụng',
    themeColor: theme.swatches[1] || '#141413',
    backgroundColor: theme.swatches[0] || '#F7F7F5',
    appleTouchIcon: '/apple-touch-icon.png',
    favicon: storeIcon,
    icon512: storeIcon,
  };
}

export function buildInitialBrandSettings(input?: {
  brandName?: string;
  defaultTheme?: string;
  allowCustomerThemeSwitch?: boolean;
}): InitialBrandSettings {
  const theme = getGenZThemeById(input?.defaultTheme);
  const assets = BRAND_ASSETS[theme.id];
  const primaryColor = GENZ_THEMES.find((t) => t.id === theme.id)?.swatches[2] || '#1D4ED8';
  return {
    brandName: (input?.brandName || '').trim() || 'SỢI STORE',
    defaultTheme: theme.id,
    allowCustomerThemeSwitch: input?.allowCustomerThemeSwitch !== false,
    logoUrl: assets.logo,
    iconUrl: assets.icon,
    primaryColor,
  };
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeInlineJson(val: unknown): string {
  return JSON.stringify(val)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Injects server-authoritative activeTheme, brand settings, and route-specific
 * PWA manifest + iOS Safari meta tags directly into index.html before first paint.
 */
export function injectRoutePwaAndThemeHtml(
  rawHtml: string,
  opts: {
    pathname: string;
    activeTheme?: string | null;
    brandSettings?: Partial<InitialBrandSettings>;
  },
): string {
  const brand = buildInitialBrandSettings({
    brandName: opts.brandSettings?.brandName,
    defaultTheme: opts.activeTheme || opts.brandSettings?.defaultTheme,
    allowCustomerThemeSwitch: opts.brandSettings?.allowCustomerThemeSwitch,
  });
  const activeTheme = brand.defaultTheme;
  const portal = resolvePwaPortalMeta(opts.pathname, {
    brandName: brand.brandName,
    activeTheme,
  });

  let html = rawHtml;

  // 1. Attach data-genz-theme directly onto <html> tag
  html = html.replace(/<html\b([^>]*)>/i, (_match, attrs: string) => {
    const cleaned = attrs.replace(/\s*data-genz-theme=(["'])[^"']*\1/gi, '');
    return `<html${cleaned} data-genz-theme="${escapeHtmlAttr(activeTheme)}">`;
  });

  // 2. Replace <title>
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(portal.title)}</title>`);

  // 3. Replace route-specific theme-color, apple-mobile-web-app-title, favicon, apple-touch-icon, manifest
  html = html.replace(
    /<meta\s+name="theme-color"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="theme-color" content="${escapeHtmlAttr(portal.themeColor)}" />`,
  );
  html = html.replace(
    /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="apple-mobile-web-app-title" content="${escapeHtmlAttr(portal.shortName)}" />`,
  );
  html = html.replace(
    /<link\s+rel="icon"[^>]*>/i,
    `<link rel="icon" type="image/png" href="${escapeHtmlAttr(portal.favicon)}" />`,
  );
  html = html.replace(
    /<link\s+rel="apple-touch-icon"[^>]*>/i,
    `<link rel="apple-touch-icon" sizes="180x180" href="${escapeHtmlAttr(portal.appleTouchIcon)}" />`,
  );

  // Replace existing manifest link or insert right after apple-touch-icon
  const manifestTag = `<link rel="manifest" href="${escapeHtmlAttr(portal.manifestPath)}" />`;
  if (/<link\s+rel="manifest"[^>]*>/i.test(html)) {
    html = html.replace(/<link\s+rel="manifest"[^>]*>/i, manifestTag);
  } else if (/<link\s+rel="apple-touch-icon"[^>]*>/i.test(html)) {
    html = html.replace(/(<link\s+rel="apple-touch-icon"[^>]*>)/i, `$1\n    ${manifestTag}`);
  } else {
    html = html.replace(/<\/head>/i, `    ${manifestTag}\n  </head>`);
  }

  // 4. Inject synchronous bootstrap script in <head> BEFORE stylesheet/app paint
  const bootstrapScript = `<script id="soi-initial-bootstrap">window.__INITIAL_SHOP_THEME__=${safeInlineJson(activeTheme)};window.__INITIAL_BRAND_SETTINGS__=${safeInlineJson(brand)};window.__INITIAL_PWA_PORTAL__=${safeInlineJson(portal.id)};</script>`;
  if (html.includes('<!--SOI_BOOTSTRAP_INJECT-->')) {
    html = html.replace('<!--SOI_BOOTSTRAP_INJECT-->', bootstrapScript);
  } else {
    html = html.replace(/<head>/i, `<head>\n    ${bootstrapScript}`);
  }

  return html;
}
