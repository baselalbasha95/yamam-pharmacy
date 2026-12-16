// Offline cache: network-first for pages, cache-first for built assets.
const CACHE = 'pharmacy-v3';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg']))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only app files are cached. Never the sync API (/api/ when served by PocketBase), the PocketBase admin, or AI calls.
  if (url.origin === location.origin && (url.pathname.includes('/api/') || url.pathname.includes('/_/'))) return;
  if (url.origin !== location.origin && !url.host.includes('fonts.g')) return;
  // the customer page and its data always come fresh from the network (cache only as an offline fallback)
  if (/\/(store|shop)(\.html|\.json)?$/.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-store' }).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; }).catch(() => caches.match(req)));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }).then((r) => { caches.open(CACHE).then((c) => c.put('./index.html', r.clone())); return r; }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; })));
});
