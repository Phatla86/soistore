import type { Order, OrderItem, Product, ShopInfo } from '../types';
import { resolveAppRoute } from './routing';

export const DEFAULT_GA4_MEASUREMENT_ID = 'G-G53DMTN538';
export const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';
const TRAFFIC_SESSION_KEY = 'soi_storefront_traffic_v1';

export type TrafficSourceKey = 'tiktok' | 'facebook' | 'google' | 'kol' | 'direct';

export interface TrafficSourceCounts {
  tiktok: number;
  facebook: number;
  google: number;
  kol: number;
  direct: number;
}

export interface DailyTrafficSnapshot {
  dateYmd: string;
  total: number;
  totalViews: number;
  sources: TrafficSourceCounts;
  updatedAt?: string;
}

export interface DailyTrafficReport extends DailyTrafficSnapshot {
  today: DailyTrafficSnapshot;
  last7Days: DailyTrafficSnapshot[];
  totals7Days: {
    total: number;
    sources: TrafficSourceCounts;
  };
  storageMode: 'firestore' | 'local_fallback';
}

export interface Ga4EcommerceItem {
  item_id: string;
  item_name: string;
  item_category?: string;
  item_variant?: string;
  price: number;
  quantity: number;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const BOT_USER_AGENT_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|whatsapp|telegrambot|discordbot|pinterest|lighthouse|headlesschrome|phantomjs|puppeteer|playwright|bytespider|semrush|ahrefs|mj12bot|dotbot|bingpreview|duckduckbot|yandex|baiduspider|curl\/|wget\/|python-requests|go-http-client|axios\//i;

export function isBotUserAgent(userAgent?: string | null): boolean {
  if (!userAgent || typeof userAgent !== 'string') return false;
  return BOT_USER_AGENT_PATTERN.test(userAgent);
}

export function sanitizeGaMeasurementId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
}

export function isValidGaMeasurementId(raw: unknown): boolean {
  const id = sanitizeGaMeasurementId(raw);
  return /^G-[A-Z0-9]{6,16}$/i.test(id);
}

export function resolveGaMeasurementId(
  shopInfoId?: string | null,
  envFallbackId?: string | null,
): string {
  const cleanShop = sanitizeGaMeasurementId(shopInfoId);
  if (isValidGaMeasurementId(cleanShop)) return cleanShop;

  const cleanEnv = sanitizeGaMeasurementId(envFallbackId);
  if (isValidGaMeasurementId(cleanEnv)) return cleanEnv;

  if (shopInfoId === undefined || shopInfoId === null) {
    return DEFAULT_GA4_MEASUREMENT_ID;
  }
  return '';
}

export function isStorefrontAnalyticsPath(pathname: string): boolean {
  const clean = (pathname || '/').trim().toLowerCase();
  if (
    clean === '/admin' ||
    clean.startsWith('/admin/') ||
    clean === '/staff' ||
    clean.startsWith('/staff/') ||
    clean === '/nhan-vien' ||
    clean.startsWith('/nhan-vien/') ||
    clean === '/chamcong' ||
    clean.startsWith('/chamcong/') ||
    clean === '/cham-cong' ||
    clean.startsWith('/cham-cong/') ||
    clean === '/attendance' ||
    clean.startsWith('/attendance/') ||
    clean === '/checkin' ||
    clean.startsWith('/checkin/') ||
    clean === '/affiliate' ||
    clean.startsWith('/affiliate/') ||
    clean === '/kol' ||
    clean.startsWith('/kol/') ||
    clean === '/care' ||
    clean.startsWith('/care/')
  ) {
    return false;
  }
  return resolveAppRoute(clean) === 'store';
}

export function getVietnamDateYmd(input: Date | number | string = new Date()): string {
  const d = input instanceof Date ? input : new Date(input);
  const safe = Number.isFinite(d.getTime()) ? d : new Date();
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: VIETNAM_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = fmt.formatToParts(safe);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    if (map.year && map.month && map.day) {
      return `${map.year}-${map.month}-${map.day}`;
    }
  } catch {
    // Fallback to fixed UTC+7 offset when Intl timezone data is unavailable
  }
  const vnMs = safe.getTime() + 7 * 60 * 60 * 1000;
  return new Date(vnMs).toISOString().slice(0, 10);
}

export function getRecentVietnamDateYmds(days = 7, anchor: Date | string = new Date()): string[] {
  const safeDays = Math.max(1, Math.min(31, Math.floor(days)));
  const anchorYmd = typeof anchor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(anchor)
    ? anchor
    : getVietnamDateYmd(anchor);
  const [y, m, d] = anchorYmd.split('-').map(Number);
  const baseUtc = Date.UTC(y, (m || 1) - 1, d || 1);
  const result: string[] = [];
  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const dayDate = new Date(baseUtc - i * 86_400_000);
    result.push(dayDate.toISOString().slice(0, 10));
  }
  return result;
}

