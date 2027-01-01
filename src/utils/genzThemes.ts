import type { Product, SizeOption } from '../types';

export type GenZThemeId = 'y2k' | 'editorial' | 'social' | 'vintage' | 'varsity';

export interface GenZThemeConfig {
  id: GenZThemeId;
  shortLabel: string;
  label: string;
  tagline: string;
  swatches: [string, string, string];
}

export const GENZ_THEME_STORAGE_KEY = 'soi_genz_theme_v1';
export const STORE_THEME_STORAGE_KEY = 'soi_store_theme';

export const GENZ_THEMES: GenZThemeConfig[] = [
  {
    id: 'editorial',
    shortLabel: '01 · Editorial',
    label: 'Editorial Hàn / Nhật',
    tagline: 'Kem sữa · Olive · Tối giản tạp chí',
    swatches: ['#FAF9F6', '#111111', '#3F5243'],
  },
  {
    id: 'social',
    shortLabel: '02 · Social',
    label: 'TikTok Social Grid',
    tagline: 'Trắng tinh · Cam cháy · Chốt nhanh',
    swatches: ['#FFFFFF', '#111111', '#EA580C'],
  },
  {
    id: 'y2k',
    shortLabel: '03 · Y2K Drop',
    label: 'Y2K Liquid Chrome',
    tagline: 'Chrome · Đen tuyền · Xanh điện & Acid',
    swatches: ['#ECEFF4', '#141413', '#1D4ED8'],
  },
  {
    id: 'vintage',
    shortLabel: '04 · Vintage',
    label: 'Vintage Café Core',
    tagline: 'Giấy ấm · Espresso · Đất nung',
    swatches: ['#F4EFE6', '#2B2118', '#C26D4A'],
  },
  {
    id: 'varsity',
    shortLabel: '05 · Varsity',
    label: 'Blokecore Varsity',
    tagline: 'Trắng ngà · Navy · Đỏ học đường',
    swatches: ['#F8F8F5', '#0F2942', '#C81E1E'],
  },
];

export interface BrandAssetPair {
  logo: string;
  icon: string;
}

export const BRAND_ASSETS: Record<GenZThemeId, BrandAssetPair> = {
  editorial: {
    logo: '/assets/branding/logo-editorial.png',
    icon: '/assets/branding/icon-editorial.png',
  },
  social: {
    logo: '/assets/branding/logo-social.png',
    icon: '/assets/branding/icon-social.png',
  },
  y2k: {
    logo: '/assets/branding/logo-y2k.png',
    icon: '/assets/branding/icon-y2k.png',
  },
  vintage: {
    logo: '/assets/branding/logo-vintage.png',
    icon: '/assets/branding/icon-vintage.png',
  },
  varsity: {
    logo: '/assets/branding/logo-varsity.png',
    icon: '/assets/branding/icon-varsity.png',
  },
};

export function getBrandAssets(raw: string | null | undefined): BrandAssetPair {
  const theme = getGenZThemeById(raw);
  return BRAND_ASSETS[theme.id];
}

function isNonStorePortalPath(): boolean {
  if (typeof window === 'undefined') return false;
  const p = (window.location.pathname || '/').toLowerCase();
  return (
    p === '/admin' ||
    p.startsWith('/admin/') ||
    p === '/staff' ||
    p.startsWith('/staff/') ||
    p === '/chamcong' ||
    p.startsWith('/chamcong/') ||
    p === '/cham-cong' ||
    p.startsWith('/cham-cong/') ||
    p === '/kol' ||
    p.startsWith('/kol/') ||
    p === '/affiliate' ||
    p.startsWith('/affiliate/')
  );
}

