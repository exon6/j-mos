// 인터넷이 없어도 앱이 열리게 한다. 연결돼 있으면 늘 최신 파일을 쓴다.
const CACHE = 'jmos-4';
const FILES = [
  './', './app.css', './manifest.webmanifest',
  './js/app.js', './js/charts.js', './js/cache.js', './js/html.js', './js/images.js', './js/markdown.js',
  './js/core/dcf.js', './js/core/frontmatter.js', './js/core/github.js', './js/core/invest.js', './js/core/ledger.js', './js/core/market.js', './js/core/queue.js', './js/core/records.js', './js/core/sheetfile.js', './js/core/thoughts.js', './js/core/util.js', './js/core/vault.js', './js/core/views.js',
  './js/screens/find.js', './js/screens/invest.js', './js/screens/ledger.js', './js/screens/note.js', './js/screens/record.js', './js/screens/settings.js', './js/screens/sort.js', './js/screens/stock.js', './js/screens/thoughts.js', './js/screens/today.js',
  './theme/nebula-engine.js', './data/jmos-backtest.json', './data/earnings-series.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // 시험 주소와 이전 앱이 이 주소에 남긴 캐시를 지운다. 과거 주소(old)의 것은 둔다
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => /^jmos-(\d|next-|shell-)/.test(k) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  // GitHub API와 시장 자료는 저장하지 않는다
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // 파일마다 새 것인지 확인해 옛 파일과 새 파일이 섞이지 않게 한다
      const res = await fetch(request.mode === 'navigate' ? request : new Request(request, { cache: 'no-cache' }));
      if (res.ok) cache.put(request, res.clone());
      return res;
    } catch (err) {
      const kept = await cache.match(request, { ignoreSearch: true }) || (request.mode === 'navigate' && await cache.match('./'));
      if (kept) return kept;
      throw err;
    }
  })());
});