export function classifyTrafficSource(input: {
  search?: string;
  referrer?: string;
  currentHost?: string;
  utmSource?: string;
  utmMedium?: string;
}): TrafficSourceKey {
  const rawSearch = typeof input.search === 'string' ? input.search : '';
  const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch : `?${rawSearch}`);

  const utmSource = (input.utmSource || params.get('utm_source') || '').trim().toLowerCase();
  const utmMedium = (input.utmMedium || params.get('utm_medium') || '').trim().toLowerCase();
  const utmCampaign = (params.get('utm_campaign') || '').trim().toLowerCase();
  const refParam = (params.get('kol') || params.get('ref') || params.get('aff') || '').trim().toLowerCase();

  if (
    refParam ||
    utmSource === 'kol' ||
    utmSource.startsWith('kol_') ||
    utmSource === 'affiliate' ||
    utmMedium === 'kol' ||
    utmMedium === 'affiliate' ||
    utmMedium === 'ctv'
  ) {
    return 'kol';
  }

  if (utmSource.includes('tiktok') || params.get('ttclid')) return 'tiktok';
  if (
    utmSource.includes('facebook') ||
    utmSource === 'fb' ||
    utmSource.startsWith('fb_') ||
    utmSource.includes('instagram') ||
    utmSource === 'ig' ||
    params.get('fbclid')
  ) {
    return 'facebook';
  }
  if (utmSource.includes('google') || utmSource.includes('youtube') || params.get('gclid')) {
    return 'google';
  }
  if (utmSource || utmMedium || utmCampaign) {
    return 'kol';
  }

  const rawReferrer = (input.referrer || '').trim();
  if (rawReferrer) {
    try {
      const refUrl = new URL(rawReferrer);
      const refHost = refUrl.hostname.toLowerCase().replace(/^www\./, '');
      const ownHost = (input.currentHost || '').toLowerCase().replace(/^www\./, '');
      if (refHost && ownHost && refHost === ownHost) {
        return 'direct';
      }
      if (refHost === 'soistore.id.vn' || refHost === 'soistore.vn') {
        return 'direct';
      }
      if (refHost.includes('tiktok.')) return 'tiktok';
      if (
        refHost.includes('facebook.') ||
        refHost.includes('fb.') ||
        refHost.includes('instagram.') ||
        refHost === 'l.facebook.com' ||
        refHost === 'm.facebook.com'
      ) {
        return 'facebook';
      }
      if (refHost.includes('google.') || refHost.includes('youtube.') || refHost === 'youtu.be') {
        return 'google';
      }
      if (refHost) return 'kol';
    } catch {
      return 'direct';
    }
  }

  return 'direct';
}

export function normalizeTrafficSource(raw: unknown): TrafficSourceKey {
  if (raw === 'kol_utm' || raw === 'kol') return 'kol';
  if (raw === 'google' || raw === 'tiktok' || raw === 'facebook' || raw === 'direct') {
    return raw;
  }
  return 'direct';
}

export function extractOrderTimestampMs(order: Pick<Order, 'createdAt'>): number {
  const raw = order.createdAt;
  if (!raw) return 0;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw instanceof Date) return Number.isFinite(raw.getTime()) ? raw.getTime() : 0;
  if (typeof raw === 'string') {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof raw === 'object') {
    const rec = raw as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof rec.toMillis === 'function') {
      try {
        return rec.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof rec.toDate === 'function') {
      try {
        return rec.toDate().getTime();
      } catch {
        return 0;
      }
    }
    if (typeof rec.seconds === 'number' && Number.isFinite(rec.seconds)) {
      return rec.seconds * 1000;
    }
  }
  return 0;
}

/**
 * Counts non-cancelled Online orders placed today (Asia/Ho_Chi_Minh).
 * Excludes POS in-store receipts (`source === 'pos'`) and cancelled orders.
 */
export function countTodayOnlineOrders(
  orders: Array<Pick<Order, 'status' | 'source' | 'createdAt'>>,
  targetDateYmd: string = getVietnamDateYmd(),
): number {
  let count = 0;
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    if (order.source === 'pos') continue;
    const ms = extractOrderTimestampMs(order);
    if (ms > 0 && getVietnamDateYmd(ms) === targetDateYmd) {
      count += 1;
    }
  }
  return count;
}

export function calculateConversionRatePct(todayOnlineOrders: number, todayTraffic: number): number {
  if (!Number.isFinite(todayOnlineOrders) || !Number.isFinite(todayTraffic) || todayTraffic <= 0 || todayOnlineOrders <= 0) {
    return 0;
  }
  return Math.round((todayOnlineOrders / todayTraffic) * 1000) / 10;
}

