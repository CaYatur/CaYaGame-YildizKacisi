/* Yıldız Kaçışı: oyun verisi (gemiler, yükseltmeler, düşmanlar, sektörler, seviyeler, başarımlar).
   Metinler burada değil, locales/*.json içinde; burada yalnız kimlikler ve sayılar var. */
(function (root, factory) {
  var m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m;
  else { root.YK = root.YK || {}; root.YK.Data = m; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var W = 600, H = 900;

  var SHIPS = {
    serce:  { id: 'serce',  cost: 0,    unlockSector: 0, hull: 100, shield: 60, energy: 100, speed: 380, weapon: 'spread', color: '#ec4899', trim: '#fbcfe8' },
    kartal: { id: 'kartal', cost: 2500, unlockSector: 1, hull: 150, shield: 70, energy: 90,  speed: 320, weapon: 'lance',  color: '#f59e0b', trim: '#fde68a' },
    turna:  { id: 'turna',  cost: 4000, unlockSector: 2, hull: 85,  shield: 85, energy: 120, speed: 430, weapon: 'homing', color: '#22d3ee', trim: '#cffafe' },
  };
  var SHIP_ORDER = ['serce', 'kartal', 'turna'];

  // Yükseltmeler: her biri 0-5 düzey. Fiyat = base * 1.7^düzey (yuvarlanır).
  var UPGRADES = [
    { id: 'hull',   base: 300 },
    { id: 'shield', base: 300 },
    { id: 'engine', base: 260 },
    { id: 'power',  base: 420 },
    { id: 'rate',   base: 400 },
    { id: 'magnet', base: 200 },
    { id: 'bomb',   base: 520 },
    { id: 'energy', base: 320 },
  ];
  var UPGRADE_MAX = 5;
  function upgradeCost(id, level) {
    var u = UPGRADES.filter(function (x) { return x.id === id; })[0];
    if (!u || level >= UPGRADE_MAX) return null;
    return Math.round(u.base * Math.pow(1.7, level) / 10) * 10;
  }

  // Düşmanlar. hp taban değeri, zorlukla büyür. r çarpışma yarıçapı.
  var ENEMIES = {
    drone:    { hp: 3,  r: 14, score: 100, dust: 2, color: '#f472b6' },
    hunter:   { hp: 6,  r: 15, score: 180, dust: 3, color: '#fb7185' },
    shard:    { hp: 3,  r: 10, score: 60,  dust: 1, color: '#fda4af' },
    turret:   { hp: 16, r: 21, score: 320, dust: 6, color: '#c084fc' },
    miner:    { hp: 11, r: 18, score: 260, dust: 4, color: '#facc15' },
    mine:     { hp: 2,  r: 10, score: 40,  dust: 0, color: '#fde047' },
    shielded: { hp: 15, r: 20, score: 360, dust: 5, color: '#38bdf8' },
    splitter: { hp: 11, r: 22, score: 240, dust: 4, color: '#a3e635' },
    lancer:   { hp: 7,  r: 15, score: 220, dust: 3, color: '#f97316' },
    sniper:   { hp: 9,  r: 15, score: 280, dust: 4, color: '#e879f9' },
    rock:     { hp: 9,  r: 30, score: 90,  dust: 2, color: '#94a3b8' },
    pebble:   { hp: 3,  r: 15, score: 30,  dust: 1, color: '#94a3b8' },
    carrier:  { hp: 8,  r: 20, score: 150, dust: 6, color: '#34d399' },
  };

  var BOSSES = {
    gozcu: { hp: 300, r: 58, score: 8000, dust: 120, color: '#ec4899' },
    kovan: { hp: 420, r: 60, score: 11000, dust: 160, color: '#22d3ee' },
    kurt:  { hp: 400, r: 30, score: 14000, dust: 200, color: '#a855f7' },
    ay:    { hp: 330, r: 42, score: 9000, dust: 120, color: '#f59e0b' }, // ikiz: iki tane
    bekci: { hp: 1000, r: 70, score: 26000, dust: 360, color: '#f8fafc' },
  };
  var BOSS_ORDER = ['gozcu', 'kovan', 'kurt', 'ay', 'bekci'];

  var POWERUPS = ['weapon', 'shield', 'bomb', 'magnet', 'overdrive', 'slow', 'drone', 'energy'];
  var POWER_COLORS = { weapon: '#f472b6', shield: '#38bdf8', bomb: '#f97316', magnet: '#a3e635', overdrive: '#facc15', slow: '#c084fc', drone: '#2dd4bf', energy: '#60a5fa' };

  // Sektörler: görünüm paleti ve düşman havuzu (ağırlık, açıldığı seviye).
  var SECTORS = [
    { id: 's1', bg: ['#140914', '#0a0d14'], nebula: ['#ec4899', '#7c3aed', '#be123c'], star: '#ffe4f1', accent: '#ec4899',
      pool: [['droneLine', 5, 0], ['droneV', 4, 0], ['rocks', 3, 0], ['carrier', 1.2, 0], ['hunters', 2.5, 1], ['turrets', 1.6, 2], ['droneColumn', 2.5, 1]] },
    { id: 's2', bg: ['#06121a', '#0a0d14'], nebula: ['#22d3ee', '#0ea5e9', '#6366f1'], star: '#e0f7ff', accent: '#22d3ee',
      pool: [['droneV', 3, 0], ['droneColumn', 3, 0], ['rocks', 4, 0], ['carrier', 1.2, 0], ['hunters', 3, 0], ['miner', 2.2, 0], ['mines', 2, 1], ['splitter', 2.2, 1], ['turrets', 2, 1], ['flare', 1, 3]] },
    { id: 's3', bg: ['#0f0718', '#0a0d14'], nebula: ['#a855f7', '#ec4899', '#4338ca'], star: '#f3e8ff', accent: '#a855f7',
      pool: [['droneLine', 2.5, 0], ['hunters', 3, 0], ['splitter', 2, 0], ['carrier', 1.2, 0], ['lancers', 2.8, 0], ['shielded', 2.2, 1], ['gravity', 1.2, 1], ['turrets', 2, 0], ['mines', 1.6, 2], ['flare', 1.3, 2]] },
    { id: 's4', bg: ['#160f05', '#0a0d14'], nebula: ['#f59e0b', '#ef4444', '#a16207'], star: '#fff7e0', accent: '#f59e0b',
      pool: [['droneV', 2, 0], ['hunters', 2.6, 0], ['snipers', 2.6, 0], ['lancers', 2.4, 0], ['shielded', 2.4, 0], ['carrier', 1.2, 0], ['miner', 2, 0], ['rocks', 2.4, 0], ['gravity', 1.4, 0], ['flare', 1.6, 1], ['turrets', 2.4, 1]] },
    { id: 's5', bg: ['#05090f', '#0a0d14'], nebula: ['#f8fafc', '#60a5fa', '#f97316'], star: '#ffffff', accent: '#f8fafc',
      pool: [['droneLine', 1.6, 0], ['droneV', 1.6, 0], ['hunters', 2.6, 0], ['snipers', 2.4, 0], ['lancers', 2.4, 0], ['shielded', 2.2, 0], ['splitter', 2, 0], ['turrets', 2.4, 0], ['carrier', 1.1, 0], ['mines', 1.8, 0], ['gravity', 1.4, 0], ['flare', 2, 0], ['miner', 1.6, 0], ['rocks', 1.6, 0]] },
  ];

  var LEVELS = [];
  (function () {
    for (var s = 0; s < 5; s++) {
      for (var l = 0; l < 5; l++) {
        var boss = l === 4 ? BOSS_ORDER[s] : null;
        var dist = boss ? 2400 + s * 200 : 8000 + s * 900 + l * 600;
        LEVELS.push({
          id: (s + 1) + '-' + (l + 1), sector: s, index: l, boss: boss,
          distance: dist,
          difficulty: s * 1.0 + l * 0.22,
          waveRate: 0.008 + s * 0.0025 + l * 0.0006,
          // ★★ eşiği: bu seviyede iyi bir oyunla ulaşılabilecek skor
          target: Math.round((dist * 1.8 + (boss ? BOSSES[boss].score * 1.3 : 0)) / 500) * 500,
          seed: 'yk-level-' + s + '-' + l,
        });
      }
    }
  })();

  var MUTATORS = ['glass', 'swarm', 'rich', 'fast', 'heavy', 'nopower', 'bullethell', 'tide'];

  var ACHIEVEMENTS = [
    'first-flight', 'first-boss', 'all-bosses', 'campaign', 'all-stars', 'flawless', 'grazer', 'duster',
    'maxed', 'fleet', 'endless-5', 'endless-100k', 'daily', 'race-win', 'crew', 'no-bomb-boss', 'chain-8', 'bossrush',
  ];
  var HIDDEN_ACHIEVEMENTS = ['all-stars', 'no-bomb-boss'];

  var BOARDS = [
    { id: 'endless', order: 'desc', format: 'integer' },
    { id: 'daily', order: 'desc', format: 'integer' },
    { id: 'bossrush', order: 'asc', format: 'time' },
    { id: 'stars', order: 'desc', format: 'integer' },
    { id: 'race-wins', order: 'desc', format: 'integer' },
  ];

  return {
    W: W, H: H, SHIPS: SHIPS, SHIP_ORDER: SHIP_ORDER, UPGRADES: UPGRADES, UPGRADE_MAX: UPGRADE_MAX, upgradeCost: upgradeCost,
    ENEMIES: ENEMIES, BOSSES: BOSSES, BOSS_ORDER: BOSS_ORDER, POWERUPS: POWERUPS, POWER_COLORS: POWER_COLORS,
    SECTORS: SECTORS, LEVELS: LEVELS, MUTATORS: MUTATORS, ACHIEVEMENTS: ACHIEVEMENTS, HIDDEN_ACHIEVEMENTS: HIDDEN_ACHIEVEMENTS, BOARDS: BOARDS,
    RACE_SECONDS: 180, ENDLESS_BOSS_EVERY: 150,
  };
});
