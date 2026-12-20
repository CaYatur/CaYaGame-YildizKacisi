'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Sim = require('../js/core/sim.js');
const D = require('../js/core/data.js');

// Basit otomatik pilot: en yakın mermiden kaçar, en alttaki düşmanın altına gider, dalga yükselince hızlanır.
function bot(w, i) {
  const p = w.players[i]; if (!p.alive) return {};
  let best = 1e9, bx = 0;
  for (const b of w.eb) { const d = (b.x - p.x) ** 2 + (b.y - p.y) ** 2; if (d < best) { best = d; bx = b.x; } }
  let mx = 0;
  if (best < 90 * 90) mx = p.x > bx ? 1 : -1;
  else { const t = w.en.filter((e) => !e.dead && e.y > 0).sort((a, b) => b.y - a.y)[0]; if (t) mx = Math.max(-1, Math.min(1, (t.x - p.x) / 60)); }
  const my = Math.max(-1, Math.min(1, (w.H * 0.72 - p.y) / 120));
  return { mx, my, boost: p.energy > 60 && w.wave > 0.15, bomb: best < 30 * 30 && p.bombs > 0 && p.hull < p.hullMax * 0.5, dash: best < 40 * 40 };
}
function run(opts, maxT, god) {
  const w = Sim.createWorld(opts);
  while (!w.over && w.t < maxT) {
    if (god) w.players.forEach((p) => { p.hull = p.hullMax; });
    Sim.step(w, w.players.map((_, i) => bot(w, i)));
  }
  return w;
}

test('aynı tohum aynı oyunu üretir', () => {
  const a = run({ mode: 'endless', seed: 42 }, 60, true);
  const b = run({ mode: 'endless', seed: 42 }, 60, true);
  const c = run({ mode: 'endless', seed: 43 }, 60, true);
  assert.equal(a.score, b.score);
  assert.equal(a.kills, b.kills);
  assert.equal(a.frame, b.frame);
  assert.notEqual(a.score + '/' + a.kills, c.score + '/' + c.kills);
});

test('25 kampanya seviyesinin hepsi bitirilebilir ve boss seviyeleri boss ile biter', () => {
  for (const l of D.LEVELS) {
    const w = run({ mode: 'campaign', levelId: l.id, players: [{ ship: 'serce' }] }, 600, true);
    assert.ok(w.over, l.id + ' bitmedi');
    assert.equal(w.result.win, true, l.id + ' kazanılamadı');
    assert.ok(w.result.stars >= 1 && w.result.stars <= 3);
    if (l.boss) assert.equal(w.bossKills, 1, l.id + ' boss yenilmedi');
    assert.ok(w.t < 420, l.id + ' çok uzun sürdü: ' + w.t.toFixed(0) + ' sn');
  }
});

test('boss koşusu beş boss ile biter; iki kişilik ortak oyunda da', () => {
  const w = run({ mode: 'bossrush', players: [{ ship: 'kartal', upgrades: { power: 3 } }, { ship: 'turna' }] }, 1200, true);
  assert.ok(w.over && w.result.win);
  assert.equal(w.bossKills, 5);
  assert.equal(w.result.rushDone, true);
});

test('sonsuz, günlük ve yarış kipleri hatasız ilerler', () => {
  const e = run({ mode: 'endless', seed: 's' }, 320, true);
  assert.ok(e.bossKills >= 1, 'sonsuz kipte boss gelmeli');
  const d = run({ mode: 'daily', seed: 7, mutators: D.MUTATORS.slice() }, 120, true);
  assert.ok(d.score > 0);
  const r = run({ mode: 'race', seed: 9, timeLimit: 20 }, 60, true);
  assert.ok(r.over && r.result.win && Math.abs(r.t - 20) < 0.05);
});

test('ölümsüz olmayan pilot sonunda düşer ve sonuç yazılır', () => {
  const w = Sim.createWorld({ mode: 'endless', seed: 1 });
  while (!w.over && w.t < 3000) Sim.step(w, [{}]); // hiçbir şey yapmayan pilot
  assert.ok(w.over);
  assert.equal(w.result.win, false);
  assert.ok(w.stats.waveTime > 0 || w.stats.hullDamage > 0);
});

