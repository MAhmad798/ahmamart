/* AhmaMart shared configuration, pre-paint theme, and deferred analytics */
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

  var syncThemeMeta = function () {
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#0f0f11' : '#ff4747');
  };
  if (document.head) syncThemeMeta();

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

  /* 3. Early non-blocking REST prefetch matching real Supabase schema & app.js contract */
  try {
    var noPre = /\/(admin|login|sell|returns|invoice|404)\.html$/i.test(path);
    if (!noPre && window.fetch && !window.__ahmaPre) {
      var headers = { apikey: CFG.SUPABASE_KEY, Authorization: 'Bearer ' + CFG.SUPABASE_KEY };
      var base = CFG.SUPABASE_URL + '/rest/v1/';
      var getJson = function (q) {
        return fetch(base + q, { headers: headers })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; });
      };
      var pre = {
        cats: getJson('categories?select=*&store_id=eq.1&order=id.asc').then(function (rows) {
          return Array.isArray(rows) ? { data: rows, error: null } : null;
        })
      };
      var isHome = /(?:^|\/)(?:index\.html)?$/i.test(path);
      if (isHome) {
        var fReq = getJson('products?select=*&store_id=eq.1&stock=gt.0&order=id.desc&limit=16');
        var dReq = getJson('products?select=*&store_id=eq.1&compare_at_price=not.is.null&stock=gt.0&order=id.desc&limit=18');
        pre.feed = Promise.all([fReq, dReq]).then(function (res) {
          var f = Array.isArray(res[0]) ? res[0] : null;
          var d = Array.isArray(res[1]) ? res[1] : null;
          if (!f && !d) return null;
          var seen = {}, ids = [];
          (f || []).concat(d || []).forEach(function (x) {
            if (x && x.id != null && !seen[x.id]) {
              seen[x.id] = 1;
              ids.push(x.id);
            }
          });
          if (!ids.length) return { f: f || [], d: d || [], imgs: [], vars: [] };
          var inList = ids.map(function (id) { return encodeURIComponent(id); }).join(',');
          return Promise.all([
            getJson('product_images?select=*&product_id=in.(' + inList + ')&order=sort_order.asc'),
            getJson('product_variants?select=*&product_id=in.(' + inList + ')&order=sort_order.asc,id.asc')
          ]).then(function (sub) {
            return {
              f: f || [],
              d: d || [],
              imgs: Array.isArray(sub[0]) ? sub[0] : [],
              vars: Array.isArray(sub[1]) ? sub[1] : []
            };
          });
        });
      }
      window.__ahmaPre = pre;
    }
  } catch (e) {}

  /* 4. Deferred Analytics (only on non-admin storefront pages) */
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

  if (document.readyState === 'complete') {
    setTimeout(loadAnalytics, 800);
  } else {
    window.addEventListener('load', function () {
      if (window.requestIdleCallback) window.requestIdleCallback(loadAnalytics, { timeout: 2500 });
      else setTimeout(loadAnalytics, 800);
    }, { once: true });
  }
})();
