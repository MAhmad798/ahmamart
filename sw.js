/* AhmaMart service worker (v5) — instant repeat visits, SWR catalog, and cached product images */
const CACHE = 'ahma-static-v5';
const IMG_CACHE = 'ahma-img-v1';
const VER = '20261206a';
const SHELL = [
  'style.css?v=' + VER,
  'config.js?v=' + VER,
  'core.js?v=' + VER,
  'theme.js?v=' + VER,
  'app.js?v=' + VER,
  'reviews.js?v=' + VER,
  'a11y.js?v=' + VER,
  'logo-wordmark.webp',
  'catalog-seed.json',
  '404.html'
];
const STATIC = /\.(?:css|js|png|webp|jpe?g|svg|ico|woff2?|json)$/i;
const SUPA_IMG = /^https:\/\/wfdedrzkqtndnqulvpos\.supabase\.co\/storage\/v1\/object\/public\//i;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
    } catch (e) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      if (self.registration && self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
    } catch (e) {}
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE && k !== IMG_CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (SUPA_IMG.test(req.url)) {
    event.respondWith((async () => {
      const cache = await caches.open(IMG_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        return Response.error();
      }
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      const preload = event.preloadResponse ? event.preloadResponse.catch(() => null) : Promise.resolve(null);
      const net = preload.then(p => p || fetch(req)).then(res => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      });
      if (cached) {
        event.waitUntil(net.catch(() => {}));
        return cached;
      }
      try {
        return await net;
      } catch (e) {
        return (await cache.match('404.html')) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.endsWith('/api/fast-catalog') || url.pathname === '/api/fast-catalog') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      const refresh = fetch(req).then(res => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      });
      if (hit) {
        event.waitUntil(refresh.catch(() => {}));
        return hit;
      }
      return refresh;
    })());
    return;
  }

  if (!STATIC.test(url.pathname) || url.pathname.endsWith('/sw.js')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    const refresh = fetch(req).then(res => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    });
    if (hit) {
      event.waitUntil(refresh.catch(() => {}));
      return hit;
    }
    return refresh;
  })());
});
