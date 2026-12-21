/* Yıldız Kaçışı: çevrimiçi yarış. Herkes aynı tohumla kendi tarayıcısında oynar; ilerleme (skor, konum,
   hayatta mı) saniyede birkaç kez odaya yayılır. Oda kurucusu (host) yarışı başlatır. SDK'nın odalarını kullanır. */
(function (root, factory) {
  var m = factory();
  if (typeof module === 'object' && module.exports) module.exports = m;
  else { root.YK = root.YK || {}; root.YK.Net = m; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SEND_EVERY = 0.15, RACE_SECONDS = 180;

  function createRace(sdk, hooks) {
    hooks = hooks || {};
    var r = {
      phase: 'idle', seed: null, players: {}, me: null, sendT: 0, endedAt: 0, round: 0, offs: [],
      get inRoom() { return sdk.rooms.inRoom; },
      get isHost() { return sdk.rooms.isHost; },
      get code() { return sdk.rooms.code; },
    };
    function call(name, a) { if (hooks[name]) try { hooks[name](a); } catch (e) { console.error(e); } }
    function meId() { return sdk.rooms.me || r.me; }
    function info(id) {
      var p = r.players[id];
      if (!p) {
        var rp = sdk.rooms.players.filter(function (x) { return x.id === id; })[0] || {};
        p = r.players[id] = { id: id, name: rp.name || '?', score: 0, alive: true, x: 300, y: 730, ship: 'serce', done: false, left: false, connected: rp.connected !== false, ready: false };
      }
      return p;
    }
    function syncRoster() {
      r.me = meId();
      var ids = sdk.rooms.players.map(function (p) { return p.id; });
      sdk.rooms.players.forEach(function (p) {
        var x = info(p.id);
        if (!x.named && p.name) x.name = p.name;
        x.left = false;
        x.connected = p.connected !== false;
      });
      Object.keys(r.players).forEach(function (id) { if (ids.indexOf(id) < 0) { r.players[id].left = true; r.players[id].connected = false; } });
    }
    function onMessage(m) {
      var d = m.data || {}, p;
      r.me = meId();
      if (m.from === r.me) return;
      switch (d.t) {
        case 'hi': p = info(m.from); p.ship = d.ship || 'serce'; if (d.name) { p.name = String(d.name).slice(0, 24); p.named = true; } if (d.reply !== false) send({ t: 'hi', ship: r.myShip, name: r.myName, reply: false });
          // yeni gelen (ya da sayfayı yeniden açan) oyuncuya süren turu oda kurucusu bildirir
          if (sdk.rooms.isHost && r.phase !== 'lobby' && r.phase !== 'idle' && r.phase !== 'finished' && currentMatch()) send({ t: 'match', m: currentMatch() }, m.from);
          call('onLobby'); break;
        case 'match': if (m.from !== sdk.rooms.hostId || !d.m) return; joinRunning(d.m); break;
        case 'start': if (m.from !== sdk.rooms.hostId) return; if (d.round && d.round <= r.round && r.phase !== 'lobby') return; begin(d.seed, d.round); break;
        case 'p': p = info(m.from); p.score = d.s | 0; p.alive = !!d.a; p.x = +d.x || 0; p.y = +d.y || 0; p.ship = d.sh || p.ship; call('onUpdate'); break;
        case 'end': p = info(m.from); p.score = d.s | 0; p.done = true; p.alive = false; checkDone(); call('onUpdate'); break;
        case 'lobby': if (m.from !== sdk.rooms.hostId) return; r.phase = 'lobby'; call('onLobby'); break;
      }
    }
    function send(data, to) { return sdk.rooms.send(data, to ? { to: to } : undefined).catch(function () {}); }
    function begin(seed, round, timeLeft) {
      r.seed = seed; r.round = round || 0; r.phase = 'countdown'; r.endedAt = 0;
      syncRoster();
      Object.keys(r.players).forEach(function (id) { var p = r.players[id]; p.score = 0; p.alive = true; p.done = p.left || !p.connected; });
      call('onStart', timeLeft ? { seed: seed, timeLeft: timeLeft } : { seed: seed });
    }
    /** Odaya (yeniden) giren oyuncu, süren bir tur varsa kalan süreyle aynı tura katılır. */
    function currentMatch() { return (sdk.rooms.state || {}).match || r.match || null; }
    function joinRunning(given) {
      var m = given || (sdk.rooms.state || {}).match;
      if (r.phase !== 'lobby' || !m || !m.round || m.round <= r.round) return false;
      var left = Math.round((m.dur || RACE_SECONDS) - (Date.now() - (m.at || Date.now())) / 1000);
      if (left < 8) return false;
      begin(m.seed, m.round, left < (m.dur || RACE_SECONDS) - 3 ? left : 0);
      return true;
    }
    function clearMatch() { r.match = null; if (sdk.rooms.isHost && sdk.rooms.setState) sdk.rooms.setState('match', null).catch(function () {}); }
    function checkDone() {
      if (r.phase !== 'racing' && r.phase !== 'waiting') return;
      var me = r.players[meId()];
      if (!me || !me.done) return;
      var all = Object.keys(r.players).every(function (id) { var p = r.players[id]; return p.done || p.left || !p.connected; });
      if (all) { r.phase = 'finished'; clearMatch(); call('onEnd', ranking()); }
    }
    function ranking() {
      var myId = meId();
      return Object.keys(r.players).map(function (id) { return r.players[id]; })
        .filter(function (p) { return !p.left || p.done; })
        .sort(function (a, b) { return b.score - a.score; })
        .map(function (p, i) { return { id: p.id, name: p.name, score: p.score, rank: i + 1, me: p.id === myId }; });
    }

    r.report = function (playerId) {
      if (!playerId || playerId === meId() || !sdk.rooms || typeof sdk.rooms.report !== 'function') return Promise.resolve(false);
      try { return Promise.resolve(sdk.rooms.report(playerId)).catch(function () { return false; }); }
      catch (e) { return Promise.resolve(false); }
    };
    r.resync = function () {
      if (!sdk.rooms.inRoom) return;
      syncRoster();
      var st = sdk.rooms.state || {};
      if (st.match && joinRunning()) return;
      send({ t: 'hi', ship: r.myShip, name: r.myName, reply: false });
      checkDone();
      call('onLobby');
      call('onUpdate');
    };
    r.attach = function (myName, myShip) {
      r.me = meId(); r.myName = myName; r.myShip = myShip;
      if (r.offs.length) return;
      r.offs.push(sdk.on('message', onMessage));
      r.offs.push(sdk.on('player-join', function () { syncRoster(); call('onLobby'); call('onUpdate'); }));
      r.offs.push(sdk.on('player-update', function () { syncRoster(); checkDone(); call('onLobby'); call('onUpdate'); }));
      r.offs.push(sdk.on('player-disconnect', function (p) { syncRoster(); checkDone(); call('onLobby'); call('onUpdate'); }));
      r.offs.push(sdk.on('player-reconnect', function (p) {
        syncRoster();
        if (p && p.id !== meId()) call('onReconnect', (r.players[p.id] && r.players[p.id].name) || p.name || '?');
        call('onLobby'); call('onUpdate');
      }));
      r.offs.push(sdk.on('player-leave', function (p) {
        var name = (p && p.id && r.players[p.id] && r.players[p.id].name) || (p && p.name) || '?';
        syncRoster(); checkDone();
        call('onLeave', name);
        call('onLobby'); call('onUpdate');
      }));
      r.offs.push(sdk.on('host', function (hostId) {
        syncRoster();
        if (hostId) {
          var hp = r.players[hostId];
          call('onHost', (hp && hp.name) || '?');
        }
        call('onLobby');
      }));
      r.offs.push(sdk.on('room-sync', function () { r.resync(); }));
      r.offs.push(sdk.on('net', function (d) { if (d && d.rejoined) r.resync(); }));
      r.offs.push(sdk.on('start', function () { if (sdk.rooms.isHost && r.phase === 'lobby') r.start(); }));
      r.offs.push(sdk.on('state', function (e) { if (e && e.key === 'match') joinRunning(); }));
    };
    r.enterRoom = function (myName, myShip) {
      r.attach(myName, myShip);
      r.me = meId(); r.phase = 'lobby'; r.players = {};
      syncRoster();
      var me = info(r.me); if (myName) { me.name = myName; me.named = true; } me.ship = myShip;
      send({ t: 'hi', ship: myShip, name: myName });
      if (!joinRunning()) call('onLobby');
    };
    r.start = function (seed) {
      if (!sdk.rooms.isHost) return false;
      var s = seed !== undefined ? seed : Math.floor(Math.random() * 1e9);
      var round = r.round + 1;
      r.match = { seed: s, round: round, at: Date.now(), dur: RACE_SECONDS };
      if (sdk.rooms.setState) sdk.rooms.setState('match', r.match).catch(function () {});
      if (sdk.rooms.setProps) sdk.rooms.setProps({ started: true }).catch(function () {});
      send({ t: 'start', seed: s, round: round });
      begin(s, round);
      return true;
    };
    r.racing = function () { r.phase = 'racing'; };
    r.tick = function (dt, w) {
      if (r.phase !== 'racing') return;
      r.sendT -= dt;
      var me = info(meId()), p = w.players[0];
      me.score = w.score; me.alive = p.alive; me.x = p.x; me.y = p.y;
      if (r.sendT <= 0) { r.sendT = SEND_EVERY; send({ t: 'p', s: w.score, a: p.alive ? 1 : 0, x: Math.round(p.x), y: Math.round(p.y), sh: p.ship }); }
    };
    r.finish = function (score) {
      var me = info(meId()); me.score = score; me.done = true; me.alive = false;
      send({ t: 'end', s: score });
      r.phase = 'waiting'; r.endedAt = Date.now();
      checkDone();
    };
    /** Yerel oyun bitti ama rakipler sürüyorsa bir süre sonra sonucu yine de göster. */
    r.poll = function () {
      if (r.phase === 'waiting' && Date.now() - r.endedAt > 12000) { r.phase = 'finished'; clearMatch(); call('onEnd', ranking()); }
    };
    r.backToLobby = function () {
      r.phase = 'lobby';
      if (sdk.rooms.isHost) {
        send({ t: 'lobby' });
        clearMatch();
        // Lobiye dönüldü: oda sitede yeniden "Bekliyor" görünsün
        if (sdk.rooms.setProps) sdk.rooms.setProps({ started: false }).catch(function () {});
      }
      call('onLobby');
    };
    r.leave = function () {
      r.phase = 'idle'; r.players = {};
      r.offs.forEach(function (f) { if (typeof f === 'function') f(); }); r.offs = [];
      return sdk.rooms.leave().catch(function () {});
    };
    r.ghosts = function () {
      var myId = meId();
      return Object.keys(r.players).filter(function (id) { return id !== myId && !r.players[id].left; }).map(function (id) { var p = r.players[id]; return { id: p.id, name: p.name, x: p.x, y: p.y, alive: p.alive && !p.done, connected: p.connected !== false, ship: p.ship, score: p.score }; });
    };
    r.roster = function () {
      syncRoster();
      var myId = meId();
      return Object.keys(r.players).map(function (id) { var p = r.players[id]; return { id: id, name: p.name, ship: p.ship, host: id === sdk.rooms.hostId, me: id === myId, left: p.left, connected: p.connected !== false, score: p.score, done: p.done, alive: p.alive }; }).filter(function (p) { return !p.left; });
    };
    r.ranking = ranking;
    return r;
  }

  return { createRace: createRace, SEND_EVERY: SEND_EVERY };
});
