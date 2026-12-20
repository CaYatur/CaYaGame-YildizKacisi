/* Yıldız Kaçışı: tohumlu rastgele sayı üreteci (aynı tohum = aynı oyun). */
(function (root, factory) {
  var m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m;
  else { root.YK = root.YK || {}; root.YK.Rng = m; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function hash(str) {
    var h = 2166136261 >>> 0;
    str = String(str);
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function Rng(seed) { this.s = (typeof seed === 'number' ? seed : hash(seed)) >>> 0 || 1; }
  Rng.prototype.next = function () {
    var t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Rng.prototype.range = function (a, b) { return a + (b - a) * this.next(); };
  Rng.prototype.int = function (a, b) { return a + Math.floor(this.next() * (b - a + 1)); };
  Rng.prototype.pick = function (arr) { return arr[Math.floor(this.next() * arr.length)]; };
  Rng.prototype.chance = function (p) { return this.next() < p; };
  Rng.prototype.weighted = function (items) {
    var total = 0, i;
    for (i = 0; i < items.length; i++) total += items[i].w;
    var r = this.next() * total;
    for (i = 0; i < items.length; i++) { r -= items[i].w; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  };
  function dailySeed(date) {
    var d = date || new Date();
    var key = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    return { key: key, seed: hash('yk-daily:' + key) };
  }
  return { Rng: Rng, hash: hash, dailySeed: dailySeed };
});
