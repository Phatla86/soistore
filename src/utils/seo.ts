import { convertVndToUsd, DEFAULT_USD_EXCHANGE_RATE, type CurrencyCode } from './currency';
import { getDocumentTitle, type AppRoute } from './routing';
import type { AppLanguage } from './localeDetection';
import type { Product } from '../types';

export const DEFAULT_SITE_ORIGIN = 'https://soistore.id.vn';
export const DEFAULT_OG_IMAGE = `${DEFAULT_SITE_ORIGIN}/assets/branding/icon-social.png`;

export const JSONLD_ORGANIZATION_ID = 'soi-jsonld-organization';
export const JSONLD_WEBSITE_ID = 'soi-jsonld-website';
export const JSONLD_PRODUCT_ID = 'soi-product-jsonld';

export interface SeoMetaInput {
  title: string;
  description: string;
  image?: string;
  url?: string;
  type?: 'website' | 'product' | 'article';
  siteName?: string;
  canonicalUrl?: string;
  twitterCard?: 'summary_large_image' | 'summary';
}

export interface StoreSeoContext {
  route: AppRoute;
  pathname: string;
  language: AppLanguage;
  brandName?: string;
  logoUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  socialLinks?: string[];
}

export interface ProductJsonLdInput {
  product: Product;
  description: string;
  brandName: string;
  currency: CurrencyCode;
  exchangeRate?: number;
  pageUrl: string;
  ratingAvg?: number;
  ratingCount?: number;
}

function getSafeOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return DEFAULT_SITE_ORIGIN;
}