test('bomba mermileri siler, sıyırma çarpanı büyütür, kalkan önce hasar alır', () => {
  const w = Sim.createWorld({ mode: 'endless', seed: 3 });
  const p = w.players[0];
  for (let i = 0; i < 30; i++) w.eb.push({ x: 100 + i * 10, y: 200, vx: 0, vy: 0, r: 6, kind: 'orb', grazed: false, dmg: 14, t: 0 });
  Sim.step(w, [{ bomb: true }]);
  assert.equal(w.eb.length, 0);
  assert.equal(p.bombs, 1);
  // sıyırma: oyuncunun yanından geçen mermiler
  p.inv = 0;
  for (let i = 0; i < 30; i++) w.eb.push({ x: p.x + 20, y: p.y, vx: 0, vy: 0, r: 6, kind: 'orb', grazed: false, dmg: 14, t: 0 });
  Sim.step(w, [{}]);
  assert.ok(w.stats.grazes >= 30);
  assert.ok(w.mult > 1);
  // kalkan
  const sh = p.shield, hull = p.hull; p.inv = 0;
  Sim._internal.damagePlayer(w, p, 10, 'test');
  assert.equal(p.hull, hull);
  assert.ok(p.shield < sh);
  assert.equal(w.mult, 1, 'hasar çarpanı sıfırlar');
});

test('takviye dalgayı geri iter, enerji harcar; dalgada kalan yanar', () => {
  const w = Sim.createWorld({ mode: 'endless', seed: 5 });
  w.wave = 0.3;
  const p = w.players[0];
  const e0 = p.energy;
  for (let i = 0; i < 60; i++) Sim.step(w, [{ boost: true }]);
  assert.ok(w.wave < 0.3);
  assert.ok(p.energy < e0);
  assert.ok(w.speed > Sim.BASE_SPEED);
  w.wave = 0.5; p.y = w.H - 30; p.shield = 0; p.inv = 0;
  const h0 = p.hull;
  for (let i = 0; i < 30; i++) { p.y = w.H - 30; Sim.step(w, [{}]); }
  assert.ok(p.hull < h0);
});

test('ortak oyunda düşen pilot 8 saniye sonra geri gelir', () => {
  const w = Sim.createWorld({ mode: 'endless', seed: 2, players: [{ ship: 'serce' }, { ship: 'kartal' }] });
  const p2 = w.players[1];
  p2.inv = 0; p2.shield = 0;
  Sim._internal.damagePlayer(w, p2, 9999, 'test');
  assert.equal(p2.alive, false);
  for (let i = 0; i < 60 * 8.2; i++) { w.players[0].hull = w.players[0].hullMax; Sim.step(w, [{}, {}]); }
  assert.equal(p2.alive, true);
  assert.ok(!w.over);
});

test('her gemi ve silah düzeyi mermi üretir; kalkanlı düşman alttan gelen mermiyi tutar, mızrak deler', () => {
  for (const ship of D.SHIP_ORDER) {
    for (let lv = 1; lv <= 5; lv++) {
      const w = Sim.createWorld({ mode: 'endless', seed: 1, players: [{ ship }] });
      w.players[0].weaponLv = lv;
      for (let i = 0; i < 40; i++) Sim.step(w, [{}]);
      assert.ok(w.pb.length > 0, ship + ' ' + lv);
    }
  }
  const make = (ship) => {
    const w = Sim.createWorld({ mode: 'endless', seed: 1, players: [{ ship }] });
    w.director.timer = 1e9;
    const e = Sim._internal.spawn(w, 'shielded', w.players[0].x, 300, { stopY: 300, state: 2, stateT: -100 });
    for (let i = 0; i < 40; i++) { e.state = 2; e.stateT = 0; e.y = 300; Sim.step(w, [{}]); }
    return e.hp / e.hpMax;
  };
  assert.equal(make('serce'), 1, 'kapalı kalkan alttan atışı tutmalı');
  assert.ok(make('kartal') < 1, 'mızrak kalkanı delmeli');
});

test('veri tutarlı: seviye kimlikleri benzersiz, havuzlardaki dizilimler tanımlı', () => {
  const ids = new Set(D.LEVELS.map((l) => l.id));
  assert.equal(ids.size, 25);
  for (const s of D.SECTORS) for (const p of s.pool) assert.ok(Sim._internal.FORMATION_COST[p[0]], p[0]);
  for (const b of D.BOSS_ORDER) assert.ok(D.BOSSES[b]);
  for (const u of D.UPGRADES) { assert.ok(D.upgradeCost(u.id, 0) > 0); assert.equal(D.upgradeCost(u.id, 5), null); }
});
