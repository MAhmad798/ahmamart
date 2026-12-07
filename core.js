/* AhmaMart shared UI utilities: XSS/URL sanitization, magic-byte upload checks, accessible dialogs, toasts, wishlist store */
(function () {
  'use strict';
  if (window.AHMA) return;

  var LEGACY_MAP = {
    ahma_cart: 'usw_cart',
    ahma_last_phone: 'usw_last_phone',
    ahma_my_orders: 'usw_my_orders',
    ahma_admin_fail: 'usw_admin_fail',
    ahma_low_stock: 'usw_low_stock',
    ahma_rep_range: 'usw_rep_range',
    ahma_label_size: 'usw_label_size'
  };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function safeSlug(v, fb) {
    var s = String(v == null ? '' : v).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
    return s || (fb || 'unknown');
  }

  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function safeUrl(u, allowMailTel) {
    var s = String(u == null ? '' : u).trim();
    if (!s) return '';
    if (/[\u0000-\u001F\u007F]/.test(s)) return '';
    if (/^(?:javascript|vbscript|file):/i.test(s)) return '';
    if (/^data:image\/svg\+xml/i.test(s)) return '';
    if (/^(?:\/(?!\/)|\.\/|\.\.\/|#|[\w.-]+\.(?:html|png|jpe?g|webp|gif|css|ico|json|xml|txt)(?:[?#][^\s"<>]*)?$)/i.test(s)) return s;
    if (/^https?:\/\//i.test(s)) {
      try {
        var parsed = new URL(s);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
      } catch (e) {
        return '';
      }
    }
    if (/^blob:/i.test(s)) return s;
    if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    if (allowMailTel && (/^mailto:[^\s<>"]+$/i.test(s) || /^tel:[+0-9()\-\s]+$/i.test(s))) return s;
    return '';
  }

  function detectImageMime(bytes) {
    if (!bytes || bytes.length < 12) return null;
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return 'image/gif';
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
    return null;
  }

  function isValidImageFile(file) {
    if (!file || typeof file.slice !== 'function') return Promise.resolve(false);
    if (!/^image\/(?:jpeg|jpg|png|webp|gif)$/i.test(file.type || '')) return Promise.resolve(false);
    try {
      return file.slice(0, 16).arrayBuffer().then(function (buf) {
        return !!detectImageMime(new Uint8Array(buf));
      }, function () { return false; });
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  function lsGet(key, fallback) {
    try {
      var val = localStorage.getItem(key);
      if (val != null) return val;
      var legacyKey = LEGACY_MAP[key] || (key.indexOf('ahma_') === 0 ? 'usw_' + key.slice(5) : null);
      if (legacyKey) {
        var legacyVal = localStorage.getItem(legacyKey);
        if (legacyVal != null) {
          localStorage.setItem(key, legacyVal);
          localStorage.removeItem(legacyKey);
          return legacyVal;
        }
      }
      return fallback !== undefined ? fallback : null;
    } catch (e) {
      return fallback !== undefined ? fallback : null;
    }
  }

  function lsSet(key, val) {
    try {
      localStorage.setItem(key, String(val));
      var legacyKey = LEGACY_MAP[key];
      if (legacyKey) localStorage.removeItem(legacyKey);
    } catch (e) {}
  }

  function lsDel(key) {
    try {
      localStorage.removeItem(key);
      var legacyKey = LEGACY_MAP[key];
      if (legacyKey) localStorage.removeItem(legacyKey);
    } catch (e) {}
  }

  /* ---------- Accessible Toast Notifications ---------- */
  var toastWrap = null;
  function getToastWrap() {
    if (toastWrap && document.body.contains(toastWrap)) return toastWrap;
    toastWrap = document.createElement('div');
    toastWrap.className = 'ahma-toasts';
    toastWrap.setAttribute('aria-live', 'polite');
    toastWrap.setAttribute('aria-atomic', 'false');
    document.body.appendChild(toastWrap);
    return toastWrap;
  }

  function toast(msg, kind) {
    if (!msg) return;
    var wrap = getToastWrap();
    var el = document.createElement('div');
    el.className = 'ahma-toast ' + (kind === 'err' ? 'err' : kind === 'ok' ? 'ok' : 'info');
    el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
    var sp = document.createElement('span');
    sp.textContent = String(msg);
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'ahma-toast-x';
    close.setAttribute('aria-label', 'Dismiss notification');
    close.textContent = '✕';
    close.addEventListener('click', function () { el.remove(); });
    el.appendChild(sp);
    el.appendChild(close);
    wrap.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.remove(); }, kind === 'err' ? 5200 : 3400);
  }

  /* ---------- Accessible Confirm & Prompt Dialogs ---------- */
  function createModalDialog(opts) {
    return new Promise(function (resolve) {
      var prev = document.activeElement;
      var ov = document.createElement('div');
      ov.className = 'ahma-dlg-ov';
      var box = document.createElement('div');
      box.className = 'ahma-dlg';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-labelledby', 'ahmaDlgTitle');

      var title = document.createElement('h3');
      title.id = 'ahmaDlgTitle';
      title.textContent = opts.title || 'Please confirm';
      box.appendChild(title);

      var body = document.createElement('p');
      body.className = 'ahma-dlg-msg';
      body.textContent = opts.message || '';
      box.appendChild(body);

      var input = null;
      if (opts.mode === 'prompt') {
        input = document.createElement(opts.multiline ? 'textarea' : 'input');
        input.className = 'ahma-dlg-in';
        if (!opts.multiline) input.type = opts.inputType || 'text';
        else input.rows = 3;
        input.value = opts.defaultValue != null ? String(opts.defaultValue) : '';
        if (opts.placeholder) input.placeholder = opts.placeholder;
        box.appendChild(input);
      }

      var acts = document.createElement('div');
      acts.className = 'ahma-dlg-acts';

      if (opts.mode !== 'alert') {
        var cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn ghost';
        cancelBtn.textContent = opts.cancelText || 'Cancel';
        cancelBtn.addEventListener('click', function () { finish(opts.mode === 'prompt' ? null : false); });
        acts.appendChild(cancelBtn);
      }

      var okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'btn ' + (opts.danger ? 'ahma-danger' : 'pri');
      okBtn.textContent = opts.okText || (opts.mode === 'alert' ? 'OK' : 'Confirm');
      okBtn.addEventListener('click', function () {
        if (opts.mode === 'prompt') finish(input ? input.value : '');
        else finish(true);
      });
      acts.appendChild(okBtn);
      box.appendChild(acts);
      ov.appendChild(box);
      document.body.appendChild(ov);

      var done = false;
      function finish(res) {
        if (done) return;
        done = true;
        document.removeEventListener('keydown', onKey);
        ov.remove();
        try { if (prev && prev.focus) prev.focus({ preventScroll: true }); } catch (e) {}
        resolve(res);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); finish(opts.mode === 'prompt' ? null : false); }
        else if (e.key === 'Enter' && opts.mode === 'prompt' && !opts.multiline && document.activeElement === input) {
          e.preventDefault();
          finish(input.value);
        }
      }
      ov.addEventListener('click', function (e) { if (e.target === ov) finish(opts.mode === 'prompt' ? null : false); });
      document.addEventListener('keydown', onKey);
      setTimeout(function () { try { (input || okBtn).focus(); if (input && input.select) input.select(); } catch (e) {} }, 20);
    });
  }

  function confirmDialog(message, opts) {
    opts = opts || {};
    return createModalDialog({
      mode: 'confirm',
      title: opts.title || 'Confirm action',
      message: message,
      okText: opts.okText || 'Confirm',
      cancelText: opts.cancelText || 'Cancel',
      danger: !!opts.danger
    });
  }

  function promptDialog(message, opts) {
    opts = opts || {};
    return createModalDialog({
      mode: 'prompt',
      title: opts.title || 'Enter details',
      message: message,
      defaultValue: opts.defaultValue || '',
      placeholder: opts.placeholder || '',
      okText: opts.okText || 'Save',
      cancelText: opts.cancelText || 'Cancel',
      multiline: !!opts.multiline
    });
  }

  function openSafeUrl(url) {
    var clean = safeUrl(url, false);
    if (!clean || /^(?:data:|blob:)/i.test(clean)) {
      toast('Blocked unsafe URL', 'err');
      return false;
    }
    var a = document.createElement('a');
    a.href = clean;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); }, 100);
    return true;
  }

  /* ---------- Wishlist Store ---------- */
  var WISH_KEY = 'ahma_wishlist';
  function loadWish() {
    try {
      var raw = lsGet(WISH_KEY, '[]');
      var arr = JSON.parse(raw || '[]');
      if (!Array.isArray(arr)) return [];
      return arr.filter(function (x) { return x && x.id != null; }).map(function (x) {
        return {
          id: x.id,
          name: String(x.name || 'Product'),
          price: Math.max(0, Number(x.price || 0)),
          image_url: safeUrl(x.image_url, false),
          stock: Number(x.stock == null ? 1 : x.stock)
        };
      });
    } catch (e) { return []; }
  }
  function saveWish(arr) {
    lsSet(WISH_KEY, JSON.stringify(arr));
    syncWishUI(arr);
    try { window.dispatchEvent(new CustomEvent('ahma:wishlist', { detail: arr })); } catch (e) {}
  }
  function syncWishUI(arr) {
    var items = arr || loadWish();
    var badge = document.getElementById('wishCount');
    if (badge) {
      badge.textContent = String(items.length);
      badge.style.display = items.length ? '' : 'none';
    }
    var map = {};
    items.forEach(function (x) { map[String(x.id)] = true; });
    Array.prototype.forEach.call(document.querySelectorAll('[data-wish-id]'), function (btn) {
      var on = !!map[btn.getAttribute('data-wish-id')];
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (btn.classList.contains('wish-btn')) btn.textContent = on ? '♥' : '♡';
    });
  }
  var wishlist = {
    all: loadWish,
    count: function () { return loadWish().length; },
    has: function (id) { return loadWish().some(function (x) { return String(x.id) === String(id); }); },
    toggle: function (item) {
      if (!item || item.id == null) return false;
      var arr = loadWish();
      var idx = -1;
      for (var i = 0; i < arr.length; i++) if (String(arr[i].id) === String(item.id)) { idx = i; break; }
      var added;
      if (idx >= 0) { arr.splice(idx, 1); added = false; toast('Removed from saved items', 'info'); }
      else {
        arr.unshift({
          id: item.id,
          name: String(item.name || 'Product'),
          price: Number(item.price || 0),
          image_url: safeUrl(item.image_url, false),
          stock: Number(item.stock == null ? 1 : item.stock)
        });
        added = true;
        toast('Saved to wishlist', 'ok');
      }
      saveWish(arr);
      return added;
    },
    remove: function (id) {
      var arr = loadWish().filter(function (x) { return String(x.id) !== String(id); });
      saveWish(arr);
    },
    clear: function () { saveWish([]); }
  };

  /* ---------- Delegated Image Fallbacks & Declarative Button Triggers ---------- */
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (!img || img.tagName !== 'IMG') return;
    var fb = img.getAttribute('data-fb');
    if (!fb) return;
    if (fb === 'hide') {
      img.style.display = 'none';
    } else if (fb === 'next' || fb === 'next-inline') {
      img.style.display = 'none';
      if (img.nextElementSibling) img.nextElementSibling.style.display = fb === 'next-inline' ? 'inline-flex' : 'flex';
    } else if (fb === 'parent-fallback') {
      img.style.display = 'none';
      if (img.parentElement) img.parentElement.classList.add('noimg');
    }
  }, true);

  document.addEventListener('click', function (e) {
    var fBtn = e.target.closest && e.target.closest('[data-focus]');
    if (fBtn) {
      var t1 = document.getElementById(fBtn.getAttribute('data-focus'));
      if (t1) t1.focus();
      return;
    }
    var trBtn = e.target.closest && e.target.closest('[data-trigger]');
    if (trBtn) {
      var t2 = document.getElementById(trBtn.getAttribute('data-trigger'));
      if (t2) t2.click();
    }
  });

  /* ---------- Service Worker Registration ---------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      try { navigator.serviceWorker.register('./sw.js').catch(function () {}); } catch (e) {}
    });
  }

  function initMobileNav() {
    var btn = document.getElementById('mobNavBtn');
    var drawer = document.getElementById('mobNavDrawer');
    var ov = document.getElementById('mobNavOverlay');
    var closeBtn = document.getElementById('mobNavClose');
    if (!btn || !drawer) return;

    var closeTimer = null;
    var rafId = 0;
    function setOpen(open) {
      clearTimeout(closeTimer);
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        drawer.hidden = false;
        if (ov) ov.hidden = false;
        rafId = requestAnimationFrame(function () {
          rafId = 0;
          if (btn.getAttribute('aria-expanded') === 'true') {
            drawer.classList.add('open');
            if (ov) ov.classList.add('open');
          }
        });
        document.body.style.overflow = 'hidden';
        setTimeout(function () { try { if (closeBtn) closeBtn.focus(); } catch (e) {} }, 40);
      } else {
        drawer.classList.remove('open');
        if (ov) ov.classList.remove('open');
        document.body.style.overflow = '';
        closeTimer = setTimeout(function () {
          if (!drawer.classList.contains('open')) {
            drawer.hidden = true;
            if (ov) ov.hidden = true;
          }
        }, 240);
      }
    }

    btn.addEventListener('click', function () {
      var isOpen = drawer.classList.contains('open');
      setOpen(!isOpen);
    });
    if (closeBtn) closeBtn.addEventListener('click', function () { setOpen(false); try { btn.focus(); } catch (e) {} });
    if (ov) ov.addEventListener('click', function () { setOpen(false); try { btn.focus(); } catch (e) {} });
    drawer.addEventListener('click', function (e) {
      var item = e.target.closest && e.target.closest('a, [data-trigger], [data-mob-close]');
      if (item) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && drawer.classList.contains('open')) {
        setOpen(false);
        try { btn.focus(); } catch (err) {}
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    syncWishUI();
    initMobileNav();
  });

  window.AHMA = {
    esc: esc,
    safeSlug: safeSlug,
    csvCell: csvCell,
    safeUrl: safeUrl,
    detectImageMime: detectImageMime,
    isValidImageFile: isValidImageFile,
    openSafeUrl: openSafeUrl,
    lsGet: lsGet,
    lsSet: lsSet,
    lsDel: lsDel,
    toast: toast,
    confirm: confirmDialog,
    prompt: promptDialog,
    wishlist: wishlist,
    syncWishUI: syncWishUI
  };
})();