export function toAbsoluteUrl(rawUrl: string | undefined, fallback: string = DEFAULT_OG_IMAGE): string {
  const value = (rawUrl || '').trim();
  if (!value) return fallback;
  if (/^https?:\/\//i.test(value)) return value;
  const origin = getSafeOrigin();
  if (value.startsWith('/')) return `${origin}${value}`;
  return `${origin}/${value}`;
}

export function resolveCanonicalUrl(pathname?: string): string {
  const origin = getSafeOrigin();
  const rawPath =
    pathname ??
    (typeof window !== 'undefined' && window.location?.pathname ? window.location.pathname : '/');
  const cleanPath = (rawPath || '/').split('?')[0].split('#')[0] || '/';
  return `${origin}${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;
}

export function getRouteDescription(
  route: AppRoute,
  language: AppLanguage,
  brandName: string = 'SỢI STORE',
): string {
  if (language === 'en') {
    switch (route) {
      case 'admin':
        return `${brandName} admin portal for inventory, orders, revenue analytics, and store operations.`;
      case 'pos':
        return `${brandName} in-store POS terminal with instant size selection, VietQR checkout, and thermal receipts.`;
      case 'staff':
        return `${brandName} staff operations workspace for fulfillment, QR packing verification, and shift tasks.`;
      case 'attendance':
        return `${brandName} attendance and timeclock portal with QR/GPS check-in and shift roster tracking.`;
      case 'affiliate':
        return `${brandName} affiliate and KOL partner portal for tracking links, commissions, and payouts.`;
      case 'care':
        return `Heavyweight cotton fabric care guide and 7-day free size exchange policy from ${brandName}.`;
      case 'track':
        return `Track your ${brandName} order status, delivery timeline, and electronic invoice in real time.`;
      default:
        return `${brandName} — Minimalist 250–300GSM heavyweight cotton tees with nationwide delivery, VietQR/COD checkout, and 7-day free size exchange.`;
    }
  }

  switch (route) {
    case 'admin':
      return `Cổng quản trị ${brandName} để điều phối tồn kho, đơn hàng, báo cáo doanh thu và vận hành cửa hàng.`;
    case 'pos':
      return `Cổng bán hàng tại quầy (POS) của ${brandName}: chọn size nhanh, thanh toán VietQR và in hóa đơn nhiệt.`;
    case 'staff':
      return `Không gian vận hành dành cho nhân viên ${brandName}: quét mã đóng gói, xử lý đơn hàng và ca làm việc.`;
    case 'attendance':
      return `Cổng chấm công ${brandName}: check-in/check-out bằng mã QR, GPS và theo dõi lịch ca làm việc.`;
    case 'affiliate':
      return `Cổng đối tác KOL & Cộng tác viên ${brandName}: theo dõi lượt bán, hoa hồng và đối soát thanh toán.`;
    case 'care':
      return `Hướng dẫn bảo quản áo thun cotton dày dặn và chính sách đổi size miễn phí trong 7 ngày tại ${brandName}.`;
    case 'track':
      return `Tra cứu trạng thái đơn hàng, hành trình giao hàng và hóa đơn điện tử tại ${brandName}.`;
    default:
      return `${brandName} — Áo thun thời trang nam nữ cotton 250–300GSM dày dặn, thanh toán VietQR/COD và đổi size miễn phí trong 7 ngày.`;
  }
}

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  if (el.getAttribute('content') !== content) {
    el.setAttribute('content', content);
  }
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  if (el.getAttribute('href') !== href) {
    el.setAttribute('href', href);
  }
}

export function upsertJsonLdScript(id: string, payload: Record<string, unknown>): void {
  if (typeof document === 'undefined') return;
  const existingNodes = document.head.querySelectorAll<HTMLScriptElement>(
    `script[type="application/ld+json"]#${id}`,
  );
  // Guarantee no duplicate JSON-LD script tags with the same id exist.
  existingNodes.forEach((node, idx) => {
    if (idx > 0) node.remove();
  });

  let script = existingNodes[0] ?? null;
  if (!script) {
    script = document.createElement('script');
    script.id = id;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  const serialized = JSON.stringify(payload);
  if (script.textContent !== serialized) {
    script.textContent = serialized;
  }
}

export function removeJsonLdScript(id: string): void {
  if (typeof document === 'undefined') return;
  const nodes = document.head.querySelectorAll<HTMLScriptElement>(
    `script[type="application/ld+json"]#${id}`,
  );
  nodes.forEach((node) => node.remove());
}

export function updateSeoHead(input: SeoMetaInput): void {
  if (typeof document === 'undefined') return;
  const canonicalUrl = input.canonicalUrl || input.url || resolveCanonicalUrl();
  const ogUrl = input.url || canonicalUrl;
  const ogImage = toAbsoluteUrl(input.image, DEFAULT_OG_IMAGE);
  const ogType = input.type || 'website';
  const siteName = input.siteName || 'SỢI STORE';
  const twitterCard = input.twitterCard || 'summary_large_image';

  if (document.title !== input.title) {
    document.title = input.title;
  }

  upsertMetaTag('name', 'description', input.description);
  upsertMetaTag('property', 'og:title', input.title);
  upsertMetaTag('property', 'og:description', input.description);
  upsertMetaTag('property', 'og:image', ogImage);
  upsertMetaTag('property', 'og:url', ogUrl);
  upsertMetaTag('property', 'og:type', ogType);
  upsertMetaTag('property', 'og:site_name', siteName);
  upsertMetaTag('name', 'twitter:card', twitterCard);
  upsertMetaTag('name', 'twitter:title', input.title);
  upsertMetaTag('name', 'twitter:description', input.description);
  upsertMetaTag('name', 'twitter:image', ogImage);
  upsertCanonicalLink(canonicalUrl);
}

export function buildOrganizationJsonLd(params: {
  brandName: string;
  logoUrl?: string;
  contactEmail?: string;
  contactPhone?: string;
  socialLinks?: string[];
}): Record<string, unknown> {
  const origin = getSafeOrigin();
  const payload: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: params.brandName || 'SỢI STORE',
    url: `${origin}/`,
    logo: toAbsoluteUrl(params.logoUrl, DEFAULT_OG_IMAGE),
  };

  if (params.contactEmail || params.contactPhone) {
    payload.contactPoint = {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      availableLanguage: ['Vietnamese', 'English'],
      ...(params.contactEmail ? { email: params.contactEmail } : {}),
      ...(params.contactPhone ? { telephone: params.contactPhone } : {}),
    };
  }

  const validSocials = (params.socialLinks || []).filter((link) => /^https?:\/\//i.test(link));
  if (validSocials.length > 0) {
    payload.sameAs = validSocials;
  }

  return payload;
}

export function buildWebSiteJsonLd(params: {
  brandName: string;
  description: string;
}): Record<string, unknown> {
  const origin = getSafeOrigin();
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: params.brandName || 'SỢI STORE',
    url: `${origin}/`,
    description: params.description,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${origin}/?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function buildProductJsonLd(input: ProductJsonLdInput): Record<string, unknown> {
  const { product, description, brandName, currency, pageUrl, ratingAvg, ratingCount } = input;
  const exchangeRate = input.exchangeRate ?? DEFAULT_USD_EXCHANGE_RATE;
  const effectivePrice =
    currency === 'USD' ? convertVndToUsd(product.price, exchangeRate) : Math.round(product.price);
  const images = [product.imageUrl, product.secondaryImageUrl]
    .filter((src): src is string => Boolean(src && src.trim()))
    .map((src) => toAbsoluteUrl(src));

  const payload: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    sku: product.sku,
    image: images.length > 0 ? images : [DEFAULT_OG_IMAGE],
    description,
    brand: {
      '@type': 'Brand',
      name: brandName || 'SỢI STORE',
    },
    offers: {
      '@type': 'Offer',
      url: pageUrl,
      priceCurrency: currency,
      price: effectivePrice,
      availability:
        product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: {
        '@type': 'Organization',
        name: brandName || 'SỢI STORE',
      },
    },
  };

  if (typeof ratingCount === 'number' && ratingCount > 0 && typeof ratingAvg === 'number' && ratingAvg > 0) {
    payload.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: ratingAvg,
      reviewCount: ratingCount,
    };
  }

  return payload;
}

export function syncBaseSeoAndSchema(ctx: StoreSeoContext): void {
  const brandName = (ctx.brandName || '').trim() || 'SỢI STORE';
  const title = getDocumentTitle(ctx.route, ctx.language);
  const description = getRouteDescription(ctx.route, ctx.language, brandName);
  const canonicalUrl = resolveCanonicalUrl(ctx.pathname);

  updateSeoHead({
    title,
    description,
    image: ctx.logoUrl || DEFAULT_OG_IMAGE,
    url: canonicalUrl,
    canonicalUrl,
    type: 'website',
    siteName: brandName,
  });

  upsertJsonLdScript(
    JSONLD_ORGANIZATION_ID,
    buildOrganizationJsonLd({
      brandName,
      logoUrl: ctx.logoUrl,
      contactEmail: ctx.contactEmail,
      contactPhone: ctx.contactPhone,
      socialLinks: ctx.socialLinks,
    }),
  );

  upsertJsonLdScript(
    JSONLD_WEBSITE_ID,
    buildWebSiteJsonLd({
      brandName,
      description,
    }),
  );
}
