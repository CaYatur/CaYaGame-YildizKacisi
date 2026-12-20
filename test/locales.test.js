'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../js/core/data.js');

const ROOT = path.join(__dirname, '..');
function flat(o, p, out = {}) { for (const [k, v] of Object.entries(o)) { const key = p ? p + '.' + k : k; if (typeof v === 'string') out[key] = v; else flat(v, key, out); } return out; }
const tr = flat(JSON.parse(fs.readFileSync(path.join(ROOT, 'locales/tr.json'), 'utf8')));
const en = flat(JSON.parse(fs.readFileSync(path.join(ROOT, 'locales/en.json'), 'utf8')));

test('Türkçe ve İngilizce aynı anahtarlara ve aynı değişkenlere sahip', () => {
  assert.deepEqual(Object.keys(tr).sort(), Object.keys(en).sort());
  const vars = (s) => (s.match(/\{(\w+)/g) || []).sort().join(',');
  for (const k of Object.keys(tr)) assert.equal(vars(tr[k]), vars(en[k]), k);
  for (const k of Object.keys(tr)) { assert.ok(tr[k].trim(), 'boş tr: ' + k); assert.ok(en[k].trim(), 'boş en: ' + k); }
});

test('koddaki bütün sabit anahtarlar çeviride var', () => {
  const files = ['js/app.js', 'js/render.js'];
  const missing = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/\bt\('([a-zA-Z0-9.\-]+)'\s*[,)]/g)) if (!(m[1] in tr)) missing.push(f + ': ' + m[1]);
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) if (!(m[1] in tr)) missing.push('index.html: ' + m[1]);
  assert.deepEqual(missing, []);
});

test('veriden üretilen anahtarların hepsi var', () => {
  const need = [];
  D.SECTORS.forEach((_, i) => need.push('sector.' + i + '.name', 'sector.' + i + '.desc'));
  D.BOSS_ORDER.forEach((b) => need.push('boss.' + b + '.name', 'boss.' + b + '.desc'));
  D.SHIP_ORDER.forEach((s) => need.push('ship.' + s + '.name', 'ship.' + s + '.desc'));
  D.UPGRADES.forEach((u) => need.push('upgrade.' + u.id + '.name', 'upgrade.' + u.id + '.desc'));
  D.MUTATORS.forEach((m) => need.push('mutator.' + m + '.name', 'mutator.' + m + '.desc'));
  D.ACHIEVEMENTS.forEach((a) => need.push('ach.' + a + '.name', 'ach.' + a + '.desc'));
  D.POWERUPS.forEach((p) => need.push('power.' + p, 'powerDesc.' + p));
  D.BOARDS.forEach((b) => need.push('board.' + b.id));
  ['level', 'endless', 'daily', 'bossrush'].forEach((r) => need.push('results.record.' + r));
  ['auto', 'on', 'off', 'true', 'false'].forEach((o) => need.push('settings.opt.' + o));
  ['move', 'boost', 'dash', 'bomb', 'pause'].forEach((k) => need.push('howto.' + k, 'howto.key.' + k, 'howto.pad.' + k, 'howto.touch.' + k));
  ['wave', 'graze', 'mult', 'dust', 'stars'].forEach((k) => need.push('howto.' + k + '.t', 'howto.' + k + '.d'));
  ['campaign', 'endless', 'daily', 'bossrush', 'race'].forEach((m) => need.push('menu.' + m));
  assert.deepEqual(need.filter((k) => !(k in tr)), []);
});
