'use strict';
// Tarayıcı deposu kapalı bir çerçevede (ör. kısıtlı önizleme) SDK'nın tek başına kipi bellekte çalışmalı.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setupBrowser, loadSdkInstance } = require('./helpers/env.js');

setupBrowser({ search: '?lang=en' });
for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { configurable: true, get() { throw new Error('SecurityError'); } });

test('depo kapalıyken SDK takılmadan çalışır: dil, metin, kayıt, skor, başarım', async () => {
  const S = loadSdkInstance('vendor/cayagame.js');
  await S.init();
  assert.equal(S.env, 'standalone');
  assert.equal(S.game.slug, 'yildiz-kacisi');
  assert.equal(S.t('game.title'), 'Star Escape');
  await S.storage.set('progress', { dust: 5 });
  assert.deepEqual(S.storage.get('progress'), { dust: 5 });
  await S.save.store('default', { x: 1 });
  assert.deepEqual((await S.save.load('default')).data, { x: 1 });
  assert.equal((await S.scores.submit('endless', 10)).improved, true);
  assert.equal((await S.achievements.unlock('daily')).new, true);
  await S.i18n.set('tr');
  assert.equal(S.t('game.title'), 'Yıldız Kaçışı');
});
