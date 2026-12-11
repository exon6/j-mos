/* J·MOS Offline App Shell Service Worker (Network-first with offline cache fallback) */
const CACHE_NAME = 'jmos-shell-v20.0';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './theme/sigma-os-v15.css',
  './theme/jmos-v17.css?v=20.0',
  './v2.js?v=20.0',
  './app.js?v=20.0',
  './jmos-research.js?v=20.0',
  './jmos-v18.js?v=20.0',
  './jmos-v19.js?v=20.0',
  './theme/nebula-engine.js?v=20.0',
  './theme/sigma-os-theme-bridge.js?v=20.0',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Never cache GitHub API or external API requests
  if (url.hostname === 'api.github.com' || url.origin !== self.location.origin) {
    return;
  }
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
