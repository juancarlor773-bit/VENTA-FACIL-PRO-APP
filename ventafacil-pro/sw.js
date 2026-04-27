/* ═══════════════════════════════════════════════════════════
   VentaFácil PRO — sw.js
   Service Worker: hace la app funcionar 100% offline
   después de la primera carga.
═══════════════════════════════════════════════════════════ */

const CACHE = 'ventafacil-v1';

const ARCHIVOS = [
  './',
  './index.html',
  './manifest.json',
  './css/app.css',
  './css/print.css',
  './js/db.js',
  './js/utils.js',
  './js/router.js',
  './js/app.js',
  './js/productos.js',
  './js/ventas.js',
  './js/mandado.js',
  './js/tickets.js',
  './js/reportes.js',
  './js/dashboard.js',
  './js/corte.js',
  './js/emojis.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ARCHIVOS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request)
      .then(cached => cached || fetch(e.request)
        .then(res => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
      )
  );
});
