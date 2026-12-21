// SEO + privacy-friendly analytics (GA4). No analytics code or cookies load until the visitor accepts.
(function () {
  'use strict';
  var KEY = 'ss:consent';
  var PATHS = { home: '/', player: '/room/player', host: '/room/host' }; // room codes are never sent
  var ga = { id: null, on: false, loaded: false, view: 'home' };
  var dnt = navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true;

  function read() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function loc(view) { return location.origin + (PATHS[view] || '/'); }

  // Private room views must never be indexed. Search engines drop #fragments anyway; this is a safety net.
  function setRobots(noindex) {
    var m = document.querySelector('meta[name="robots"]');
    if (!m) { m = document.createElement('meta'); m.name = 'robots'; document.head.append(m); }
    m.content = noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large';
  }

  function gtag() { window.dataLayer.push(arguments); }

  function send(name, params) {
    if (!ga.on || !ga.loaded) return;
    var p = { page_location: loc(ga.view), page_path: PATHS[ga.view] || '/' };
    for (var k in params) if (Object.prototype.hasOwnProperty.call(params || {}, k)) p[k] = params[k];
    gtag('event', name, p);
  }

  function enable() {
    if (!ga.id) return;
    window['ga-disable-' + ga.id] = false;
    ga.on = true;
    if (!ga.loaded) {
      window.dataLayer = window.dataLayer || [];
      gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      gtag('js', new Date());
      gtag('set', { page_location: loc(ga.view) });
      gtag('config', ga.id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false, page_location: loc(ga.view) });
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ga.id);
      document.head.append(s);
      ga.loaded = true;
    }
    send('page_view');
  }

  function disable() {
    ga.on = false;
    if (ga.id) window['ga-disable-' + ga.id] = true;
    var past = 'expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    var parts = location.hostname.split('.');
    document.cookie.split(';').forEach(function (c) {
      var n = c.split('=')[0].trim();
      if (n !== '_ga' && n.indexOf('_ga_') !== 0) return;
      document.cookie = n + '=; ' + past;
      for (var i = 0; i < parts.length - 1; i++) document.cookie = n + '=; ' + past + '; domain=.' + parts.slice(i).join('.');
    });
  }

  var banner = null;
  function showBanner() {
    if (banner) return;
    banner = document.createElement('div');
    banner.className = 'consent';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Cookie consent');
    var p = document.createElement('p');
    p.textContent = 'We use Google Analytics cookies to count visits and see which countries and devices people use. Names, addresses and draws are never sent. ';
    var a = document.createElement('a');
    a.href = '/privacy.html';
    a.textContent = 'Privacy details';
    p.append(a);
    var row = document.createElement('div');
    row.className = 'row';
    var yes = document.createElement('button');
    yes.type = 'button'; yes.className = 'green'; yes.textContent = 'Accept';
    var no = document.createElement('button');
    no.type = 'button'; no.className = 'ghost'; no.textContent = 'Decline';
    function choose(v) { write(v); banner.remove(); banner = null; if (v === 'granted') enable(); else disable(); }
    yes.onclick = function () { choose('granted'); };
    no.onclick = function () { choose('denied'); };
    row.append(yes, no);
    banner.append(p, row);
    document.body.append(banner);
  }

  window.ssView = function (view) {
    ga.view = view;
    setRobots(view !== 'home');
    if (ga.on && ga.loaded) { gtag('set', { page_location: loc(view) }); send('page_view'); }
  };
  window.ssTrack = function (name, params) { send(name, params || {}); };

  fetch('/api/config').then(function (r) { return r.json(); }).then(function (cfg) {
    if (!cfg || !cfg.gaId || dnt) return; // not configured, or the browser asks not to be tracked
    ga.id = cfg.gaId;
    var btn = document.getElementById('cookie-settings'), sep = document.getElementById('cookie-sep');
    if (btn) { btn.hidden = false; if (sep) sep.hidden = false; btn.onclick = showBanner; }
    var c = read();
    if (c === 'granted') enable(); else if (c !== 'denied') showBanner();
  }).catch(function () {});
})();
