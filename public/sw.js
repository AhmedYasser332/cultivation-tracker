const SHELL_CACHE = 'cultivation-shell-v2';
const STATIC_CACHE = 'cultivation-static-v2';
const ACTIVE_CACHES = new Set([SHELL_CACHE, STATIC_CACHE]);
const MAX_STATIC_ENTRIES = 120;
const STABLE_PRECACHE = ['/manifest.webmanifest', '/icon.svg'];

async function pruneCacheToLimit(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  const excess = keys.length - maxEntries;
  if (excess <= 0) return;
  await Promise.all(keys.slice(0, excess).map((req) => cache.delete(req)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(STABLE_PRECACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !ACTIVE_CACHES.has(k)).map((k) => caches.delete(k)))
      )
      .then(() => pruneCacheToLimit(STATIC_CACHE, MAX_STATIC_ENTRIES))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Strict NetworkOnly for API and authentication routes
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/login')) {
    return;
  }

  // Runtime cache-first for Next.js 16 content-hashed static chunks, CSS, and self-hosted fonts
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/sounds/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res.status === 200 && !res.redirected) {
              const clone = res.clone();
              event.waitUntil(
                cache
                  .put(req, clone)
                  .then(() => pruneCacheToLimit(STATIC_CACHE, MAX_STATIC_ENTRIES))
                  .catch(() => {})
              );
            }
            return res;
          });
        })
      )
    );
    return;
  }

  // Network-first for '/' shell — cache ONLY non-redirected 200 responses so /login redirects are never cached
  if (url.pathname === '/' || req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.status === 200 && !res.redirected) {
            const clone = res.clone();
            event.waitUntil(
              caches
                .open(SHELL_CACHE)
                .then((cache) => cache.put(req, clone))
                .catch(() => {})
            );
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('/')))
    );
  }
});
