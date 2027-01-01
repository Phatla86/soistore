/* SỢI STORE Service Worker — Network-First Shell & Zero Stale / Private Data */
const CACHE_VERSION = 'soi-store-v2027-01-pwa-2';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const NAV_FALLBACK_CACHE = `${CACHE_VERSION}-nav`;

const SHELL_PRECACHE_URLS = ['/manifest.webmanifest', '/apple-touch-icon.png', '/pwa-192x192.png'];

function isPrivateOrAuthRequest(req, url, isSameOrigin) {
  if (req.headers.has('Authorization')) {
    return true;
  }

  if (isSameOrigin) {
    if (
      url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/ws') ||
      url.pathname.startsWith('/uploads/') ||
      url.pathname === '/sw.js' ||
      /^\/manifest[^/]*\.json$/i.test(url.pathname) ||
      url.pathname.endsWith('.webmanifest')
    ) {
      return true;
    }
  }

  const host = url.hostname.toLowerCase();
  if (
    host === 'firestore.googleapis.com' ||
    host === 'identitytoolkit.googleapis.com' ||
    host === 'securetoken.googleapis.com' ||
    host === 'firebaseinstallations.googleapis.com' ||
    host === 'fcmregistrations.googleapis.com' ||
    host.endsWith('.firebaseio.com') ||
    host.endsWith('.firebaseapp.com') ||
    host === 'accounts.google.com' ||
    host === 'oauth2.googleapis.com'
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          SHELL_PRECACHE_URLS.map((url) =>
            fetch(url, { cache: 'no-store' })
              .then((res) => (res && res.ok ? cache.put(url, res) : undefined))
              .catch(() => undefined),
          ),
        ),
      )
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE && key !== NAV_FALLBACK_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  // NEVER cache /api/*, auth tokens, manifests, SW script, websockets, uploads, or Firestore/Firebase traffic
  if (isPrivateOrAuthRequest(req, url, isSameOrigin)) {
    event.respondWith(fetch(req));
    return;
  }

  const acceptHeader = req.headers.get('accept') || '';
  const isNavigation =
    req.mode === 'navigate' ||
    (isSameOrigin && (url.pathname === '/' || url.pathname === '/index.html')) ||
    acceptHeader.includes('text/html');

  // Network-First for HTML navigations so deploys never serve stale UI
  if (isNavigation) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((networkRes) => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            const copy = networkRes.clone();
            caches.open(NAV_FALLBACK_CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return networkRes;
        })
        .catch(async () => {
          const cache = await caches.open(NAV_FALLBACK_CACHE);
          const exact = await cache.match(req);
          if (exact) return exact;
          const rootFallback = await cache.match('/');
          if (rootFallback) return rootFallback;
          return new Response(
            '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SỢI STORE — Ngoại tuyến</title></head><body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#09090B;color:#FAFAFA;margin:0;padding:24px;text-align:center"><div><h1 style="margin:0 0 8px">Đang ngoại tuyến</h1><p style="margin:0;color:#A1A1AA">Vui lòng kiểm tra kết nối mạng và tải lại trang.</p></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }),
    );
    return;
  }

  // Network-First with static cache fallback for immutable hashed assets & Google Fonts
  const isHashedAsset =
    isSameOrigin && url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/assets/branding/');
  const isGoogleFont =
    url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';

  if (isHashedAsset || isGoogleFont) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const networkRes = await fetch(req);
        if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
          cache.put(req, networkRes.clone()).catch(() => undefined);
        }
        return networkRes;
      }),
    );
    return;
  }

  // Network-First for brand icons & static shell images (never caches cross-origin private responses)
  if (isSameOrigin && /\.(png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        try {
          const networkRes = await fetch(req);
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            cache.put(req, networkRes.clone()).catch(() => undefined);
          }
          return networkRes;
        } catch {
          const cached = await cache.match(req);
          if (cached) return cached;
          return new Response('', { status: 504 });
        }
      }),
    );
  }
});
