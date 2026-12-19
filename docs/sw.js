/* Webversie: de app en bekeken kaartdelen blijven werken zonder bereik. */
const APP = 'app-4', TEGELS = 'tegels-1', MAX = 900;
const BESTANDEN = ['./', 'index.html', 'app.css', 'app.js', 'engine.js', 'demo.js', 'gps.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png',
  'vendor/leaflet.js', 'vendor/leaflet.css', 'fonts/barlow-500.woff2', 'fonts/barlow-600.woff2', 'fonts/barlow-semi-600.woff2'];
const KAART = ['server.arcgisonline.com', 'a.tile.opentopomap.org', 'tiles.opensnowmap.org'];

self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(BESTANDEN)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => (n.startsWith('app-') || n.startsWith('tegels-')) && n !== APP && n !== TEGELS).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (KAART.includes(u.hostname)) {
    e.respondWith(caches.open(TEGELS).then(async c => {
      const al = await c.match(e.request); if (al) return al;
      const r = await fetch(e.request);
      if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()); c.keys().then(k => { for (let i = 0; i < k.length - MAX; i++) c.delete(k[i]); }); }
      return r;
    }));
  } else if (u.origin === location.origin) {
    // eerst het net (dan krijg je updates), anders de bewaarde versie
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(APP).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
