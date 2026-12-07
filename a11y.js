/* AhmaMart accessibility layer (keyboard + screen reader support) */
(function () {
  'use strict';

  var FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  var uid = 0;
  var stack = [];
  var wasOpen = new Map();

  function isVisible(el) { return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
  function focusables(root) { return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), isVisible); }
  function ensureId(el, prefix) { if (!el.id) el.id = prefix + (++uid); return el.id; }
  function isOpen(el) { return el.classList.contains('on'); }
  function safeFocus(el) { try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} } }

  function skipTarget() {
    var pv = document.getElementById('pageView');
    if (pv && isVisible(pv)) return pv;
    var m = document.querySelector('main');
    return (m && isVisible(m)) ? m : (pv || m);
  }
  function addSkipLink() {
    if (document.querySelector('.skip-link')) return;
    var t = skipTarget();
    var m = document.querySelector('main');
    if (m && !m.id) m.id = 'main-content';
    var a = document.createElement('a');
    a.className = 'skip-link';
    a.href = '#' + ((t && t.id) || (m && m.id) || 'main-content');
    a.textContent = 'Skip to main content';
    a.addEventListener('click', function (e) {
      var target = skipTarget();
      if (!target) return;
      e.preventDefault();
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus();
      if (target.scrollIntoView) target.scrollIntoView();
    });
    document.body.insertBefore(a, document.body.firstChild);
  }

  function dialogOf(el) { return el.classList.contains('modal-overlay') ? el.querySelector('.modal') : el; }

  function setupDialogs() {
    Array.prototype.forEach.call(document.querySelectorAll('.modal-overlay'), function (ov) {
      var m = ov.querySelector('.modal');
      if (!m) return;
      m.setAttribute('role', 'dialog');
      m.setAttribute('aria-modal', 'true');
      m.setAttribute('tabindex', '-1');
      var h = m.querySelector('h1,h2,h3,.pd-name');
      if (h) m.setAttribute('aria-labelledby', ensureId(h, 'dlg-title-'));
      else m.setAttribute('aria-label', 'Dialog');
      wasOpen.set(ov, isOpen(ov));
    });

    var drawer = document.getElementById('cartDrawer');
    if (drawer) {
      drawer.setAttribute('role', 'dialog');
      drawer.setAttribute('aria-modal', 'true');
      drawer.setAttribute('aria-label', 'Shopping cart');
      drawer.setAttribute('tabindex', '-1');
      syncDrawer(drawer);
      wasOpen.set(drawer, isOpen(drawer));
    }
    var backdrop = document.getElementById('overlay');
    if (backdrop) backdrop.setAttribute('aria-hidden', 'true');

    Array.prototype.forEach.call(document.querySelectorAll('.mclose'), function (b) {
      if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Close');
      if (b.tagName === 'BUTTON' && !b.getAttribute('type')) b.setAttribute('type', 'button');
    });
  }

  function syncDrawer(drawer) {
    var open = isOpen(drawer);
    if (open) { drawer.removeAttribute('aria-hidden'); drawer.inert = false; drawer.removeAttribute('inert'); }
    else { drawer.setAttribute('aria-hidden', 'true'); drawer.inert = true; drawer.setAttribute('inert', ''); }
  }

  function onOpen(el) {
    var dlg = dialogOf(el);
    if (!dlg) return;
    var active = document.activeElement;
    var opener = (active && active !== document.body && !el.contains(active)) ? active : null;
    stack = stack.filter(function (s) { return s.el !== el; });
    stack.push({ el: el, dlg: dlg, opener: opener });
    setTimeout(function () {
      if (!isOpen(el) || (el.contains(document.activeElement) && document.activeElement !== el)) return;
      var field = Array.prototype.filter.call(dlg.querySelectorAll('input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled])'), isVisible)[0];
      safeFocus(field || dlg);
    }, 60);
  }

  function onClose(el) {
    var entry = null;
    stack = stack.filter(function (s) { if (s.el === el) { entry = s; return false; } return true; });
    if (!entry) return;
    var top = stack[stack.length - 1];
    if (top) { safeFocus(top.dlg); return; }
    var o = entry.opener;
    if (o && document.documentElement.contains(o) && isVisible(o)) safeFocus(o);
  }

  function checkState(el) {
    var now = isOpen(el), before = wasOpen.get(el);
    if (el.id === 'cartDrawer') syncDrawer(el);
    if (now === before) return;
    wasOpen.set(el, now);
    if (now) onOpen(el); else onClose(el);
  }

  function watchPopups() {
    var mo = new MutationObserver(function (records) {
      var seen = [];
      records.forEach(function (r) { if (seen.indexOf(r.target) < 0) seen.push(r.target); });
      seen.forEach(checkState);
    });
    var els = Array.prototype.slice.call(document.querySelectorAll('.modal-overlay'));
    var drawer = document.getElementById('cartDrawer');
    if (drawer) els.push(drawer);
    els.forEach(function (el) { mo.observe(el, { attributes: true, attributeFilter: ['class'] }); });
  }

  function closeTop() {
    var top = stack[stack.length - 1];
    if (!top) return;
    var el = top.el;
    var btn = el.id === 'cartDrawer' ? document.getElementById('cartCloseBtn') : el.querySelector('.mclose');
    if (btn) btn.click();
    if (isOpen(el)) el.classList.remove('on');
    if (el.id === 'cartDrawer') { var bd = document.getElementById('overlay'); if (bd) bd.classList.remove('on'); }
  }

  function onKeydown(e) {
    if (e.defaultPrevented) return;
    stack = stack.filter(function (s) { return isOpen(s.el); });
    var top = stack[stack.length - 1];

    if (e.key === 'Escape' || e.key === 'Esc') {
      if (top) { e.preventDefault(); closeTop(); }
      return;
    }

    if (e.key === 'Tab' && top) {
      var list = focusables(top.dlg);
      var active = document.activeElement;
      if (!list.length) { e.preventDefault(); safeFocus(top.dlg); return; }
      var first = list[0], last = list[list.length - 1];
      if (!top.dlg.contains(active) || active === top.dlg) {
        e.preventDefault(); safeFocus(e.shiftKey ? last : first);
      } else if (e.shiftKey && active === first) {
        e.preventDefault(); safeFocus(last);
      } else if (!e.shiftKey && active === last) {
        e.preventDefault(); safeFocus(first);
      }
      return;
    }

    if ((e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') && e.target && e.target.matches && e.target.matches('.card[data-open][role="button"]')) {
      e.preventDefault();
      e.target.click();
    }
  }

  function enhanceCards(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('.card[data-open]'), function (c) {
      if (c.getAttribute('data-a11y')) return;
      c.setAttribute('data-a11y', '1');
      if (!c.querySelector('a.cname-a')) {
        c.setAttribute('tabindex', '0');
        if (!c.getAttribute('role')) c.setAttribute('role', 'button');
        var nm = c.querySelector('.cname');
        if (nm && !c.getAttribute('aria-label')) c.setAttribute('aria-label', nm.textContent.trim() + ' - view details');
      }
    });
  }

  var liveBox = null;
  function announce(msg) {
    if (!liveBox) return;
    liveBox.textContent = '';
    setTimeout(function () { liveBox.textContent = msg; }, 80);
  }
  function setupLive() {
    liveBox = document.createElement('div');
    liveBox.id = 'a11y-status';
    liveBox.className = 'sr-only';
    liveBox.setAttribute('role', 'status');
    liveBox.setAttribute('aria-live', 'polite');
    liveBox.setAttribute('aria-atomic', 'true');
    document.body.appendChild(liveBox);

    Array.prototype.forEach.call(document.querySelectorAll('[id$="Msg"],#emptyState'), function (el) {
      if (!el.getAttribute('aria-live')) { el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.setAttribute('aria-atomic', 'true'); }
    });

    var badge = document.getElementById('cartCount');
    if (badge) {
      badge.setAttribute('aria-hidden', 'true');
      var last = badge.textContent;
      new MutationObserver(function () {
        var t = badge.textContent;
        if (t === last) return;
        last = t;
        var n = parseInt(t, 10) || 0;
        announce('Cart: ' + n + (n === 1 ? ' item' : ' items'));
      }).observe(badge, { childList: true, characterData: true, subtree: true });
      var cb = document.getElementById('cartBtn');
      if (cb && !cb.getAttribute('aria-haspopup')) cb.setAttribute('aria-haspopup', 'dialog');
    }
  }

  function init() {
    addSkipLink();
    setupDialogs();
    watchPopups();
    setupLive();
    enhanceCards();
    document.addEventListener('keydown', onKeydown);

    var pending = false;
    new MutationObserver(function () {
      if (pending) return;
      pending = true;
      (window.requestAnimationFrame || setTimeout)(function () { pending = false; enhanceCards(); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
