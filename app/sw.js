/* SONIL 손일 앱 — 오프라인 캐시 서비스 워커 (상대경로 · 버전 태깅) */
const VERSION = 'sonil-app-v2.0.0';
const PRECACHE = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './coach.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './assets/favicon.svg',
  './assets/hero-pov-towel.webp',
  './assets/pov-kitchen-dishes.webp',
  './assets/pov-headmount-setup.jpg',
  './assets/pov-prep-veggies.jpg',
  './assets/pov-desk-tidy.jpg',
  './assets/pov-vacuum-floor.jpg',
  './assets/pov-fridge-organize.jpg',
  './assets/pov-recycle-bag.jpg',
  './assets/pov-bed-making.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
