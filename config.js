/* AhmaMart shared configuration, pre-paint theme, fast-catalog prefetch & idle analytics */
(function () {
  'use strict';

  var CFG = {
    SITE_NAME: 'AhmaMart',
    SITE_URL: 'https://ahmamart.com',
    SUPABASE_URL: 'https://wfdedrzkqtndnqulvpos.supabase.co',
    SUPABASE_KEY: 'sb_publishable_zbw6qV6FQARxUcuWi9vtrw_brjtRecp',
    WHATSAPP_NUM: '923296063123',
    WHATSAPP_DISPLAY: '0329 6063123',
    SUPPORT_EMAIL: 'helloahmamar@gmail.com',
    GA_ID: 'G-082HB3GNF1',
    META_PIXEL_ID: '2605006919930259',
    COD_MAX_TOTAL: 3000,
    FREE_SHIP_THRESHOLD: 2000
  };
  window.AHMA_CONFIG = CFG;

  /* 1. Pre-paint dark/light theme application (no flash) */
  var root = document.documentElement;
  var dark = false;
  try {
    var saved = localStorage.getItem('ahma_theme');
    dark = saved === 'dark' || (!saved && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
  } catch (e) {}

  if (document.head) {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#0f0f11' : '#ff4747');
  }

  /* 2. Redirect legacy storefront #admin links straight to isolated admin.html */
  var path = '';
  try {
    path = (location.pathname || '').toLowerCase();
    var isAdminPage = /\/admin\.html$/.test(path);
    var isCustomerUtil = /\/(login|sell|returns|invoice)\.html$/.test(path);
    if (!isAdminPage && !isCustomerUtil && location.hash === '#admin') {
      location.replace('admin.html#admin');
      return;
    }
  } catch (e) {}

  /* 3. Instant same-origin catalog prefetch (edge SWR API -> static catalog-seed.json fallback) */
  try {
    var isStorefront = /(?:^|\/)(?:index\.html|category\.html|product\.html)?$/i.test(path);
    if (isStorefront && window.fetch && !window.__ahmaFast) {
      var readJson = function (u) {
        return fetch(u)
          .then(function (r) { return r && r.ok ? r.json() : null; })
          .catch(function () { return null; });
      };
      window.__ahmaFast = readJson('api/fast-catalog').then(function (d) {
        if (d && d.ok && Array.isArray(d.categories) && Array.isArray(d.products)) {
          window.__ahmaFastRatings = d.ratings || null;
          return d;
        }
        return readJson('catalog-seed.json').then(function (s) {
          if (s && Array.isArray(s.categories) && Array.isArray(s.products)) {
            window.__ahmaFastRatings = s.ratings || null;
            return s;
          }
          return null;
        });
      });
    }
  } catch (e) {}

  /* 4. Deferred Analytics after load + idle so first-second storefront stays uncontended */
  function loadAnalytics() {
    try {
      if (/\/admin\.html$/i.test(location.pathname || '')) return;
      if (CFG.GA_ID && !window.gtag) {
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { window.dataLayer.push(arguments); };
        window.gtag('js', new Date());
        window.gtag('config', CFG.GA_ID, { anonymize_ip: true });
        var gs = document.createElement('script');
        gs.async = true;
        gs.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(CFG.GA_ID);
        document.head.appendChild(gs);
      }
      if (CFG.META_PIXEL_ID && !window.fbq) {
        var f = window, b = document, n;
        if (!f.fbq) {
          n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
          if (!f._fbq) f._fbq = n;
          n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
          var ms = b.createElement('script');
          ms.async = true;
          ms.src = 'https://connect.facebook.net/en_US/fbevents.js';
          document.head.appendChild(ms);
        }
        window.fbq('init', CFG.META_PIXEL_ID);
        window.fbq('track', 'PageView');
      }
    } catch (e) {}
  }

  function scheduleAnalytics() {
    if (window.requestIdleCallback) window.requestIdleCallback(loadAnalytics, { timeout: 3000 });
    else setTimeout(loadAnalytics, 1600);
  }
  if (document.readyState === 'complete') scheduleAnalytics();
  else window.addEventListener('load', scheduleAnalytics, { once: true });
})();
