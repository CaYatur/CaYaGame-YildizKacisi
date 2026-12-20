/* Yıldız Kaçışı: oyun benzetimi. Çizimden bağımsızdır; sabit adımla (1/60 sn) ilerler ve
   aynı tohumla aynı oyunu üretir. Çizim ve ses, her adımda w.ev listesine yazılan olaylardan beslenir. */
(function (root, factory) {
  var req = typeof require === 'function' && typeof module === 'object';
  var m = factory(req ? require('./rng.js') : root.YK.Rng, req ? require('./data.js') : root.YK.Data);
  if (typeof module === 'object' && module.exports) module.exports = m;
  else { root.YK = root.YK || {}; root.YK.Sim = m; }
})(typeof self !== 'undefined' ? self : this, function (R, D) {
  'use strict';

  var W = D.W, H = D.H, DT = 1 / 60;
  var BASE_SPEED = 120, BOOST_MUL = 1.9;
  var PI = Math.PI, TAU = PI * 2;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function has(arr, x) { return arr.indexOf(x) >= 0; }

  // ---------------------------------------------------------------- dünya
  function createWorld(opts) {
    opts = opts || {};
    var mode = opts.mode || 'endless';
    var level = null;
    if (mode === 'campaign') {
      level = D.LEVELS.filter(function (l) { return l.id === opts.levelId; })[0] || D.LEVELS[0];
    }
    var seed = opts.seed !== undefined ? opts.seed : (level ? level.seed : 'yk-' + mode);
    var mut = (opts.mutators || []).slice();
    var w = {
      W: W, H: H, t: 0, frame: 0, mode: mode, level: level, seed: seed, rng: new R.Rng(seed), mutators: mut,
      players: [], pb: [], eb: [], en: [], pk: [], hz: [], ev: [],
      dist: 0, speed: BASE_SPEED, boostAny: false, wave: 0.05,
      score: 0, scoreF: 0, mult: 1, multXP: 0, comboT: 0,
      kills: 0, dust: 0, dustF: 0, bossKills: 0, slowT: 0, magnetT: 0,
      phase: 'play', clearT: 0, over: false, result: null,
      boss: null, bossGroup: [], bossPending: null, bossesDone: 0, bossLoop: 0,
      sector: level ? level.sector : 0,
      director: { timer: 2.2 },
      stats: { hullDamage: 0, bombs: 0, bombsInBoss: 0, grazes: 0, maxMult: 1, boostTime: 0, deaths: 0, waveTime: 0 },
      seq: 1, nextBossAt: D.ENDLESS_BOSS_EVERY, rushIndex: 0, rushBreak: 0,
      timeLimit: mode === 'race' ? (opts.timeLimit || D.RACE_SECONDS) : 0,
    };
    var specs = opts.players && opts.players.length ? opts.players : [{ ship: 'serce', upgrades: {} }];
    for (var i = 0; i < specs.length; i++) w.players.push(makePlayer(w, i, specs.length, specs[i]));
    if (mode === 'bossrush') { w.dist = 0; w.bossPending = { type: D.BOSS_ORDER[0], t: 2.5 }; w.director.timer = 1e9; }
    if (mode === 'campaign' && level.boss) w.distTarget = level.distance; else if (level) w.distTarget = level.distance;
    return w;
  }

  function makePlayer(w, idx, count, spec) {
    var sh = D.SHIPS[spec.ship] || D.SHIPS.serce;
    var u = spec.upgrades || {};
    var lv = function (k) { return clamp(u[k] | 0, 0, D.UPGRADE_MAX); };
    var hullMax = sh.hull * (1 + 0.12 * lv('hull')) * (has(w.mutators, 'glass') ? 0.5 : 1);
    var bombsMax = Math.min(7, 2 + lv('bomb'));
    var p = {
      idx: idx, ship: sh.id, weapon: sh.weapon, color: sh.color, trim: sh.trim,
      x: count === 1 ? W / 2 : W / 2 + (idx === 0 ? -90 : 90), y: H - 170, vx: 0, vy: 0, r: 5,
      hull: hullMax, hullMax: hullMax,
      shield: sh.shield * (1 + 0.14 * lv('shield')), shieldMax: sh.shield * (1 + 0.14 * lv('shield')), shieldDelay: 0,
      energy: sh.energy * (1 + 0.12 * lv('energy')), energyMax: sh.energy * (1 + 0.12 * lv('energy')), regen: 15 * (1 + 0.08 * lv('energy')),
      speed: sh.speed * (1 + 0.05 * lv('engine')), dashCdMax: 1.3 * (1 - 0.06 * lv('engine')),
      dmgMul: 1 + 0.1 * lv('power'), rateMul: 1 + 0.08 * lv('rate'), magnet: 70 + 28 * lv('magnet'),
      bombs: Math.min(bombsMax, 2 + Math.floor(lv('bomb') / 2)), bombsMax: bombsMax,
      weaponLv: has(w.mutators, 'nopower') ? 3 : 1,
      fireCd: 0, missileCd: 0, droneCd: 0, overT: 0, droneT: 0,
      dashCd: 0, dashT: 0, inv: 1.5, alive: true, respawnT: 0, boosting: false, bank: 0,
      lastDir: { x: 0, y: -1 },
    };
    return p;
  }

  function emit(w, e) { w.ev.push(e); }

  function nearestPlayer(w, x, y) {
    var best = null, bd = Infinity;
    for (var i = 0; i < w.players.length; i++) {
      var p = w.players[i]; if (!p.alive) continue;
      var d = dist2(x, y, p.x, p.y); if (d < bd) { bd = d; best = p; }
    }
    return best || { x: W / 2, y: H - 150, alive: false };
  }

  function difficulty(w) {
    if (w.mode === 'campaign') return w.level.difficulty;
    if (w.mode === 'bossrush') return 2.5;
    return 0.3 + w.t / 70;
  }

  // ---------------------------------------------------------------- mermiler
  function eShot(w, x, y, a, sp, kind, r) {
    var mul = has(w.mutators, 'bullethell') ? 1.08 : 1;
    w.eb.push({ x: x, y: y, vx: Math.cos(a) * sp * mul, vy: Math.sin(a) * sp * mul, r: r || (kind === 'big' ? 9 : kind === 'needle' ? 4 : 6), kind: kind || 'orb', grazed: false, dmg: kind === 'big' ? 22 : kind === 'needle' ? 18 : 14, t: 0 });
  }
  function aimAt(x, y, p) { return Math.atan2(p.y - y, p.x - x); }
  function ring(w, x, y, n, sp, off, kind, gapAt, gapW) {
    for (var i = 0; i < n; i++) {
      var a = off + i * TAU / n;
      if (gapAt !== undefined) { var d = Math.atan2(Math.sin(a - gapAt), Math.cos(a - gapAt)); if (Math.abs(d) < gapW) continue; }
      eShot(w, x, y, a, sp, kind);
    }
  }
  function fan(w, x, y, center, n, spread, sp, kind) {
    for (var i = 0; i < n; i++) eShot(w, x, y, center + (n === 1 ? 0 : (i / (n - 1) - 0.5) * spread), sp, kind);
  }
  function bulletSpeed(w, base) { return base * (1 + Math.min(difficulty(w), 6) * 0.05); }
  function extraShots(w) { return has(w.mutators, 'bullethell') ? 1 : 0; }

  // ---------------------------------------------------------------- düşmanlar
  function spawn(w, type, x, y, extra) {
    var base = D.ENEMIES[type];
    var hpMul = (1 + difficulty(w) * 0.12) * (has(w.mutators, 'heavy') ? 1.3 : 1);
    var e = {
      id: w.seq++, type: type, x: x, y: y, vx: 0, vy: 0, r: base.r, hp: base.hp * hpMul, hpMax: base.hp * hpMul,
      t: 0, fireT: 1 + w.rng.next() * 1.5, score: base.score, dust: base.dust, flash: 0, boss: false, dead: false,
      bx: x, amp: 0, freq: 1, ph: 0, rot: w.rng.range(0, TAU), spin: w.rng.range(-1, 1), state: 0, stateT: 0,
    };
    if (extra) for (var k in extra) e[k] = extra[k];
    w.en.push(e);
    return e;
  }

  var FORMATION_COST = { droneLine: 2.2, droneV: 2.6, droneColumn: 2.4, hunters: 2.2, turrets: 3.0, miner: 2.4, mines: 2.0, splitter: 2.4, lancers: 2.4, snipers: 2.6, rocks: 2.2, flare: 1.8, gravity: 3.0, carrier: 2.2, shielded: 2.8 };

  function formation(w, f) {
    var rng = w.rng, i, n, x;
    var diff = difficulty(w);
    switch (f) {
      case 'droneLine':
        n = 5 + (diff > 2 ? 1 : 0);
        x = rng.range(110, W - 110);
        var amp = rng.range(40, 110), ph = rng.range(0, TAU);
        for (i = 0; i < n; i++) spawn(w, 'drone', x, -30 - i * 46, { bx: x, amp: amp, freq: 2.2, ph: ph + i * 0.5, vy: 135 });
        break;
      case 'droneV':
        n = 7; x = rng.range(160, W - 160);
        for (i = 0; i < n; i++) { var o = i - 3; spawn(w, 'drone', x + o * 42, -30 - Math.abs(o) * 34, { bx: x + o * 42, amp: 14, freq: 3, ph: i, vy: 125 }); }
        break;
      case 'droneColumn':
        var left = rng.chance(0.5);
        for (i = 0; i < 7; i++) spawn(w, 'drone', left ? -20 - i * 40 : W + 20 + i * 40, 60 + i * 6, { mode: 'snake', dir: left ? 1 : -1, vy: 34, spd: 190 });
        break;
      case 'hunters':
        n = 2 + Math.min(2, Math.floor(diff / 1.5));
        for (i = 0; i < n; i++) spawn(w, i % 2 ? 'hunter' : 'hunter', i % 2 ? W - 40 - i * 20 : 40 + i * 20, -30 - i * 50, { vy: 150 });
        break;
      case 'turrets':
        n = diff > 2.5 ? 2 : 1;
        for (i = 0; i < n; i++) spawn(w, 'turret', n === 1 ? rng.range(140, W - 140) : (i === 0 ? rng.range(90, 250) : rng.range(W - 250, W - 90)), -40, { stopY: rng.range(130, 260), life: 9 });
        break;
      case 'miner':
        var fromLeft = rng.chance(0.5);
        spawn(w, 'miner', fromLeft ? -30 : W + 30, rng.range(90, 220), { dir: fromLeft ? 1 : -1 });
        break;
      case 'mines':
        n = 4 + rng.int(0, 2);
        for (i = 0; i < n; i++) spawn(w, 'mine', rng.range(50, W - 50), -30 - rng.range(0, 260), { anchored: true });
        break;
      case 'splitter':
        n = diff > 3 ? 2 : 1;
        for (i = 0; i < n; i++) { x = rng.range(110, W - 110); spawn(w, 'splitter', x, -40 - i * 120, { bx: x, amp: 60, freq: 1.1, ph: rng.range(0, TAU), vy: 70 }); }
        break;
      case 'lancers':
        n = 3;
        for (i = 0; i < n; i++) spawn(w, 'lancer', 120 + i * (W - 240) / 2 + rng.range(-30, 30), -30 - i * 40, { stopY: rng.range(70, 150) });
        break;
      case 'snipers':
        spawn(w, 'sniper', rng.range(60, W / 2 - 60), -30, { stopY: rng.range(70, 130), shots: 2 });
        spawn(w, 'sniper', rng.range(W / 2 + 60, W - 60), -60, { stopY: rng.range(70, 130), shots: 2 });
        break;
      case 'rocks':
        n = 3 + rng.int(0, 2 + Math.min(2, Math.floor(diff)));
        for (i = 0; i < n; i++) {
          var big = rng.chance(0.4);
          var e = spawn(w, big ? 'rock' : 'pebble', rng.range(40, W - 40), -40 - rng.range(0, 300), { anchored: true, vx: rng.range(-25, 25), vy: rng.range(10, 40) });
          if (big) { e.r = 30 + rng.range(0, 10); }
        }
        break;
      case 'flare':
        n = 1 + Math.min(2, Math.floor(diff / 2));
        var used = [];
        for (i = 0; i < n; i++) {
          var fx = rng.range(60, W - 60), tries = 0;
          while (used.some(function (u) { return Math.abs(u - fx) < 120; }) && tries++ < 10) fx = rng.range(60, W - 60);
          used.push(fx);
          w.hz.push({ k: 'flare', x: fx, w: 64, warn: 1.35, dur: 0.85, t: -i * 0.45 });
        }
        emit(w, { t: 'warn' });
        break;
      case 'gravity':
        w.hz.push({ k: 'well', x: rng.range(120, W - 120), y: -120, vy: 55, r: 190, str: 150 + diff * 10, t: 0 });
        break;
      case 'carrier':
        x = rng.range(80, W - 80);
        spawn(w, 'carrier', x, -40, { anchored: true, vy: 30, bx: x, amp: 30, freq: 0.8 });
        break;
      case 'shielded':
        n = diff > 3 ? 2 : 1;
        for (i = 0; i < n; i++) spawn(w, 'shielded', rng.range(100, W - 100), -40 - i * 70, { stopY: rng.range(120, 230) });
        break;
    }
  }

  function poolFor(w) {
    var s, lvl;
    if (w.mode === 'campaign') { s = D.SECTORS[w.level.sector]; lvl = w.level.index; }
    else { s = D.SECTORS[Math.min(4, Math.floor(difficulty(w) / 1.1))]; lvl = 9; }
    return s.pool.filter(function (p) { return p[2] <= lvl; }).map(function (p) { return { f: p[0], w: p[1] }; });
  }

  function director(w, dt) {
    if (w.phase !== 'play' || w.boss || w.bossPending || w.mode === 'bossrush') return;
    var d = w.director;
    d.timer -= dt * (w.speed / BASE_SPEED);
    if (d.timer > 0) return;
    var pick = w.rng.weighted(poolFor(w));
    formation(w, pick.f);
    var rate = (1 + difficulty(w) * 0.17) * (has(w.mutators, 'swarm') ? 1.4 : 1) * (w.players.length > 1 ? 1.2 : 1);
    d.timer = FORMATION_COST[pick.f] * 0.95 / rate;
  }

  function enemyFire(w, e, dt) {
    var diff = difficulty(w), p = nearestPlayer(w, e.x, e.y);
    if (!p.alive) return;
    e.fireT -= dt;
    if (e.fireT > 0) return;
    switch (e.type) {
      case 'drone':
        if (diff >= 0.9 && e.y > 20 && e.y < H * 0.6) { eShot(w, e.x, e.y, aimAt(e.x, e.y, p), bulletSpeed(w, 170)); }
        e.fireT = Math.max(1.6, 4.2 - diff * 0.45) + w.rng.range(0, 1.4);
        break;
      case 'hunter':
        if (diff >= 1.8 && e.y < H * 0.55) eShot(w, e.x, e.y, aimAt(e.x, e.y, p), bulletSpeed(w, 190));
        e.fireT = 2.6 + w.rng.range(0, 1);
        break;
      case 'turret':
        if (e.state === 1) {
          var a = aimAt(e.x, e.y, p);
          if (diff >= 3) { ring(w, e.x, e.y, 10 + extraShots(w) * 4, bulletSpeed(w, 150), e.t, 'orb'); }
          fan(w, e.x, e.y, a, 3 + extraShots(w), 0.34, bulletSpeed(w, 200));
          e.fireT = Math.max(1.0, 1.7 - diff * 0.1);
        } else e.fireT = 0.3;
        break;
      case 'shielded':
        if (e.state === 1) { fan(w, e.x, e.y, aimAt(e.x, e.y, p), 5 + extraShots(w), 0.8, bulletSpeed(w, 180)); }
        e.fireT = 9;
        break;
      case 'splitter':
        if (diff >= 1.5) ring(w, e.x, e.y, 8, bulletSpeed(w, 140), e.t);
        e.fireT = 2.8;
        break;
      default: e.fireT = 99;
    }
  }

  function updateEnemy(w, e, dt) {
    var p = nearestPlayer(w, e.x, e.y);
    e.t += dt; e.rot += e.spin * dt; if (e.flash > 0) e.flash -= dt;
    var scroll = w.speed;
    switch (e.type) {
      case 'drone':
        if (e.mode === 'snake') {
          e.x += e.dir * e.spd * dt; e.y += e.vy * dt;
          if ((e.dir > 0 && e.x > W - 40) || (e.dir < 0 && e.x < 40)) { if (e.t > 1) { e.dir *= -1; e.y += 50; } }
          if (e.t > 14) e.y += 120 * dt;
        } else {
          e.y += e.vy * dt; e.x = e.bx + Math.sin(e.t * e.freq + e.ph) * e.amp;
        }
        break;
      case 'hunter': case 'shard':
        var tx = p.x - e.x;
        e.vx += clamp(tx, -1, 1) * 300 * dt; e.vx *= 0.985; e.vx = clamp(e.vx, -220, 220);
        e.y += (e.vy || 170) * dt; e.x += e.vx * dt;
        break;
      case 'turret':
        if (e.state === 0) { e.y += 90 * dt; if (e.y >= e.stopY) { e.state = 1; e.stateT = 0; } }
        else { e.stateT += dt; if (e.stateT > e.life) e.y += 70 * dt; }
        e.rot = aimAt(e.x, e.y, p);
        break;
      case 'miner':
        e.x += e.dir * 115 * dt; e.y += 8 * dt;
        e.stateT += dt;
        if (e.stateT > 0.85 && e.x > 30 && e.x < W - 30) { e.stateT = 0; spawn(w, 'mine', e.x, e.y + 16, { anchored: true, vy: 0 }); }
        if (e.x < -60 || e.x > W + 60) e.dead = true;
        break;
      case 'mine':
        e.y += scroll * 0.55 * dt + (e.vy || 0) * dt;
        if (e.state === 0 && p.alive && dist2(e.x, e.y, p.x, p.y) < 78 * 78) { e.state = 1; e.stateT = 0; emit(w, { t: 'arm', x: e.x, y: e.y }); }
        if (e.state === 1) {
          e.stateT += dt;
          if (e.stateT > 0.6) { ring(w, e.x, e.y, 8 + extraShots(w) * 2, bulletSpeed(w, 170), e.rot); emit(w, { t: 'boom', x: e.x, y: e.y, s: 0.8, c: '#fde047' }); e.dead = true; }
        }
        break;
      case 'shielded':
        if (e.state === 0 && e.y < e.stopY) e.y += 80 * dt;
        else {
          if (e.state === 0) { e.state = 2; e.stateT = 0; }
          e.x += clamp(p.x - e.x, -1, 1) * 45 * dt;
          e.stateT += dt;
          if (e.state === 2 && e.stateT > 2.0) { e.state = 1; e.stateT = 0; e.fireT = 0.25; }
          else if (e.state === 1 && e.stateT > 0.9) { e.state = 2; e.stateT = 0; }
          if (e.t > 14) e.y += 90 * dt;
        }
        break;
      case 'splitter':
        e.y += e.vy * dt; e.x = e.bx + Math.sin(e.t * e.freq + e.ph) * e.amp;
        break;
      case 'lancer':
        if (e.state === 0) { e.y += 160 * dt; if (e.y >= e.stopY) { e.state = 1; e.stateT = 0; } }
        else if (e.state === 1) {
          e.stateT += dt;
          if (e.stateT < 0.5) e.x += clamp(p.x - e.x, -1, 1) * 160 * dt;
          e.aim = 1;
          if (e.stateT > 0.95) { e.state = 2; e.aim = 0; emit(w, { t: 'dash', x: e.x, y: e.y, enemy: true }); }
        } else e.y += 720 * dt;
        break;
      case 'sniper':
        if (e.state === 0) { e.y += 120 * dt; if (e.y >= e.stopY) { e.state = 1; e.stateT = 0; } }
        else if (e.state === 1) {
          e.stateT += dt;
          if (e.stateT < 0.9) e.aimA = aimAt(e.x, e.y, p);
          if (e.stateT > 1.15) {
            eShot(w, e.x, e.y, e.aimA, bulletSpeed(w, 600), 'needle');
            if (extraShots(w)) { eShot(w, e.x, e.y, e.aimA + 0.12, bulletSpeed(w, 600), 'needle'); eShot(w, e.x, e.y, e.aimA - 0.12, bulletSpeed(w, 600), 'needle'); }
            emit(w, { t: 'snipe', x: e.x, y: e.y }); e.shots--; e.stateT = 0; if (e.shots <= 0) e.state = 2;
          }
        } else e.y -= 120 * dt;
        break;
      case 'rock': case 'pebble':
        e.x += (e.vx || 0) * dt; e.y += scroll * 0.75 * dt + (e.vy || 0) * dt;
        break;
      case 'carrier':
        e.y += scroll * 0.5 * dt + e.vy * dt; e.x = e.bx + Math.sin(e.t * e.freq) * e.amp;
        break;
    }
    if (e.type !== 'sniper' || e.state !== 2) { if (e.y > H + 80 || e.x < -120 || e.x > W + 120) e.dead = true; }
    else if (e.y < -80) e.dead = true;
    enemyFire(w, e, dt);
  }

  // ---------------------------------------------------------------- boss'lar
  function bossHpMul(w) { return (1 + 0.5 * (w.players.length - 1)) * (1 + w.bossLoop * 0.4) * (has(w.mutators, 'heavy') ? 1.2 : 1); }

  function spawnBoss(w, type) {
    var b = D.BOSSES[type], mul = bossHpMul(w);
    var mk = function (extra) {
      var e = {
        id: w.seq++, type: type, boss: true, x: W / 2, y: -120, vx: 0, vy: 0, r: b.r, hp: b.hp * mul, hpMax: b.hp * mul,
        t: 0, fireT: 1, score: b.score, dust: b.dust, flash: 0, dead: false, rot: 0, spin: 0, state: 0, stateT: 0, enter: 2.4, timers: {}, phase: 1,
      };
      if (extra) for (var k in extra) e[k] = extra[k];
      w.en.push(e); return e;
    };
    w.bossGroup = [];
    if (type === 'ay') {
      w.bossGroup.push(mk({ orbit: 0 }), mk({ orbit: PI }));
    } else if (type === 'kurt') {
      var head = mk({ trail: [], segs: [] });
      for (var i = 0; i < 12; i++) head.segs.push({ x: W / 2, y: -120, hp: 18 * mul, hpMax: 18 * mul, alive: true, r: 17 - i * 0.5, flash: 0 });
      w.bossGroup.push(head);
    } else w.bossGroup.push(mk());
    w.boss = { type: type, t: 0 };
    w.stats.bombsInBoss = 0;
    emit(w, { t: 'boss', id: type });
  }

  function bossHp(w) { var s = 0, m = 0; w.bossGroup.forEach(function (e) { s += Math.max(0, e.dead ? 0 : e.hp); m += e.hpMax; }); return { hp: s, max: m }; }

  function updateBoss(w, e, dt) {
    var p = nearestPlayer(w, e.x, e.y);
    e.t += dt; if (e.flash > 0) e.flash -= dt;
    var T = e.timers;
    var tick = function (k, every) { T[k] = (T[k] === undefined ? every * 0.5 : T[k]) - dt; if (T[k] <= 0) { T[k] += every; return true; } return false; };
    var ratio = e.hp / e.hpMax;
    var ex = extraShots(w);
    var entering = e.enter > 0;
    if (entering) e.enter -= dt;
    var tgtY = 0, tgtX = W / 2;

    switch (e.type) {
      case 'gozcu': {
        e.phase = ratio > 0.6 ? 1 : ratio > 0.25 ? 2 : 3;
        tgtX = W / 2 + Math.sin(e.t * 0.5) * 140; tgtY = 175 + Math.sin(e.t * 0.8) * 20;
        e.rot += dt * (e.phase === 1 ? 0.6 : e.phase === 2 ? 1.0 : 1.5);
        if (entering) break;
        if (tick('aim', e.phase === 3 ? 0.75 : 1.0)) fan(w, e.x, e.y, aimAt(e.x, e.y, p), 3 + ex, 0.3, bulletSpeed(w, 210));
        var cyc = e.t % 4;
        if (cyc < 2.2 && tick('spiral', e.phase === 1 ? 0.13 : 0.1)) {
          var arms = e.phase === 1 ? 2 : 3;
          for (var a = 0; a < arms; a++) eShot(w, e.x, e.y, e.t * 2.1 + a * TAU / arms, bulletSpeed(w, 160));
        }
        if (e.phase >= 2 && tick('nodes', 1.6)) {
          for (var n = 0; n < 6; n++) { var na = e.rot + n * TAU / 6; eShot(w, e.x + Math.cos(na) * 85, e.y + Math.sin(na) * 85, na, bulletSpeed(w, 150), 'big'); }
        }
        if (e.phase === 3 && tick('ring', 1.15)) ring(w, e.x, e.y, 18 + ex * 4, bulletSpeed(w, 140), 0, 'orb', aimAt(e.x, e.y, p) + w.rng.range(-0.4, 0.4), 0.34);
        break;
      }
      case 'kovan': {
        e.phase = ratio > 0.55 ? 1 : ratio > 0.25 ? 2 : 3;
        tgtX = W / 2 + Math.sin(e.t * 0.35) * 170; tgtY = 165 + Math.sin(e.t * 1.1) * 15;
        e.rot = Math.sin(e.t) * 0.1;
        if (entering) break;
        var drones = w.en.filter(function (x) { return !x.boss && !x.dead && (x.type === 'drone' || x.type === 'hunter'); }).length;
        if (tick('spawn', e.phase === 3 ? 3 : 4) && drones < 8) {
          for (var s = -1; s <= 1; s += 2) spawn(w, e.phase === 3 ? 'hunter' : 'drone', e.x + s * 50, e.y + 30, { bx: e.x + s * 70, amp: 50, freq: 2, ph: s, vy: 110 });
        }
        if (tick('fan', 1.5)) fan(w, e.x, e.y + 30, aimAt(e.x, e.y, p), (e.phase === 3 ? 7 : 5) + ex, 0.9, bulletSpeed(w, 190));
        if (e.phase >= 2 && tick('laser', 7)) {
          var dir = w.rng.chance(0.5) ? 1 : -1;
          w.hz.push({ k: 'beam', owner: e.id, x: e.x, y: e.y + 20, a: PI / 2 - dir * 1.05, spin: dir * 0.95, len: 1500, w: 26, warn: 1.0, dur: 2.2, t: 0 });
          emit(w, { t: 'warn' });
        }
        break;
      }
      case 'kurt': {
        var alive = e.segs.filter(function (s) { return s.alive; }).length;
        var rage = alive === 0 ? 1.45 : 1;
        e.phase = alive === 0 ? 3 : ratio > 0.5 ? 1 : 2;
        e.ang = (e.ang || 0) + dt * 0.9 * rage;
        tgtX = W / 2 + Math.sin(e.ang) * 220; tgtY = 250 + Math.sin(e.ang * 1.9) * 140;
        // gövde izi
        e.trail.unshift({ x: e.x, y: e.y });
        if (e.trail.length > 12 * 9 + 2) e.trail.length = 12 * 9 + 2;
        for (var si = 0; si < e.segs.length; si++) {
          var tp = e.trail[Math.min(e.trail.length - 1, (si + 1) * 9)];
          if (tp) { e.segs[si].x = tp.x; e.segs[si].y = tp.y; }
          if (e.segs[si].flash > 0) e.segs[si].flash -= dt;
        }
        if (entering) break;
        if (tick('ring', alive === 0 ? 1.4 : 2.2)) ring(w, e.x, e.y, 10 + ex * 4, bulletSpeed(w, 150), e.t);
        if (alive > 0 && tick('seg', e.phase === 2 ? 0.9 : 1.5)) {
          var live = e.segs.filter(function (s) { return s.alive; });
          var sg = live[w.rng.int(0, live.length - 1)];
          eShot(w, sg.x, sg.y, aimAt(sg.x, sg.y, p), bulletSpeed(w, 190), 'big');
        }
        if (e.phase === 3 && tick('aim', 0.8)) fan(w, e.x, e.y, aimAt(e.x, e.y, p), 3, 0.25, bulletSpeed(w, 230), 'needle');
        break;
      }
      case 'ay': {
        var mates = w.bossGroup.filter(function (b) { return !b.dead; });
        var enraged = mates.length === 1;
        e.phase = enraged ? 3 : ratio > 0.5 ? 1 : 2;
        e.orbit += dt * 0.9 * (enraged ? 1.6 : 1);
        tgtX = W / 2 + Math.cos(e.orbit) * 150; tgtY = 210 + Math.sin(e.orbit) * 95;
        e.rot += dt;
        if (entering) break;
        var sp = enraged ? 1.5 : 1;
        if (w.bossGroup[0] === e) {
          if (tick('aim', 1.3 / sp)) fan(w, e.x, e.y, aimAt(e.x, e.y, p), 3 + ex, 0.28, bulletSpeed(w, 220));
        } else {
          if (tick('ring', 2.0 / sp)) ring(w, e.x, e.y, 12 + ex * 3, bulletSpeed(w, 150), e.t);
        }
        if (e.phase >= 2 && tick('big', 2.6 / sp)) eShot(w, e.x, e.y, aimAt(e.x, e.y, p), bulletSpeed(w, 130), 'big');
        break;
      }
      case 'bekci': {
        e.phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
        tgtX = W / 2 + Math.sin(e.t * 0.3) * 60; tgtY = 185;
        e.rot += dt * 0.3;
        if (entering) break;
        if (e.phase === 1) {
          if (tick('cross', 7.5)) {
            var base = w.rng.range(0, PI / 2), spin = (w.rng.chance(0.5) ? 1 : -1) * 0.42;
            for (var c = 0; c < 4; c++) w.hz.push({ k: 'beam', owner: e.id, x: e.x, y: e.y, a: base + c * PI / 2, spin: spin, len: 1500, w: 22, warn: 1.1, dur: 4.2, t: 0 });
            emit(w, { t: 'warn' });
          }
          if (tick('aim', 1.15)) fan(w, e.x, e.y, aimAt(e.x, e.y, p), 3 + ex, 0.3, bulletSpeed(w, 220));
        } else if (e.phase === 2) {
          if (tick('curtain', 1.35)) {
            var gap = w.rng.range(90, W - 90), gw = 62;
            for (var cx = 14; cx < W; cx += 30) if (Math.abs(cx - gap) > gw) w.eb.push({ x: cx, y: -10, vx: 0, vy: bulletSpeed(w, 150), r: 6, kind: 'orb', grazed: false, dmg: 14, t: 0 });
          }
          if (tick('spiral', 0.12)) eShot(w, e.x, e.y, e.t * 2.6, bulletSpeed(w, 170));
        } else {
          w.pull = { x: e.x, y: e.y, str: 120 };
          if (tick('ring', 1.4)) ring(w, e.x, e.y, 22 + ex * 4, bulletSpeed(w, 135), 0, 'orb', aimAt(e.x, e.y, p) + w.rng.range(-0.5, 0.5), 0.3);
          if (tick('aim', 0.9)) eShot(w, e.x, e.y, aimAt(e.x, e.y, p), bulletSpeed(w, 300), 'needle');
        }
        break;
      }
    }
    // hareket: hedefe yumuşak yaklaşma (girişte yukarıdan iner)
    if (tgtY === 0) tgtY = 180;
    var k = entering ? 1.6 : 3.2;
    e.x += (tgtX - e.x) * Math.min(1, dt * k);
    e.y += (tgtY - e.y) * Math.min(1, dt * k);
  }

  function bossDefeated(w) {
    w.bossKills++; w.bossesDone++;
    emit(w, { t: 'bossdie', id: w.boss.type });
    var type = w.boss.type;
    w.boss = null; w.bossGroup = [];
    w.eb.length = 0;
    w.hz = w.hz.filter(function (h) { return h.k !== 'beam'; });
    w.pull = null;
    if (w.stats.bombsInBoss === 0) w.noBombBoss = true;
    if (w.mode === 'campaign') { w.phase = 'clear'; w.clearT = 0; }
    else if (w.mode === 'bossrush') {
      w.rushIndex++;
      if (w.rushIndex >= D.BOSS_ORDER.length) { w.phase = 'clear'; w.clearT = 0; }
      else {
        w.bossPending = { type: D.BOSS_ORDER[w.rushIndex], t: 4 };
        dropPower(w, W / 2, 300, 'shield'); dropPower(w, W / 2 - 60, 280, w.rng.pick(['weapon', 'bomb', 'drone']));
      }
    } else {
      w.nextBossAt = w.t + D.ENDLESS_BOSS_EVERY;
      if (D.BOSS_ORDER.indexOf(type) === D.BOSS_ORDER.length - 1) w.bossLoop++;
      w.director.timer = 2;
    }
  }

  // ---------------------------------------------------------------- toplananlar
  function dropPower(w, x, y, kind) {
    if (!kind) {
      var items = [{ k: 'weapon', w: 3 }, { k: 'shield', w: 2.2 }, { k: 'bomb', w: 1.1 }, { k: 'magnet', w: 1.3 }, { k: 'overdrive', w: 1.5 }, { k: 'slow', w: 1 }, { k: 'drone', w: 1.2 }, { k: 'energy', w: 1.5 }];
      if (has(w.mutators, 'nopower')) items = items.filter(function (i) { return i.k !== 'weapon'; });
      kind = w.rng.weighted(items).k;
    }
    w.pk.push({ x: x, y: y, vx: w.rng.range(-30, 30), vy: -60, k: kind, v: 0, t: 0 });
  }
  function dropDust(w, x, y, amount) {
    if (amount <= 0) return;
    if (has(w.mutators, 'rich')) amount *= 2;
    var n = Math.min(6, Math.ceil(amount / 2));
    for (var i = 0; i < n; i++) {
      var a = w.rng.range(0, TAU), s = w.rng.range(40, 140);
      w.pk.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, k: 'dust', v: amount / n, t: 0 });
    }
  }

  function applyPower(w, p, k) {
    switch (k) {
      case 'weapon': if (p.weaponLv < 5) p.weaponLv++; else { addScore(w, 1500, true); } break;
      case 'shield': p.shield = p.shieldMax; p.hull = Math.min(p.hullMax, p.hull + p.hullMax * 0.2); break;
      case 'bomb': p.bombs = Math.min(p.bombsMax, p.bombs + 1); break;
      case 'magnet': w.magnetT = 10; break;
      case 'overdrive': p.overT = 8; break;
      case 'slow': w.slowT = 6; break;
      case 'drone': p.droneT = 20; break;
      case 'energy': p.energy = p.energyMax; break;
    }
    emit(w, { t: 'power', k: k, x: p.x, y: p.y, p: p.idx });
  }

  // ---------------------------------------------------------------- skor
  function addScore(w, base, flat) {
    var m = flat ? 1 : w.mult;
    var bonus = (w.boostAny ? 1.25 : 1) * (has(w.mutators, 'glass') ? 1.5 : 1);
    w.scoreF += base * m * bonus;
    w.score = Math.floor(w.scoreF);
  }
  function addXP(w, v) {
    w.multXP += v; w.comboT = 2.6;
    var m = Math.min(8, 1 + Math.floor(w.multXP / 12));
    if (m > w.mult) emit(w, { t: 'mult', v: m });
    w.mult = m;
    if (m > w.stats.maxMult) w.stats.maxMult = m;
  }

  function killEnemy(w, e) {
    if (e.dead) return;
    e.dead = true;
    if (e.boss) {
      emit(w, { t: 'boom', x: e.x, y: e.y, s: 3, c: D.BOSSES[e.type].color, boss: true });
      addScore(w, e.score, false);
      dropDust(w, e.x, e.y, e.dust);
      if (w.bossGroup.every(function (b) { return b.dead; })) bossDefeated(w);
      return;
    }
    w.kills++;
    addScore(w, e.score, false); addXP(w, 1);
    dropDust(w, e.x, e.y, e.dust);
    emit(w, { t: 'boom', x: e.x, y: e.y, s: e.r / 18, c: D.ENEMIES[e.type].color });
    if (e.type === 'splitter') {
      var n = difficulty(w) > 3 ? 3 : 2;
      for (var i = 0; i < n; i++) spawn(w, 'shard', e.x + (i - (n - 1) / 2) * 24, e.y, { vy: 200, vx: (i - (n - 1) / 2) * 120 });
    }
    if (e.type === 'rock') for (var j = 0; j < 2; j++) spawn(w, 'pebble', e.x + (j ? 14 : -14), e.y, { anchored: true, vx: j ? 60 : -60, vy: 20 });
    if (e.type === 'carrier') dropPower(w, e.x, e.y);
    else if (e.type !== 'mine' && e.type !== 'pebble' && w.rng.chance(0.03)) dropPower(w, e.x, e.y);
  }

  function damageEnemy(w, e, dmg, x, y) {
    if (e.dead || (e.boss && e.enter > 0)) return false;
    e.hp -= dmg; e.flash = 0.07;
    emit(w, { t: 'hit', x: x, y: y, c: e.boss ? D.BOSSES[e.type].color : D.ENEMIES[e.type].color });
    if (e.hp <= 0) killEnemy(w, e);
    return true;
  }

  // ---------------------------------------------------------------- oyuncu
  function damagePlayer(w, p, dmg, cause) {
    if (!p.alive || p.inv > 0 || p.dashT > 0) return;
    var s = Math.min(p.shield, dmg);
    p.shield -= s; dmg -= s;
    p.shieldDelay = 2.6;
    if (dmg > 0) { p.hull -= dmg; w.stats.hullDamage += dmg; }
    p.inv = 0.9;
    w.mult = 1; w.multXP = 0;
    emit(w, { t: 'phit', x: p.x, y: p.y, p: p.idx, shield: s > 0 && dmg <= 0, cause: cause });
    if (p.hull <= 0) killPlayer(w, p);
  }
  function killPlayer(w, p) {
    p.alive = false; p.hull = 0; w.stats.deaths++;
    emit(w, { t: 'boom', x: p.x, y: p.y, s: 2.2, c: p.color, player: true });
    emit(w, { t: 'pdie', p: p.idx });
    var anyAlive = w.players.some(function (q) { return q.alive; });
    if (anyAlive) p.respawnT = 8;
  }

  function firePlayer(w, p, dt, input) {
    p.fireCd -= dt; p.missileCd -= dt; p.droneCd -= dt;
    if (input && input.fire === false) return;
    var rate = p.rateMul * (p.overT > 0 ? 1.9 : 1);
    var dm = p.dmgMul, lv = p.weaponLv, i;
    var shot = function (x, y, a, sp, dmg, extra) {
      var b = { x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 5, dmg: dmg, pierce: 0, life: 1.4, kind: p.weapon, owner: p.idx, hit: null };
      if (extra) for (var k in extra) b[k] = extra[k];
      w.pb.push(b); return b;
    };
    var up = -PI / 2, deg = PI / 180;
    if (p.fireCd <= 0) {
      if (p.weapon === 'spread') {
        var sets = [[-3, 3], [-8, 0, 8], [-12, -4, 4, 12], [-16, -8, 0, 8, 16], [-16, -8, 0, 8, 16]];
        var s = sets[lv - 1];
        for (i = 0; i < s.length; i++) shot(p.x + s[i] * 0.6, p.y - 12, up + s[i] * deg, 920, 1.0 * dm);
        if (lv >= 5) { shot(p.x - 10, p.y, up - 38 * deg, 820, 0.8 * dm); shot(p.x + 10, p.y, up + 38 * deg, 820, 0.8 * dm); }
        p.fireCd = 0.105 / rate;
      } else if (p.weapon === 'lance') {
        var wd = lv >= 5 ? 11 : lv >= 3 ? 8 : 6;
        shot(p.x, p.y - 16, up, 1050, (2.8 + lv * 0.35) * dm, { pierce: 2 + lv, r: wd, len: 46 + lv * 6 });
        if (lv >= 2) { shot(p.x - 16, p.y - 4, up, 950, 1.0 * dm, { kind: 'bolt' }); shot(p.x + 16, p.y - 4, up, 950, 1.0 * dm, { kind: 'bolt' }); }
        if (lv >= 4) { shot(p.x - 20, p.y, up - 12 * deg, 900, 1.0 * dm, { kind: 'bolt' }); shot(p.x + 20, p.y, up + 12 * deg, 900, 1.0 * dm, { kind: 'bolt' }); }
        p.fireCd = 0.2 / rate;
      } else {
        var off = lv >= 3 ? [-7, 7] : [0];
        for (i = 0; i < off.length; i++) shot(p.x + off[i], p.y - 14, up, 1100, 0.75 * dm, { r: 4 });
        p.fireCd = 0.075 / rate;
      }
    }
    if (p.weapon === 'homing' && p.missileCd <= 0) {
      var n = lv;
      for (i = 0; i < n; i++) {
        var side = i % 2 ? 1 : -1;
        shot(p.x + side * 14, p.y, up + side * (0.6 + i * 0.12), 420, 2.0 * dm, { kind: 'missile', home: true, life: 2.4, r: 5 });
      }
      p.missileCd = 0.55 / rate;
    }
    if (p.droneT > 0 && p.droneCd <= 0) {
      var da = w.t * 3;
      shot(p.x + Math.cos(da) * 38, p.y + Math.sin(da) * 18, up, 900, 0.9 * dm, { kind: 'drone', r: 4 });
      shot(p.x - Math.cos(da) * 38, p.y - Math.sin(da) * 18, up, 900, 0.9 * dm, { kind: 'drone', r: 4 });
      p.droneCd = 0.16 / rate;
    }
  }

  function updatePlayer(w, p, input, dt) {
    if (!p.alive) {
      if (p.respawnT > 0) {
        p.respawnT -= dt;
        if (p.respawnT <= 0 && w.players.some(function (q) { return q.alive; })) {
          p.alive = true; p.hull = p.hullMax * 0.5; p.shield = p.shieldMax; p.inv = 2.5; p.x = W / 2; p.y = H - 160; p.vx = p.vy = 0;
          emit(w, { t: 'respawn', p: p.idx });
        }
      }
      return;
    }
    input = input || {};
    var mx = clamp(+input.mx || 0, -1, 1), my = clamp(+input.my || 0, -1, 1);
    var len = Math.sqrt(mx * mx + my * my); if (len > 1) { mx /= len; my /= len; len = 1; }
    if (len > 0.1) p.lastDir = { x: mx / len, y: my / len };
    if (p.dashT > 0) {
      p.dashT -= dt;
    } else {
      var k = 1 - Math.exp(-dt * 14);
      p.vx += (mx * p.speed - p.vx) * k;
      p.vy += (my * p.speed - p.vy) * k;
    }
    // çekim kuvvetleri
    var pulls = w.hz.filter(function (h) { return h.k === 'well'; }).map(function (h) { return { x: h.x, y: h.y, str: h.str, r: h.r }; });
    if (w.pull) pulls.push({ x: w.pull.x, y: w.pull.y, str: w.pull.str, r: 2000 });
    if (w.boss && w.boss.type === 'ay') pulls.push({ x: W / 2, y: 210, str: 70, r: 2000 });
    for (var i = 0; i < pulls.length; i++) {
      var g = pulls[i], dx = g.x - p.x, dy = g.y - p.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (d < g.r) { var f = g.str * (1 - d / g.r * 0.6); p.x += dx / d * f * dt; p.y += dy / d * f * dt; }
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (input.drag) { p.x += clamp(input.drag.dx, -40, 40); p.y += clamp(input.drag.dy, -40, 40); p.vx = 0; p.vy = 0; }
    p.x = clamp(p.x, 18, W - 18); p.y = clamp(p.y, 50, H - 26);
    p.bank += ((p.vx / p.speed) - p.bank) * Math.min(1, dt * 10);
    if (p.inv > 0) p.inv -= dt;
    if (p.overT > 0) p.overT -= dt;
    if (p.droneT > 0) p.droneT -= dt;
    if (p.dashCd > 0) p.dashCd -= dt;
    // kalkan yenilenmesi
    if (p.shieldDelay > 0) p.shieldDelay -= dt; else p.shield = Math.min(p.shieldMax, p.shield + p.shieldMax * 0.16 * dt);
    // takviye
    p.boosting = !!input.boost && p.energy > 1 && w.phase === 'play';
    if (p.boosting) { p.energy = Math.max(0, p.energy - 24 * dt); w.stats.boostTime += dt / w.players.length; }
    else p.energy = Math.min(p.energyMax, p.energy + p.regen * dt);
    // atılma
    if (input.dash && p.dashCd <= 0 && p.energy >= 18) {
      var dx2 = len > 0.1 ? mx / len : p.lastDir.x, dy2 = len > 0.1 ? my / len : p.lastDir.y;
      p.vx = dx2 * 1150; p.vy = dy2 * 1150; p.dashT = 0.17; p.inv = Math.max(p.inv, 0.28); p.dashCd = p.dashCdMax; p.energy -= 18;
      emit(w, { t: 'dash', x: p.x, y: p.y, p: p.idx });
    }
    // bomba
    if (input.bomb && p.bombs > 0) {
      p.bombs--; w.stats.bombs++; if (w.boss) w.stats.bombsInBoss++;
      p.inv = Math.max(p.inv, 1.4);
      for (var b = 0; b < w.eb.length; b++) { var q = w.eb[b]; addScore(w, 5, true); emit(w, { t: 'spark', x: q.x, y: q.y }); }
      w.eb.length = 0;
      for (var j = 0; j < w.en.length; j++) {
        var e = w.en[j]; if (e.dead || e.y < -40) continue;
        damageEnemy(w, e, e.boss ? e.hpMax * 0.045 : 30 * p.dmgMul, e.x, e.y);
      }
      w.wave = Math.max(0.03, w.wave - 0.06);
      emit(w, { t: 'bomb', x: p.x, y: p.y, p: p.idx });
    }
    firePlayer(w, p, dt, input);
  }

  // ---------------------------------------------------------------- adım
  function step(w, inputs) {
    if (w.over) return w;
    var dt = DT;
    w.ev.length = 0;
    w.t += dt; w.frame++;
    inputs = inputs || [];

    // oyuncular
    var boostAny = false;
    for (var i = 0; i < w.players.length; i++) { updatePlayer(w, w.players[i], inputs[i], dt); if (w.players[i].alive && w.players[i].boosting) boostAny = true; }
    w.boostAny = boostAny;
    var spMul = has(w.mutators, 'fast') ? 1.3 : 1;
    w.speed = BASE_SPEED * spMul * (boostAny ? BOOST_MUL : 1);
    if (w.phase === 'play' && !w.boss) w.dist += w.speed * dt;
    if (w.phase === 'play') { w.scoreF += w.speed * dt * 0.05 * (boostAny ? 2 : 1); w.score = Math.floor(w.scoreF); }

    // çöküş dalgası
    var rate = (w.level ? w.level.waveRate : 0.009 + Math.min(0.012, w.t / 9000)) * (has(w.mutators, 'tide') ? 1.6 : 1) * (w.boss ? 0.55 : 1);
    if (boostAny) w.wave -= 0.055 * dt; else if (w.phase === 'play') w.wave += rate * dt;
    w.wave = clamp(w.wave, 0.03, 0.55);
    var waveY = H * (1 - w.wave);

    var slow = w.slowT > 0 ? 0.5 : 1; if (w.slowT > 0) w.slowT -= dt;
    if (w.magnetT > 0) w.magnetT -= dt;
    if (w.comboT > 0) { w.comboT -= dt; if (w.comboT <= 0) { w.multXP = Math.max(0, w.multXP - 12); w.mult = Math.min(8, 1 + Math.floor(w.multXP / 12)); if (w.multXP > 0) w.comboT = 1.2; } }

    // boss zamanlaması
    if (w.phase === 'play' && !w.boss && !w.bossPending) {
      if (w.mode === 'campaign' && w.level.boss && w.dist >= w.distTarget) { w.bossPending = { type: w.level.boss, t: 3 }; }
      else if ((w.mode === 'endless' || w.mode === 'daily') && w.t >= w.nextBossAt) { w.bossPending = { type: D.BOSS_ORDER[w.bossesDone % D.BOSS_ORDER.length], t: 3 }; }
    }
    if (w.bossPending) {
      if (w.bossPending.t === 3 || w.bossPending.t === 2.5 || w.bossPending.t === 4) emit(w, { t: 'bosswarn', id: w.bossPending.type });
      w.bossPending.t -= dt;
      if (w.bossPending.t <= 0) { var bt = w.bossPending.type; w.bossPending = null; spawnBoss(w, bt); }
    }
    if (w.boss) w.boss.t += dt;
    w.pull = null;

    director(w, dt);

    // düşmanlar
    var edt = dt * slow;
    for (i = 0; i < w.en.length; i++) {
      var e = w.en[i]; if (e.dead) continue;
      if (e.boss) updateBoss(w, e, edt); else updateEnemy(w, e, edt);
    }

    // oyuncu mermileri
    for (i = 0; i < w.pb.length; i++) {
      var b = w.pb[i];
      if (b.home) {
        var tgt = null, bd = 420 * 420;
        for (var t2 = 0; t2 < w.en.length; t2++) { var c = w.en[t2]; if (c.dead || c.y < 0) continue; var dd = dist2(b.x, b.y, c.x, c.y); if (dd < bd) { bd = dd; tgt = c; } }
        var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        sp = Math.min(760, sp + 900 * dt);
        var ang = Math.atan2(b.vy, b.vx);
        if (tgt) { var want = Math.atan2(tgt.y - b.y, tgt.x - b.x); var da = Math.atan2(Math.sin(want - ang), Math.cos(want - ang)); ang += clamp(da, -6 * dt, 6 * dt); }
        b.vx = Math.cos(ang) * sp; b.vy = Math.sin(ang) * sp;
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0 || b.y < -60 || b.y > H + 40 || b.x < -40 || b.x > W + 40) { b.dead = true; continue; }
      for (var j = 0; j < w.en.length && !b.dead; j++) {
        var en = w.en[j]; if (en.dead) continue;
        if (b.hit && b.hit.indexOf(en.id) >= 0) continue;
        // yılan boss'un gövde parçaları
        if (en.segs) {
          for (var s = 0; s < en.segs.length; s++) {
            var sg = en.segs[s]; if (!sg.alive) continue;
            if (dist2(b.x, b.y, sg.x, sg.y) < (sg.r + b.r) * (sg.r + b.r) && en.enter <= 0) {
              sg.hp -= b.dmg; sg.flash = 0.07; damageEnemy(w, en, b.dmg * 0.45, b.x, b.y);
              if (sg.hp <= 0) { sg.alive = false; addScore(w, 400, false); emit(w, { t: 'boom', x: sg.x, y: sg.y, s: 1.2, c: '#a855f7' }); dropDust(w, sg.x, sg.y, 6); }
              b.dead = true; break;
            }
          }
          if (b.dead) break;
        }
        var rr = en.r + b.r;
        if (dist2(b.x, b.y, en.x, en.y) > rr * rr) continue;
        // kalkanlı düşman: kapalıyken aşağıdan gelen mermiyi tutar (mızrak deler)
        if (en.type === 'shielded' && en.state !== 1 && b.kind !== 'lance' && b.y > en.y - 4) {
          emit(w, { t: 'block', x: b.x, y: b.y }); b.dead = true; break;
        }
        damageEnemy(w, en, b.dmg, b.x, b.y);
        if (b.pierce > 0) { b.pierce--; (b.hit = b.hit || []).push(en.id); }
        else b.dead = true;
      }
    }

    // düşman mermileri
    for (i = 0; i < w.eb.length; i++) {
      var q = w.eb[i];
      q.t += edt; q.x += q.vx * edt; q.y += q.vy * edt;
      if (q.y > waveY + 10 && q.vy > 0 && q.y > H * 0.55) { q.dead = true; emit(w, { t: 'fizzle', x: q.x, y: q.y }); continue; }
      if (q.y > H + 30 || q.y < -60 || q.x < -40 || q.x > W + 40) { q.dead = true; continue; }
      for (var k = 0; k < w.players.length; k++) {
        var pl = w.players[k]; if (!pl.alive) continue;
        var d2 = dist2(q.x, q.y, pl.x, pl.y);
        var hr = q.r + pl.r;
        if (d2 < hr * hr) {
          if (pl.inv <= 0 && pl.dashT <= 0) { damagePlayer(w, pl, q.dmg, 'bullet'); q.dead = true; break; }
        } else if (!q.grazed && d2 < (q.r + 24) * (q.r + 24)) {
          q.grazed = true; w.stats.grazes++; addXP(w, has(w.mutators, 'bullethell') ? 1 : 0.5); addScore(w, 10, false);
          pl.energy = Math.min(pl.energyMax, pl.energy + 1.5);
          emit(w, { t: 'graze', x: q.x, y: q.y });
        }
      }
    }

    // gövde çarpışmaları
    for (i = 0; i < w.en.length; i++) {
      var ee = w.en[i]; if (ee.dead) continue;
      for (var m = 0; m < w.players.length; m++) {
        var pp = w.players[m]; if (!pp.alive) continue;
        var hit = dist2(ee.x, ee.y, pp.x, pp.y) < (ee.r * 0.8 + 8) * (ee.r * 0.8 + 8);
        if (!hit && ee.segs) ee.segs.forEach(function (sg) { if (sg.alive && dist2(sg.x, sg.y, pp.x, pp.y) < (sg.r * 0.8 + 8) * (sg.r * 0.8 + 8)) hit = true; });
        if (hit) {
          if (pp.inv <= 0 && pp.dashT <= 0) {
            damagePlayer(w, pp, ee.boss ? 30 : ee.type === 'mine' ? 20 : 24, 'ram');
            if (!ee.boss) damageEnemy(w, ee, 8, pp.x, pp.y);
          }
        }
      }
    }

    // tehlikeler
    for (i = 0; i < w.hz.length; i++) {
      var h = w.hz[i];
      h.t += edt;
      if (h.k === 'flare') {
        if (h.t > h.warn + h.dur) { h.dead = true; continue; }
        if (h.t > h.warn) w.players.forEach(function (pl2) { if (pl2.alive && Math.abs(pl2.x - h.x) < h.w / 2) damagePlayer(w, pl2, 26, 'flare'); });
      } else if (h.k === 'beam') {
        var owner = null; for (var o = 0; o < w.en.length; o++) if (w.en[o].id === h.owner) owner = w.en[o];
        if (!owner || owner.dead) { h.dead = true; continue; }
        h.x = owner.x; h.y = owner.y + (owner.type === 'kovan' ? 20 : 0);
        if (h.t > h.warn) h.a += h.spin * edt;
        if (h.t > h.warn + h.dur) { h.dead = true; continue; }
        if (h.t > h.warn) {
          var ca = Math.cos(h.a), sa = Math.sin(h.a);
          w.players.forEach(function (pl3) {
            if (!pl3.alive) return;
            var rx = pl3.x - h.x, ry = pl3.y - h.y, along = rx * ca + ry * sa;
            if (along < 0) return;
            var perp = Math.abs(-rx * sa + ry * ca);
            if (perp < h.w / 2 + 3) damagePlayer(w, pl3, 24, 'beam');
          });
        }
      } else if (h.k === 'well') {
        h.y += (h.vy + w.speed * 0.4) * edt;
        if (h.y > H + h.r) h.dead = true;
      }
    }

    // toplananlar
    var magR = w.magnetT > 0 ? 2000 : 0;
    for (i = 0; i < w.pk.length; i++) {
      var pk = w.pk[i];
      pk.t += dt;
      pk.vy = Math.min(pk.vy + 160 * dt, 70); pk.vx *= 0.96;
      var near = nearestPlayer(w, pk.x, pk.y);
      if (near.alive) {
        var R2 = Math.max(magR, pk.k === 'dust' ? near.magnet : 46);
        var dx3 = near.x - pk.x, dy3 = near.y - pk.y, dd3 = Math.sqrt(dx3 * dx3 + dy3 * dy3) || 1;
        if (dd3 < R2) { var pullS = 520 + (R2 - dd3) * 2; pk.x += dx3 / dd3 * pullS * dt; pk.y += dy3 / dd3 * pullS * dt; }
        if (dd3 < 26) {
          pk.dead = true;
          if (pk.k === 'dust') { w.dustF += pk.v; w.dust = Math.floor(w.dustF); near.energy = Math.min(near.energyMax, near.energy + 1); addScore(w, 15, false); emit(w, { t: 'dust', x: pk.x, y: pk.y }); }
          else applyPower(w, near, pk.k);
          continue;
        }
      }
      pk.x += pk.vx * dt; pk.y += (pk.vy + w.speed * 0.35) * dt;
      if (pk.y > waveY + 6 || pk.y > H + 20) { pk.dead = true; }
    }

    // dalga oyuncuya değerse
    for (i = 0; i < w.players.length; i++) {
      var pw = w.players[i];
      if (!pw.alive) continue;
      if (pw.y > waveY - 4) {
        w.stats.waveTime += dt;
        pw.y -= 60 * dt;
        var wd = 24 * dt, ws = Math.min(pw.shield, wd); pw.shield -= ws; wd -= ws; pw.shieldDelay = 1.5;
        if (wd > 0) { pw.hull -= wd; w.stats.hullDamage += wd; if (pw.hull <= 0) killPlayer(w, pw); }
        if (w.frame % 8 === 0) emit(w, { t: 'burn', x: pw.x, y: pw.y, p: pw.idx });
      }
    }

    // temizlik
    w.pb = w.pb.filter(function (x) { return !x.dead; });
    w.eb = w.eb.filter(function (x) { return !x.dead; });
    w.en = w.en.filter(function (x) { return !x.dead || x.boss && w.bossGroup.indexOf(x) >= 0; });
    w.hz = w.hz.filter(function (x) { return !x.dead; });
    w.pk = w.pk.filter(function (x) { return !x.dead; });
    if (w.eb.length > 700) w.eb.splice(0, w.eb.length - 700);

    // bitiş
    if (w.phase === 'play' && w.mode === 'campaign' && !w.level.boss && w.dist >= w.distTarget) { w.phase = 'clear'; w.clearT = 0; emit(w, { t: 'clear' }); }
    if (w.phase === 'clear') {
      w.clearT += dt;
      if (w.clearT === dt) w.eb.forEach(function (x) { emit(w, { t: 'spark', x: x.x, y: x.y }); });
      if (w.clearT <= dt * 1.5) w.eb.length = 0;
      if (w.clearT > 2.2) finish(w, true);
    }
    if (!w.players.some(function (pl4) { return pl4.alive || pl4.respawnT > 0; })) finish(w, false);
    if (w.timeLimit && w.t >= w.timeLimit) finish(w, true);
    return w;
  }

  function finish(w, win) {
    if (w.over) return;
    var hullLeft = w.players.reduce(function (s, p) { return s + Math.max(0, p.hull) / p.hullMax; }, 0) / w.players.length;
    var bonus = 0;
    if (win && w.mode === 'campaign') { bonus = Math.round(hullLeft * 1000) + (w.stats.hullDamage === 0 ? 2000 : 0); w.scoreF += bonus; w.score = Math.floor(w.scoreF); }
    var stars = 0;
    if (win && w.mode === 'campaign') { stars = 1; if (w.score >= w.level.target) stars++; if (w.stats.hullDamage <= 0) stars++; }
    w.over = true;
    w.result = {
      win: win, mode: w.mode, level: w.level ? w.level.id : null, score: w.score, dust: w.dust, kills: w.kills, time: w.t,
      stars: stars, bonus: bonus, bossKills: w.bossKills, stats: w.stats, maxMult: w.stats.maxMult, noBombBoss: !!w.noBombBoss,
      coop: w.players.length > 1, rushDone: w.mode === 'bossrush' && win, dist: Math.floor(w.dist),
    };
    emit(w, { t: 'over', win: win });
  }

  return {
    W: W, H: H, DT: DT, BASE_SPEED: BASE_SPEED, createWorld: createWorld, step: step, bossHp: bossHp, difficulty: difficulty,
    _internal: { spawn: spawn, spawnBoss: spawnBoss, formation: formation, killEnemy: killEnemy, damagePlayer: damagePlayer, FORMATION_COST: FORMATION_COST },
  };
});
