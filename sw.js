// Keeps a copy of the app on the device so it opens with no signal. The big
// engine files never change under the same release, so they come from the copy;
// everything else is fetched fresh when there is a connection.
const CACHE = 'softball-coach-1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const keep = (res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return res;
  };
  const saved = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(url.pathname.includes('/vendor/')
    ? saved().then((hit) => hit ?? fetch(e.request).then(keep))
    : fetch(e.request).then(keep).catch(() => saved().then((hit) => hit ?? Response.error())));
});
