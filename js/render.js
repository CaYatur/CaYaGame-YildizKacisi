/* Yıldız Kaçışı: canvas çizimi. Paralaks yıldız alanı, bulutsular, parçacıklar, gemiler, düşmanlar, boss'lar ve gösterge.
   Benzetimin durumunu yalnız okur; olaylardan (w.ev) parçacık ve sarsıntı üretir. */
(function (root) {
  'use strict';
  var YK = root.YK = root.YK || {};
  var D = YK.Data;
  var W = D.W, H = D.H, TAU = Math.PI * 2;

  var cv, g, cw = 0, ch = 0, dpr = 1;
  var field = { x: 0, y: 0, s: 1 };
  var stars = [], nebula = [], parts = [], popups = [], banners = [];
  var shake = 0, flash = 0, flashColor = '#fff', time = 0, starScroll = 0;
  var sectorIdx = 0, sectorFade = 1, prevSector = 0;
  var opts = { reduced: false, shake: true, t: function (k) { return k; } };
  var glowCache = {}, rockCache = {};

  // ----------------------------------------------------------- yardımcılar
  function hexRgb(h) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join(''); var n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgba(h, a) { var c = hexRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; }
  function mix(a, b, t) { var x = hexRgb(a), y = hexRgb(b); return 'rgb(' + Math.round(x[0] + (y[0] - x[0]) * t) + ',' + Math.round(x[1] + (y[1] - x[1]) * t) + ',' + Math.round(x[2] + (y[2] - x[2]) * t) + ')'; }
  function glow(color, r) {
    var key = color + r;
    if (glowCache[key]) return glowCache[key];
    var c = document.createElement('canvas'); c.width = c.height = r * 2;
    var x = c.getContext('2d'), gr = x.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, rgba(color, 0.9)); gr.addColorStop(0.25, rgba(color, 0.45)); gr.addColorStop(1, rgba(color, 0));
    x.fillStyle = gr; x.fillRect(0, 0, r * 2, r * 2);
    glowCache[key] = c; return c;
  }
  function drawGlow(color, x, y, r, a) { var s = glow(color, 64); g.globalAlpha = a === undefined ? 1 : a; g.drawImage(s, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; }
  function poly(pts) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (var i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.closePath(); }
  function mirror(half) { var out = half.slice(); for (var i = half.length - 2; i >= 0; i -= 2) out.push(-half[i], half[i + 1]); return out; }
  function circle(x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); }
  function font(size, weight) { return (weight || 600) + ' ' + size + 'px Geist, system-ui, sans-serif'; }

  // ----------------------------------------------------------- kurulum
  function init(canvas) {
    cv = canvas; g = cv.getContext('2d');
    resize();
    for (var i = 0; i < 6; i++) nebula.push({ x: Math.random(), y: Math.random(), r: 0.35 + Math.random() * 0.4, c: i % 3, a: 0.12 + Math.random() * 0.12, vy: 0.004 + Math.random() * 0.006 });
  }
  function resize() {
    if (!cv) return;
    dpr = Math.min(2, root.devicePixelRatio || 1);
    cw = cv.clientWidth || root.innerWidth; ch = cv.clientHeight || root.innerHeight;
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    var s = Math.min(cw / W, ch / H);
    field.s = s; field.x = (cw - W * s) / 2; field.y = (ch - H * s) / 2;
    var area = cw * ch, n = Math.min(260, Math.round(area / 5200));
    stars = [];
    for (var i = 0; i < n; i++) { var layer = i % 3; stars.push({ x: Math.random() * cw, y: Math.random() * ch, l: layer, s: (layer + 1) * 0.55 + Math.random() * 0.6, tw: Math.random() * TAU }); }
  }

  // ----------------------------------------------------------- arka plan
  function sectorPal(i) { return D.SECTORS[Math.max(0, Math.min(4, i))]; }
  function background(dt, speed, boost) {
    var a = sectorPal(sectorIdx), b = sectorPal(prevSector), f = sectorFade;
    var gr = g.createLinearGradient(0, 0, 0, ch);
    gr.addColorStop(0, f < 1 ? mix(b.bg[0], a.bg[0], f) : a.bg[0]); gr.addColorStop(1, a.bg[1]);
    g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
    // bulutsular
    var big = Math.max(cw, ch);
    for (var i = 0; i < nebula.length; i++) {
      var n = nebula[i];
      n.y += n.vy * dt * (speed / 120); if (n.y > 1.4) { n.y = -0.4; n.x = Math.random(); }
      var col = a.nebula[n.c];
      if (f < 1) { drawGlow(b.nebula[n.c], n.x * cw, n.y * ch, n.r * big, n.a * (1 - f)); }
      drawGlow(col, n.x * cw, n.y * ch, n.r * big, n.a * f);
    }
    // gök cismi
    planet(dt, speed);
    // yıldızlar
    starScroll += dt * speed;
    var tint = a.star;
    g.fillStyle = tint;
    for (var j = 0; j < stars.length; j++) {
      var s = stars[j], k = [0.12, 0.35, 0.85][s.l];
      s.y += dt * speed * k * field.s;
      if (s.y > ch + 4) { s.y = -4; s.x = Math.random() * cw; }
      var tw = opts.reduced ? 0.8 : 0.6 + 0.4 * Math.sin(time * 2 + s.tw);
      g.globalAlpha = (0.25 + s.l * 0.25) * tw;
      if (boost && s.l === 2 && !opts.reduced) { g.fillRect(s.x, s.y - speed * 0.06 * field.s, s.s * 0.8, speed * 0.06 * field.s + s.s); }
      else g.fillRect(s.x, s.y, s.s, s.s);
    }
    g.globalAlpha = 1;
  }
  var planetY = 0.2;
  function planet(dt, speed) {
    planetY += dt * speed * 0.00004; if (planetY > 1.5) planetY = -0.5;
    var a = sectorPal(sectorIdx), r = Math.min(cw, ch) * 0.32;
    var x = cw * (sectorIdx % 2 ? 0.16 : 0.84), y = planetY * ch;
    g.save(); g.globalAlpha = 0.5 * sectorFade;
    if (sectorIdx === 4) {
      drawGlow('#ffffff', x, y, r * 1.6, 0.35); drawGlow('#f97316', x, y, r * 1.1, 0.5); circle(x, y, r * 0.22); g.fillStyle = '#fff7ed'; g.fill();
    } else {
      var gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      gr.addColorStop(0, mix(a.nebula[0], '#ffffff', 0.25)); gr.addColorStop(0.6, mix(a.nebula[1], '#0a0d14', 0.55)); gr.addColorStop(1, '#05070c');
      circle(x, y, r); g.fillStyle = gr; g.fill();
      g.globalAlpha = 0.18 * sectorFade; g.strokeStyle = a.nebula[0]; g.lineWidth = r * 0.04;
      g.beginPath(); g.ellipse(x, y, r * 1.6, r * 0.28, -0.35, 0, TAU); g.stroke();
    }
    g.restore();
  }

  // ----------------------------------------------------------- parçacıklar
  function cap() { return opts.reduced ? 260 : 900; }
  function add(p) { if (parts.length < cap()) parts.push(p); }
  function burst(x, y, color, n, sp, life, size) {
    n = Math.round(n * (opts.reduced ? 0.4 : 1));
    for (var i = 0; i < n; i++) { var a = Math.random() * TAU, v = sp * (0.3 + Math.random() * 0.9); add({ k: 'spark', x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life * (0.5 + Math.random() * 0.7), max: life, size: size * (0.6 + Math.random() * 0.8), c: color, drag: 0.9 }); }
  }
  function explosion(x, y, s, color) {
    burst(x, y, color, 14 + s * 14, 160 + s * 90, 0.6 + s * 0.2, 3 + s);
    burst(x, y, '#ffffff', 5 + s * 4, 90 + s * 40, 0.3, 2.5);
    for (var i = 0; i < (opts.reduced ? 2 : 4 + s * 2); i++) { var a = Math.random() * TAU; add({ k: 'smoke', x: x, y: y, vx: Math.cos(a) * 40 * s, vy: Math.sin(a) * 40 * s, life: 0.9 + s * 0.3, max: 0.9 + s * 0.3, size: 10 + s * 8, c: color, drag: 0.93 }); }
    add({ k: 'ring', x: x, y: y, life: 0.45 + s * 0.1, max: 0.45 + s * 0.1, size: 18 + s * 24, c: color });
    add({ k: 'flash', x: x, y: y, life: 0.12, max: 0.12, size: 30 + s * 26, c: color });
    if (s > 0.9) for (var d = 0; d < 3 + s * 2; d++) { var b2 = Math.random() * TAU, v = 80 + Math.random() * 140; add({ k: 'debris', x: x, y: y, vx: Math.cos(b2) * v, vy: Math.sin(b2) * v, life: 1.0, max: 1.0, size: 3 + Math.random() * 4, c: color, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, drag: 0.97 }); }
  }
  function popup(x, y, text, color) { popups.push({ x: x, y: y, text: text, c: color || '#fff', life: 1.1, max: 1.1 }); }
  function banner(text, sub, color, dur, kind) { banners.push({ text: text, sub: sub || '', c: color || '#fff', life: dur || 2.2, max: dur || 2.2, kind: kind || 'info' }); }

  function consume(w, events, ctx) {
    var t = opts.t;
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      switch (e.t) {
        case 'boom':
          explosion(e.x, e.y, e.s, e.c);
          if (e.boss) { explosion(e.x + 30, e.y - 20, 2, '#ffffff'); doShake(16); doFlash('#ffffff', 0.5); for (var k = 0; k < 6; k++) explosion(e.x + (Math.random() - 0.5) * 120, e.y + (Math.random() - 0.5) * 90, 1.5, e.c); }
          else if (e.player) { doShake(14); doFlash(e.c, 0.35); }
          else if (e.s > 1) doShake(4 * e.s);
          break;
        case 'hit': burst(e.x, e.y, e.c, 3, 120, 0.25, 2); break;
        case 'block': burst(e.x, e.y, '#bae6fd', 4, 140, 0.2, 2); break;
        case 'spark': add({ k: 'spark', x: e.x, y: e.y, vx: 0, vy: -30, life: 0.4, max: 0.4, size: 3, c: '#ffffff', drag: 0.9 }); break;
        case 'fizzle': if (Math.random() < 0.4) add({ k: 'spark', x: e.x, y: e.y, vx: 0, vy: -60, life: 0.3, max: 0.3, size: 2.5, c: '#fdba74', drag: 0.9 }); break;
        case 'graze': add({ k: 'spark', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 60, vy: -40, life: 0.25, max: 0.25, size: 2, c: '#ffffff', drag: 0.9 }); break;
        case 'dust': add({ k: 'flash', x: e.x, y: e.y, life: 0.15, max: 0.15, size: 14, c: '#fbbf24' }); break;
        case 'phit': doShake(e.shield ? 4 : 9); if (!e.shield) doFlash('#ef4444', 0.18); burst(e.x, e.y, e.shield ? '#7dd3fc' : '#f87171', 10, 160, 0.4, 2.5); break;
        case 'power': popup(e.x, e.y - 24, t('power.' + e.k), D.POWER_COLORS[e.k]); add({ k: 'ring', x: e.x, y: e.y, life: 0.4, max: 0.4, size: 50, c: D.POWER_COLORS[e.k] }); break;
        case 'bomb': add({ k: 'ring', x: e.x, y: e.y, life: 0.8, max: 0.8, size: 900, c: '#fb923c', wide: true }); doFlash('#fed7aa', 0.45); doShake(12); break;
        case 'dash': if (!e.enemy) burst(e.x, e.y, '#e0f2fe', 8, 80, 0.3, 2); break;
        case 'mult': popup(W / 2, 150, 'x' + e.v, '#fde68a'); break;
        case 'bosswarn': banner(t('hud.warning'), t('boss.' + e.id + '.name'), '#f87171', 2.6, 'warn'); break;
        case 'boss': doShake(8); break;
        case 'bossdie': banner(t('hud.bossDown'), t('boss.' + e.id + '.name'), '#fde68a', 2.4); break;
        case 'clear': banner(t('hud.clear'), '', '#86efac', 2.2); break;
        case 'pdie': break;
        case 'respawn': banner(t('hud.respawn'), '', '#93c5fd', 1.4); break;
        case 'burn': burst(e.x, e.y + 6, '#fb923c', 3, 80, 0.4, 2.5); break;
      }
    }
  }
  function doShake(v) { if (opts.shake && !opts.reduced) shake = Math.max(shake, v); }
  function doFlash(c, a) { if (opts.reduced) a *= 0.3; flashColor = c; flash = Math.max(flash, a); }

  function updateParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      if (p.vx !== undefined) { p.x += p.vx * dt; p.y += p.vy * dt; var d = Math.pow(p.drag || 1, dt * 60); p.vx *= d; p.vy *= d; }
      if (p.vr) p.rot += p.vr * dt;
    }
    for (i = popups.length - 1; i >= 0; i--) { popups[i].life -= dt; popups[i].y -= 30 * dt; if (popups[i].life <= 0) popups.splice(i, 1); }
    for (i = banners.length - 1; i >= 0; i--) { if (i === 0) banners[i].life -= dt; if (banners[i].life <= 0) banners.splice(i, 1); }
  }
  function drawParts(layer) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], f = p.life / p.max;
      if (layer === 'under' && p.k !== 'smoke') continue;
      if (layer === 'over' && p.k === 'smoke') continue;
      switch (p.k) {
        case 'spark': g.globalCompositeOperation = 'lighter'; g.globalAlpha = f; g.fillStyle = p.c; g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size); break;
        case 'smoke': g.globalAlpha = f * 0.22; drawGlow(mix(p.c, '#1e293b', 0.6), p.x, p.y, p.size * (1.6 - f * 0.6)); break;
        case 'ring': g.globalCompositeOperation = 'lighter'; g.globalAlpha = f * (p.wide ? 0.5 : 0.8); g.strokeStyle = p.c; g.lineWidth = p.wide ? 18 * f : 3 * f + 1; circle(p.x, p.y, p.size * (1 - f) + 4); g.stroke(); break;
        case 'flash': g.globalCompositeOperation = 'lighter'; drawGlow(p.c, p.x, p.y, p.size, f); break;
        case 'debris': g.globalAlpha = f; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = mix(p.c, '#334155', 0.4); g.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66); g.restore(); break;
      }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    }
  }

  // ----------------------------------------------------------- gemiler
  var SHIP_SHAPES = {
    serce: mirror([0, -24, 5, -12, 8, -2, 18, 8, 19, 13, 8, 12, 6, 16]),
    kartal: mirror([0, -24, 6, -16, 10, -6, 16, -2, 24, 8, 24, 15, 14, 16, 9, 12, 7, 18]),
    turna: mirror([0, -30, 4, -16, 6, -6, 21, -10, 22, -4, 10, 8, 6, 18]),
  };
  function drawShip(x, y, ship, color, trim, bank, boost, alpha, t) {
    g.save(); g.translate(x, y); g.scale(1 - Math.abs(bank) * 0.28, 1); g.globalAlpha = alpha === undefined ? 1 : alpha;
    // motor alevi
    var fl = (boost ? 34 : 16) + Math.sin(t * 50) * 3 + Math.random() * 3;
    g.globalCompositeOperation = 'lighter';
    drawGlow(color, 0, 18, boost ? 26 : 16, 0.8 * (alpha === undefined ? 1 : alpha));
    var gr = g.createLinearGradient(0, 12, 0, 12 + fl);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.3, rgba(trim, 0.8)); gr.addColorStop(1, rgba(color, 0));
    g.fillStyle = gr; poly([-5, 12, 5, 12, 0, 12 + fl]); g.fill();
    if (ship === 'kartal') { poly([-12, 14, -8, 14, -10, 14 + fl * 0.6]); g.fill(); poly([12, 14, 8, 14, 10, 14 + fl * 0.6]); g.fill(); }
    g.globalCompositeOperation = 'source-over';
    // gövde
    var shape = SHIP_SHAPES[ship] || SHIP_SHAPES.serce;
    var body = g.createLinearGradient(-20, -20, 20, 20);
    body.addColorStop(0, mix(color, '#ffffff', 0.35)); body.addColorStop(0.5, color); body.addColorStop(1, mix(color, '#0a0d14', 0.6));
    poly(shape); g.fillStyle = body; g.fill();
    g.lineWidth = 1.2; g.strokeStyle = rgba(trim, 0.9); g.stroke();
    // panel çizgileri
    g.strokeStyle = 'rgba(10,13,20,0.55)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -14); g.lineTo(0, 12); g.stroke();
    if (ship === 'kartal') { g.fillStyle = mix(color, '#0a0d14', 0.45); g.fillRect(-21, 0, 4, 10); g.fillRect(17, 0, 4, 10); }
    if (ship === 'turna') { g.strokeStyle = rgba(trim, 0.7); g.beginPath(); g.moveTo(-6, -6); g.lineTo(-19, -8); g.moveTo(6, -6); g.lineTo(19, -8); g.stroke(); }
    if (ship === 'serce') { g.strokeStyle = rgba(trim, 0.7); g.beginPath(); g.moveTo(-8, 2); g.lineTo(-16, 10); g.moveTo(8, 2); g.lineTo(16, 10); g.stroke(); }
    // kokpit
    var ck = g.createLinearGradient(0, -14, 0, -2);
    ck.addColorStop(0, '#ffffff'); ck.addColorStop(1, rgba(trim, 0.6));
    g.beginPath(); g.ellipse(0, -8, 3.2, 6.5, 0, 0, TAU); g.fillStyle = ck; g.fill();
    g.restore();
  }

  function drawPlayer(w, p) {
    if (!p.alive) return;
    var blink = p.inv > 0 && p.dashT <= 0 && Math.floor(time * 20) % 2 === 0 && p.inv < 1.3;
    if (p.dashT > 0 && !opts.reduced) { for (var i = 1; i <= 3; i++) drawShip(p.x - p.vx * 0.012 * i, p.y - p.vy * 0.012 * i, p.ship, p.color, p.trim, p.bank, true, 0.25 / i, time); }
    // takım arkadaşı halkası
    if (w.players.length > 1) { g.strokeStyle = rgba(p.color, 0.5); g.lineWidth = 1.5; circle(p.x, p.y, 30); g.stroke(); g.fillStyle = rgba(p.color, 0.9); g.font = font(11, 700); g.textAlign = 'center'; g.fillText('P' + (p.idx + 1), p.x, p.y + 44); }
    drawShip(p.x, p.y, p.ship, p.color, p.trim, p.bank, p.boosting, blink ? 0.35 : 1, time);
    // kalkan balonu
    if (p.shield > 0.5) {
      var a = 0.12 + 0.25 * (p.shield / p.shieldMax);
      if (p.shieldDelay > 2.3) a = 0.7;
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = 'rgba(125,211,252,' + a + ')'; g.lineWidth = 1.6;
      circle(p.x, p.y - 2, 27 + Math.sin(time * 4) * 0.8); g.stroke();
      g.globalAlpha = a * 0.35; drawGlow('#38bdf8', p.x, p.y - 2, 30); g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
    // vuruş noktası
    g.fillStyle = '#ffffff'; circle(p.x, p.y, 2.6); g.fill();
    g.strokeStyle = rgba(p.color, 0.9); g.lineWidth = 1; circle(p.x, p.y, 4.5); g.stroke();
    // yardımcı dron
    if (p.droneT > 0) {
      var da = w.t * 3;
      [[Math.cos(da) * 38, Math.sin(da) * 18], [-Math.cos(da) * 38, -Math.sin(da) * 18]].forEach(function (o) {
        drawGlow('#2dd4bf', p.x + o[0], p.y + o[1], 12, 0.7);
        g.fillStyle = '#ccfbf1'; circle(p.x + o[0], p.y + o[1], 4); g.fill();
      });
    }
  }

  // ----------------------------------------------------------- düşmanlar
  function rockVerts(e) {
    if (rockCache[e.id]) return rockCache[e.id];
    var n = 9, v = [], s = e.id * 9301 + 49297;
    for (var i = 0; i < n; i++) { s = (s * 9301 + 49297) % 233280; var rr = 0.72 + (s / 233280) * 0.38; var a = i / n * TAU; v.push(Math.cos(a) * rr, Math.sin(a) * rr); }
    rockCache[e.id] = v; return v;
  }
  function fillBody(color, r) {
    var gr = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.1);
    gr.addColorStop(0, mix(color, '#ffffff', 0.4)); gr.addColorStop(0.55, color); gr.addColorStop(1, mix(color, '#0a0d14', 0.7));
    g.fillStyle = gr; g.fill();
  }
  function drawEnemy(w, e) {
    var c = D.ENEMIES[e.type] ? D.ENEMIES[e.type].color : '#fff', r = e.r;
    g.save(); g.translate(e.x, e.y);
    var p0 = w.players[0];
    switch (e.type) {
      case 'drone':
        drawGlow(c, 0, 0, r * 1.8, 0.35);
        g.rotate(Math.sin(e.t * 3) * 0.3);
        poly([0, r, r, 0, 0, -r * 0.8, -r, 0]); fillBody(c, r);
        g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.stroke();
        g.fillStyle = '#fff'; circle(0, 0, 3 + Math.sin(e.t * 8)); g.fill();
        break;
      case 'hunter': case 'shard':
        drawGlow(c, 0, 0, r * 1.8, 0.3);
        g.rotate(Math.atan2(e.vy || 160, e.vx || 0) - Math.PI / 2);
        poly([0, r * 1.2, r * 0.9, -r * 0.6, 0, -r * 0.2, -r * 0.9, -r * 0.6]); fillBody(c, r);
        g.strokeStyle = 'rgba(255,255,255,0.45)'; g.stroke();
        break;
      case 'turret':
        drawGlow(c, 0, 0, r * 2, 0.35);
        var hex = []; for (var i = 0; i < 6; i++) hex.push(Math.cos(i / 6 * TAU) * r, Math.sin(i / 6 * TAU) * r);
        poly(hex); fillBody(c, r); g.strokeStyle = 'rgba(255,255,255,0.4)'; g.stroke();
        g.rotate(e.rot - Math.PI / 2);
        g.fillStyle = mix(c, '#0a0d14', 0.5); g.fillRect(-5, 0, 10, r + 10);
        g.fillStyle = '#fff'; circle(0, 0, 5); g.fill();
        break;
      case 'miner':
        drawGlow(c, 0, 0, r * 2, 0.3);
        g.beginPath(); g.ellipse(0, 0, r * 1.3, r * 0.55, 0, 0, TAU); fillBody(c, r);
        g.beginPath(); g.ellipse(0, -4, r * 0.55, r * 0.45, 0, Math.PI, TAU); g.fillStyle = 'rgba(255,255,255,0.6)'; g.fill();
        for (var l = -1; l <= 1; l++) { g.fillStyle = Math.floor(e.t * 6 + l) % 2 ? '#fff' : c; circle(l * r * 0.7, 3, 2); g.fill(); }
        break;
      case 'mine':
        var pulse = e.state === 1 ? (Math.sin(e.t * 40) > 0 ? 1 : 0.3) : 0.5 + 0.3 * Math.sin(e.t * 4);
        drawGlow(e.state === 1 ? '#ef4444' : c, 0, 0, r * 2.4, pulse * 0.6);
        g.rotate(e.rot);
        var sp = []; for (var m = 0; m < 16; m++) { var rr = m % 2 ? r * 0.6 : r * 1.05; sp.push(Math.cos(m / 16 * TAU) * rr, Math.sin(m / 16 * TAU) * rr); }
        poly(sp); fillBody(e.state === 1 ? '#f87171' : c, r);
        if (e.state === 0) { g.strokeStyle = rgba(c, 0.18); g.setLineDash([4, 6]); circle(0, 0, 78); g.stroke(); g.setLineDash([]); }
        break;
      case 'shielded':
        drawGlow(c, 0, 0, r * 2, 0.3);
        circle(0, 0, r * 0.8); fillBody(c, r);
        g.fillStyle = '#e0f2fe'; circle(0, 0, 4); g.fill();
        if (e.state !== 1) {
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = 'rgba(186,230,253,0.9)'; g.lineWidth = 4;
          g.beginPath(); g.arc(0, 0, r + 4, 0.1, Math.PI - 0.1); g.stroke();
          g.strokeStyle = 'rgba(56,189,248,0.4)'; g.lineWidth = 10; g.beginPath(); g.arc(0, 0, r + 6, 0.2, Math.PI - 0.2); g.stroke();
          g.globalCompositeOperation = 'source-over';
        } else { g.strokeStyle = 'rgba(253,224,71,0.8)'; g.lineWidth = 2; circle(0, 0, r + 3 + Math.sin(e.t * 20) * 2); g.stroke(); }
        break;
      case 'splitter':
        drawGlow(c, 0, 0, r * 2, 0.3);
        g.rotate(e.t * 0.8);
        for (var q = 0; q < 3; q++) { g.save(); g.rotate(q / 3 * TAU); poly([0, -r, r * 0.45, 0, 0, r * 0.35, -r * 0.45, 0]); fillBody(c, r); g.strokeStyle = 'rgba(255,255,255,0.4)'; g.stroke(); g.restore(); }
        break;
      case 'lancer':
        if (e.aim && e.state === 1) {
          var f = Math.min(1, e.stateT / 0.95);
          g.strokeStyle = 'rgba(249,115,22,' + (0.25 + f * 0.5) + ')'; g.lineWidth = 2 + f * 6; g.setLineDash([10, 8]);
          g.beginPath(); g.moveTo(0, 0); g.lineTo(0, H); g.stroke(); g.setLineDash([]);
        }
        drawGlow(c, 0, 0, r * 2, e.state === 2 ? 0.7 : 0.3);
        poly([0, r * 1.8, r * 0.6, 0, r * 0.3, -r, -r * 0.3, -r, -r * 0.6, 0]); fillBody(c, r);
        g.strokeStyle = 'rgba(255,255,255,0.5)'; g.stroke();
        break;
      case 'sniper':
        if (e.state === 1 && e.aimA !== undefined) {
          var k = Math.min(1, e.stateT / 1.15), locked = e.stateT > 0.9;
          g.strokeStyle = locked ? 'rgba(255,255,255,0.9)' : 'rgba(232,121,249,' + (0.2 + k * 0.4) + ')'; g.lineWidth = locked ? 2 : 1;
          g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(e.aimA) * 1200, Math.sin(e.aimA) * 1200); g.stroke();
        }
        drawGlow(c, 0, 0, r * 1.8, 0.35);
        g.beginPath(); g.ellipse(0, 0, r * 1.2, r * 0.75, 0, 0, TAU); fillBody(c, r);
        g.fillStyle = '#fff'; circle(0, 0, 5); g.fill();
        g.fillStyle = '#4a044e'; circle(Math.cos(e.aimA || Math.PI / 2) * 2, Math.sin(e.aimA || Math.PI / 2) * 2, 2.5); g.fill();
        break;
      case 'rock': case 'pebble':
        g.rotate(e.rot);
        var v = rockVerts(e).map(function (x) { return x * r; });
        poly(v);
        var rg = g.createRadialGradient(-r * 0.4, -r * 0.4, 1, 0, 0, r * 1.1);
        rg.addColorStop(0, '#cbd5e1'); rg.addColorStop(0.5, '#64748b'); rg.addColorStop(1, '#1e293b');
        g.fillStyle = rg; g.fill(); g.strokeStyle = 'rgba(226,232,240,0.35)'; g.lineWidth = 1; g.stroke();
        g.fillStyle = 'rgba(15,23,42,0.45)'; circle(r * 0.25, r * 0.1, r * 0.18); g.fill(); circle(-r * 0.3, r * 0.3, r * 0.1); g.fill();
        break;
      case 'carrier':
        drawGlow(c, 0, 0, r * 2.2, 0.45 + 0.2 * Math.sin(e.t * 5));
        g.beginPath(); g.roundRect ? g.roundRect(-r, -r * 0.7, r * 2, r * 1.4, 8) : g.rect(-r, -r * 0.7, r * 2, r * 1.4);
        fillBody(c, r); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#ecfdf5'; g.font = font(14, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('+', 0, 1);
        break;
    }
    if (e.flash > 0) { g.globalCompositeOperation = 'lighter'; drawGlow('#ffffff', 0, 0, r * 1.4, 0.8); g.globalCompositeOperation = 'source-over'; }
    g.restore();
    void p0;
  }

  // ----------------------------------------------------------- boss'lar
  function drawBoss(w, e) {
    var b = D.BOSSES[e.type], c = b.color, r = e.r;
    var p = w.players[0] || { x: W / 2, y: H };
    if (e.dead) return;
    if (e.type === 'kurt') {
      for (var i = e.segs.length - 1; i >= 0; i--) {
        var s = e.segs[i];
        g.save(); g.translate(s.x, s.y);
        if (s.alive) {
          drawGlow(c, 0, 0, s.r * 2, 0.35);
          circle(0, 0, s.r); fillBody(i % 2 ? '#7e22ce' : c, s.r);
          g.strokeStyle = 'rgba(243,232,255,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(0, 0, s.r * 0.7, -2.4, -0.7); g.stroke();
          g.fillStyle = '#f5d0fe'; circle(0, 0, 2.5); g.fill();
          if (s.flash > 0) drawGlow('#ffffff', 0, 0, s.r * 1.4, 0.8);
        } else { circle(0, 0, s.r * 0.6); g.fillStyle = '#2e1065'; g.fill(); g.strokeStyle = 'rgba(168,85,247,0.4)'; g.stroke(); }
        g.restore();
      }
      g.save(); g.translate(e.x, e.y);
      var nx = e.segs[0] ? e.x - e.segs[0].x : 0, ny = e.segs[0] ? e.y - e.segs[0].y : 1;
      g.rotate(Math.atan2(ny, nx) - Math.PI / 2);
      drawGlow(c, 0, 0, r * 2.4, 0.5);
      poly([0, r * 1.4, r * 0.9, r * 0.6, r, -r * 0.5, 0, -r, -r, -r * 0.5, -r * 0.9, r * 0.6]); fillBody(c, r);
      g.strokeStyle = '#f3e8ff'; g.lineWidth = 2; var bite = Math.sin(e.t * 6) * 0.3;
      g.beginPath(); g.moveTo(r * 0.4, r * 1.1); g.lineTo(r * 0.9 + bite * 10, r * 1.8); g.moveTo(-r * 0.4, r * 1.1); g.lineTo(-r * 0.9 - bite * 10, r * 1.8); g.stroke();
      g.fillStyle = '#fef08a'; circle(r * 0.4, r * 0.3, 4); g.fill(); circle(-r * 0.4, r * 0.3, 4); g.fill();
      if (e.flash > 0) drawGlow('#ffffff', 0, 0, r * 1.5, 0.7);
      g.restore();
      return;
    }
    g.save(); g.translate(e.x, e.y);
    switch (e.type) {
      case 'gozcu': {
        drawGlow(c, 0, 0, r * 2.6, 0.45);
        g.lineWidth = 10; g.strokeStyle = mix(c, '#0a0d14', 0.35); circle(0, 0, r); g.stroke();
        g.lineWidth = 2; g.strokeStyle = rgba('#fbcfe8', 0.7); circle(0, 0, r + 6); g.stroke();
        for (var t2 = 0; t2 < 24; t2++) { var a = t2 / 24 * TAU + e.rot * 0.3; g.fillStyle = t2 % 2 ? c : '#fbcfe8'; g.fillRect(Math.cos(a) * r - 2, Math.sin(a) * r - 2, 4, 4); }
        circle(0, 0, r * 0.72); var ig = g.createRadialGradient(0, 0, 4, 0, 0, r * 0.72); ig.addColorStop(0, '#1f0a17'); ig.addColorStop(1, '#4a0a2c'); g.fillStyle = ig; g.fill();
        var ea = Math.atan2(p.y - e.y, p.x - e.x);
        var ex = Math.cos(ea) * r * 0.25, ey = Math.sin(ea) * r * 0.25;
        drawGlow(e.phase === 3 ? '#f87171' : c, ex, ey, r * 0.6, 0.9);
        g.fillStyle = '#fff'; circle(ex, ey, 9); g.fill(); g.fillStyle = '#1f0a17'; circle(ex + Math.cos(ea) * 3, ey + Math.sin(ea) * 3, 4); g.fill();
        for (var n = 0; n < 6; n++) { var na = e.rot + n * TAU / 6; var nx2 = Math.cos(na) * 85, ny2 = Math.sin(na) * 85; drawGlow(c, nx2, ny2, 18, 0.7); g.fillStyle = '#fdf2f8'; circle(nx2, ny2, 6); g.fill(); g.strokeStyle = c; g.lineWidth = 2; circle(nx2, ny2, 9); g.stroke(); }
        break;
      }
      case 'kovan': {
        g.rotate(e.rot);
        drawGlow(c, 0, 0, r * 2.6, 0.45);
        // kanatlar
        g.fillStyle = mix(c, '#0a0d14', 0.55);
        poly([r * 0.8, -r * 0.3, r * 2.0, -r * 0.6 + Math.sin(e.t * 3) * 6, r * 1.6, r * 0.4, r * 0.8, r * 0.4]); g.fill();
        poly([-r * 0.8, -r * 0.3, -r * 2.0, -r * 0.6 + Math.sin(e.t * 3) * 6, -r * 1.6, r * 0.4, -r * 0.8, r * 0.4]); g.fill();
        var hx = []; for (var h = 0; h < 6; h++) hx.push(Math.cos(h / 6 * TAU + Math.PI / 6) * r, Math.sin(h / 6 * TAU + Math.PI / 6) * r);
        poly(hx); fillBody(mix(c, '#0e7490', 0.5), r); g.strokeStyle = '#cffafe'; g.lineWidth = 2; g.stroke();
        var cells = [[0, 0], [0, -22], [0, 22], [19, -11], [19, 11], [-19, -11], [-19, 11]];
        cells.forEach(function (cc, i) {
          var ch2 = []; for (var k = 0; k < 6; k++) ch2.push(cc[0] + Math.cos(k / 6 * TAU + Math.PI / 6) * 10, cc[1] + Math.sin(k / 6 * TAU + Math.PI / 6) * 10);
          poly(ch2); g.fillStyle = rgba('#a5f3fc', 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(e.t * 3 + i))); g.fill();
        });
        break;
      }
      case 'ay': {
        var cx = W / 2 - e.x, cy = 210 - e.y;
        g.strokeStyle = rgba(c, 0.25); g.lineWidth = 2; g.setLineDash([3, 7]); g.beginPath(); g.moveTo(0, 0); g.lineTo(cx, cy); g.stroke(); g.setLineDash([]);
        drawGlow(e.phase === 3 ? '#ef4444' : c, 0, 0, r * 2.6, 0.5);
        circle(0, 0, r);
        var mg = g.createRadialGradient(-r * 0.4, -r * 0.4, 2, 0, 0, r);
        mg.addColorStop(0, '#fef3c7'); mg.addColorStop(0.5, e.phase === 3 ? '#f97316' : '#d97706'); mg.addColorStop(1, '#451a03');
        g.fillStyle = mg; g.fill();
        g.rotate(e.rot * 0.3);
        [[0.3, -0.2, 0.22], [-0.35, 0.25, 0.16], [0.1, 0.45, 0.12], [-0.25, -0.4, 0.1]].forEach(function (cr) { g.fillStyle = 'rgba(69,26,3,0.45)'; circle(cr[0] * r, cr[1] * r, cr[2] * r); g.fill(); });
        break;
      }
      case 'bekci': {
        var pulse = 0.5 + 0.5 * Math.sin(e.t * (e.phase === 3 ? 8 : 3));
        drawGlow('#ffffff', 0, 0, r * 3.2, 0.35 + pulse * 0.2);
        drawGlow(e.phase === 3 ? '#f97316' : '#60a5fa', 0, 0, r * 2, 0.6);
        g.rotate(e.rot);
        for (var pl = 0; pl < 4; pl++) {
          g.save(); g.rotate(pl * Math.PI / 2);
          poly([-18, -r - 26, 18, -r - 26, 26, -r + 8, -26, -r + 8]);
          var plg = g.createLinearGradient(0, -r - 26, 0, -r + 8); plg.addColorStop(0, '#e2e8f0'); plg.addColorStop(1, '#334155');
          g.fillStyle = plg; g.fill(); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.5; g.stroke();
          g.fillStyle = e.phase === 3 ? '#fdba74' : '#bfdbfe'; g.fillRect(-4, -r - 18, 8, 14);
          g.restore();
        }
        circle(0, 0, r * 0.55); var sg2 = g.createRadialGradient(0, 0, 2, 0, 0, r * 0.55); sg2.addColorStop(0, '#ffffff'); sg2.addColorStop(0.6, e.phase === 3 ? '#fed7aa' : '#dbeafe'); sg2.addColorStop(1, e.phase === 3 ? '#f97316' : '#3b82f6'); g.fillStyle = sg2; g.fill();
        break;
      }
    }
    if (e.flash > 0) { g.globalCompositeOperation = 'lighter'; drawGlow('#ffffff', 0, 0, r * 1.5, 0.7); g.globalCompositeOperation = 'source-over'; }
    g.restore();
  }

  // ----------------------------------------------------------- mermiler, tehlikeler, toplananlar
  function drawBullets(w) {
    g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < w.pb.length; i++) {
      var b = w.pb[i], col = (w.players[b.owner] || w.players[0]).color;
      if (b.kind === 'lance') {
        var len = b.len || 46;
        var lg = g.createLinearGradient(0, b.y - len, 0, b.y + 10);
        lg.addColorStop(0, rgba('#fffbeb', 0)); lg.addColorStop(0.3, '#fffbeb'); lg.addColorStop(1, rgba(col, 0.2));
        g.fillStyle = lg; g.fillRect(b.x - b.r / 2, b.y - len * 0.6, b.r, len);
        drawGlow(col, b.x, b.y - len * 0.2, b.r * 2.6, 0.6);
      } else if (b.kind === 'missile') {
        var a = Math.atan2(b.vy, b.vx);
        g.strokeStyle = rgba('#cffafe', 0.5); g.lineWidth = 2; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - Math.cos(a) * 16, b.y - Math.sin(a) * 16); g.stroke();
        drawGlow('#22d3ee', b.x, b.y, 10, 0.9); g.fillStyle = '#fff'; g.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
      } else {
        g.fillStyle = b.kind === 'drone' ? '#99f6e4' : '#ffffff';
        g.fillRect(b.x - 1.5, b.y - 9, 3, 16);
        drawGlow(b.kind === 'drone' ? '#2dd4bf' : col, b.x, b.y - 2, 9, 0.7);
      }
    }
    g.globalCompositeOperation = 'source-over';
    for (i = 0; i < w.eb.length; i++) {
      var q = w.eb[i];
      if (q.kind === 'needle') {
        var na = Math.atan2(q.vy, q.vx);
        g.save(); g.translate(q.x, q.y); g.rotate(na);
        g.globalCompositeOperation = 'lighter'; drawGlow('#e879f9', 0, 0, 12, 0.8); g.globalCompositeOperation = 'source-over';
        g.fillStyle = '#fdf4ff'; g.beginPath(); g.ellipse(0, 0, 9, 2.6, 0, 0, TAU); g.fill();
        g.restore();
      } else {
        var big = q.kind === 'big', rr = q.r;
        g.globalCompositeOperation = 'lighter';
        drawGlow(big ? '#fb7185' : '#f472b6', q.x, q.y, rr * 2.6, 0.75);
        g.globalCompositeOperation = 'source-over';
        g.fillStyle = big ? '#fff1f2' : '#ffffff'; circle(q.x, q.y, rr * 0.62); g.fill();
        g.strokeStyle = big ? '#e11d48' : '#db2777'; g.lineWidth = 1.6; circle(q.x, q.y, rr * 0.85); g.stroke();
      }
    }
  }
  function drawHazards(w) {
    for (var i = 0; i < w.hz.length; i++) {
      var h = w.hz[i];
      if (h.k === 'flare') {
        var warn = h.t < h.warn, f = warn ? Math.max(0, h.t / h.warn) : 1 - (h.t - h.warn) / h.dur;
        if (h.t < 0) continue;
        if (warn) {
          g.fillStyle = 'rgba(251,146,60,' + (0.06 + 0.12 * f) + ')'; g.fillRect(h.x - h.w / 2, 0, h.w, H);
          g.strokeStyle = 'rgba(251,146,60,' + (0.3 + 0.5 * (Math.floor(time * 10) % 2)) + ')'; g.setLineDash([12, 10]); g.lineWidth = 2;
          g.beginPath(); g.moveTo(h.x - h.w / 2, 0); g.lineTo(h.x - h.w / 2, H); g.moveTo(h.x + h.w / 2, 0); g.lineTo(h.x + h.w / 2, H); g.stroke(); g.setLineDash([]);
        } else {
          g.globalCompositeOperation = 'lighter';
          var lg = g.createLinearGradient(h.x - h.w / 2, 0, h.x + h.w / 2, 0);
          lg.addColorStop(0, 'rgba(249,115,22,0)'); lg.addColorStop(0.3, 'rgba(251,191,36,' + 0.8 * f + ')'); lg.addColorStop(0.5, 'rgba(255,255,255,' + f + ')'); lg.addColorStop(0.7, 'rgba(251,191,36,' + 0.8 * f + ')'); lg.addColorStop(1, 'rgba(249,115,22,0)');
          g.fillStyle = lg; g.fillRect(h.x - h.w / 2 - 10, 0, h.w + 20, H);
          g.globalCompositeOperation = 'source-over';
        }
      } else if (h.k === 'beam') {
        var ca = Math.cos(h.a), sa = Math.sin(h.a), ex = h.x + ca * h.len, ey = h.y + sa * h.len;
        if (h.t < h.warn) {
          g.strokeStyle = 'rgba(248,113,113,' + (0.35 + 0.4 * (Math.floor(time * 12) % 2)) + ')'; g.lineWidth = 2; g.setLineDash([14, 10]);
          g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(ex, ey); g.stroke(); g.setLineDash([]);
        } else {
          g.globalCompositeOperation = 'lighter';
          g.lineCap = 'round';
          g.strokeStyle = 'rgba(244,63,94,0.35)'; g.lineWidth = h.w * 1.8; g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(ex, ey); g.stroke();
          g.strokeStyle = 'rgba(253,164,175,0.8)'; g.lineWidth = h.w; g.stroke();
          g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = h.w * 0.35; g.stroke();
          g.lineCap = 'butt';
          g.globalCompositeOperation = 'source-over';
        }
      } else if (h.k === 'well') {
        g.save(); g.translate(h.x, h.y);
        drawGlow('#a855f7', 0, 0, h.r * 0.8, 0.35);
        g.strokeStyle = 'rgba(216,180,254,0.35)'; g.lineWidth = 1.5;
        for (var k = 0; k < 4; k++) { g.beginPath(); for (var s = 0; s < 40; s++) { var a = s / 40 * TAU * 1.5 + k * TAU / 4 - time * 2.5, rr = (1 - s / 40) * h.r * 0.75; var px = Math.cos(a) * rr, py = Math.sin(a) * rr; if (s === 0) g.moveTo(px, py); else g.lineTo(px, py); } g.stroke(); }
        g.fillStyle = '#0a0014'; circle(0, 0, 14); g.fill(); g.strokeStyle = '#e9d5ff'; g.lineWidth = 2; circle(0, 0, 15); g.stroke();
        g.restore();
      }
    }
  }
  function powerIcon(k) {
    g.strokeStyle = '#0a0d14'; g.fillStyle = '#0a0d14'; g.lineWidth = 2.2; g.lineCap = 'round';
    g.beginPath();
    switch (k) {
      case 'weapon': g.moveTo(-5, 3); g.lineTo(0, -3); g.lineTo(5, 3); g.moveTo(-5, 7); g.lineTo(0, 1); g.lineTo(5, 7); g.stroke(); break;
      case 'shield': g.moveTo(0, -7); g.lineTo(6, -4); g.lineTo(5, 3); g.lineTo(0, 7); g.lineTo(-5, 3); g.lineTo(-6, -4); g.closePath(); g.stroke(); break;
      case 'bomb': g.arc(-1, 2, 5, 0, TAU); g.fill(); g.beginPath(); g.moveTo(2, -2); g.lineTo(5, -6); g.stroke(); break;
      case 'magnet': g.arc(0, -1, 5, Math.PI, 0); g.moveTo(-5, -1); g.lineTo(-5, 6); g.moveTo(5, -1); g.lineTo(5, 6); g.stroke(); break;
      case 'overdrive': g.moveTo(2, -8); g.lineTo(-4, 1); g.lineTo(1, 1); g.lineTo(-2, 8); g.lineTo(5, -2); g.lineTo(0, -2); g.closePath(); g.fill(); break;
      case 'slow': g.moveTo(-5, -7); g.lineTo(5, -7); g.lineTo(-5, 7); g.lineTo(5, 7); g.closePath(); g.stroke(); break;
      case 'drone': g.arc(0, 0, 3, 0, TAU); g.fill(); g.beginPath(); g.ellipse(0, 0, 8, 4, -0.4, 0, TAU); g.stroke(); break;
      case 'energy': g.rect(-6, -4, 11, 8); g.moveTo(6, -1.5); g.lineTo(7.5, -1.5); g.moveTo(-3, 0); g.lineTo(2, 0); g.stroke(); break;
    }
    g.lineCap = 'butt';
  }
  function drawPickups(w) {
    for (var i = 0; i < w.pk.length; i++) {
      var p = w.pk[i];
      if (p.k === 'dust') {
        g.globalCompositeOperation = 'lighter';
        drawGlow('#fbbf24', p.x, p.y, 9, 0.8);
        g.globalCompositeOperation = 'source-over';
        g.save(); g.translate(p.x, p.y); g.rotate(p.t * 4);
        g.fillStyle = '#fef3c7'; poly([0, -5, 1.4, -1.4, 5, 0, 1.4, 1.4, 0, 5, -1.4, 1.4, -5, 0, -1.4, -1.4]); g.fill();
        g.restore();
      } else {
        var c = D.POWER_COLORS[p.k];
        g.save(); g.translate(p.x, p.y + Math.sin(p.t * 4) * 2);
        g.globalCompositeOperation = 'lighter'; drawGlow(c, 0, 0, 30, 0.6 + 0.2 * Math.sin(p.t * 6)); g.globalCompositeOperation = 'source-over';
        var hx = []; for (var k = 0; k < 6; k++) hx.push(Math.cos(k / 6 * TAU + Math.PI / 6) * 14, Math.sin(k / 6 * TAU + Math.PI / 6) * 14);
        poly(hx); g.fillStyle = mix(c, '#ffffff', 0.35); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 1.5; g.stroke();
        powerIcon(p.k);
        g.restore();
      }
    }
  }

  // ----------------------------------------------------------- çöküş dalgası
  function drawWave(w) {
    var y0 = H * (1 - w.wave);
    var amp = opts.reduced ? 3 : 8;
    g.save();
    var gr = g.createLinearGradient(0, y0 - 30, 0, H);
    gr.addColorStop(0, 'rgba(249,115,22,0)'); gr.addColorStop(0.12, 'rgba(249,115,22,0.55)'); gr.addColorStop(0.4, 'rgba(190,18,60,0.6)'); gr.addColorStop(1, 'rgba(76,5,25,0.85)');
    g.beginPath(); g.moveTo(0, H);
    for (var x = 0; x <= W; x += 20) g.lineTo(x, y0 + Math.sin(x * 0.03 + time * 3) * amp + Math.sin(x * 0.011 - time * 1.7) * amp);
    g.lineTo(W, H); g.closePath(); g.fillStyle = gr; g.fill();
    g.globalCompositeOperation = 'lighter';
    g.beginPath();
    for (x = 0; x <= W; x += 10) { var yy = y0 + Math.sin(x * 0.03 + time * 3) * amp + Math.sin(x * 0.011 - time * 1.7) * amp; if (x === 0) g.moveTo(x, yy); else g.lineTo(x, yy); }
    g.strokeStyle = 'rgba(254,215,170,0.9)'; g.lineWidth = 2.5; g.stroke();
    g.strokeStyle = 'rgba(251,146,60,0.35)'; g.lineWidth = 12; g.stroke();
    g.restore();
    if (!opts.reduced && Math.random() < 0.6) add({ k: 'spark', x: Math.random() * W, y: y0 + 4, vx: 0, vy: -40 - Math.random() * 80, life: 0.8, max: 0.8, size: 2, c: '#fdba74', drag: 0.98 });
  }

  // ----------------------------------------------------------- gösterge (HUD)
  function bar(x, y, w2, h, f, c, bg) {
    g.fillStyle = bg || 'rgba(255,255,255,0.08)'; g.fillRect(x, y, w2, h);
    g.fillStyle = c; g.fillRect(x, y, w2 * Math.max(0, Math.min(1, f)), h);
  }
  function playerBars(p, x, align) {
    var t = opts.t, w2 = 128, bx = align === 'right' ? x - w2 : x;
    g.font = font(10, 600); g.textAlign = align === 'right' ? 'right' : 'left'; g.fillStyle = 'rgba(232,236,243,0.7)';
    bar(bx, 20, w2, 6, p.hull / p.hullMax, p.hull / p.hullMax < 0.3 ? '#ef4444' : '#f472b6');
    bar(bx, 29, w2, 4, p.shield / p.shieldMax, '#38bdf8');
    bar(bx, 36, w2, 4, p.energy / p.energyMax, p.boosting ? '#fde68a' : '#60a5fa');
    for (var i = 0; i < p.bombsMax; i++) {
      var bx2 = align === 'right' ? x - 6 - i * 13 : x + 6 + i * 13;
      g.fillStyle = i < p.bombs ? '#fb923c' : 'rgba(255,255,255,0.12)'; circle(bx2, 52, 4.2); g.fill();
    }
    for (var l = 0; l < 5; l++) {
      var lx = align === 'right' ? x - 4 - l * 9 : x + l * 9;
      g.fillStyle = l < p.weaponLv ? p.color : 'rgba(255,255,255,0.12)'; g.fillRect(lx, 62, 6, 6);
    }
    if (p.dashCd > 0) { g.fillStyle = 'rgba(232,236,243,0.5)'; g.fillText(t('hud.dash') + ' ' + p.dashCd.toFixed(1), align === 'right' ? x : x, 82); }
    if (!p.alive && p.respawnT > 0) { g.fillStyle = '#fca5a5'; g.fillText(t('hud.respawnIn', { s: Math.ceil(p.respawnT) }), x, 82); }
  }
  function hud(w, extra) {
    var t = opts.t;
    // üst gölge
    var tg = g.createLinearGradient(0, 0, 0, 110); tg.addColorStop(0, 'rgba(10,13,20,0.75)'); tg.addColorStop(1, 'rgba(10,13,20,0)');
    g.fillStyle = tg; g.fillRect(0, 0, W, 110);
    playerBars(w.players[0], 16, 'left');
    if (w.players[1]) playerBars(w.players[1], W - 16, 'right');
    // skor ve çarpan
    g.textAlign = 'center'; g.fillStyle = '#ffffff'; g.font = font(28, 700);
    g.fillText(extra.num(w.score), W / 2, 42);
    g.font = font(13, 700); g.fillStyle = w.mult > 1 ? '#fde68a' : 'rgba(232,236,243,0.5)';
    g.fillText('x' + w.mult, W / 2, 62);
    if (w.comboT > 0 && w.mult < 8) { bar(W / 2 - 30, 68, 60, 2, (w.multXP % 12) / 12, '#fde68a'); }
    // sağ üst: ilerleme ya da süre
    if (!w.players[1]) {
      g.textAlign = 'right'; g.font = font(12, 600); g.fillStyle = 'rgba(232,236,243,0.75)';
      var line = '';
      if (w.mode === 'campaign') {
        var f = Math.min(1, w.dist / w.distTarget);
        bar(W - 144, 22, 128, 5, f, '#86efac');
        line = w.level.id + (w.level.boss ? ' · ' + t('hud.bossLevel') : ' · ' + Math.floor(f * 100) + '%');
      } else if (w.mode === 'race') line = t('hud.timeLeft', { s: Math.max(0, Math.ceil(w.timeLimit - w.t)) });
      else line = fmtTime(w.t);
      g.fillText(line, W - 16, 44);
      g.fillStyle = '#fbbf24'; g.fillText('✦ ' + extra.num(w.dust), W - 16, 62);
    } else {
      g.textAlign = 'center'; g.font = font(11, 600); g.fillStyle = 'rgba(232,236,243,0.6)';
      g.fillText(w.mode === 'campaign' ? w.level.id + ' · ' + Math.floor(Math.min(1, w.dist / w.distTarget) * 100) + '%' : fmtTime(w.t), W / 2, 84);
    }
    // boss çubuğu
    if (w.boss && w.bossGroup.length) {
      var bh = YK.Sim.bossHp(w);
      var col = D.BOSSES[w.boss.type].color;
      g.textAlign = 'left'; g.font = font(11, 700); g.fillStyle = '#fff'; g.fillText(t('boss.' + w.boss.type + '.name'), 60, 100);
      bar(60, 106, W - 120, 7, bh.hp / bh.max, col, 'rgba(255,255,255,0.1)');
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1; g.strokeRect(60, 106, W - 120, 7);
    }
    // dalga uyarısı
    if (w.wave > 0.32) {
      g.textAlign = 'center'; g.font = font(12, 700);
      g.fillStyle = 'rgba(254,215,170,' + (0.5 + 0.5 * Math.sin(time * 8)) + ')';
      g.fillText(t('hud.waveWarn'), W / 2, H * (1 - w.wave) - 18);
    }
    // açılır yazılar
    for (var i = 0; i < popups.length; i++) {
      var p = popups[i]; g.globalAlpha = Math.min(1, p.life / p.max * 2);
      g.font = font(14, 700); g.textAlign = 'center'; g.fillStyle = p.c; g.fillText(p.text, p.x, p.y);
    }
    g.globalAlpha = 1;
    // başlık şeritleri
    if (banners.length) {
      var b = banners[0], k = b.life / b.max, a = Math.min(1, (1 - k) * 6, k * 4);
      g.globalAlpha = a;
      if (b.kind === 'warn') {
        g.fillStyle = 'rgba(127,29,29,0.55)'; g.fillRect(0, H * 0.36, W, 92);
        g.save(); g.beginPath(); g.rect(0, H * 0.36, W, 92); g.clip();
        g.fillStyle = 'rgba(248,113,113,0.25)'; for (var s = -2; s < 16; s++) { var off = (time * 60) % 40; poly([s * 40 + off, H * 0.36, s * 40 + 20 + off, H * 0.36, s * 40 + off - 20, H * 0.36 + 8, s * 40 + off - 40, H * 0.36 + 8]); g.fill(); }
        g.restore();
      }
      g.textAlign = 'center'; g.fillStyle = b.c; g.font = font(30, 800); g.fillText(b.text, W / 2, H * 0.36 + 44);
      if (b.sub) { g.font = font(15, 600); g.fillStyle = '#ffffff'; g.fillText(b.sub, W / 2, H * 0.36 + 72); }
      g.globalAlpha = 1;
    }
  }
  function fmtTime(s) { s = Math.max(0, s); var m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; }

  function drawGhosts(ghosts) {
    if (!ghosts) return;
    ghosts.forEach(function (gh) {
      if (!gh.alive) return;
      drawShip(gh.x, gh.y, gh.ship || 'serce', gh.color || '#94a3b8', '#e2e8f0', 0, false, 0.28, time);
      g.font = font(11, 600); g.textAlign = 'center'; g.fillStyle = 'rgba(226,232,240,0.6)'; g.fillText(gh.name || '', gh.x, gh.y + 40);
    });
  }

  // ----------------------------------------------------------- kare
  function frame(w, dt, extra) {
    if (!g) return;
    extra = extra || {};
    time += dt;
    if (sectorFade < 1) sectorFade = Math.min(1, sectorFade + dt * 0.5);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var speed = w ? w.speed : 40;
    background(dt, speed, w && w.boostAny);
    if (!w) { updateParts(dt); return; }
    var sx = 0, sy = 0;
    if (shake > 0) { sx = (Math.random() - 0.5) * shake; sy = (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 40); }
    // alanın dışı karartılır
    g.fillStyle = 'rgba(5,7,12,0.5)';
    g.fillRect(0, 0, field.x, ch); g.fillRect(field.x + W * field.s, 0, cw - field.x - W * field.s, ch);
    g.fillRect(field.x, 0, W * field.s, field.y); g.fillRect(field.x, field.y + H * field.s, W * field.s, ch - field.y - H * field.s);
    if (field.x > 8) {
      g.strokeStyle = rgba(sectorPal(sectorIdx).accent, 0.25); g.lineWidth = 1;
      g.beginPath(); g.moveTo(field.x - 0.5, field.y); g.lineTo(field.x - 0.5, field.y + H * field.s); g.moveTo(field.x + W * field.s + 0.5, field.y); g.lineTo(field.x + W * field.s + 0.5, field.y + H * field.s); g.stroke();
    }
    g.save();
    g.translate(field.x + sx * field.s, field.y + sy * field.s); g.scale(field.s, field.s);
    g.beginPath(); g.rect(0, 0, W, H); g.clip();
    updateParts(dt);
    drawParts('under');
    drawHazards(w);
    drawPickups(w);
    for (var i = 0; i < w.en.length; i++) { var e = w.en[i]; if (e.dead) continue; if (e.boss) drawBoss(w, e); else drawEnemy(w, e); }
    drawGhosts(extra.ghosts);
    for (i = 0; i < w.players.length; i++) drawPlayer(w, w.players[i]);
    drawBullets(w);
    drawParts('over');
    drawWave(w);
    if (w.slowT > 0) { g.fillStyle = 'rgba(192,132,252,0.06)'; g.fillRect(0, 0, W, H); }
    hud(w, extra);
    g.restore();
    if (flash > 0) { g.globalAlpha = flash * 0.5; g.fillStyle = flashColor; g.fillRect(0, 0, cw, ch); g.globalAlpha = 1; flash = Math.max(0, flash - dt * 2.5); }
  }

  YK.Render = {
    init: init, resize: resize, frame: frame, consume: consume, banner: banner,
    setOptions: function (o) { for (var k in o) opts[k] = o[k]; },
    setSector: function (i) { if (i === sectorIdx) return; prevSector = sectorIdx; sectorIdx = i; sectorFade = 0; },
    clear: function () { parts.length = 0; popups.length = 0; banners.length = 0; shake = 0; flash = 0; },
    get field() { return field; },
    fmtTime: fmtTime,
    // menüde gemi önizlemesi için
    drawShipTo: function (canvas, ship, color, trim) {
      var c2 = canvas.getContext('2d'), keep = g;
      var r = Math.min(2, root.devicePixelRatio || 1);
      canvas.width = canvas.clientWidth * r || 160; canvas.height = canvas.clientHeight * r || 160;
      g = c2; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
      var s = Math.min(canvas.width, canvas.height) / 70;
      g.translate(canvas.width / 2, canvas.height / 2 - 4 * s); g.scale(s, s);
      drawShip(0, 0, ship, color, trim, 0, false, 1, time);
      g = keep;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
