/*
 * Service worker de La Mappe.
 * Le trafic Socket.io et les routes de contrôle sont explicitement écartés.
 */

const VERSION = 'v8';
const SHELL_CACHE = `lamappe-shell-${VERSION}`;
const ASSET_CACHE = `lamappe-assets-${VERSION}`;
const SKIN_CACHE = `lamappe-skins-${VERSION}`;

const CACHES = [SHELL_CACHE, ASSET_CACHE, SKIN_CACHE];

const SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/logo-emblem.png',
  '/favicon.svg?v=20261207',
  '/favicon-32.png?v=20261207',
  '/apple-touch-icon.png?v=20261207',
  '/icon-192.png?v=20261207',
  '/icon-512.png?v=20261207',
  '/icon-maskable-192.png?v=20261207',
  '/icon-maskable-512.png?v=20261207',
];

async function refreshShellUrls(urls) {
  const cache = await caches.open(SHELL_CACHE);
  const unique = Array.from(new Set(urls.filter((u) => typeof u === 'string' && u.startsWith('/'))));
  await Promise.allSettled(
    unique.map(async (url) => {
      try {
        const fresh = await fetch(new Request(url, { cache: 'reload' }));
        if (fresh.ok) {
          await cache.put(url, fresh);
        }
      } catch {
        /* Hors ligne : on conserve l'entrée en cache existante. */
      }
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(refreshShellUrls(SHELL).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !CACHES.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data === 'skip-waiting') {
    self.skipWaiting();
    return;
  }

  if (data && typeof data === 'object' && data.type === 'REFRESH_PWA_ASSETS') {
    const statusKey = typeof data.statusKey === 'string' ? data.statusKey : 'default';
    const manifestUrl =
      typeof data.manifestUrl === 'string' && data.manifestUrl.startsWith('/manifest.webmanifest')
        ? data.manifestUrl
        : '/manifest.webmanifest';
    const extraIcons = Array.isArray(data.iconUrls) ? data.iconUrls : [];
    const targets = ['/manifest.webmanifest', manifestUrl, ...SHELL.slice(3), ...extraIcons];

    event.waitUntil(
      refreshShellUrls(targets).then(async () => {
        const allClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of allClients) {
          client.postMessage({ type: 'PWA_ASSETS_UPDATED', statusKey, updatedAt: Date.now() });
        }
      }),
    );
  }
});

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached || Response.error());
  return cached || network;
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.pathname.startsWith('/socket.io/')) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/health' || url.pathname.startsWith('/_trap/')) return;

  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() => caches.match('/index.html').then((r) => r || Response.error())),
    );
    return;
  }

  // Bundles Vite + polices .woff2 hachées : immuables.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
    return;
  }

  if (url.pathname.startsWith('/skins/')) {
    event.respondWith(staleWhileRevalidate(request, SKIN_CACHE));
    return;
  }

  if (/\.(png|svg|ico|webmanifest)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
  }
});
