// Offline cache for Mini Arcade. Bump VERSION whenever game files change.
const VERSION = 'arcade-v17';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'zombie/', 'zombie/index.html', 'zombie/game.js?v=10', 'sort/', 'sort/index.html', 'sort/sort.js?v=7'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Page loads: let the browser fetch normally (Safari shows a blank page if a
  // service worker answers a navigation with a redirected or altered request).
  // Page loads: always ask the server for a fresh copy (skip the browser's 10-minute
  // HTTP cache) so a new version shows up right away. A redirect is passed on as a
  // real redirect, because Safari shows a blank page for a "redirected" response.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
        .then((r) => (r.redirected ? Response.redirect(r.url, 302) : r))
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
    );
    return;
  }
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((r) => {
      if (r.ok && !r.redirected) { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return r;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
