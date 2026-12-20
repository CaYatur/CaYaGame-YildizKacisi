/* Yıldız Kaçışı: ilerleme kaydı (yıldız tozu, gemiler, yükseltmeler, seviye yıldızları, başarımlar).
   Saf mantık: kaydetme ve yükleme işini oyunun arayüzü SDK ile yapar. */
(function (root, factory) {
  var req = typeof require === 'function' && typeof module === 'object';
  var m = factory(req ? require('./data.js') : root.YK.Data);
  if (typeof module === 'object' && module.exports) module.exports = m;
  else { root.YK = root.YK || {}; root.YK.Progress = m; }
})(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  var VERSION = 1;

  function fresh() {
    var up = {}; D.UPGRADES.forEach(function (u) { up[u.id] = 0; });
    return {
      v: VERSION, dust: 0, ships: ['serce'], ship: 'serce', upgrades: up, levels: {},
      best: { endless: 0, daily: { key: null, score: 0 }, bossrush: 0, endlessTime: 0 },
      stats: { runs: 0, kills: 0, bosses: [], dustTotal: 0, raceWins: 0, dailyRuns: 0, coopClears: 0 },
      ach: [], updatedAt: 0,
    };
  }

  /** Bozuk ya da eski kaydı güvenle onarır. */
  function normalize(s) {
    var f = fresh();
    if (!s || typeof s !== 'object') return f;
    var out = f;
    out.dust = Math.max(0, Math.floor(+s.dust || 0));
    if (Array.isArray(s.ships)) out.ships = s.ships.filter(function (x) { return D.SHIPS[x]; });
    if (out.ships.indexOf('serce') < 0) out.ships.unshift('serce');
    out.ship = out.ships.indexOf(s.ship) >= 0 ? s.ship : 'serce';
    if (s.upgrades) D.UPGRADES.forEach(function (u) { out.upgrades[u.id] = Math.max(0, Math.min(D.UPGRADE_MAX, Math.floor(+s.upgrades[u.id] || 0))); });
    if (s.levels && typeof s.levels === 'object') {
      D.LEVELS.forEach(function (l) {
        var x = s.levels[l.id];
        if (x && typeof x === 'object') out.levels[l.id] = { stars: Math.max(0, Math.min(3, x.stars | 0)), best: Math.max(0, x.best | 0) };
      });
    }
    if (s.best) {
      out.best.endless = Math.max(0, s.best.endless | 0);
      out.best.bossrush = Math.max(0, +s.best.bossrush || 0);
      out.best.endlessTime = Math.max(0, +s.best.endlessTime || 0);
      if (s.best.daily && typeof s.best.daily === 'object') out.best.daily = { key: s.best.daily.key || null, score: Math.max(0, s.best.daily.score | 0) };
    }
    if (s.stats) {
      ['runs', 'kills', 'dustTotal', 'raceWins', 'dailyRuns', 'coopClears'].forEach(function (k) { out.stats[k] = Math.max(0, Math.floor(+s.stats[k] || 0)); });
      if (Array.isArray(s.stats.bosses)) out.stats.bosses = s.stats.bosses.filter(function (b) { return D.BOSSES[b]; });
    }
    if (Array.isArray(s.ach)) out.ach = s.ach.filter(function (a) { return D.ACHIEVEMENTS.indexOf(a) >= 0; });
    out.updatedAt = +s.updatedAt || 0;
    return out;
  }

  /** İki kaydı birleştirir (yerel + bulut): her alanda ilerlemenin büyüğü kalır. */
  function merge(a, b) {
    a = normalize(a); b = normalize(b);
    var o = normalize(a.updatedAt >= b.updatedAt ? a : b);
    var other = o === a ? b : a;
    other.ships.forEach(function (s) { if (o.ships.indexOf(s) < 0) o.ships.push(s); });
    D.UPGRADES.forEach(function (u) { o.upgrades[u.id] = Math.max(o.upgrades[u.id], other.upgrades[u.id]); });
    Object.keys(other.levels).forEach(function (k) {
      var x = o.levels[k] || { stars: 0, best: 0 }, y = other.levels[k];
      o.levels[k] = { stars: Math.max(x.stars, y.stars), best: Math.max(x.best, y.best) };
    });
    o.best.endless = Math.max(o.best.endless, other.best.endless);
    o.best.endlessTime = Math.max(o.best.endlessTime, other.best.endlessTime);
    if (other.best.bossrush && (!o.best.bossrush || other.best.bossrush < o.best.bossrush)) o.best.bossrush = other.best.bossrush;
    other.ach.forEach(function (x) { if (o.ach.indexOf(x) < 0) o.ach.push(x); });
    other.stats.bosses.forEach(function (x) { if (o.stats.bosses.indexOf(x) < 0) o.stats.bosses.push(x); });
    return o;
  }

  function totalStars(s) { return Object.keys(s.levels).reduce(function (n, k) { return n + (s.levels[k].stars || 0); }, 0); }
  function levelIndex(id) { for (var i = 0; i < D.LEVELS.length; i++) if (D.LEVELS[i].id === id) return i; return -1; }
  function isUnlocked(s, id) {
    var i = levelIndex(id);
    if (i <= 0) return i === 0;
    var prev = s.levels[D.LEVELS[i - 1].id];
    return !!(prev && prev.stars > 0);
  }
  /** En ileri açılmış sektör (0-4). */
  function sectorReached(s) {
    var best = 0;
    D.LEVELS.forEach(function (l) { if (isUnlocked(s, l.id)) best = Math.max(best, l.sector); });
    return best;
  }
  function campaignDone(s) { var last = s.levels[D.LEVELS[D.LEVELS.length - 1].id]; return !!(last && last.stars > 0); }

  function canBuyShip(s, id) {
    var sh = D.SHIPS[id];
    if (!sh || s.ships.indexOf(id) >= 0) return { ok: false, reason: 'owned' };
    if (sectorReached(s) < sh.unlockSector) return { ok: false, reason: 'locked' };
    if (s.dust < sh.cost) return { ok: false, reason: 'dust' };
    return { ok: true };
  }
  function buyShip(s, id) {
    var c = canBuyShip(s, id); if (!c.ok) return c;
    s.dust -= D.SHIPS[id].cost; s.ships.push(id); s.ship = id; s.updatedAt = Date.now();
    return { ok: true };
  }
  function buyUpgrade(s, id) {
    var lv = s.upgrades[id];
    if (lv === undefined) return { ok: false, reason: 'unknown' };
    var cost = D.upgradeCost(id, lv);
    if (cost === null) return { ok: false, reason: 'max' };
    if (s.dust < cost) return { ok: false, reason: 'dust' };
    s.dust -= cost; s.upgrades[id] = lv + 1; s.updatedAt = Date.now();
    return { ok: true, cost: cost };
  }

  /** Bir oyunun sonucunu kayda işler. Yeni açılan başarımları ve rekorları döndürür. */
  function applyResult(s, r, extra) {
    extra = extra || {};
    var news = { achievements: [], records: [], stars: 0, newStars: 0, dust: r.dust };
    s.stats.runs++;
    s.stats.kills += r.kills || 0;
    s.dust += r.dust || 0;
    s.stats.dustTotal += r.dust || 0;
    if (r.mode === 'campaign' && r.level) {
      var prev = s.levels[r.level] || { stars: 0, best: 0 };
      if (r.win) {
        news.stars = r.stars;
        news.newStars = Math.max(0, r.stars - prev.stars);
        if (r.score > prev.best) news.records.push('level');
        s.levels[r.level] = { stars: Math.max(prev.stars, r.stars), best: Math.max(prev.best, r.score) };
        if (r.coop) s.stats.coopClears++;
      }
    }
    if (r.mode === 'endless') {
      if (r.score > s.best.endless) { s.best.endless = r.score; news.records.push('endless'); }
      s.best.endlessTime = Math.max(s.best.endlessTime, r.time || 0);
    }
    if (r.mode === 'daily') {
      s.stats.dailyRuns++;
      if (s.best.daily.key !== extra.dailyKey) s.best.daily = { key: extra.dailyKey || null, score: 0 };
      if (r.score > s.best.daily.score) { s.best.daily.score = r.score; news.records.push('daily'); }
    }
    if (r.mode === 'bossrush' && r.win) {
      var ms = Math.round(r.time * 1000);
      if (!s.best.bossrush || ms < s.best.bossrush) { s.best.bossrush = ms; news.records.push('bossrush'); }
    }
    if (r.mode === 'race' && extra.raceWin) s.stats.raceWins++;
    (extra.bossTypes || []).forEach(function (b) { if (s.stats.bosses.indexOf(b) < 0) s.stats.bosses.push(b); });
    s.updatedAt = Date.now();

    var unlock = function (id) { if (s.ach.indexOf(id) < 0) { s.ach.push(id); news.achievements.push(id); } };
    if (r.mode === 'campaign' && r.win) unlock('first-flight');
    if (r.bossKills > 0) unlock('first-boss');
    if (D.BOSS_ORDER.every(function (b) { return s.stats.bosses.indexOf(b) >= 0; })) unlock('all-bosses');
    if (campaignDone(s)) unlock('campaign');
    if (totalStars(s) >= D.LEVELS.length * 3) unlock('all-stars');
    if (r.mode === 'campaign' && r.win && r.stats && r.stats.hullDamage <= 0) unlock('flawless');
    if (r.stats && r.stats.grazes >= 200) unlock('grazer');
    if (s.stats.dustTotal >= 10000) unlock('duster');
    if (D.UPGRADES.some(function (u) { return s.upgrades[u.id] >= D.UPGRADE_MAX; })) unlock('maxed');
    if (D.SHIP_ORDER.every(function (x) { return s.ships.indexOf(x) >= 0; })) unlock('fleet');
    if (r.mode === 'endless' && r.time >= 300) unlock('endless-5');
    if (r.mode === 'endless' && r.score >= 100000) unlock('endless-100k');
    if (r.mode === 'daily') unlock('daily');
    if (r.mode === 'race' && extra.raceWin) unlock('race-win');
    if (r.mode === 'campaign' && r.win && r.coop) unlock('crew');
    if (r.noBombBoss) unlock('no-bomb-boss');
    if (r.maxMult >= 8) unlock('chain-8');
    if (r.mode === 'bossrush' && r.win) unlock('bossrush');
    return news;
  }

  function checkStanding(s) {
    // Satın almadan sonra açılabilecek başarımlar
    var news = [];
    var unlock = function (id) { if (s.ach.indexOf(id) < 0) { s.ach.push(id); news.push(id); } };
    if (D.UPGRADES.some(function (u) { return s.upgrades[u.id] >= D.UPGRADE_MAX; })) unlock('maxed');
    if (D.SHIP_ORDER.every(function (x) { return s.ships.indexOf(x) >= 0; })) unlock('fleet');
    return news;
  }

  return {
    VERSION: VERSION, fresh: fresh, normalize: normalize, merge: merge, totalStars: totalStars, isUnlocked: isUnlocked,
    sectorReached: sectorReached, campaignDone: campaignDone, canBuyShip: canBuyShip, buyShip: buyShip, buyUpgrade: buyUpgrade,
    applyResult: applyResult, checkStanding: checkStanding, levelIndex: levelIndex,
  };
});
