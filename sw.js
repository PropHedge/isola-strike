// Service worker: il telecomando si apre anche con rete scarsa.
// Prima prova la rete (così ricevi sempre gli aggiornamenti), se manca usa la copia salvata.
const CACHE = 'isola-strike-v4';
const CORE = ['controller.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-180.png', 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const mine = url.origin === location.origin || url.hostname === 'unpkg.com';
  if (!mine) return;
  e.respondWith(fetch(req, { cache: 'no-store' }).then(res => {
    if (res.ok && (url.pathname.endsWith('controller.html') || CORE.some(p => req.url.endsWith(p)))) {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy));
    }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })));
});
