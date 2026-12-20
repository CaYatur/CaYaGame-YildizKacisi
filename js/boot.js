/* Yıldız Kaçışı: yükleyici. Önce sitenin SDK'sını (/sdk/v1) dener; yoksa depodaki kopyayı, tarayıcı deposu
   kapalı bir çerçevedeyse küçük yedeği (js/sdk-lite.js) yükler. Sonra oyun dosyalarını sırayla yükler. */
(function () {
  'use strict';
  var GAME = ['js/core/rng.js', 'js/core/data.js', 'js/core/sim.js', 'js/core/progress.js', 'js/audio.js', 'js/input.js', 'js/render.js', 'js/net.js', 'js/app.js'];
  function load(src) {
    return new Promise(function (ok, fail) {
      var s = document.createElement('script'); s.src = src; s.async = false;
      s.onload = function () { ok(src); }; s.onerror = function () { fail(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  function storageWorks() { try { var k = '__yk'; window.localStorage.setItem(k, '1'); window.localStorage.removeItem(k); return true; } catch (e) { return false; } }
  function sdk() {
    var local = function () { return load(storageWorks() ? 'vendor/cayagame.js' : 'js/sdk-lite.js'); };
    if (location.protocol === 'file:') return local();
    return load('/sdk/v1/cayagame.js').then(function () { if (!window.CaYaGame) throw new Error('no sdk'); }).catch(local);
  }
  sdk().then(function () { return GAME.reduce(function (p, f) { return p.then(function () { return load(f); }); }, Promise.resolve()); })
    .then(function () { window.YK.App.start(); })
    .catch(function (e) {
      var ui = document.getElementById('ui');
      if (ui) ui.innerHTML = '<div class="panel narrow"><h2>Yıldız Kaçışı</h2><p>Oyun yüklenemedi. Sayfayı yenileyin. / The game failed to load. Please reload.</p><p class="muted small">' + String(e && e.message || e).replace(/[<>&]/g, '') + '</p></div>';
    });
})();
