// Keeps a copy of the app on the device so it opens with no signal. The engine
// in vendor/ and the pictures and films in art/ never change under the same name,
// so they come from the copy; a new one gets a new name. Everything else is
// fetched fresh when there is a good connection.
const CACHE = 'softball-coach-1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg'];

const PATIENCE = 3500; // how long a weak signal gets before the copy is used, in ms
const fromCopy = new Set(); // pages that opened from the copy; their files do too, so versions never mix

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
  // Asks the server every time, so that an update never arrives in parts.
  const fresh = () => fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(keep);
  const page = async () => {
    const copy = await saved();
    if (!copy) return fresh();
    const res = await Promise.race([fresh().catch(() => null), new Promise((r) => { setTimeout(r, PATIENCE); })]);
    if (res?.ok) return res;
    fromCopy.add(e.resultingClientId);
    return copy;
  };
  const copyFirst = () => saved().then((hit) => hit ?? fetch(e.request).then(keep));
  e.respondWith(e.request.mode === 'navigate' ? page()
    : /\/(vendor|art)\//.test(url.pathname) || fromCopy.has(e.clientId) ? copyFirst()
      : fresh().catch(() => saved().then((hit) => hit ?? Response.error())));
});
