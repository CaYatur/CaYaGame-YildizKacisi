'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/core/progress.js');
const D = require('../js/core/data.js');

test('yeni kayıt: yalnız Serçe ve ilk seviye açık', () => {
  const s = P.fresh();
  assert.deepEqual(s.ships, ['serce']);
  assert.equal(P.isUnlocked(s, '1-1'), true);
  assert.equal(P.isUnlocked(s, '1-2'), false);
  assert.equal(P.totalStars(s), 0);
});

test('yükseltme alımı toz harcar ve en üst düzeyde durur', () => {
  const s = P.fresh(); s.dust = 1e6;
  for (let i = 0; i < 5; i++) assert.equal(P.buyUpgrade(s, 'power').ok, true);
  assert.equal(P.buyUpgrade(s, 'power').reason, 'max');
  assert.equal(s.upgrades.power, 5);
  const poor = P.fresh();
  assert.equal(P.buyUpgrade(poor, 'hull').reason, 'dust');
  assert.equal(P.buyUpgrade(poor, 'nope').ok, false);
  assert.ok(P.checkStanding(s).includes('maxed'));
});

test('gemiler sektöre ulaşınca ve toz yetince alınır', () => {
  const s = P.fresh(); s.dust = 10000;
  assert.equal(P.canBuyShip(s, 'kartal').reason, 'locked');
  for (const l of D.LEVELS.slice(0, 5)) s.levels[l.id] = { stars: 1, best: 1 };
  assert.equal(P.sectorReached(s), 1);
  assert.equal(P.buyShip(s, 'kartal').ok, true);
  assert.equal(s.ship, 'kartal');
  assert.equal(s.dust, 10000 - D.SHIPS.kartal.cost);
  assert.equal(P.canBuyShip(s, 'kartal').reason, 'owned');
});

test('sonuç işleme: yıldız, rekor, toz ve başarımlar', () => {
  const s = P.fresh();
  const r = { mode: 'campaign', level: '1-1', win: true, score: 99999, stars: 3, dust: 120, kills: 40, bossKills: 0, maxMult: 8, stats: { hullDamage: 0, grazes: 250 }, coop: true };
  const n = P.applyResult(s, r);
  assert.equal(s.levels['1-1'].stars, 3);
  assert.equal(s.dust, 120);
  assert.equal(n.newStars, 3);
  for (const a of ['first-flight', 'flawless', 'grazer', 'chain-8', 'crew']) assert.ok(n.achievements.includes(a), a);
  assert.equal(P.isUnlocked(s, '1-2'), true);
  // daha kötü oyun yıldızı düşürmez
  P.applyResult(s, Object.assign({}, r, { stars: 1, score: 10 }));
  assert.equal(s.levels['1-1'].stars, 3);
  assert.equal(s.levels['1-1'].best, 99999);
  // günlük rekor güne bağlı
  P.applyResult(s, { mode: 'daily', score: 500, dust: 0, stats: {} }, { dailyKey: '2026-12-20' });
  P.applyResult(s, { mode: 'daily', score: 300, dust: 0, stats: {} }, { dailyKey: '2026-12-21' });
  assert.deepEqual(s.best.daily, { key: '2026-12-21', score: 300 });
  // boss koşusu süresi: küçük olan iyi
  P.applyResult(s, { mode: 'bossrush', win: true, time: 300, score: 1, dust: 0, stats: {} });
  P.applyResult(s, { mode: 'bossrush', win: true, time: 400, score: 1, dust: 0, stats: {} });
  assert.equal(s.best.bossrush, 300000);
  // beş boss
  const b = P.applyResult(s, { mode: 'endless', score: 1, dust: 0, bossKills: 5, stats: {} }, { bossTypes: D.BOSS_ORDER.slice() });
  assert.ok(b.achievements.includes('all-bosses'));
});

test('bozuk kayıt onarılır, iki kayıt birleşince ilerleme kaybolmaz', () => {
  const junk = P.normalize({ dust: -5, ships: ['uzayli'], ship: 'uzayli', upgrades: { hull: 99, power: 'x' }, levels: { '1-1': { stars: 9 }, 'zz': {} }, ach: ['yok', 'daily'] });
  assert.equal(junk.dust, 0);
  assert.deepEqual(junk.ships, ['serce']);
  assert.equal(junk.upgrades.hull, 5);
  assert.equal(junk.upgrades.power, 0);
  assert.equal(junk.levels['1-1'].stars, 3);
  assert.equal(junk.levels.zz, undefined);
  assert.deepEqual(junk.ach, ['daily']);
  assert.deepEqual(P.normalize(null), P.fresh());

  const a = P.fresh(); a.updatedAt = 1; a.levels['1-1'] = { stars: 3, best: 500 }; a.upgrades.hull = 2; a.ach = ['first-flight'];
  const b = P.fresh(); b.updatedAt = 2; b.levels['1-1'] = { stars: 1, best: 900 }; b.levels['1-2'] = { stars: 2, best: 1 }; b.ships = ['serce', 'kartal']; b.dust = 77; b.best.bossrush = 0;
  const m = P.merge(a, b);
  assert.deepEqual(m.levels['1-1'], { stars: 3, best: 900 });
  assert.equal(m.levels['1-2'].stars, 2);
  assert.equal(m.upgrades.hull, 2);
  assert.ok(m.ships.includes('kartal'));
  assert.ok(m.ach.includes('first-flight'));
  assert.equal(m.dust, 77, 'toz yeni olan kayıttan gelir');
});
