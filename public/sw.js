/* SỢI STORE Multi-PWA Service Worker — Network-First Navigation & Zero Stale UI */
const CACHE_VERSION = 'soi-store-v2026-04-multi-pwa-1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const NAV_FALLBACK_CACHE = `${CACHE_VERSION}-nav`;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.resolve());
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

  // Only handle http(s)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  const isSameOrigin = url.origin === self.location.origin;

  // NEVER cache API routes, manifests, service worker script, websockets, or dynamic uploads
  if (
    isSameOrigin &&
    (url.pathname.startsWith('/api/') ||
      url.pathname.startsWith('/ws') ||
      url.pathname.startsWith('/uploads/') ||
      url.pathname === '/sw.js' ||
      /^\/manifest[^/]*\.json$/i.test(url.pathname) ||
      url.pathname.endsWith('.webmanifest'))
  ) {
    event.respondWith(fetch(req));
    return;
  }

  // Network-First for all HTML page navigations & index.html so a fresh Publish never shows stale theme/UI
  const acceptHeader = req.headers.get('accept') || '';
  const isNavigation =
    req.mode === 'navigate' ||
    (isSameOrigin && (url.pathname === '/' || url.pathname === '/index.html')) ||
    acceptHeader.includes('text/html');

  if (isNavigation) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((networkRes) => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            const copy = networkRes.clone();
            caches.open(NAV_FALLBACK_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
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
            '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SỢI STORE — Ngoại tuyến</title></head><body style="font-family:system-ui,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#F7F7F5;color:#141413;margin:0;padding:24px;text-align:center"><div><h1 style="margin:0 0 8px">Đang ngoại tuyến</h1><p style="margin:0;color:#52525B">Vui lòng kiểm tra kết nối mạng và tải lại trang.</p></div></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
          );
        }),
    );
    return;
  }

  // Cache-First for immutable Vite hashed assets (/assets/*) and Google Fonts
  const isHashedAsset = isSameOrigin && url.pathname.startsWith('/assets/') && !url.pathname.startsWith('/assets/branding/');
  const isGoogleFont =
    url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com';

  if (isHashedAsset || isGoogleFont) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const networkRes = await fetch(req);
        if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
          cache.put(req, networkRes.clone()).catch(() => {});
        }
        return networkRes;
      }),
    );
    return;
  }

  // Stale-While-Revalidate for brand icons & static images
  if (isSameOrigin && /\.(png|jpg|jpeg|webp|svg|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((networkRes) => {
            if (networkRes && networkRes.ok) {
              cache.put(req, networkRes.clone()).catch(() => {});
            }
            return networkRes;
          })
          .catch(() => null);
        return cached || (await networkPromise) || fetch(req);
      }),
    );
  }
});