export function buildGa4ItemFromProduct(
  product: Pick<Product, 'id' | 'sku' | 'name' | 'category' | 'price'>,
  options?: { color?: string; size?: string; quantity?: number },
): Ga4EcommerceItem {
  const variantParts = [options?.color, options?.size].filter(Boolean);
  return {
    item_id: (product.sku || product.id || '').slice(0, 64),
    item_name: (product.name || '').slice(0, 120),
    ...(product.category ? { item_category: product.category } : {}),
    ...(variantParts.length > 0 ? { item_variant: variantParts.join(' / ').slice(0, 64) } : {}),
    price: Math.max(0, Math.round(Number(product.price) || 0)),
    quantity: Math.max(1, Math.round(Number(options?.quantity) || 1)),
  };
}

export function buildGa4ItemFromOrderItem(
  item: Pick<OrderItem, 'productId' | 'name' | 'price' | 'size' | 'color' | 'quantity'>,
): Ga4EcommerceItem {
  const variantParts = [item.color, item.size].filter(Boolean);
  return {
    item_id: (item.productId || '').slice(0, 64),
    item_name: (item.name || '').slice(0, 120),
    ...(variantParts.length > 0 ? { item_variant: variantParts.join(' / ').slice(0, 64) } : {}),
    price: Math.max(0, Math.round(Number(item.price) || 0)),
    quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
  };
}

// ─── Browser Runtime GA4 Helpers (Storefront `/` Only) ───

let activeGa4Id = '';
let lastPageViewKey = '';

function readEnvGaId(): string {
  try {
    const meta = import.meta as unknown as { env?: Record<string, string | undefined> };
    return meta?.env?.VITE_GA_MEASUREMENT_ID || '';
  } catch {
    return '';
  }
}

export function getActiveStorefrontGa4Id(shopInfo?: Pick<ShopInfo, 'gaMeasurementId'> | null): string {
  return resolveGaMeasurementId(shopInfo?.gaMeasurementId, readEnvGaId());
}

/**
 * Dynamically injects Google Analytics 4 (`gtag.js`, async) ONLY on storefront `/`.
 * Wrapped in try/catch so adblockers or network errors never affect page rendering.
 */
export function ensureGa4Loaded(shopInfo?: Pick<ShopInfo, 'gaMeasurementId'> | null): string {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return '';
    if (!isStorefrontAnalyticsPath(window.location.pathname)) return '';

    const measurementId = getActiveStorefrontGa4Id(shopInfo);
    if (!isValidGaMeasurementId(measurementId)) return '';

    if (!window.dataLayer) {
      window.dataLayer = [];
    }
    if (typeof window.gtag !== 'function') {
      window.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer?.push(arguments);
      };
      window.gtag('js', new Date());
    }

    const scriptId = 'soi-ga4-gtag-script';
    const expectedSrc = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
    const existingScript = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!existingScript) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.async = true;
      s.src = expectedSrc;
      document.head.appendChild(s);
    } else if (existingScript.src !== expectedSrc) {
      existingScript.src = expectedSrc;
    }

    if (activeGa4Id !== measurementId) {
      activeGa4Id = measurementId;
      window.gtag('config', measurementId, {
        send_page_view: false,
        anonymize_ip: true,
      });
    }

    return measurementId;
  } catch {
    return '';
  }
}

export function trackGa4PageView(
  shopInfo: Pick<ShopInfo, 'gaMeasurementId'> | null | undefined,
  options?: { pagePath?: string; pageTitle?: string },
): void {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!isStorefrontAnalyticsPath(window.location.pathname)) return;
    const id = ensureGa4Loaded(shopInfo);
    if (!id || typeof window.gtag !== 'function') return;

    const pagePath = options?.pagePath || `${window.location.pathname}${window.location.search}`;
    const pageTitle = options?.pageTitle || document.title;
    const dedupeKey = `${id}|${pagePath}|${pageTitle}`;
    if (lastPageViewKey === dedupeKey) return;
    lastPageViewKey = dedupeKey;

    window.gtag('event', 'page_view', {
      send_to: id,
      page_title: pageTitle,
      page_location: window.location.href,
      page_path: pagePath,
    });
  } catch {
    // Non-blocking analytics
  }
}

export function trackGa4ViewItem(
  shopInfo: Pick<ShopInfo, 'gaMeasurementId'> | null | undefined,
  product: Pick<Product, 'id' | 'sku' | 'name' | 'category' | 'price'>,
): void {
  try {
    if (typeof window === 'undefined') return;
    if (!isStorefrontAnalyticsPath(window.location.pathname)) return;
    const id = ensureGa4Loaded(shopInfo);
    if (!id || typeof window.gtag !== 'function') return;

    const item = buildGa4ItemFromProduct(product, { quantity: 1 });
    window.gtag('event', 'view_item', {
      send_to: id,
      currency: 'VND',
      value: item.price,
      items: [item],
    });
  } catch {
    // Non-blocking analytics
  }
}

