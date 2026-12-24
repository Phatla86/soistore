import type { Order, OrderAttribution, ShopInfo } from '../types';

const ATTR_STORAGE_KEY = 'soi_utm_attribution_v1';

export function sanitizeAttributionField(raw: unknown, max = 64): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^\w.\-:/ ]/g, '').slice(0, max);
}

export function parseAttributionFromUrl(search: string, referrer = ''): OrderAttribution {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  let utmSource = sanitizeAttributionField(params.get('utm_source') || '').toLowerCase();
  let utmMedium = sanitizeAttributionField(params.get('utm_medium') || '').toLowerCase();
  const utmCampaign = sanitizeAttributionField(params.get('utm_campaign') || '', 80);

  if (!utmSource) {
    if (params.get('fbclid')) {
      utmSource = 'facebook';
      utmMedium = utmMedium || 'paid_social';
    } else if (params.get('ttclid')) {
      utmSource = 'tiktok';
      utmMedium = utmMedium || 'paid_social';
    } else if (params.get('gclid')) {
      utmSource = 'google';
      utmMedium = utmMedium || 'cpc';
    } else if (params.get('ref')) {
      utmSource = 'referral';
      utmMedium = utmMedium || 'kol';
    }
  }

  let refDomain = '';
  if (referrer) {
    try {
      const u = new URL(referrer);
      refDomain = u.hostname.replace(/^www\./, '').slice(0, 64);
      if (!utmSource && refDomain) {
        if (refDomain.includes('facebook') || refDomain.includes('fb.')) {
          utmSource = 'facebook';
          utmMedium = utmMedium || 'social';
        } else if (refDomain.includes('tiktok')) {
          utmSource = 'tiktok';
          utmMedium = utmMedium || 'social';
        } else if (refDomain.includes('zalo')) {
          utmSource = 'zalo';
          utmMedium = utmMedium || 'referral';
        } else if (refDomain.includes('instagram')) {
          utmSource = 'instagram';
          utmMedium = utmMedium || 'social';
        } else if (refDomain.includes('google')) {
          utmSource = 'google';
          utmMedium = utmMedium || 'organic';
        } else {
          utmSource = refDomain;
          utmMedium = utmMedium || 'referral';
        }
      }
    } catch {
      refDomain = '';
    }
  }

  return {
    utmSource: utmSource || 'direct',
    utmMedium: utmMedium || 'none',
    utmCampaign: utmCampaign || '',
    referrer: refDomain,
  };
}

export function captureSessionAttribution(): OrderAttribution {
  if (typeof window === 'undefined') {
    return { utmSource: 'direct', utmMedium: 'none', utmCampaign: '', referrer: '' };
  }
  const incoming = parseAttributionFromUrl(window.location.search, document.referrer || '');
  try {
    const rawPrev = window.sessionStorage.getItem(ATTR_STORAGE_KEY);
    if (incoming.utmSource !== 'direct' || incoming.utmCampaign) {
      window.sessionStorage.setItem(ATTR_STORAGE_KEY, JSON.stringify(incoming));
      return incoming;
    }
    if (rawPrev) {
      const parsed = JSON.parse(rawPrev) as Partial<OrderAttribution>;
      return {
        utmSource: sanitizeAttributionField(parsed.utmSource) || 'direct',
        utmMedium: sanitizeAttributionField(parsed.utmMedium) || 'none',
        utmCampaign: sanitizeAttributionField(parsed.utmCampaign, 80),
        referrer: sanitizeAttributionField(parsed.referrer),
      };
    }
    window.sessionStorage.setItem(ATTR_STORAGE_KEY, JSON.stringify(incoming));
  } catch {
    // ignore storage errors
  }
  return incoming;
}

export function formatAttributionLabel(attr?: OrderAttribution | null): string {
  if (!attr || !attr.utmSource || attr.utmSource === 'direct') {
    return attr?.utmCampaign ? `Trực tiếp · ${attr.utmCampaign}` : 'Trực tiếp';
  }
  const sourceLabels: Record<string, string> = {
    facebook: 'Facebook',
    tiktok: 'TikTok',
    zalo: 'Zalo',
    instagram: 'Instagram',
    google: 'Google',
    referral: 'Giới thiệu / KOL',
  };
  const label = sourceLabels[attr.utmSource.toLowerCase()] || attr.utmSource;
  return attr.utmCampaign ? `${label} · ${attr.utmCampaign}` : label;
}

