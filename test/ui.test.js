'use strict';
// Menüler, oyun döngüsü ve çizim kodu yalın bir DOM ve sahte canvas üzerinde, gerçek SDK ile (tek başına kip) denenir.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setupBrowser, GAME_FILES, loadSdkInstance, memStorage } = require('./helpers/env.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const origError = console.error;
console.error = (...a) => { errors.push(a.map(String).join(' ')); };

const { doc } = setupBrowser({ search: '?lang=tr', files: ['vendor/cayagame.js'].concat(GAME_FILES) });
const YK = globalThis.YK, SDK = globalThis.CaYaGame;
const ui = () => doc.getElementById('ui');
const text = () => ui().textContent;
const buttons = () => ui().querySelectorAll('button');
const findBtn = (s) => buttons().find((b) => b.textContent.includes(s));
let now = 1000;
function drive(seconds, god) {
  const w0 = YK.App._app.world;
  for (let i = 0; i < seconds * 12; i++) {
    const w = YK.App._app.world;
    if (god && w) w.players.forEach((p) => { p.hull = p.hullMax; });
    now += 100; YK.App._loop(now);
    if (w0 && w0.over && YK.App._app.screen === 'results') break;
  }
}

test.after(() => { console.error = origError; });

test('başlangıç: SDK tek başına kipte açılır, Türkçe başlık ekranı çizilir', async () => {
  YK.App.start();
  for (let i = 0; i < 50 && YK.App._app.screen !== 'title'; i++) await wait(20);
  await wait(50);
  assert.equal(SDK.env, 'standalone');
  assert.equal(SDK.i18n.lang, 'tr');
  assert.equal(YK.App._app.screen, 'title');
  assert.match(text(), /Yıldız Kaçışı/);
  assert.match(text(), /Kampanya/);
  assert.equal(doc.getElementById('t-boost').textContent, 'Takviye', 'dokunmatik düğme etiketleri çevrilir');
});

test('bütün menü ekranları hatasız çizilir', () => {
  const screens = [['campaign'], ['level', { id: '1-1' }], ['level', { id: '1-5' }], ['hangar'], ['daily'], ['multi'], ['coop'], ['online'], ['boards'], ['boards', { board: 'bossrush' }], ['achievements'], ['howto'], ['settings'], ['title']];
  for (const [s, d] of screens) {
    YK.App.show(s, d);
    assert.equal(YK.App._app.screen, s);
    assert.ok(buttons().length > 0, s + ' düğmesiz');
  }
  YK.App.show('campaign');
  const locked = buttons().filter((b) => b.disabled).length;
  assert.equal(locked, 24, 'başta yalnız 1-1 açık');
});

test('hangar: yükseltme ve gemi alımı', () => {
  const app = YK.App._app;
  app.prog.dust = 100000;
  YK.App.show('hangar');
  const buy = buttons().find((b) => /^✦/.test(b.textContent) && !b.disabled);
  buy.click();
  assert.equal(Object.values(app.prog.upgrades).reduce((a, b) => a + b, 0), 1);
  assert.ok(app.prog.dust < 100000);
  assert.ok(text().includes('Kartal'));
});

test('kampanya seviyesi oynanır, yıldız kaydedilir ve sonuç ekranı çıkar', async () => {
  YK.App.show('level', { id: '1-1' });
  findBtn('Kalkış').click();
  assert.equal(YK.App._app.screen, 'play');
  assert.ok(ui().classList.contains('hidden'));
  drive(200, true);
  assert.equal(YK.App._app.screen, 'results');
  assert.match(text(), /Bölge geçildi/);
  const prog = YK.App._app.prog;
  assert.ok(prog.levels['1-1'].stars >= 1);
  assert.ok(prog.ach.includes('first-flight'));
  await wait(450);
  const saved = JSON.parse(globalThis.localStorage.getItem('cg:dev:yildiz-kacisi'));
  assert.ok(saved.progress.levels['1-1'].stars >= 1, 'kayıt yerel depoya yazılır');
  assert.ok(saved['save:default'], 'bulut kayıt yuvası (yerelde) yazılır');
  findBtn('Sonraki seviye').click();
  assert.equal(YK.App._app.screen, 'level');
});

test('duraklatma ve devam; ortak oyun iki gemiyle başlar', () => {
  YK.App.startRun({ mode: 'endless', coop: true, p2ship: 'serce' });
  assert.equal(YK.App._app.world.players.length, 2);
  drive(3, true);
  YK.App._pause();
  assert.equal(YK.App._app.screen, 'pause');
  const t = YK.App._app.world.t;
  drive(1, true);
  assert.equal(YK.App._app.world.t, t, 'duraklatınca zaman durur');
  findBtn('Devam et').click();
  drive(1, true);
  assert.ok(YK.App._app.world.t > t);
  YK.App._pause();
  findBtn('Menüye dön').click();
  assert.equal(YK.App._app.screen, 'title');
});

test('boss koşusu: beş boss da çizilir ve yenilir', () => {
  const app = YK.App._app;
  app.prog.stats.bosses = ['gozcu'];
  YK.App.startRun({ mode: 'bossrush' });
  const seen = new Set();
  for (let i = 0; i < 12000 && app.screen === 'play'; i++) {
    const w = app.world; w.players.forEach((p) => { p.hull = p.hullMax; });
    if (w.boss) { seen.add(w.boss.type); const b = w.bossGroup.find((e) => !e.dead); if (b) w.players[0].x = b.x; }
    now += 100; YK.App._loop(now);
  }
  assert.deepEqual([...seen].sort(), ['ay', 'bekci', 'gozcu', 'kovan', 'kurt']);
  assert.equal(app.screen, 'results');
  assert.ok(app.prog.best.bossrush > 0);
  assert.ok(app.prog.ach.includes('bossrush'));
});