export function applyThemeFavicon(raw: string | null | undefined): void {
  if (typeof document === 'undefined') return;
  // Preserve distinct portal icons on /admin, /staff, /chamcong, /kol
  if (isNonStorePortalPath()) return;
  const { icon } = getBrandAssets(raw);
  const ensureLink = (rel: string, type?: string) => {
    let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!el) {
      el = document.createElement('link');
      el.rel = rel;
      if (type) el.type = type;
      document.head.appendChild(el);
    }
    if (el.getAttribute('href') !== icon) {
      el.setAttribute('href', icon);
    }
    if (type && el.getAttribute('type') !== type) {
      el.setAttribute('type', type);
    }
  };
  ensureLink('icon', 'image/png');
  ensureLink('apple-touch-icon');
}

let faviconObserverInitialized = false;
export function ensureThemeFaviconObserver(): void {
  if (faviconObserverInitialized || typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return;
  }
  faviconObserverInitialized = true;
  applyThemeFavicon(document.documentElement.getAttribute('data-genz-theme'));
  const obs = new MutationObserver(() => {
    applyThemeFavicon(document.documentElement.getAttribute('data-genz-theme'));
  });
  obs.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-genz-theme'],
  });
}

export function getGenZThemeById(raw: string | null | undefined): GenZThemeConfig {
  const found = GENZ_THEMES.find((t) => t.id === raw);
  return found || GENZ_THEMES[2]; // default: Y2K Drop (matches existing brand palette)
}

export function hasSavedStoreThemePreference(): boolean {
  try {
    return Boolean(
      localStorage.getItem(STORE_THEME_STORAGE_KEY) || localStorage.getItem(GENZ_THEME_STORAGE_KEY),
    );
  } catch {
    return false;
  }
}

