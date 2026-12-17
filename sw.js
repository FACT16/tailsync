// Lets Tailsync open without a signal. Always tries the network first so edits show up.
const CACHE = 'tailsync-5';
const FILES = ['./', 'style.css?v=5', 'foods.js?v=5', 'app.js?v=5', 'icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tailsync-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const font = /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (e.request.method !== 'GET' || (url.origin !== location.origin && !font)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
    if (font && saved) return saved;
    const net = fetch(e.request).then(r => {
      if (r.ok || r.type === 'opaque') cache.put(e.request, r.clone());
      return r;
    });
    if (!saved) return net;
    net.catch(() => {});
    // On a bad connection, stop waiting after 3 seconds and use the saved copy.
    return Promise.race([net.catch(() => saved), new Promise(r => setTimeout(() => r(saved), 3000))]);
  })());
});
