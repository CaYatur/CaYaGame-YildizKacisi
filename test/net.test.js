'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setupBrowser, loadSdkInstance, memStorage } = require('./helpers/env.js');
const Net = require('../js/net.js');
const Sim = require('../js/core/sim.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Gerçek CaYaGame SDK'sı (vendor/cayagame.js) iki ayrı örnek olarak, tek başına kipte:
// odalar BroadcastChannel ile iki "sekme" arasında çalışır.
async function twoPlayers() {
  setupBrowser({ search: '?lang=tr' });
  const A = loadSdkInstance('vendor/cayagame.js');
  await A.init();
  globalThis.sessionStorage = memStorage(); // ikinci sekmenin kendi oyuncu kimliği olsun
  const B = loadSdkInstance('vendor/cayagame.js');
  await B.init();
  assert.notEqual(A.player.id, B.player.id);
  return { A, B };
}

test('çevrimiçi yarış: oda, başlatma, ilerleme ve sıralama (gerçek SDK, iki sekme)', async (t) => {
  const { A, B } = await twoPlayers();
  const ev = { aStart: null, bStart: null, aEnd: null, bEnd: null, bUpd: 0, aRoom: 0 };
  A.on('room', () => { ev.aRoom++; });
  t.after(async () => { await A.rooms.leave(); await B.rooms.leave(); });
  await A.rooms.join('T1');
  await wait(50);
  await B.rooms.join('T1');
  await wait(400);
  assert.equal(ev.aRoom, 1, "SDK 1.0.1 yerelde de 'room' olayı yayar");
  const ra = Net.createRace(A, { onStart: (d) => { ev.aStart = d; }, onEnd: (r) => { ev.aEnd = r; } });
  const rb = Net.createRace(B, { onStart: (d) => { ev.bStart = d; }, onEnd: (r) => { ev.bEnd = r; }, onUpdate: () => { ev.bUpd++; } });
  ra.enterRoom('Ayşe', 'serce');
  rb.enterRoom('Bora', 'kartal');
  await wait(300);
  assert.equal(ra.isHost, true);
  assert.equal(rb.isHost, false);
  assert.equal(rb.start(1), false, 'yalnız oda kurucusu başlatır');
  assert.deepEqual(ra.roster().map((p) => p.name).sort(), ['Ayşe', 'Bora']);
  assert.equal(ra.roster().find((p) => p.name === 'Bora').ship, 'kartal');

  assert.equal(ra.start(777), true);
  await wait(200);
  assert.deepEqual(ev.aStart, { seed: 777 });
  assert.deepEqual(ev.bStart, { seed: 777 }, 'misafir aynı tohumu almalı');

  // iki taraf da aynı tohumla oynar
  ra.racing(); rb.racing();
  const wa = Sim.createWorld({ mode: 'race', seed: 777, timeLimit: 2 });
  const wb = Sim.createWorld({ mode: 'race', seed: 777, timeLimit: 2 });
  while (!wa.over) { Sim.step(wa, [{}]); ra.tick(Sim.DT, wa); }
  while (!wb.over) { Sim.step(wb, [{ boost: true }]); rb.tick(Sim.DT, wb); }
  await wait(250);
  assert.ok(ev.bUpd > 0, 'ilerleme mesajları gelmeli');
  assert.equal(rb.ghosts()[0].name, 'Ayşe');
  ra.finish(1200);
  await wait(100);
  assert.equal(ev.aEnd, null, 'rakip bitirmeden sonuç yok');
  rb.finish(1500);
  await wait(250);
  assert.ok(ev.aEnd && ev.bEnd);
  assert.deepEqual(ev.aEnd.map((x) => [x.name, x.score, x.rank]), [['Bora', 1500, 1], ['Ayşe', 1200, 2]]);
  assert.equal(ev.bEnd.find((x) => x.me).rank, 1);

  // yeni tur
  ra.backToLobby();
  await wait(100);
  assert.equal(rb.phase, 'lobby');
  await ra.leave(); await rb.leave();
});

test('yarış: rakip odadan çıkınca bekleme biter', async (t) => {
  const { A, B } = await twoPlayers();
  t.after(async () => { await A.rooms.leave(); await B.rooms.leave(); });
  await A.rooms.join('T2'); await wait(50); await B.rooms.join('T2'); await wait(400);
  let end = null;
  const ra = Net.createRace(A, { onEnd: (r) => { end = r; } });
  const rb = Net.createRace(B, {});
  ra.enterRoom('Ayşe', 'serce'); rb.enterRoom('Bora', 'turna');
  await wait(200);
  ra.start(5); await wait(150); ra.racing(); rb.racing();
  ra.finish(10);
  await rb.leave();
  await wait(300);
  assert.ok(end, 'çıkan oyuncu beklenmemeli');
  assert.equal(end[0].name, 'Ayşe');
  await ra.leave();
});

test('SDK 1.0.3: report, room-sync, bağlantı kopması ve host devri', async (t) => {
  const { A, B } = await twoPlayers();
  t.after(async () => { await A.rooms.leave(); await B.rooms.leave(); });
  assert.equal(A.version, '1.0.3');
  assert.equal(typeof A.rooms.report, 'function');
  await A.rooms.join('T3'); await wait(50); await B.rooms.join('T3'); await wait(400);
  const eventsB = [];
  const ra = Net.createRace(A, {});
  const rb = Net.createRace(B, {
    onHost: (n) => eventsB.push('host:' + n),
    onLeave: (n) => eventsB.push('leave:' + n),
    onReconnect: (n) => eventsB.push('reconn:' + n),
  });
  ra.enterRoom('Ayşe', 'serce'); rb.enterRoom('Bora', 'turna');
  await wait(250);

  // Bildir: note olmadan gider, kendini bildirmez, hata yutar
  const orig = A.rooms.report;
  const calls = [];
  A.rooms.report = (id, note) => { calls.push({ id, note }); return Promise.reject(new Error('CANCELLED')); };
  await ra.report(B.rooms.me);
  assert.deepEqual(calls, [{ id: B.rooms.me, note: undefined }]);
  assert.equal(await ra.report(A.rooms.me), false);
  A.rooms.report = orig;

  // player-disconnect ve player-reconnect olayları roster durumunu günceller
  B._internal.handleEvent('room.player', { event: 'disconnect', player: { id: A.rooms.me, name: 'Ayşe', connected: false } });
  assert.equal(rb.roster().find((p) => p.id === A.rooms.me).connected, false);
  B._internal.handleEvent('room.player', { event: 'reconnect', player: { id: A.rooms.me, name: 'Ayşe', connected: true } });
  assert.equal(rb.roster().find((p) => p.id === A.rooms.me).connected, true);
  assert.ok(eventsB.some((e) => e.startsWith('reconn:')));

  // room-sync / net rejoin misafiri kilitlemez
  B._internal.handleEvent('net', { rejoined: true, room: B.rooms.info });
  assert.equal(rb.me, B.rooms.me);

  // Host ayrılınca host devri olur
  await ra.leave();
  await wait(300);
  assert.equal(rb.isHost, true);
  assert.ok(eventsB.some((e) => e.startsWith('leave:')));
  await rb.leave();
});
