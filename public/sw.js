const CACHE = 'fintrack-shell-v2';
const BRAND_ASSETS = [
  '/icon.svg', '/favicon.ico', '/favicon-16.png', '/favicon-32.png', '/apple-touch-icon.png',
  '/pwa-192.png', '/pwa-512.png', '/pwa-maskable-512.png', '/manifest.webmanifest',
  '/brand/fintrack-symbol-on-light.svg', '/brand/fintrack-symbol-on-dark.svg',
];
const SHELL = ['/', ...BRAND_ASSETS];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin || new URL(request.url).pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/')));
    return;
  }
  const path = new URL(request.url).pathname;
  if (BRAND_ASSETS.includes(path) || path.startsWith('/_next/static/')) {
    event.respondWith(caches.open(CACHE).then(async cache => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }));
  }
});
