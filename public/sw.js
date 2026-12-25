// Offline cache: network-first for pages, cache-first for built assets.
const CACHE = 'pharmacy-v4';
/** Keep this version of the app for offline use: its files first, the page last, so the stored page always has its files. */
async function keepPage(res) {
  const c = await caches.open(CACHE);
  const files = [...(await res.clone().text()).matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
  await Promise.all(files.map(async (f) => (await c.match(f)) || c.add(f)));
  await c.put('./index.html', res);
}
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./manifest.webmanifest', './icon.svg'])).then(() => fetch('./', { cache: 'no-store' })).then((r) => { if (!r.ok) throw new Error('page ' + r.status); return keepPage(r); }));
});
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Only app files are cached. Never the sync API (/api/ when served by PocketBase), the PocketBase admin, the version check, the pharmacy PC's addresses, or AI calls.
  if (url.origin === location.origin && (url.pathname.includes('/api/') || url.pathname.includes('/_/') || url.pathname.endsWith('/version.json') || url.pathname.endsWith('/pc.json'))) return;
  if (url.origin !== location.origin && !url.host.includes('fonts.g')) return;
  // the customer page and its data always come fresh from the network (cache only as an offline fallback)
  if (/\/(store|shop)(\.html|\.json)?$/.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-store' }).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; }).catch(() => caches.match(req)));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }).then(async (r) => {
      // when not all files of the new version come down, the version stored before stays
      if (r.ok) { if (/\/(index\.html)?$/.test(url.pathname)) e.waitUntil(keepPage(r.clone()).catch(() => {})); return r; }
      return (r.status >= 500 && await caches.match('./index.html')) || r;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; })));
});
