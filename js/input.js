/* Yıldız Kaçışı: klavye, oyun kolu ve dokunmatik girdi. Her kare oyuncu başına bir girdi nesnesi üretir:
   { mx, my, drag, boost, dash, bomb, fire, pause }. dash/bomb/pause yalnız basıldığı karede true olur. */
(function (root) {
  'use strict';
  var YK = root.YK = root.YK || {};
  var keys = {}, pressed = {};
  var touch = { active: false, id: null, lx: 0, ly: 0, dx: 0, dy: 0, boost: false, dash: false, bomb: false, pause: false, used: false };
  var padPrev = [{}, {}, {}, {}];
  var opts = { coop: false, autofire: true, scale: 1, sensitivity: 1.35 };

  var GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'Enter', 'Slash', 'Numpad0', 'NumpadEnter', 'NumpadDecimal'];
  function onKey(e, down) {
    if (e.target && /input|select|textarea/i.test(e.target.tagName)) return;
    var c = e.code || e.key;
    if (down && !keys[c]) pressed[c] = true;
    keys[c] = down;
    if (YK.Input.capture && GAME_KEYS.indexOf(c) >= 0) e.preventDefault();
  }
  function k(c) { return !!keys[c]; }
  function p(c) { return !!pressed[c]; }
  function axis(neg, pos) { return (pos.some(k) ? 1 : 0) - (neg.some(k) ? 1 : 0); }

  function keyboardFor(idx) {
    var coop = opts.coop;
    if (!coop || idx === 0) {
      var L = coop ? ['KeyA'] : ['KeyA', 'ArrowLeft'], Rr = coop ? ['KeyD'] : ['KeyD', 'ArrowRight'];
      var U = coop ? ['KeyW'] : ['KeyW', 'ArrowUp'], Dn = coop ? ['KeyS'] : ['KeyS', 'ArrowDown'];
      return {
        mx: axis(L, Rr), my: axis(U, Dn),
        boost: coop ? k('ShiftLeft') : (k('ShiftLeft') || k('ShiftRight') || k('KeyK')),
        dash: p('Space') || (!coop && p('KeyJ')),
        bomb: p('KeyQ') || p('KeyE') || (!coop && (p('KeyL') || p('KeyB') || p('KeyX'))),
        fire: opts.autofire ? !k(coop ? 'KeyC' : 'KeyZ') : (k(coop ? 'KeyC' : 'KeyZ') || k('KeyH')),
        pause: p('Escape') || p('KeyP'),
      };
    }
    return {
      mx: axis(['ArrowLeft'], ['ArrowRight']), my: axis(['ArrowUp'], ['ArrowDown']),
      boost: k('ShiftRight') || k('Numpad0'),
      dash: p('Enter') || p('NumpadEnter'),
      bomb: p('Slash') || p('NumpadDecimal') || p('Period'),
      fire: opts.autofire ? !k('Comma') : k('Comma'),
      pause: false,
    };
  }

  var padsBlocked = false;
  function pads() {
    var list = [];
    // İzin politikası oyun kolunu engelliyorsa (SecurityError) bu oturumda bir daha yoklanmaz
    if (padsBlocked) return list;
    try { var g = navigator.getGamepads ? navigator.getGamepads() : []; for (var i = 0; i < g.length; i++) if (g[i] && g[i].connected) list.push(g[i]); } catch (e) { padsBlocked = true; }
    return list;
  }
  function padFor(pad, slot) {
    var b = function (i) { return pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5); };
    var prev = padPrev[slot] || {};
    var edge = function (i) { var now = b(i), was = prev[i]; prev[i] = now; return now && !was; };
    var ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    var dz = 0.18; if (Math.abs(ax) < dz) ax = 0; if (Math.abs(ay) < dz) ay = 0;
    if (b(14)) ax = -1; if (b(15)) ax = 1; if (b(12)) ay = -1; if (b(13)) ay = 1;
    var r = { mx: ax, my: ay, boost: b(7) || b(5) || b(6), dash: edge(0), bomb: edge(1) || edge(3), fire: opts.autofire ? !b(2) : b(2), pause: edge(9) };
    padPrev[slot] = prev;
    return r;
  }

  function merge(a, b) {
    if (!b) return a;
    return {
      mx: Math.abs(b.mx) > Math.abs(a.mx) ? b.mx : a.mx, my: Math.abs(b.my) > Math.abs(a.my) ? b.my : a.my,
      boost: a.boost || b.boost, dash: a.dash || b.dash, bomb: a.bomb || b.bomb, fire: a.fire && b.fire !== false ? true : (a.fire || b.fire), pause: a.pause || b.pause,
      drag: a.drag || b.drag || null,
    };
  }

  YK.Input = {
    capture: false,
    setOptions: function (o) { for (var x in o) opts[x] = o[x]; },
    get touchUsed() { return touch.used; },
    poll: function (count) {
      var out = [];
      var gp = pads();
      for (var i = 0; i < count; i++) {
        var inp = keyboardFor(i);
        // tek oyuncuda bütün kollar 1. oyuncuya, iki oyuncuda kol i -> oyuncu i
        if (count === 1) gp.forEach(function (pd, s) { inp = merge(inp, padFor(pd, s)); });
        else if (gp[i]) inp = merge(inp, padFor(gp[i], i));
        if (i === 0 && touch.used) {
          var tdx = touch.dx, tdy = touch.dy;
          touch.dx = 0; touch.dy = 0;
          var tin = { mx: 0, my: 0, boost: touch.boost, dash: touch.dash, bomb: touch.bomb, fire: true, pause: touch.pause, drag: (tdx || tdy) ? { dx: tdx * opts.sensitivity / opts.scale, dy: tdy * opts.sensitivity / opts.scale } : null };
          touch.dash = touch.bomb = touch.pause = false;
          inp = merge(inp, tin);
        }
        out.push(inp);
      }
      pressed = {};
      return out;
    },
    /** Menüde de basılan tuşları temizle (oyuna geçince eski basışlar tetiklemesin). */
    flush: function () { pressed = {}; touch.dx = touch.dy = 0; touch.dash = touch.bomb = touch.pause = false; },
    reset: function () { keys = {}; pressed = {}; touch.id = null; touch.dx = touch.dy = 0; touch.boost = touch.dash = touch.bomb = touch.pause = false; },
    anyPad: function () { return pads().length > 0; },
    padMenu: function () {
      // menüde kol ile gezinme: yön ve A/B kenarları
      var gp = pads(); if (!gp.length) return null;
      var pd = gp[0], slot = 3, prev = padPrev[slot] || {};
      var b = function (i) { return pd.buttons[i] && pd.buttons[i].pressed; };
      var edge = function (i) { var now = b(i), was = prev[i]; prev[i] = now; return now && !was; };
      var ay = pd.axes[1] || 0, ax = pd.axes[0] || 0;
      var dir = null;
      var up = b(12) || ay < -0.6, down = b(13) || ay > 0.6, left = b(14) || ax < -0.6, right = b(15) || ax > 0.6;
      if (up && !prev.up) dir = 'up'; else if (down && !prev.down) dir = 'down'; else if (left && !prev.left) dir = 'left'; else if (right && !prev.right) dir = 'right';
      prev.up = up; prev.down = down; prev.left = left; prev.right = right;
      var r = { dir: dir, ok: edge(0), back: edge(1), start: edge(9) };
      padPrev[slot] = prev;
      return r;
    },
    bindTouch: function (surface, buttons) {
      var start = function (e) {
        touch.used = true;
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          if (touch.id === null) { touch.id = t.identifier; touch.lx = t.clientX; touch.ly = t.clientY; }
        }
        e.preventDefault();
      };
      var move = function (e) {
        for (var i = 0; i < e.changedTouches.length; i++) {
          var t = e.changedTouches[i];
          if (t.identifier === touch.id) { touch.dx += t.clientX - touch.lx; touch.dy += t.clientY - touch.ly; touch.lx = t.clientX; touch.ly = t.clientY; }
        }
        e.preventDefault();
      };
      var end = function (e) { for (var i = 0; i < e.changedTouches.length; i++) if (e.changedTouches[i].identifier === touch.id) touch.id = null; };
      surface.addEventListener('touchstart', start, { passive: false });
      surface.addEventListener('touchmove', move, { passive: false });
      surface.addEventListener('touchend', end); surface.addEventListener('touchcancel', end);
      // fare ile sürükleme (masaüstünde dokunmatiği denemek için değil; fare kullanmak isteyenler için)
      var mdown = false;
      surface.addEventListener('mousedown', function (e) { if (!YK.Input.capture) return; mdown = true; touch.lx = e.clientX; touch.ly = e.clientY; });
      root.addEventListener('mouseup', function () { mdown = false; });
      root.addEventListener('mousemove', function (e) { if (!mdown) return; touch.used = true; touch.dx += e.clientX - touch.lx; touch.dy += e.clientY - touch.ly; touch.lx = e.clientX; touch.ly = e.clientY; });
      var hold = function (el, onDown, onUp) {
        if (!el) return;
        el.addEventListener('touchstart', function (e) { e.preventDefault(); e.stopPropagation(); touch.used = true; onDown(); el.classList.add('on'); }, { passive: false });
        el.addEventListener('touchend', function (e) { e.preventDefault(); if (onUp) onUp(); el.classList.remove('on'); }, { passive: false });
        el.addEventListener('touchcancel', function () { if (onUp) onUp(); el.classList.remove('on'); });
        el.addEventListener('mousedown', function (e) { e.stopPropagation(); onDown(); el.classList.add('on'); });
        el.addEventListener('mouseup', function () { if (onUp) onUp(); el.classList.remove('on'); });
        el.addEventListener('mouseleave', function () { if (onUp) onUp(); el.classList.remove('on'); });
      };
      hold(buttons.boost, function () { touch.boost = true; }, function () { touch.boost = false; });
      hold(buttons.dash, function () { touch.dash = true; });
      hold(buttons.bomb, function () { touch.bomb = true; });
      hold(buttons.pause, function () { touch.pause = true; });
    },
  };
  if (root.addEventListener) {
    root.addEventListener('keydown', function (e) { onKey(e, true); });
    root.addEventListener('keyup', function (e) { onKey(e, false); });
    root.addEventListener('blur', function () { keys = {}; touch.boost = false; });
  }
})(typeof window !== 'undefined' ? window : globalThis);
