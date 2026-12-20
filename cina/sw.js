// Prima usa la copia salvata (funziona anche senza rete in Cina), intanto aggiorna in background.
const CACHE = 'cina-v1';
const FILES = ['./', './index.html', './style.css', './app.js', './data.js', './manifest.webmanifest', './vendor/leaflet.js', './vendor/leaflet.css', './icons/apple-touch-icon.png', './icons/icon-192.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('cina-') && k !== CACHE && k !== 'cina-mappe').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const isTile = url.hostname.endsWith('tile.openstreetmap.org');
  if (url.origin !== location.origin && !isTile) return;
  const cacheName = isTile ? 'cina-mappe' : CACHE;
  e.respondWith(caches.open(cacheName).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: !isTile });
    const net = fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }).catch(() => hit || c.match('./index.html'));
    return hit || net;
  }));
});
