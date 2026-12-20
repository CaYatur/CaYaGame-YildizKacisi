'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const D = require('../js/core/data.js');

const ROOT = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'cayagame.json'), 'utf8'));

// game.cayadev.com'un kendi denetleyicisi: GameCaYaDev-System deposu yanındaysa ya da GAMECAYADEV_SYSTEM ile verildiyse.
const SYSTEM = [process.env.GAMECAYADEV_SYSTEM, path.join(ROOT, '..', 'gamecayadev-system'), path.join(ROOT, '..', 'GameCaYaDev-System')]
  .filter(Boolean).find((p) => fs.existsSync(path.join(p, 'src', 'games', 'manifest.js')));

test('cayagame.json game.cayadev.com denetleyicisinden hatasız ve uyarısız geçer', { skip: SYSTEM ? false : 'GameCaYaDev-System bulunamadı' }, () => {
  const { validate } = require(path.join(SYSTEM, 'src', 'games', 'manifest.js'));
  const ctx = { hasFile: (p) => fs.existsSync(path.join(ROOT, p)), readText: (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return null; } } };
  const r = validate(manifest, ctx);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.manifest.id, 'yildiz-kacisi');
});

test('tanım dosyası oyunun verisiyle uyumlu', () => {
  assert.equal(manifest.id, 'yildiz-kacisi');
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(manifest.achievements.map((a) => a.id), D.ACHIEVEMENTS);
  for (const a of manifest.achievements) assert.equal(!!a.hidden, D.HIDDEN_ACHIEVEMENTS.includes(a.id), a.id);
  assert.deepEqual(manifest.leaderboards.map((b) => b.id), D.BOARDS.map((b) => b.id));
  for (const b of manifest.leaderboards) { const d = D.BOARDS.find((x) => x.id === b.id); assert.equal(b.order, d.order); assert.equal(b.format, d.format); }
  assert.ok(manifest.multiplayer.maxPlayers >= 2 && manifest.multiplayer.maxPlayers <= 4);
  for (const f of [manifest.entry, manifest.media.icon, manifest.media.cover, manifest.descriptionFiles.tr, manifest.descriptionFiles.en, 'locales/tr.json', 'locales/en.json', 'LICENSE'])
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  assert.equal(manifest.license, 'MIT');
  assert.match(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'), /Copyright \(c\) 2026 Çağan Turgut \(CaYaDev\)/);
});

test('oyun dosyaları yalnız kendi dosyalarını ve SDK\'yı yükler (dış adres yok)', () => {
  const files = ['index.html', 'js/boot.js', 'css/style.css'];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const urls = (src.match(/(?:src|href|url)\s*[=(]\s*["']?https?:\/\/[^"')\s]+/g) || []);
    assert.deepEqual(urls, [], f);
  }
  assert.ok(!manifest.network, 'dış ağ izni gerekmez');
});

test('README dosyaları iki dilde var ve kimseyi katkıcı olarak anmıyor', () => {
  for (const f of ['README.md', 'README.tr.md', 'README.en.md']) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(s.length > 200, f);
    assert.doesNotMatch(s, /claude|anthropic|co-authored/i, f);
  }
});
