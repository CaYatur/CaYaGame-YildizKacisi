'use strict';
// Tarayıcı deposu kapalı bir çerçevede (ör. kısıtlı önizleme) kullanılan küçük SDK yedeği.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setupBrowser, loadSdkInstance, memStorage } = require('./helpers/env.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

setupBrowser({ search: '?lang=en' });
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError'); } });

test('depo kapalıyken bellekte çalışır: dil, metin, kayıt, skor, başarım', async () => {
  const S = loadSdkInstance('js/sdk-lite.js');
  await S.init();
  assert.equal(S.env, 'standalone');
  assert.equal(S.game.slug, 'yildiz-kacisi');
  assert.equal(S.i18n.lang, 'en');
  assert.equal(S.t('game.title'), 'Star Escape');
  assert.equal(S.t('menu.campaignSub', { stars: 3, max: 75 }), '3/75 stars');
  await S.i18n.set('tr');
  assert.equal(S.t('game.title'), 'Yıldız Kaçışı');
  await S.storage.set('a', { b: 1 });
  assert.deepEqual(S.storage.get('a'), { b: 1 });
  await S.save.store('default', { x: 1 });
  assert.deepEqual((await S.save.load('default')).data, { x: 1 });
  assert.equal((await S.scores.submit('endless', 10)).improved, true);
  assert.equal((await S.scores.submit('endless', 5)).improved, false);
  assert.equal((await S.scores.submit('bossrush', 9000)).improved, true);
  assert.equal((await S.scores.submit('bossrush', 8000)).improved, true, 'süre tablosunda küçük olan iyidir');
  assert.equal((await S.achievements.unlock('daily')).new, true);
  assert.equal((await S.achievements.unlock('daily')).new, false);
  await assert.rejects(S.player.setName('a'));
  assert.equal((await S.player.setName('Ayşe')).name, 'Ayşe');
});

test('yedekte de odalar iki sekme arasında çalışır', async (t) => {
  const A = loadSdkInstance('js/sdk-lite.js'); await A.init();
  globalThis.sessionStorage = memStorage();
  const B = loadSdkInstance('js/sdk-lite.js'); await B.init();
  t.after(async () => { await A.rooms.leave(); await B.rooms.leave(); });
  let roomEv = 0, got = null;
  A.on('room', () => roomEv++);
  B.on('message', (m) => { got = m; });
  await A.rooms.join('L1'); await wait(30); await B.rooms.join('L1'); await wait(200);
  assert.equal(roomEv, 1);
  assert.equal(A.rooms.isHost, true);
  assert.equal(B.rooms.isHost, false);
  assert.equal(A.rooms.players.length, 2);
  await A.rooms.send({ hi: 1 });
  await wait(50);
  assert.deepEqual(got.data, { hi: 1 });
  assert.equal(got.from, A.rooms.me);
});