export interface AttributionSummaryRow {
  key: string;
  label: string;
  source: string;
  campaign: string;
  ordersCount: number;
  revenue: number;
}

export function aggregateAttributionStats(orders: Order[]): AttributionSummaryRow[] {
  const map = new Map<string, AttributionSummaryRow>();
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    const source = (order.attribution?.utmSource || 'direct').toLowerCase();
    const campaign = order.attribution?.utmCampaign || '';
    const key = `${source}__${campaign}`;
    const existing = map.get(key) || {
      key,
      label: formatAttributionLabel(order.attribution),
      source,
      campaign,
      ordersCount: 0,
      revenue: 0,
    };
    existing.ordersCount += 1;
    existing.revenue += order.total;
    map.set(key, existing);
  }
  return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
}

export function sanitizePixelId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
    ttq?: {
      track?: (event: string, data?: Record<string, unknown>) => void;
      page?: () => void;
      load?: (id: string) => void;
    };
  }
}

let loadedFbPixel = '';
let loadedTtPixel = '';

export function ensurePixelsLoaded(shopInfo: Pick<ShopInfo, 'facebookPixelId' | 'tiktokPixelId'>): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const fbId = sanitizePixelId(shopInfo.facebookPixelId);
  if (fbId && /^\d{8,24}$/.test(fbId) && loadedFbPixel !== fbId) {
    loadedFbPixel = fbId;
    if (!document.getElementById('soi-fb-pixel-script')) {
      const f = window;
      if (!f.fbq) {
        const n: ((...args: unknown[]) => void) & { queue?: unknown[]; callMethod?: (...args: unknown[]) => void; push?: (...args: unknown[]) => void; loaded?: boolean; version?: string } = function (...args: unknown[]) {
          if (n.callMethod) n.callMethod(...args);
          else n.queue?.push(args);
        };
        n.push = n;
        n.loaded = true;
        n.version = '2.0';
        n.queue = [];
        f.fbq = n;
        if (!f._fbq) f._fbq = n;
      }
      const s = document.createElement('script');
      s.id = 'soi-fb-pixel-script';
      s.async = true;
      s.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(s);
    }
    window.fbq?.('init', fbId);
    window.fbq?.('track', 'PageView');
  }

  const ttId = sanitizePixelId(shopInfo.tiktokPixelId);
  if (ttId && /^[A-Z0-9]{8,32}$/i.test(ttId) && loadedTtPixel !== ttId) {
    loadedTtPixel = ttId;
    if (!document.getElementById('soi-tt-pixel-script')) {
      const s = document.createElement('script');
      s.id = 'soi-tt-pixel-script';
      s.async = true;
      s.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(ttId)}&lib=ttq`;
      document.head.appendChild(s);
    }
    window.ttq?.load?.(ttId);
    window.ttq?.page?.();
  }
}

export function trackStorePixelEvent(
  shopInfo: Pick<ShopInfo, 'facebookPixelId' | 'tiktokPixelId'>,
  eventName: 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Purchase',
  data: { value?: number; currency?: string; contentName?: string; orderCode?: string },
): void {
  if (typeof window === 'undefined') return;
  const fbId = sanitizePixelId(shopInfo.facebookPixelId);
  const ttId = sanitizePixelId(shopInfo.tiktokPixelId);
  if (!fbId && !ttId) return;

  ensurePixelsLoaded(shopInfo);

  const payload = {
    currency: data.currency || 'VND',
    value: typeof data.value === 'number' ? data.value : 0,
    ...(data.contentName ? { content_name: data.contentName } : {}),
    ...(data.orderCode ? { order_id: data.orderCode } : {}),
  };

  if (fbId && window.fbq) {
    try {
      window.fbq('track', eventName, payload);
    } catch {
      // ignore adblocker/pixel failure
    }
  }
  if (ttId && window.ttq?.track) {
    try {
      const ttName = eventName === 'Purchase' ? 'CompletePayment' : eventName;
      window.ttq.track(ttName, payload);
    } catch {
      // ignore adblocker/pixel failure
    }
  }
}
