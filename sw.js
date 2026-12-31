// Offline shell. Serves from cache, refreshes the cache in the background,
// so a new version shows up the second time the app is opened.
const CACHE = 'todd-v8';
const SHELL = ['./', 'styles.css', 'app.js', 'store.js', 'lists.js', 'lookups.js', 'config.js', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  const own = url.origin === location.origin;
  const sdk = url.href.startsWith('https://www.gstatic.com/firebasejs/');
  if (req.method !== 'GET' || !(own || sdk)) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: own && req.mode === 'navigate' });
    const fresh = fetch(req).then(res => {
      if (res.ok) cache.put(own && req.mode === 'navigate' ? './' : req, res.clone());
      return res;
    });
    if (hit) { fresh.catch(() => {}); return hit; }
    return fresh;
  }));
});