export function saveStoreThemePreference(themeId: GenZThemeId): void {
  try {
    localStorage.setItem(STORE_THEME_STORAGE_KEY, themeId);
    localStorage.setItem(GENZ_THEME_STORAGE_KEY, themeId);
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

export function clearStoreThemePreference(): void {
  try {
    localStorage.removeItem(STORE_THEME_STORAGE_KEY);
    localStorage.removeItem(GENZ_THEME_STORAGE_KEY);
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

export function getSavedGenZThemeId(defaultTheme?: GenZThemeId): GenZThemeId {
  const bootTheme =
    typeof window !== 'undefined'
      ? ((window as unknown as { __INITIAL_SHOP_THEME__?: string }).__INITIAL_SHOP_THEME__ ||
          document.documentElement.getAttribute('data-genz-theme') ||
          '')
      : '';
  const bootBrand =
    typeof window !== 'undefined'
      ? (window as unknown as { __INITIAL_BRAND_SETTINGS__?: { allowCustomerThemeSwitch?: boolean } })
          .__INITIAL_BRAND_SETTINGS__
      : undefined;
  const allowSwitch = bootBrand?.allowCustomerThemeSwitch !== false;
  try {
    if (allowSwitch) {
      const saved =
        localStorage.getItem(STORE_THEME_STORAGE_KEY) || localStorage.getItem(GENZ_THEME_STORAGE_KEY);
      if (saved) return getGenZThemeById(saved).id;
    }
    return getGenZThemeById(bootTheme || defaultTheme || 'y2k').id;
  } catch {
    return getGenZThemeById(bootTheme || defaultTheme || 'y2k').id;
  }
}

export function rankTopBestSellers(products: Product[], limit = 5): Product[] {
  const safeLimit = Math.max(1, Math.min(10, Math.floor(limit)));
  return [...products]
    .filter((p) => p.active !== false && Number(p.stock) > 0)
    .sort((a, b) => {
      const scoreA =
        (a.featured ? 1.5 : 0) +
        (Number(a.ratingAvg) || 0) * Math.log2((Number(a.ratingCount) || 0) + 2);
      const scoreB =
        (b.featured ? 1.5 : 0) +
        (Number(b.ratingAvg) || 0) * Math.log2((Number(b.ratingCount) || 0) + 2);
      return scoreB - scoreA || (Number(b.ratingCount) || 0) - (Number(a.ratingCount) || 0);
    })
    .slice(0, safeLimit);
}

export function getProductSizeStock(product: Product, size: SizeOption): number {
  if (!product.variantStock || Object.keys(product.variantStock).length === 0) {
    return Number(product.stock) || 0;
  }
  let total = 0;
  let matched = false;
  for (const [key, qty] of Object.entries(product.variantStock)) {
    if (key.endsWith(`__${size}`)) {
      matched = true;
      total += Math.max(0, Number(qty) || 0);
    }
  }
  return matched ? total : Number(product.stock) || 0;
}

export function getLowStockAlertLabel(
  stock: number,
  threshold = 8,
  lang: 'vi' | 'en' = 'vi',
): string | null {
  const safe = Math.floor(Number(stock) || 0);
  if (safe <= 0) return null;
  if (safe <= threshold) return lang === 'en' ? `Only ${safe} left` : `Còn ${safe} áo`;
  return null;
}

export interface FitComparisonSpec {
  id: 'regular' | 'boxy' | 'oversize';
  filterValue: string;
  name: string;
  vibe: string;
  chestM: string;
  lengthM: string;
  shoulderFeel: string;
  bestFor: string;
}

export const FIT_COMPARISONS: FitComparisonSpec[] = [
  {
    id: 'regular',
    filterValue: 'Regular',
    name: 'Regular Fit',
    vibe: 'Gọn gàng · Classic',
    chestM: '53 cm',
    lengthM: '69 cm',
    shoulderFeel: 'Vừa vai tự nhiên',
    bestFor: 'Đi học, sơ vin hoặc mặc layer trong sơ mi / khoác.',
  },
  {
    id: 'boxy',
    filterValue: 'Boxy',
    name: 'Boxy Fit',
    vibe: 'Cắt ngắn · Đứng dáng',
    chestM: '57 cm',
    lengthM: '67 cm',
    shoulderFeel: 'Rộng ngang, vai trễ nhẹ',
    bestFor: 'Hack chiều cao, phối quần suông / cargo đúng chuẩn Gen Z.',
  },
  {
    id: 'oversize',
    filterValue: 'Oversize',
    name: 'Oversize Street',
    vibe: 'Rộng rãi · Thoải mái',
    chestM: '60 cm',
    lengthM: '73 cm',
    shoulderFeel: 'Vai rơi sâu, tay lửng',
    bestFor: 'Phối streetwear, giấu quần hoặc mặc cặp đôi unisex.',
  },
];

export const FIT_COMPARISONS_EN: FitComparisonSpec[] = [
  {
    id: 'regular',
    filterValue: 'Regular',
    name: 'Regular Fit',
    vibe: 'Clean · Classic',
    chestM: '53 cm',
    lengthM: '69 cm',
    shoulderFeel: 'Natural shoulder seam',
    bestFor: 'Daily wear, tucked-in looks, or layering under shirts and jackets.',
  },
  {
    id: 'boxy',
    filterValue: 'Boxy',
    name: 'Boxy Fit',
    vibe: 'Cropped · Structured',
    chestM: '57 cm',
    lengthM: '67 cm',
    shoulderFeel: 'Wide chest, subtle drop shoulder',
    bestFor: 'Balanced proportions paired with wide-leg trousers or cargo pants.',
  },
  {
    id: 'oversize',
    filterValue: 'Oversize',
    name: 'Oversize Street',
    vibe: 'Relaxed · Spacious',
    chestM: '60 cm',
    lengthM: '73 cm',
    shoulderFeel: 'Deep drop shoulder, elbow-length sleeves',
    bestFor: 'Streetwear styling, relaxed silhouettes, and unisex matching sets.',
  },
];

export function getFitComparisons(lang: 'vi' | 'en' = 'vi'): FitComparisonSpec[] {
  return lang === 'en' ? FIT_COMPARISONS_EN : FIT_COMPARISONS;
}
