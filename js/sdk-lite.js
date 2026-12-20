/* Yıldız Kaçışı: CaYaGame SDK'sı bulunamadığında (oyun internetsiz ya da başka bir yerde açılınca)
   kullanılan küçük yedek. Yalnız SDK'nın "tek başına kip" davranışının oyunun kullandığı kısmını taklit eder:
   misafir oyuncu, yerel kayıt/skor/başarım, aynı tarayıcının sekmeleri arasında oda. Aynı arayüz adları. */
(function (global, factory) {
  var api = factory(global);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (!global.CaYaGame) global.CaYaGame = api;
})(typeof window !== 'undefined' ? window : globalThis, function (window) {
  'use strict';
  var listeners = {};
  function on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); return function () { off(ev, fn); }; }
  function off(ev, fn) { listeners[ev] = (listeners[ev] || []).filter(function (f) { return f !== fn; }); }
  function emit(ev, d) { (listeners[ev] || []).slice().forEach(function (f) { try { f(d); } catch (e) { console.error('[CaYaGame-lite]', e); } }); }

  // Tarayıcı deposu kapalıysa (ör. kısıtlı çerçeve) bellekte tutar.
  var mem = {};
  var ls = (function () { try { var s = window.localStorage; s.setItem('__ykt', '1'); s.removeItem('__ykt'); return s; } catch (e) { return null; } })();
  function lget(k) { try { return ls ? ls.getItem(k) : (k in mem ? mem[k] : null); } catch (e) { return mem[k] || null; } }
  function lset(k, v) { try { if (ls) ls.setItem(k, v); else mem[k] = v; } catch (e) { mem[k] = v; } }

  function flatten(obj, prefix, out) {
    out = out || {};
    Object.keys(obj || {}).forEach(function (k) {
      var key = prefix ? prefix + '.' + k : k, v = obj[k];
      if (typeof v === 'string') out[key] = v; else if (v && typeof v === 'object') flatten(v, key, out);
    });
    return out;
  }
  function fmt(msg, vars, lang, hash) {
    // {ad}, {n, number}, {n, plural, one {...} other {...}}
    var out = '', i = 0;
    while (i < msg.length) {
      var ch = msg[i];
      if (ch === '#' && hash !== undefined) { out += num(hash, lang); i++; continue; }
      if (ch !== '{') { out += ch; i++; continue; }
      var depth = 0, j = i;
      for (; j < msg.length; j++) { if (msg[j] === '{') depth++; else if (msg[j] === '}' && --depth === 0) break; }
      var inner = msg.slice(i + 1, j); i = j + 1;
      var parts = inner.split(','), name = parts[0].trim(), v = vars ? vars[name] : undefined;
      if (parts.length === 1) { out += v === undefined ? '{' + name + '}' : String(v); continue; }
      var type = parts[1].trim();
      if (type === 'number') { out += num(v, lang); continue; }
      if (type === 'plural' || type === 'select') {
        var body = inner.slice(inner.indexOf(',', inner.indexOf(',') + 1) + 1), opts = {}, k = 0;
        while (k < body.length) {
          while (k < body.length && /\s/.test(body[k])) k++;
          var s = k; while (k < body.length && body[k] !== '{' && !/\s/.test(body[k])) k++;
          var key = body.slice(s, k); while (k < body.length && /\s/.test(body[k])) k++;
          if (body[k] !== '{') break;
          var d = 0, e = k; for (; e < body.length; e++) { if (body[e] === '{') d++; else if (body[e] === '}' && --d === 0) break; }
          opts[key] = body.slice(k + 1, e); k = e + 1;
        }
        var pick;
        if (type === 'plural') {
          var n = Number(v); pick = opts['=' + n];
          if (pick === undefined) { var cat = 'other'; try { cat = new Intl.PluralRules(lang).select(n); } catch (x) { /* */ } pick = opts[cat] !== undefined ? opts[cat] : opts.other; }
          out += pick === undefined ? String(v) : fmt(pick, vars, lang, n);
        } else { pick = opts[String(v)] !== undefined ? opts[String(v)] : opts.other; out += pick === undefined ? String(v) : fmt(pick, vars, lang, hash); }
        continue;
      }
      out += v === undefined ? '' : String(v);
    }
    return out;
  }
  function num(n, lang) { try { return new Intl.NumberFormat(lang).format(n); } catch (e) { return String(n); } }

  var state = { ready: false, env: 'standalone', lite: true, game: { slug: 'game', version: '0.0.0' }, player: null, storage: {}, features: {}, multiplayer: { mode: 'none' },
    i18n: { lang: 'en', supported: ['en'], def: 'en', chain: ['en'], messages: {}, files: null } };
  function key() { return 'cg:dev:' + state.game.slug; }
  function persist() { lset(key(), JSON.stringify(state.storage)); }

  function pick(supported, def, wanted) {
    for (var i = 0; i < wanted.length; i++) {
      var w = String(wanted[i] || '').toLowerCase().replace('_', '-');
      for (var j = 0; j < supported.length; j++) if (supported[j].toLowerCase() === w) return supported[j];
      var base = w.split('-')[0];
      for (j = 0; j < supported.length; j++) if (supported[j].split('-')[0].toLowerCase() === base) return supported[j];
    }
    return supported.indexOf('en') >= 0 ? 'en' : def;
  }
  function loadLang(l) {
    if (state.i18n.messages[l] || !state.i18n.files) return Promise.resolve();
    return fetch(state.i18n.files.replace('{lang}', l)).then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (j) { state.i18n.messages[l] = flatten(j); }).catch(function () { state.i18n.messages[l] = {}; });
  }
  function chain(l) { var c = [l]; if (l !== 'en' && state.i18n.supported.indexOf('en') >= 0) c.push('en'); if (c.indexOf(state.i18n.def) < 0) c.push(state.i18n.def); return c; }
  function setLang(l) {
    state.i18n.lang = l; state.i18n.chain = chain(l);
    return Promise.all(state.i18n.chain.map(loadLang)).then(function () {
      if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = l;
      return l;
    });
  }

  var i18n = {
    get lang() { return state.i18n.lang; }, get dir() { return 'ltr'; }, get languages() { return state.i18n.supported.slice(); },
    name: function (tag) { try { return new Intl.DisplayNames([tag], { type: 'language' }).of(tag); } catch (e) { return tag; } },
    t: function (k, vars) {
      for (var i = 0; i < state.i18n.chain.length; i++) { var m = state.i18n.messages[state.i18n.chain[i]]; if (m && k in m) return fmt(m[k], vars, state.i18n.lang); }
      return k;
    },
    has: function (k) { return state.i18n.chain.some(function (l) { var m = state.i18n.messages[l]; return m && k in m; }); },
    number: function (n, o) { try { return new Intl.NumberFormat(state.i18n.lang, o).format(n); } catch (e) { return String(n); } },
    date: function (d, o) { try { return new Intl.DateTimeFormat(state.i18n.lang, o || { dateStyle: 'medium' }).format(d); } catch (e) { return String(d); } },
    format: function (m, v) { return fmt(m, v, state.i18n.lang); },
    set: function (l) { var x = pick(state.i18n.supported, state.i18n.def, [l]); lset('cg:dev:lang:' + state.game.slug, x); return setLang(x).then(function () { emit('lang', x); return x; }); },
    apply: function (root) {
      if (typeof document === 'undefined') return;
      root = root || document;
      Array.prototype.forEach.call(root.querySelectorAll('[data-i18n]'), function (el) { el.textContent = i18n.t(el.getAttribute('data-i18n')); });
    },
    onChange: function (fn) { return on('lang', fn); },
  };

  var player = {
    get id() { return state.player && state.player.id; }, get name() { return state.player && state.player.name; }, get avatar() { return null; },
    get guest() { return true; }, get signedIn() { return false; }, get info() { return state.player ? Object.assign({}, state.player) : null; },
    setName: function (n) {
      n = String(n || '').trim().slice(0, 24);
      if (n.length < 2) return Promise.reject(Object.assign(new Error('BAD_NAME'), { code: 'BAD_NAME' }));
      lset('cg:dev:name', n); state.player.name = n; emit('player', state.player); return Promise.resolve(Object.assign({}, state.player));
    },
    avatarOr: function (f) { return f; },
  };
  var storage = {
    get: function (k, f) { return Object.prototype.hasOwnProperty.call(state.storage, k) ? state.storage[k] : f; },
    keys: function () { return Object.keys(state.storage); },
    set: function (k, v) { state.storage[String(k)] = v; persist(); return Promise.resolve(true); },
    remove: function (k) { delete state.storage[k]; persist(); return Promise.resolve(true); },
    clear: function () { state.storage = {}; persist(); return Promise.resolve(true); },
  };
  var save = {
    load: function (slot) { var v = state.storage['save:' + (slot || 'default')]; return Promise.resolve({ data: v === undefined ? null : v, local: true }); },
    store: function (slot, data) { if (data === undefined) { data = slot; slot = 'default'; } state.storage['save:' + slot] = data; persist(); return Promise.resolve({ ok: true, local: true }); },
    list: function () { return Promise.resolve({ slots: Object.keys(state.storage).filter(function (k) { return k.indexOf('save:') === 0; }).map(function (k) { return { slot: k.slice(5) }; }), local: true }); },
    remove: function (slot) { delete state.storage['save:' + (slot || 'default')]; persist(); return Promise.resolve({ ok: true }); },
  };
  var scores = {
    submit: function (board, score) {
      var k = 'score:' + board, prev = state.storage[k];
      var lower = (state.features.leaderboards || []).some(function (b) { return b.id === board && b.order === 'asc'; });
      var improved = prev === undefined || (lower ? score < prev : score > prev);
      if (improved) { state.storage[k] = score; persist(); }
      return Promise.resolve({ improved: improved, best: improved ? score : prev, rank: null, local: true });
    },
    top: function () { return Promise.resolve({ top: [], me: null, local: true }); },
  };
  var achievements = {
    unlock: function (id) { var k = 'ach:' + id, isNew = !state.storage[k]; state.storage[k] = Date.now(); persist(); return Promise.resolve({ ok: true, new: isNew, local: true }); },
    list: function () { return Promise.resolve({ unlocked: Object.keys(state.storage).filter(function (k) { return k.indexOf('ach:') === 0; }).map(function (k) { return { id: k.slice(4), at: state.storage[k] }; }) }); },
  };

  // ---- odalar: aynı tarayıcının sekmeleri arasında (BroadcastChannel)
  var room = { joined: false, info: null, me: null, hostId: null, players: [], state: {} };
  var dev = { ch: null, peers: {}, timer: null, at: 0 };
  function meP() { return { id: room.me, name: state.player.name || 'Pilot', guest: true, connected: true, joinedAt: dev.at }; }
  function all() { var l = [meP()]; Object.keys(dev.peers).forEach(function (k) { l.push(dev.peers[k].p); }); return l.sort(function (a, b) { return a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1); }); }
  function setHost() { var h = all()[0].id; if (h !== room.hostId) { room.hostId = h; emit('host', h); } }
  function bsend(m) { if (dev.ch) dev.ch.postMessage(Object.assign({ from: room.me }, m)); }
  function join(code) {
    if (typeof BroadcastChannel === 'undefined') return Promise.reject(Object.assign(new Error('NO_BROADCAST'), { code: 'NO_BROADCAST' }));
    leaveNow();
    room.me = state.player.id; dev.peers = {}; dev.at = Date.now();
    dev.ch = new BroadcastChannel('cayagame-dev:' + state.game.slug + ':' + code);
    dev.ch.onmessage = function (e) {
      var d = e.data; if (!d || d.from === room.me) return;
      if (d.t === 'hello' || d.t === 'beat') {
        var isNew = !dev.peers[d.from]; dev.peers[d.from] = { p: d.p, at: Date.now() };
        if (isNew) { room.players = all(); emit('player-join', d.p); setHost(); if (d.t === 'hello') bsend({ t: 'beat', p: meP() }); }
      } else if (d.t === 'bye') { if (dev.peers[d.from]) { var p = dev.peers[d.from].p; delete dev.peers[d.from]; room.players = all(); emit('player-leave', p); setHost(); } }
      else if (d.t === 'msg') { if (!d.to || d.to === 'others' || d.to === 'all' || d.to === room.me || (d.to === 'host' && room.hostId === room.me)) emit('message', { from: d.from, data: d.data }); }
      else if (d.t === 'state') { room.state[d.key] = d.value; emit('state', { key: d.key, value: d.value, by: d.from }); }
    };
    clearInterval(dev.timer);
    dev.timer = setInterval(function () {
      bsend({ t: 'beat', p: meP() });
      var now = Date.now();
      Object.keys(dev.peers).forEach(function (k) { if (now - dev.peers[k].at > 6000) { var p = dev.peers[k].p; delete dev.peers[k]; room.players = all(); emit('player-leave', p); setHost(); } });
    }, 2000);
    bsend({ t: 'hello', p: meP() });
    return new Promise(function (r) {
      setTimeout(function () {
        room.joined = true; room.players = all(); room.hostId = room.players[0].id;
        room.info = { id: 'local', code: code, name: 'Local', you: room.me, hostId: room.hostId, players: room.players, state: {} };
        emit('room', rooms.info); r(rooms.info);
      }, 300);
    });
  }
  function leaveNow() { if (dev.ch) { bsend({ t: 'bye' }); dev.ch.close(); } dev.ch = null; clearInterval(dev.timer); room.joined = false; room.info = null; room.players = []; room.state = {}; }
  if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', function () { bsend({ t: 'bye' }); });

  var rooms = {
    get inRoom() { return room.joined; },
    get info() { return room.info ? Object.assign({}, room.info, { players: room.players.slice(), hostId: room.hostId }) : null; },
    get code() { return room.info && room.info.code; }, get me() { return room.me || (state.player && state.player.id); },
    get isHost() { return room.joined && room.hostId === rooms.me; }, get hostId() { return room.hostId; },
    get players() { return room.players.slice(); }, get state() { return Object.assign({}, room.state); },
    list: function () { return Promise.resolve([]); },
    create: function () { return join('LOCAL'); }, quickJoin: function () { return join('LOCAL'); },
    join: function (code) { return join(String(code || 'LOCAL').toUpperCase()); },
    leave: function () { leaveNow(); return Promise.resolve(true); },
    send: function (data, o) {
      var to = o && o.to; bsend({ t: 'msg', to: to, data: data });
      if (to === 'all' || to === room.me || (to === 'host' && rooms.isHost)) setTimeout(function () { emit('message', { from: room.me, data: data }); }, 0);
      return Promise.resolve({ delivered: Object.keys(dev.peers).length });
    },
    setState: function (k, v) { room.state[k] = v; emit('state', { key: k, value: v, by: room.me }); bsend({ t: 'state', key: k, value: v }); return Promise.resolve({ ok: true }); },
    setMyState: function (k, v) { return rooms.setState('players.' + rooms.me + '.' + k, v); },
    setProps: function () { return Promise.resolve({ ok: true }); }, ready: function () { return Promise.resolve({ ok: true }); },
    chat: function () { return Promise.resolve({ ok: true }); }, openLobby: function () { return join('LOCAL'); },
  };
  var ui = {
    signIn: function () { return Promise.resolve(false); }, lobby: function () { return join('LOCAL'); },
    toast: function () { return Promise.resolve(true); },
    fullscreen: function (onOff) { try { if (onOff !== false) document.documentElement.requestFullscreen(); else document.exitFullscreen(); } catch (e) { /* */ } return Promise.resolve(true); },
  };

  var initP = null, opts = {};
  function init(o) {
    if (o) opts = Object.assign(opts, o);
    if (initP) return initP;
    initP = (opts.manifest === false ? Promise.resolve(null) : fetch(opts.manifest || 'cayagame.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }))
      .then(function (m) {
        var L = opts.languages || (m && m.languages) || { default: 'en', supported: ['en'] };
        state.i18n.supported = L.supported || [L.default]; state.i18n.def = L.default || state.i18n.supported[0]; state.i18n.files = L.files || null;
        state.game = { slug: (m && m.id) || 'game', version: (m && m.version) || '0.0.0' };
        state.features = { leaderboards: (m && m.leaderboards) || [], achievements: (m && m.achievements) || [], cloudSave: false };
        state.multiplayer = (m && m.multiplayer) || { mode: 'none' };
        try { state.storage = JSON.parse(lget(key()) || '{}'); } catch (e) { state.storage = {}; }
        var pid = 'dev' + Math.random().toString(36).slice(2, 10);
        try { var ss = window.sessionStorage; var x = ss.getItem('cg:dev:pid'); if (x) pid = x; else ss.setItem('cg:dev:pid', pid); } catch (e) { /* */ }
        state.player = { id: pid, name: lget('cg:dev:name'), avatar: null, guest: true, signedIn: false };
        var wanted = [];
        try { var q = new URLSearchParams(window.location.search).get('lang'); if (q) wanted.push(q); } catch (e) { /* */ }
        var saved = lget('cg:dev:lang:' + state.game.slug); if (saved) wanted.push(saved);
        if (typeof navigator !== 'undefined') wanted = wanted.concat(navigator.languages || [navigator.language]);
        return setLang(pick(state.i18n.supported, state.i18n.def, wanted));
      }).then(function () {
        state.ready = true;
        if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function () { emit(document.hidden ? 'pause' : 'resume', {}); });
        emit('ready', api.context);
        return api.context;
      });
    return initP;
  }

  var api = {
    version: '1.0.0-lite', lite: true, init: init, ready: function () { return init().then(function () { return true; }); }, on: on, off: off,
    get env() { return state.env; }, get isReady() { return state.ready; }, get game() { return state.game; }, get multiplayer() { return state.multiplayer; },
    get context() { return { env: state.env, player: player.info, lang: state.i18n.lang, game: state.game, multiplayer: state.multiplayer, features: state.features }; },
    player: player, i18n: i18n, t: function (k, v) { return i18n.t(k, v); }, storage: storage, save: save, scores: scores, achievements: achievements, rooms: rooms, ui: ui,
  };
  return api;
});
