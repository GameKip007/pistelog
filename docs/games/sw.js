/* GameKip Arcade: keeps all games on the device so they work without internet. */
const C = 'games-v1';
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "powder-run/", "powder-run/index.html", "powder-run/manifest.webmanifest", "powder-run/icon-180.png", "powder-run/icon-192.png", "last-lantern/", "last-lantern/index.html", "last-lantern/manifest.webmanifest", "last-lantern/icon-180.png", "last-lantern/icon-192.png", "shift-blocks/", "shift-blocks/index.html", "shift-blocks/manifest.webmanifest", "shift-blocks/icon-180.png", "shift-blocks/icon-192.png", "nitro-ball/", "nitro-ball/index.html", "nitro-ball/manifest.webmanifest", "nitro-ball/icon-180.png", "nitro-ball/icon-192.png", "maze-keep/", "maze-keep/index.html", "maze-keep/manifest.webmanifest", "maze-keep/icon-180.png", "maze-keep/icon-192.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('games-') && n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  // the saved copy first (works offline), and quietly fetch a fresh copy for next time
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('You are offline and this file was not saved yet.', { status: 503, headers: { 'content-type': 'text/plain' } });
  }));
});