export function trackGa4AddToCart(
  shopInfo: Pick<ShopInfo, 'gaMeasurementId'> | null | undefined,
  product: Pick<Product, 'id' | 'sku' | 'name' | 'category' | 'price'>,
  options: { color?: string; size?: string; quantity: number },
): void {
  try {
    if (typeof window === 'undefined') return;
    if (!isStorefrontAnalyticsPath(window.location.pathname)) return;
    const id = ensureGa4Loaded(shopInfo);
    if (!id || typeof window.gtag !== 'function') return;

    const qty = Math.max(1, Math.round(Number(options.quantity) || 1));
    const item = buildGa4ItemFromProduct(product, { ...options, quantity: qty });
    window.gtag('event', 'add_to_cart', {
      send_to: id,
      currency: 'VND',
      value: item.price * qty,
      items: [item],
    });
  } catch {
    // Non-blocking analytics
  }
}

export function trackGa4BeginCheckout(
  shopInfo: Pick<ShopInfo, 'gaMeasurementId'> | null | undefined,
  params: {
    value: number;
    coupon?: string;
    items: Array<Pick<OrderItem, 'productId' | 'name' | 'price' | 'size' | 'color' | 'quantity'>>;
  },
): void {
  try {
    if (typeof window === 'undefined') return;
    if (!isStorefrontAnalyticsPath(window.location.pathname)) return;
    const id = ensureGa4Loaded(shopInfo);
    if (!id || typeof window.gtag !== 'function') return;

    window.gtag('event', 'begin_checkout', {
      send_to: id,
      currency: 'VND',
      value: Math.max(0, Math.round(Number(params.value) || 0)),
      ...(params.coupon ? { coupon: params.coupon } : {}),
      items: params.items.slice(0, 30).map(buildGa4ItemFromOrderItem),
    });
  } catch {
    // Non-blocking analytics
  }
}

export function trackGa4Purchase(
  shopInfo: Pick<ShopInfo, 'gaMeasurementId'> | null | undefined,
  order: Pick<Order, 'orderCode' | 'total' | 'shippingFee' | 'voucherCode' | 'items'>,
): void {
  try {
    if (typeof window === 'undefined') return;
    if (!isStorefrontAnalyticsPath(window.location.pathname)) return;
    const id = ensureGa4Loaded(shopInfo);
    if (!id || typeof window.gtag !== 'function') return;

    window.gtag('event', 'purchase', {
      send_to: id,
      transaction_id: order.orderCode,
      currency: 'VND',
      value: Math.max(0, Math.round(Number(order.total) || 0)),
      shipping: Math.max(0, Math.round(Number(order.shippingFee) || 0)),
      ...(order.voucherCode ? { coupon: order.voucherCode } : {}),
      items: (order.items || []).slice(0, 30).map(buildGa4ItemFromOrderItem),
    });
  } catch {
    // Non-blocking analytics
  }
}

/**
 * Fires lightweight background POST /api/analytics/pageview once per visitor session on `/`.
 * Deduplicated via sessionStorage keyed by Vietnam date so refreshes don't inflate counts.
 */
export function recordStorefrontSessionPageview(): void {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!isStorefrontAnalyticsPath(window.location.pathname)) return;

    const todayYmd = getVietnamDateYmd();
    try {
      const prev = window.sessionStorage.getItem(TRAFFIC_SESSION_KEY);
      if (prev === todayYmd) return;
      window.sessionStorage.setItem(TRAFFIC_SESSION_KEY, todayYmd);
    } catch {
      // If sessionStorage is blocked (private mode), fall back to in-memory window flag
      const w = window as unknown as { __soiTrafficCountedYmd?: string };
      if (w.__soiTrafficCountedYmd === todayYmd) return;
      w.__soiTrafficCountedYmd = todayYmd;
    }

    const source = classifyTrafficSource({
      search: window.location.search,
      referrer: document.referrer || '',
      currentHost: window.location.hostname,
    });

    const params = new URLSearchParams(window.location.search);
    const utmSource = (params.get('utm_source') || '').trim().slice(0, 80);

    const payload = JSON.stringify({
      path: window.location.pathname || '/',
      source,
      utmSource,
      search: window.location.search.slice(0, 300),
      referrer: (document.referrer || '').slice(0, 300),
    });

    void fetch('/api/analytics/pageview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Silent background failure — never impacts storefront UX
    });
  } catch {
    // Silent background failure
  }
}
