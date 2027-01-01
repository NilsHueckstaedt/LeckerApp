/* LeckerApp – Service Worker: Netz zuerst (immer der neueste Stand), sonst Zwischenspeicher (offline). */
const CACHE = 'lecker-v4';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const isImage = req.destination === 'image';
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Bilder ändern sich nicht: erst Zwischenspeicher, das spart Daten.
      if (isImage) {
        const hit = await cache.match(req);
        if (hit) return hit;
      }
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        const hit = await cache.match(req);
        if (hit) return hit;
        throw err;
      }
    })()
  );
});