test('her sektörün seviyesi ve günlük görev çizimde hata vermez', () => {
  for (const id of ['2-3', '3-2', '4-4', '5-3']) {
    YK.App.startRun({ mode: 'campaign', levelId: id });
    drive(40, true);
  }
  YK.App.show('daily');
  findBtn('Bugünün görevine çık').click();
  assert.equal(YK.App._app.world.mode, 'daily');
  assert.equal(YK.App._app.world.mutators.length, 2);
  drive(30, false);
});

test('dil değişince menü İngilizceye döner', async () => {
  YK.App.show('settings');
  await SDK.i18n.set('en');
  await wait(20);
  YK.App.show('title');
  assert.match(text(), /Star Escape/);
  assert.match(text(), /Campaign/);
  assert.equal(doc.getElementById('t-boost').textContent, 'Boost');
});

test('çevrimiçi: oda kurulunca bekleme odası açılır, tek kişiyle yarış başlatılamaz', async () => {
  YK.App.show('online');
  findBtn('Create a private room').click();
  for (let i = 0; i < 30 && !SDK.rooms.inRoom; i++) await wait(30);
  await wait(50);
  assert.equal(YK.App._app.screen, 'online');
  assert.match(text(), /Race room/);
  assert.ok(findBtn('Start race').disabled);
  findBtn('Leave room').click();
  await wait(50);
  assert.equal(SDK.rooms.inRoom, false);
});

test('çevrimiçi yarış uçtan uca: ikinci sekmeyle yarış, bekleme ve sıralama ekranı', async (t) => {
  globalThis.sessionStorage = memStorage();
  const B = loadSdkInstance('vendor/cayagame.js');
  await B.init();
  t.after(async () => { await B.rooms.leave(); await SDK.rooms.leave(); });
  YK.App.show('online');
  findBtn('Create a private room').click();
  for (let i = 0; i < 30 && !SDK.rooms.inRoom; i++) await wait(30);
  await B.rooms.join('LOCAL');
  await wait(400);
  let bStart = null;
  const rb = YK.Net.createRace(B, { onStart: (d) => { bStart = d; } });
  rb.enterRoom('Bora', 'turna');
  await wait(300);
  assert.match(text(), /Bora/);
  const start = findBtn('Start race');
  assert.equal(start.disabled, false);
  start.click();
  await wait(100);
  assert.ok(bStart && typeof bStart.seed === 'number');
  assert.equal(YK.App._app.screen, 'countdown');
  for (let i = 0; i < 40 && YK.App._app.screen !== 'play'; i++) await wait(100);
  assert.equal(YK.App._app.screen, 'play');
  assert.equal(YK.App._app.world.seed, bStart.seed, 'iki taraf aynı tohumla uçar');
  rb.racing();
  drive(8, true);
  await wait(250);
  assert.ok(rb.ghosts()[0].score > 0, 'skor rakibe gider');
  drive(190, true);
  assert.equal(YK.App._app.screen, 'countdown', 'rakip bitirene kadar bekler');
  rb.finish(1);
  for (let i = 0; i < 20 && YK.App._app.screen !== 'results'; i++) await wait(50);
  assert.equal(YK.App._app.screen, 'results');
  assert.match(text(), /You won the race/);
  assert.match(text(), /Bora/);
  assert.equal(YK.App._app.prog.stats.raceWins, 1);
  assert.ok(YK.App._app.prog.ach.includes('race-win'));
});

test('ayarlar: ilerlemeyi sıfırlama iki basış ister', () => {
  const app = YK.App._app;
  const before = app.prog.dust;
  app.prog.dust = 555;
  YK.App.show('settings');
  const b = buttons().find((x) => x.className.includes('danger'));
  b.click();
  assert.equal(app.prog.dust, 555, 'ilk basış silmez');
  b.click();
  assert.equal(app.prog.dust, 0);
  assert.equal(app.screen, 'title');
  void before;
});

test('çevrimiçi oda: Bildir düğmesi yalnız diğer oyuncular için görünür ve rooms.report çağırır', async (t) => {
  globalThis.sessionStorage = memStorage();
  const B = loadSdkInstance('vendor/cayagame.js');
  await B.init();
  t.after(async () => { await B.rooms.leave().catch(() => {}); await SDK.rooms.leave().catch(() => {}); });
  YK.App.show('online');
  findBtn('Create a private room').click();
  for (let i = 0; i < 30 && !SDK.rooms.inRoom; i++) await wait(30);
  await B.rooms.join('LOCAL');
  await wait(400);
  const rb = YK.Net.createRace(B, {});
  rb.enterRoom('Bora', 'turna');
  await wait(300);

  const repBtns = buttons().filter((b) => b.className.includes('report-btn'));
  assert.equal(repBtns.length, 1, 'yalnız diğer oyuncu için Bildir düğmesi');
  const calls = [];
  const orig = SDK.rooms.report;
  SDK.rooms.report = (id, note) => { calls.push({ id, note }); return Promise.resolve({ ok: true }); };
  repBtns[0].click();
  await wait(20);
  assert.equal(calls.length, 0, 'ilk basış yalnız onay ister');
  assert.match(repBtns[0].textContent, /Sure\? Report/);
  repBtns[0].click();
  await wait(20);
  assert.equal(calls.length, 1);
  assert.match(doc.getElementById('toast').textContent, /Bora reported/);
  assert.equal(calls[0].id, B.rooms.me);
  assert.equal(calls[0].note, undefined);
  SDK.rooms.report = orig;
});

test('konsolda hata yok', () => {
  assert.deepEqual(errors, []);
});
