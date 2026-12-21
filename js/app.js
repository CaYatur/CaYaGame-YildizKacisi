/* Yıldız Kaçışı: uygulama. Menüler, oyun döngüsü, kayıt, skor, başarım ve çevrimiçi yarış akışı. */
(function (root) {
  'use strict';
  var YK = root.YK, D = YK.Data, Sim = YK.Sim, P = YK.Progress, Rng = YK.Rng;
  var SDK = root.CaYaGame;
  var $ = function (s, r) { return (r || document).querySelector(s); };

  var app = {
    screen: 'title', prog: P.fresh(), settings: null, world: null, run: null, paused: false,
    last: 0, acc: 0, race: null, toastT: null, prevScreen: 'title',
  };
  var DEFAULT_SETTINGS = { music: 0.55, sfx: 0.8, reduced: 'auto', shake: true, autofire: true, touch: 'auto', sens: 1.35 };

  function t(k, v) { return SDK.t(k, v); }
  function num(n) { return SDK.i18n.number(Math.round(n)); }
  function reducedMotion() {
    var s = app.settings.reduced;
    if (s === 'on') return true; if (s === 'off') return false;
    return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // ----------------------------------------------------------- küçük DOM yardımcısı
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) { if (c === null || c === undefined || c === false) return; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function btn(label, onClick, cls, attrs) {
    var a = attrs || {}; a.class = 'btn ' + (cls || ''); a.type = 'button';
    a.onclick = function (e) { YK.Audio.play('click'); onClick(e); };
    return h('button', a, [label]);
  }
  function stars(n, max) { var s = ''; for (var i = 0; i < (max || 3); i++) s += i < n ? '★' : '☆'; return s; }
  function toast(text) {
    var el = $('#toast'); el.textContent = text; el.classList.add('show');
    clearTimeout(app.toastT); app.toastT = setTimeout(function () { el.classList.remove('show'); }, 2600);
    if (SDK.env === 'hub') SDK.ui.toast(text);
  }

  // ----------------------------------------------------------- kayıt
  var saveTimer = null;
  function persist(now) {
    clearTimeout(saveTimer);
    var go = function () {
      var data = JSON.parse(JSON.stringify(app.prog));
      SDK.storage.set('progress', data).catch(function () {});
      SDK.save.store('default', data).catch(function () {});
    };
    if (now) go(); else saveTimer = setTimeout(go, 400);
  }
  function saveSettings() { SDK.storage.set('settings', app.settings).catch(function () {}); applySettings(); }
  function applySettings() {
    var s = app.settings;
    YK.Audio.setVolume('music', s.music); YK.Audio.setVolume('sfx', s.sfx);
    YK.Render.setOptions({ reduced: reducedMotion(), shake: s.shake });
    YK.Input.setOptions({ autofire: s.autofire, sensitivity: s.sens });
    document.documentElement.classList.toggle('reduced', reducedMotion());
    updateTouchVisibility();
  }
  function updateTouchVisibility() {
    var s = app.settings.touch, coarse = root.matchMedia && root.matchMedia('(pointer: coarse)').matches;
    var show = app.screen === 'play' && !app.paused && (s === 'on' || (s === 'auto' && (coarse || YK.Input.touchUsed)));
    $('#touch').classList.toggle('show', !!show);
  }

  // ----------------------------------------------------------- ekranlar
  function show(name, data) {
    if (name !== app.screen && ['pause', 'results', 'play'].indexOf(app.screen) < 0) app.prevScreen = app.screen;
    app.screen = name;
    var ui = $('#ui');
    ui.innerHTML = '';
    ui.className = 'ui screen-' + name;
    var fn = SCREENS[name];
    if (fn) { var node = fn(data || {}); if (node) ui.appendChild(node); }
    ui.classList.toggle('hidden', name === 'play');
    YK.Input.capture = name === 'play';
    updateTouchVisibility();
    var first = ui.querySelector('[data-focus]') || ui.querySelector('button:not([disabled]), input, select');
    if (first && name !== 'play') try { first.focus({ preventScroll: true }); } catch (e) { /* */ }
    if (name !== 'play' && name !== 'pause' && name !== 'countdown') YK.Audio.music('menu');
  }
  function topbar(title, back) {
    return h('div', { class: 'topbar' }, [
      back !== false ? btn('← ' + t('ui.back'), function () { show(back || 'title'); }, 'ghost small', { 'data-back': '1' }) : h('span'),
      h('h2', { text: title }),
      h('div', { class: 'dust', title: t('ui.dust') }, ['✦ ', num(app.prog.dust)]),
    ]);
  }

  var SCREENS = {};

  SCREENS.title = function () {
    var p = app.prog, name = SDK.player.name;
    var daily = Rng.dailySeed();
    var modes = h('div', { class: 'menu-grid' }, [
      btn(h('span', {}, [h('b', { text: t('menu.campaign') }), h('small', { text: t('menu.campaignSub', { stars: P.totalStars(p), max: D.LEVELS.length * 3 }) })]), function () { show('campaign'); }, 'primary big', { 'data-focus': '1' }),
      btn(h('span', {}, [h('b', { text: t('menu.endless') }), h('small', { text: p.best.endless ? t('menu.best', { score: num(p.best.endless) }) : t('menu.endlessSub') })]), function () { startRun({ mode: 'endless' }); }, 'big'),
      btn(h('span', {}, [h('b', { text: t('menu.daily') }), h('small', { text: p.best.daily.key === daily.key && p.best.daily.score ? t('menu.best', { score: num(p.best.daily.score) }) : t('menu.dailySub') })]), function () { show('daily'); }, 'big'),
      btn(h('span', {}, [h('b', { text: t('menu.bossrush') }), h('small', { text: p.best.bossrush ? t('menu.bestTime', { time: YK.Render.fmtTime(p.best.bossrush / 1000) }) : t('menu.bossrushSub') })]), function () { startRun({ mode: 'bossrush' }); }, 'big', { disabled: p.stats.bosses.length ? null : true, title: p.stats.bosses.length ? null : t('menu.bossrushLocked') }),
      btn(h('span', {}, [h('b', { text: t('menu.multi') }), h('small', { text: t('menu.multiSub') })]), function () { show('multi'); }, 'big'),
      btn(h('span', {}, [h('b', { text: t('menu.hangar') }), h('small', { text: t('menu.hangarSub') })]), function () { show('hangar'); }, 'big'),
    ]);
    var lower = h('div', { class: 'row wrap center' }, [
      btn(t('menu.howto'), function () { show('howto'); }, 'ghost'),
      btn(t('menu.boards'), function () { show('boards'); }, 'ghost'),
      btn(t('menu.achievements') + ' · ' + p.ach.length + '/' + D.ACHIEVEMENTS.length, function () { show('achievements'); }, 'ghost'),
      btn(t('menu.settings'), function () { show('settings'); }, 'ghost'),
    ]);
    return h('div', { class: 'panel title' }, [
      h('div', { class: 'logo' }, [h('div', { class: 'logo-mark' }), h('h1', { text: t('game.title') }), h('p', { class: 'tagline', text: t('game.tagline') })]),
      modes, lower,
      h('div', { class: 'foot' }, [
        h('span', { text: name ? t('ui.pilot', { name: name }) : t('ui.guest') }),
        SDK.env !== 'hub' || SDK.player.signedIn ? null : btn(t('ui.signIn'), function () { SDK.ui.signIn(); }, 'ghost small'),
        langSelect(),
      ]),
    ]);
  };

  function langSelect() {
    var sel = h('select', { class: 'lang', 'aria-label': t('settings.language'), onchange: function () { SDK.i18n.set(sel.value).then(function () { show(app.screen); }); } },
      SDK.i18n.languages.map(function (l) { return h('option', { value: l, selected: l === SDK.i18n.lang ? true : null, text: SDK.i18n.name(l) }); }));
    return sel;
  }

  SCREENS.campaign = function () {
    var p = app.prog;
    var wrap = h('div', { class: 'sectors' });
    for (var s = 0; s < 5; s++) {
      var sec = D.SECTORS[s];
      var levels = D.LEVELS.filter(function (l) { return l.sector === s; });
      var got = levels.reduce(function (n, l) { return n + ((p.levels[l.id] || {}).stars || 0); }, 0);
      var nodes = levels.map(function (l) {
        var open = P.isUnlocked(p, l.id), rec = p.levels[l.id] || { stars: 0, best: 0 };
        return btn(h('span', {}, [h('b', { text: l.boss ? '◆' : String(l.index + 1) }), h('small', { text: open ? stars(rec.stars) : '🔒' })]),
          function () { show('level', { id: l.id }); }, 'node' + (l.boss ? ' boss' : '') + (rec.stars ? ' done' : ''), { disabled: open ? null : true, 'aria-label': t('campaign.levelAria', { id: l.id }) });
      });
      wrap.appendChild(h('section', { class: 'sector', style: '--sec:' + sec.accent }, [
        h('div', { class: 'sector-head' }, [h('h3', { text: t('sector.' + s + '.name') }), h('span', { class: 'muted', text: got + '/15 ★' })]),
        h('p', { class: 'muted small', text: t('sector.' + s + '.desc') }),
        h('div', { class: 'nodes' }, nodes),
      ]));
    }
    return h('div', { class: 'panel wide' }, [topbar(t('menu.campaign')), wrap]);
  };

  SCREENS.level = function (d) {
    var l = D.LEVELS[P.levelIndex(d.id)], rec = app.prog.levels[l.id] || { stars: 0, best: 0 };
    var coop = { on: false, ship: 'serce' };
    var shipSel = h('select', { class: 'p2ship', onchange: function () { coop.ship = shipSel.value; } }, app.prog.ships.map(function (s) { return h('option', { value: s, text: t('ship.' + s + '.name') }); }));
    var p2 = h('label', { class: 'check' }, [h('input', { type: 'checkbox', onchange: function (e) { coop.on = e.target.checked; shipRow.classList.toggle('hidden', !coop.on); } }), ' ' + t('level.coop')]);
    var shipRow = h('div', { class: 'row hidden' }, [h('span', { class: 'muted', text: t('level.p2ship') }), shipSel]);
    return h('div', { class: 'panel' }, [
      topbar(t('level.title', { id: l.id }), 'campaign'),
      h('div', { class: 'level-card', style: '--sec:' + D.SECTORS[l.sector].accent }, [
        h('h3', { text: l.boss ? t('boss.' + l.boss + '.name') : t('sector.' + l.sector + '.name') + ' · ' + (l.index + 1) }),
        h('p', { class: 'muted', text: l.boss ? t('boss.' + l.boss + '.desc') : t('level.desc', { dist: num(l.distance) }) }),
        h('div', { class: 'stats3' }, [
          h('div', {}, [h('small', { text: t('level.stars') }), h('b', { class: 'gold', text: stars(rec.stars) })]),
          h('div', {}, [h('small', { text: t('level.best') }), h('b', { text: num(rec.best) })]),
          h('div', {}, [h('small', { text: t('level.target') }), h('b', { text: num(l.target) })]),
        ]),
        h('ul', { class: 'goals' }, [h('li', { text: '★ ' + t('level.goal1') }), h('li', { text: '★ ' + t('level.goal2', { score: num(l.target) }) }), h('li', { text: '★ ' + t('level.goal3') })]),
        h('p', { class: 'muted small', text: t('level.ship', { ship: t('ship.' + app.prog.ship + '.name') }) }),
        p2, shipRow,
      ]),
      h('div', { class: 'row center' }, [
        btn(t('menu.hangar'), function () { show('hangar'); }, 'ghost'),
        btn(t('level.start'), function () { startRun({ mode: 'campaign', levelId: l.id, coop: coop.on, p2ship: coop.ship }); }, 'primary', { 'data-focus': '1' }),
      ]),
    ]);
  };

  SCREENS.hangar = function () {
    var p = app.prog;
    var ships = h('div', { class: 'ships' }, D.SHIP_ORDER.map(function (id) {
      var sh = D.SHIPS[id], owned = p.ships.indexOf(id) >= 0, sel = p.ship === id, can = P.canBuyShip(p, id);
      var cv = h('canvas', { class: 'ship-prev', width: 160, height: 160 });
      setTimeout(function () { YK.Render.drawShipTo(cv, id, sh.color, sh.trim); }, 0);
      var statRow = function (label, v, max) { return h('div', { class: 'stat' }, [h('small', { text: label }), h('i', { style: '--v:' + Math.min(1, v / max) })]); };
      var action;
      if (sel) action = h('span', { class: 'tag', text: t('hangar.selected') });
      else if (owned) action = btn(t('hangar.select'), function () { p.ship = id; p.updatedAt = Date.now(); persist(); show('hangar'); }, 'small');
      else if (can.reason === 'locked') action = h('span', { class: 'tag muted', text: t('hangar.lockedUntil', { sector: t('sector.' + sh.unlockSector + '.name') }) });
      else action = btn(t('hangar.buy', { cost: num(sh.cost) }), function () {
        var r = P.buyShip(p, id);
        if (r.ok) { YK.Audio.play('buy'); afterPurchase(); show('hangar'); } else { YK.Audio.play('deny'); toast(t('hangar.noDust')); }
      }, 'small primary', { disabled: can.ok ? null : true });
      return h('div', { class: 'ship-card' + (sel ? ' sel' : ''), style: '--c:' + sh.color }, [
        cv, h('h3', { text: t('ship.' + id + '.name') }), h('p', { class: 'muted small', text: t('ship.' + id + '.desc') }),
        statRow(t('hangar.stat.hull'), sh.hull, 150), statRow(t('hangar.stat.shield'), sh.shield, 90), statRow(t('hangar.stat.speed'), sh.speed, 440), statRow(t('hangar.stat.energy'), sh.energy, 120),
        h('div', { class: 'row center' }, [action]),
      ]);
    }));
    var ups = h('div', { class: 'upgrades' }, D.UPGRADES.map(function (u) {
      var lv = p.upgrades[u.id], cost = D.upgradeCost(u.id, lv);
      var pips = h('span', { class: 'pips' }); for (var i = 0; i < D.UPGRADE_MAX; i++) pips.appendChild(h('i', { class: i < lv ? 'on' : '' }));
      return h('div', { class: 'up' }, [
        h('div', {}, [h('b', { text: t('upgrade.' + u.id + '.name') }), h('small', { class: 'muted', text: t('upgrade.' + u.id + '.desc') })]),
        pips,
        cost === null ? h('span', { class: 'tag', text: t('hangar.max') }) : btn('✦ ' + num(cost), function () {
          var r = P.buyUpgrade(p, u.id);
          if (r.ok) { YK.Audio.play('buy'); afterPurchase(); show('hangar'); } else { YK.Audio.play('deny'); toast(t('hangar.noDust')); }
        }, 'small' + (p.dust >= cost ? ' primary' : ''), { disabled: p.dust >= cost ? null : true }),
      ]);
    }));
    return h('div', { class: 'panel wide' }, [topbar(t('menu.hangar'), app.prevScreen === 'level' ? 'campaign' : 'title'), ships, h('h3', { class: 'sub', text: t('hangar.upgrades') }), ups]);
  };
  function afterPurchase() {
    var news = P.checkStanding(app.prog);
    news.forEach(unlockAch);
    persist(true);
  }

  SCREENS.daily = function () {
    var d = Rng.dailySeed(), muts = dailyMutators(d.seed), best = app.prog.best.daily.key === d.key ? app.prog.best.daily.score : 0;
    return h('div', { class: 'panel' }, [
      topbar(t('menu.daily')),
      h('p', { class: 'muted', text: t('daily.intro') }),
      h('div', { class: 'mutators' }, muts.map(function (m) { return h('div', { class: 'mut' }, [h('b', { text: t('mutator.' + m + '.name') }), h('small', { class: 'muted', text: t('mutator.' + m + '.desc') })]); })),
      h('p', { text: t('daily.date', { date: d.key }) + (best ? ' · ' + t('menu.best', { score: num(best) }) : '') }),
      h('div', { class: 'row center' }, [btn(t('daily.start'), function () { startRun({ mode: 'daily', seed: d.seed, mutators: muts, dailyKey: d.key }); }, 'primary', { 'data-focus': '1' })]),
    ]);
  };
  function dailyMutators(seed) {
    var r = new Rng.Rng(seed ^ 0x5bd1e995), pool = D.MUTATORS.slice(), out = [];
    while (out.length < 2) out.push(pool.splice(r.int(0, pool.length - 1), 1)[0]);
    return out;
  }

  SCREENS.multi = function () {
    return h('div', { class: 'panel' }, [
      topbar(t('menu.multi')),
      h('div', { class: 'menu-grid two' }, [
        btn(h('span', {}, [h('b', { text: t('multi.coop') }), h('small', { text: t('multi.coopSub') })]), function () { show('coop'); }, 'big', { 'data-focus': '1' }),
        btn(h('span', {}, [h('b', { text: t('multi.online') }), h('small', { text: t('multi.onlineSub') })]), function () { show('online'); }, 'big'),
      ]),
    ]);
  };
  SCREENS.coop = function () {
    var p2 = { ship: app.prog.ships[1] || 'serce' };
    var sel = h('select', { onchange: function () { p2.ship = sel.value; } }, app.prog.ships.map(function (s) { return h('option', { value: s, selected: s === p2.ship ? true : null, text: t('ship.' + s + '.name') }); }));
    return h('div', { class: 'panel' }, [
      topbar(t('multi.coop'), 'multi'),
      h('p', { class: 'muted', text: t('coop.intro') }),
      h('div', { class: 'keys' }, [h('div', {}, [h('b', { text: t('coop.p1') }), h('small', { text: t('coop.p1keys') })]), h('div', {}, [h('b', { text: t('coop.p2') }), h('small', { text: t('coop.p2keys') })])]),
      h('div', { class: 'row center' }, [h('span', { class: 'muted', text: t('level.p2ship') }), sel]),
      h('div', { class: 'row center wrap' }, [
        btn(t('coop.campaign'), function () { app.coopNext = { ship: p2.ship }; toast(t('coop.pickLevel')); show('campaign'); }, ''),
        btn(t('menu.endless'), function () { startRun({ mode: 'endless', coop: true, p2ship: p2.ship }); }, 'primary', { 'data-focus': '1' }),
        btn(t('menu.bossrush'), function () { startRun({ mode: 'bossrush', coop: true, p2ship: p2.ship }); }, '', { disabled: app.prog.stats.bosses.length ? null : true }),
      ]),
    ]);
  };

  // ----------------------------------------------------------- çevrimiçi
  function ensureRace() {
    if (app.race) return app.race;
    app.race = YK.Net.createRace(SDK, {
      onLobby: function () { if (app.screen === 'online' || app.screen === 'results') show(app.screen); },
      onStart: function (d) { startRun({ mode: 'race', seed: d.seed, timeLimit: d.timeLeft }); },
      onUpdate: function () { updateRaceBar(); },
      onEnd: function (ranking) { raceEnded(ranking); },
      onLeave: function (name) { toast(t('online.playerLeft', { name: name })); },
      onReconnect: function (name) { toast(t('online.reconnected', { name: name })); },
      onHost: function (name) { toast(t('online.hostChanged', { name: name })); },
    });
    return app.race;
  }
  function enterRoom() {
    var r = ensureRace();
    r.enterRoom(SDK.player.name || t('ui.pilotFallback'), app.prog.ship);
    show('online');
  }
  function roomError(e) { toast(t('online.error', { code: (e && (e.code || e.message)) || '?' })); }
  SCREENS.online = function () {
    var r = ensureRace();
    if (!SDK.rooms.inRoom) {
      var code = h('input', { class: 'code', maxlength: 8, placeholder: t('online.codePh'), 'aria-label': t('online.codePh') });
      var nameIn = SDK.player.signedIn ? null : h('input', { class: 'name', maxlength: 24, value: SDK.player.name || '', placeholder: t('online.namePh'), 'aria-label': t('online.namePh') });
      var withName = function (fn) {
        if (!nameIn || nameIn.value.trim() === (SDK.player.name || '')) return fn();
        return SDK.player.setName(nameIn.value.trim()).then(fn, function () { toast(t('online.badName')); });
      };
      var busy = function (p) { return p.then(enterRoom, roomError); };
      return h('div', { class: 'panel' }, [
        topbar(t('multi.online'), 'multi'),
        h('p', { class: 'muted', text: t('online.intro', { s: D.RACE_SECONDS / 60 }) }),
        nameIn ? h('label', { class: 'field' }, [h('span', { text: t('online.name') }), nameIn]) : null,
        h('div', { class: 'row center wrap' }, [
          btn(t('online.quick'), function () { withName(function () { return busy(SDK.rooms.quickJoin({ mode: 'race' })); }); }, 'primary', { 'data-focus': '1' }),
          btn(t('online.create'), function () { withName(function () { return busy(SDK.rooms.create({ private: true, maxPlayers: 4, mode: 'race' })); }); }, ''),
          SDK.env === 'hub' ? btn(t('online.lobby'), function () { withName(function () { return SDK.rooms.openLobby().then(function () { if (SDK.rooms.inRoom) enterRoom(); }, roomError); }); }, '') : null,
        ]),
        h('div', { class: 'row center' }, [code, btn(t('online.join'), function () { var c = code.value.trim(); if (!c) return; withName(function () { return busy(SDK.rooms.join(c)); }); }, '')]),
        SDK.env !== 'hub' ? h('p', { class: 'muted small', text: t('online.localNote') }) : null,
      ]);
    }
    var roster = r.roster();
    var activeCount = roster.filter(function (p) { return p.connected; }).length;
    return h('div', { class: 'panel' }, [
      topbar(t('online.room'), false),
      h('div', { class: 'roomcode' }, [h('small', { text: t('online.code') }), h('b', { text: SDK.rooms.code || '—' })]),
      h('ul', { class: 'roster' }, roster.map(function (p) {
        var meta = t('ship.' + p.ship + '.name') + (p.host ? ' · ' + t('online.host') : '') + (!p.connected ? ' · ' + t('online.disconnected') : '');
        var rep = !p.me ? reportButton(p) : null;
        return h('li', { class: (p.me ? 'me' : '') + (!p.connected ? ' off' : '') }, [h('span', { class: 'dot', style: '--c:' + D.SHIPS[p.ship].color }), h('b', { text: p.name }), h('small', { class: 'muted', text: meta }), rep]);
      })),
      h('p', { class: 'muted small', text: activeCount < 2 ? t('online.waiting') : t('online.ready', { n: activeCount }) }),
      h('div', { class: 'row center' }, [
        btn(t('online.leave'), function () { r.leave().then(function () { show('online'); }); }, 'ghost'),
        r.isHost ? btn(t('online.start'), function () { if (!r.start()) toast(t('online.notHost')); }, 'primary', { disabled: activeCount < 2 ? true : null, 'data-focus': '1' }) : h('span', { class: 'tag', text: t('online.waitHost') }),
      ]),
    ]);
  };
  /** Bildir: ilk basış onay ister (4 sn), ikinci basış bildirir. Site, not verilmeyince nedeni oyuncuya sorar. */
  function reportButton(p) {
    var isArmed = function () { return app.reportArmed && app.reportArmed.id === p.id && app.reportArmed.until > Date.now(); };
    return btn(isArmed() ? t('online.reportSure') : t('online.report'), function (e) {
      var b = e && (e.currentTarget || e.target);
      if (!isArmed()) {
        app.reportArmed = { id: p.id, until: Date.now() + 4000 };
        if (b) { b.textContent = t('online.reportSure'); b.classList.add('armed'); }
        return;
      }
      app.reportArmed = null;
      if (b) { b.textContent = t('online.report'); b.classList.remove('armed'); }
      app.race.report(p.id).then(function (res) { toast(res === false ? t('online.reportFail') : t('online.reported', { name: p.name })); });
    }, 'report-btn' + (isArmed() ? ' armed' : ''), { 'aria-label': t('online.reportAria', { name: p.name }), 'data-report-id': p.id });
  }
  function updateRaceBar() {
    var bar = $('#racebar');
    if (!app.race || !app.world || app.world.mode !== 'race') { bar.classList.remove('show'); return; }
    var me = app.world;
    var list = app.race.ghosts().concat([{ name: t('online.you'), score: me.score, me: true, alive: me.players[0].alive }]).sort(function (a, b) { return b.score - a.score; });
    bar.innerHTML = '';
    list.forEach(function (p, i) {
      var rep = !p.me && p.id ? reportButton(p) : null;
      bar.appendChild(h('div', { class: (p.me ? 'me ' : '') + (p.alive === false ? 'out' : '') }, [h('span', { text: (i + 1) + '. ' + p.name + (p.connected === false ? ' (' + t('online.disconnected') + ')' : '') }), h('b', { text: num(p.score) }), rep]));
    });
    bar.classList.add('show');
  }
  function raceEnded(ranking) {
    var meR = ranking.filter(function (x) { return x.me; })[0];
    var win = meR && meR.rank === 1 && ranking.length > 1;
    if (app.pendingRace) {
      var pr = app.pendingRace; app.pendingRace = null;
      finishResult(pr.result, { raceWin: win, ranking: ranking });
    }
  }

  SCREENS.boards = function (d) {
    var board = d.board || 'endless';
    var list = h('ol', { class: 'board' }, [h('li', { class: 'muted', text: t('ui.loading') })]);
    var fmt = function (v) { return board === 'bossrush' ? YK.Render.fmtTime(v / 1000) + '.' + String(Math.floor(v % 1000 / 10)).padStart(2, '0') : num(v); };
    SDK.scores.top(board, { limit: 10 }).then(function (res) {
      list.innerHTML = '';
      (res.top || []).forEach(function (row) { list.appendChild(h('li', { class: res.me && res.me.rank === row.rank ? 'me' : '' }, [h('span', { text: row.rank + '. ' + (row.name || '—') }), h('b', { text: fmt(row.score) })])); });
      if (!res.top || !res.top.length) list.appendChild(h('li', { class: 'muted', text: res.local ? t('boards.local') : t('boards.empty') }));
      var mine = localBest(board);
      if (mine) list.appendChild(h('li', { class: 'me' }, [h('span', { text: t('boards.yours') }), h('b', { text: fmt(mine) })]));
    }, function () { list.innerHTML = ''; list.appendChild(h('li', { class: 'muted', text: t('boards.error') })); });
    return h('div', { class: 'panel' }, [
      topbar(t('menu.boards')),
      h('div', { class: 'tabs' }, D.BOARDS.map(function (b) { return btn(t('board.' + b.id), function () { show('boards', { board: b.id }); }, board === b.id ? 'tab on' : 'tab'); })),
      list,
    ]);
  };
  function localBest(board) {
    var p = app.prog;
    return board === 'endless' ? p.best.endless : board === 'daily' ? p.best.daily.score : board === 'bossrush' ? p.best.bossrush : board === 'stars' ? P.totalStars(p) : p.stats.raceWins;
  }

  SCREENS.achievements = function () {
    return h('div', { class: 'panel wide' }, [
      topbar(t('menu.achievements')),
      h('div', { class: 'achs' }, D.ACHIEVEMENTS.map(function (id) {
        var got = app.prog.ach.indexOf(id) >= 0, hidden = !got && D.HIDDEN_ACHIEVEMENTS.indexOf(id) >= 0;
        return h('div', { class: 'ach' + (got ? ' got' : '') }, [h('span', { class: 'medal', text: got ? '✦' : '·' }), h('div', {}, [h('b', { text: hidden ? '???' : t('ach.' + id + '.name') }), h('small', { class: 'muted', text: hidden ? t('ach.hidden') : t('ach.' + id + '.desc') })])]);
      })),
    ]);
  };

  SCREENS.howto = function () {
    var rows = ['move', 'boost', 'dash', 'bomb', 'pause'].map(function (k) { return h('tr', {}, [h('td', { text: t('howto.' + k) }), h('td', { text: t('howto.key.' + k) }), h('td', { text: t('howto.pad.' + k) }), h('td', { text: t('howto.touch.' + k) })]); });
    return h('div', { class: 'panel wide' }, [
      topbar(t('menu.howto'), app.pauseView ? 'pause' : 'title'),
      h('div', { class: 'howto' }, ['wave', 'graze', 'mult', 'dust', 'stars'].map(function (k) { return h('div', { class: 'tip' }, [h('b', { text: t('howto.' + k + '.t') }), h('p', { class: 'muted', text: t('howto.' + k + '.d') })]); })),
      h('table', { class: 'controls' }, [h('thead', {}, [h('tr', {}, [h('th', { text: '' }), h('th', { text: t('howto.keyboard') }), h('th', { text: t('howto.gamepad') }), h('th', { text: t('howto.touchT') })])]), h('tbody', {}, rows)]),
      h('div', { class: 'pw' }, D.POWERUPS.map(function (k) { return h('span', { class: 'pill', style: '--c:' + D.POWER_COLORS[k] }, [h('b', { text: t('power.' + k) }), ' ', h('small', { text: t('powerDesc.' + k) })]); })),
    ]);
  };

  SCREENS.settings = function () {
    var s = app.settings;
    var range = function (key, label) {
      var el = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s[key], oninput: function () { s[key] = +el.value; saveSettings(); } });
      return h('label', { class: 'field' }, [h('span', { text: label }), el]);
    };
    var choice = function (key, label, opts) {
      var el = h('select', { onchange: function () { s[key] = el.value === 'true' ? true : el.value === 'false' ? false : el.value; saveSettings(); } }, opts.map(function (o) { return h('option', { value: String(o), selected: String(s[key]) === String(o) ? true : null, text: t('settings.opt.' + o) }); }));
      return h('label', { class: 'field' }, [h('span', { text: label }), el]);
    };
    var sens = h('input', { type: 'range', min: 0.7, max: 2.2, step: 0.05, value: s.sens, oninput: function () { s.sens = +sens.value; saveSettings(); } });
    return h('div', { class: 'panel' }, [
      topbar(t('menu.settings')),
      h('label', { class: 'field' }, [h('span', { text: t('settings.language') }), langSelect()]),
      range('music', t('settings.music')), range('sfx', t('settings.sfx')),
      choice('reduced', t('settings.reduced'), ['auto', 'on', 'off']),
      choice('shake', t('settings.shake'), [true, false]),
      choice('autofire', t('settings.autofire'), [true, false]),
      choice('touch', t('settings.touch'), ['auto', 'on', 'off']),
      h('label', { class: 'field' }, [h('span', { text: t('settings.sens') }), sens]),
      h('div', { class: 'row center' }, [
        SDK.env === 'hub' ? btn(t('settings.fullscreen'), function () { SDK.ui.fullscreen(true); }, 'ghost') : null,
        btn(t('settings.reset'), function (e) {
          // site çerçevesinde confirm() kapalı olabilir: iki adımlı onay sayfanın içinde
          var b = e.currentTarget || e.target;
          if (!b.getAttribute('data-armed')) { b.setAttribute('data-armed', '1'); b.textContent = t('settings.resetConfirm'); return; }
          app.prog = P.fresh(); app.prog.updatedAt = Date.now(); persist(true); toast(t('settings.resetDone')); show('title');
        }, 'ghost danger'),
      ]),
    ]);
  };

  SCREENS.pause = function () {
    app.pauseView = null;
    return h('div', { class: 'panel narrow' }, [
      h('h2', { text: t('pause.title') }),
      btn(t('pause.resume'), resume, 'primary', { 'data-focus': '1' }),
      app.world && app.world.mode !== 'race' ? btn(t('pause.restart'), function () { var r = app.run; startRun(r.opts); }, '') : null,
      btn(t('menu.howto'), function () { app.pauseView = 'howto'; show('howto'); }, 'ghost'),
      btn(t('pause.quit'), function () { quitRun(); }, 'ghost danger'),
    ]);
  };

  SCREENS.results = function (d) {
    var r = d.result, news = d.news || { achievements: [], records: [] };
    var kids = [h('h2', { class: r.win ? 'win' : 'lose', text: d.title })];
    if (r.mode === 'campaign' && r.win) {
      var st = h('div', { class: 'bigstars' });
      for (var i = 0; i < 3; i++) st.appendChild(h('span', { class: i < r.stars ? 'on' : '', style: '--i:' + i, text: '★' }));
      kids.push(st);
      if (r.win) setTimeout(function () { for (var j = 0; j < r.stars; j++) (function (j) { setTimeout(function () { YK.Audio.play('star', j); }, 300 + j * 250); })(j); }, 0);
    }
    if (d.ranking) {
      kids.push(h('ol', { class: 'board' }, d.ranking.map(function (x) { return h('li', { class: x.me ? 'me' : '' }, [h('span', { text: x.rank + '. ' + x.name }), h('b', { text: num(x.score) })]); })));
    }
    kids.push(h('div', { class: 'stats3' }, [
      h('div', {}, [h('small', { text: t('results.score') }), h('b', { text: num(r.score) })]),
      h('div', {}, [h('small', { text: r.mode === 'bossrush' ? t('results.time') : t('results.dust') }), h('b', { class: 'gold', text: r.mode === 'bossrush' ? YK.Render.fmtTime(r.time) : '✦ ' + num(r.dust) })]),
      h('div', {}, [h('small', { text: t('results.kills') }), h('b', { text: num(r.kills) })]),
    ]));
    var lines = [];
    if (r.bonus) lines.push(t('results.bonus', { n: num(r.bonus) }));
    if (r.stats.grazes) lines.push(t('results.grazes', { n: num(r.stats.grazes) }));
    lines.push(t('results.maxMult', { n: r.maxMult }));
    news.records.forEach(function (k) { lines.push('🏆 ' + t('results.record.' + k)); });
    kids.push(h('p', { class: 'muted', text: lines.join(' · ') }));
    if (news.achievements.length) kids.push(h('div', { class: 'newach' }, news.achievements.map(function (a) { return h('span', { class: 'pill', style: '--c:#fbbf24' }, ['✦ ' + t('ach.' + a + '.name')]); })));
    var buttons = [];
    if (r.mode === 'race') {
      if (app.race && app.race.isHost) buttons.push(btn(t('online.again'), function () { app.race.backToLobby(); show('online'); }, 'primary', { 'data-focus': '1' }));
      else buttons.push(btn(t('online.toRoom'), function () { show('online'); }, 'primary', { 'data-focus': '1' }));
      buttons.push(btn(t('online.leave'), function () { app.race.leave().then(function () { show('title'); }); }, 'ghost'));
    } else {
      var next = r.mode === 'campaign' && r.win ? D.LEVELS[P.levelIndex(r.level) + 1] : null;
      if (next) buttons.push(btn(t('results.next'), function () { show('level', { id: next.id }); }, 'primary', { 'data-focus': '1' }));
      buttons.push(btn(t('results.retry'), function () { startRun(app.run.opts); }, next ? '' : 'primary', next ? null : { 'data-focus': '1' }));
      if (r.mode === 'campaign') buttons.push(btn(t('menu.hangar'), function () { show('hangar'); }, 'ghost'));
      buttons.push(btn(t('results.menu'), function () { show(r.mode === 'campaign' ? 'campaign' : 'title'); }, 'ghost'));
    }
    kids.push(h('div', { class: 'row center wrap' }, buttons));
    return h('div', { class: 'panel narrow results' }, kids);
  };

  SCREENS.countdown = function (d) { return h('div', { class: 'countdown', text: String(d.n) }); };
  SCREENS.play = function () { return null; };

  // ----------------------------------------------------------- oyun akışı
  function startRun(opts) {
    YK.Audio.unlock();
    if (app.coopNext && opts.mode === 'campaign' && !opts.coop) { opts.coop = true; opts.p2ship = app.coopNext.ship; }
    app.coopNext = null;
    var players = [{ ship: app.prog.ship, upgrades: app.prog.upgrades }];
    if (opts.coop && opts.mode !== 'race') players.push({ ship: opts.p2ship || 'serce', upgrades: app.prog.upgrades });
    var w = Sim.createWorld({ mode: opts.mode, levelId: opts.levelId, seed: opts.seed, mutators: opts.mutators, players: players, timeLimit: opts.timeLimit });
    app.world = w; app.run = { opts: opts, bossTypes: [], sector: -1, dustChain: 0, dustT: 0, theme: null };
    app.paused = false; app.acc = 0;
    YK.Input.setOptions({ coop: players.length > 1, scale: YK.Render.field.s });
    YK.Input.flush();
    YK.Render.clear();
    var sector = w.level ? w.level.sector : 0;
    YK.Render.setSector(sector);
    if (w.level) YK.Render.banner(w.level.boss ? t('boss.' + w.level.boss + '.name') : t('sector.' + sector + '.name'), t('level.title', { id: w.level.id }), D.SECTORS[sector].accent, 2.4);
    else YK.Render.banner(t('menu.' + (opts.mode === 'race' ? 'race' : opts.mode)), opts.mode === 'daily' ? opts.mutators.map(function (m) { return t('mutator.' + m + '.name'); }).join(' · ') : '', '#f9a8d4', 2.4);
    if (opts.mode === 'race') {
      app.race.racing();
      countdown(3, function () { show('play'); });
    } else show('play');
    setMusic();
  }
  function countdown(n, done) {
    show('countdown', { n: n });
    app.paused = true;
    var tick = function () {
      n--;
      if (n <= 0) { app.paused = false; done(); return; }
      YK.Audio.play('click'); show('countdown', { n: n }); setTimeout(tick, 800);
    };
    YK.Audio.play('click'); setTimeout(tick, 800);
  }
  function setMusic() {
    var w = app.world; if (!w) return;
    var sector = w.level ? w.level.sector : Math.min(4, Math.floor(Sim.difficulty(w) / 1.1));
    var theme = w.boss || w.bossPending ? 'boss' : 's' + (sector + 1);
    if (theme !== app.run.theme) { app.run.theme = theme; YK.Audio.music(theme); }
    if (sector !== app.run.sector) { app.run.sector = sector; YK.Render.setSector(sector); }
  }
  function pause() {
    if (!app.world || app.paused || app.world.over || app.screen !== 'play') return;
    if (app.world.mode === 'race') return; // yarışta durdurma yok
    app.paused = true; YK.Audio.suspend(); show('pause');
  }
  function resume() { app.paused = false; YK.Audio.resume(); YK.Input.flush(); show('play'); app.last = performance.now(); }
  function quitRun() {
    var w = app.world;
    app.world = null; app.paused = false; YK.Audio.resume();
    if (w && w.mode === 'race' && app.race) { app.race.leave(); }
    $('#racebar').classList.remove('show');
    show(w && w.mode === 'campaign' ? 'campaign' : 'title');
  }

  function soundFor(ev) {
    var A = YK.Audio;
    switch (ev.t) {
      case 'boom': if (ev.boss) A.play('bigboom'); else A.play('boom', ev.s); break;
      case 'hit': A.play('hit'); break;
      case 'phit': A.play(ev.shield ? 'shield' : 'phit'); break;
      case 'power': A.play('power'); break;
      case 'dust': app.run.dustChain = app.run.dustT > 0 ? app.run.dustChain + 1 : 0; app.run.dustT = 0.5; A.play('dust', app.run.dustChain); break;
      case 'bomb': A.play('bomb'); break;
      case 'dash': if (!ev.enemy) A.play('dash'); break;
      case 'graze': A.play('graze'); break;
      case 'warn': A.play('warn'); break;
      case 'bosswarn': A.play('bosswarn'); break;
      case 'boss': A.play('boss'); app.run.bossTypes.push(ev.id); break;
      case 'mult': A.play('mult', ev.v); break;
      case 'snipe': A.play('snipe'); break;
      case 'arm': A.play('arm'); break;
      case 'burn': A.play('burn'); break;
      case 'clear': A.play('win'); break;
    }
  }

  function loop(now) {
    root.requestAnimationFrame(loop);
    var dt = Math.min(0.1, (now - (app.last || now)) / 1000); app.last = now;
    var w = app.world;
    if (YK.Input.anyPad()) padMenu();
    if (w && !app.paused && app.screen === 'play') {
      app.acc += dt;
      var steps = 0;
      while (app.acc >= Sim.DT && steps < 5) {
        var inputs = YK.Input.poll(w.players.length);
        if (inputs.some(function (i) { return i.pause; })) { pause(); break; }
        Sim.step(w, inputs);
        YK.Render.consume(w, w.ev, {});
        for (var i = 0; i < w.ev.length; i++) soundFor(w.ev[i]);
        if (w.players.some(function (p) { return p.alive; }) && w.frame % 4 === 0 && !w.over) { var p0 = w.players[0]; if (p0.alive && inputs[0].fire !== false) YK.Audio.play('shoot', p0.weapon); }
        if (app.race && w.mode === 'race') app.race.tick(Sim.DT, w);
        app.acc -= Sim.DT; steps++;
        if (w.over) { endRun(); break; }
      }
      if (steps >= 5) app.acc = 0;
      if (app.run) { app.run.dustT -= dt; if (w.frame % 30 === 0) setMusic(); }
      if (w.mode === 'race' && w.frame % 10 === 0) updateRaceBar();
    }
    if (app.race) app.race.poll();
    YK.Render.frame(app.screen === 'play' || app.screen === 'pause' || app.screen === 'countdown' || (app.screen === 'results' && w) ? w : null, app.paused ? 0 : dt, { num: num, ghosts: app.race && w && w.mode === 'race' ? app.race.ghosts() : null });
  }

  function endRun() {
    var w = app.world, r = w.result;
    if (w.mode === 'race' && app.race) {
      app.pendingRace = { result: r };
      show('countdown', { n: '…' });
      $('#ui').firstChild.textContent = t('online.waitOthers');
      app.race.finish(r.score);
      return;
    }
    finishResult(r, {});
  }
  function finishResult(r, extra) {
    var w = app.world;
    var news = P.applyResult(app.prog, r, { dailyKey: app.run.opts.dailyKey, bossTypes: app.run.bossTypes, raceWin: extra.raceWin });
    persist(true);
    news.achievements.forEach(unlockAch);
    submitScores(r, extra);
    var title;
    if (r.mode === 'campaign') title = r.win ? t('results.clear') : t('results.fail');
    else if (r.mode === 'race') title = extra.raceWin ? t('results.raceWin') : t('results.raceDone');
    else if (r.mode === 'bossrush') title = r.win ? t('results.rushDone') : t('results.fail');
    else title = t('results.over');
    if (!r.win && r.mode !== 'race' && r.mode !== 'endless' && r.mode !== 'daily') YK.Audio.play('lose');
    else if (r.mode !== 'campaign') YK.Audio.play(r.win || extra.raceWin ? 'win' : 'lose');
    $('#racebar').classList.remove('show');
    show('results', { result: r, news: news, title: title, ranking: extra.ranking });
    void w;
  }
  function submitScores(r, extra) {
    var S = SDK.scores, ignore = function () {};
    if (r.mode === 'endless') S.submit('endless', r.score).catch(ignore);
    if (r.mode === 'daily') S.submit('daily', r.score, { meta: { day: app.run.opts.dailyKey } }).catch(ignore);
    if (r.mode === 'bossrush' && r.win) S.submit('bossrush', Math.round(r.time * 1000)).catch(ignore);
    if (r.mode === 'campaign' && r.win) S.submit('stars', P.totalStars(app.prog)).catch(ignore);
    if (r.mode === 'race' && extra.raceWin) S.submit('race-wins', app.prog.stats.raceWins).catch(ignore);
  }
  function unlockAch(id) {
    SDK.achievements.unlock(id).catch(function () {});
    if (SDK.env !== 'hub') toast('✦ ' + t('ach.unlocked', { name: t('ach.' + id + '.name') }));
  }

  // ----------------------------------------------------------- menüde klavye/kol
  function moveFocus(dir) {
    var list = Array.prototype.slice.call(document.querySelectorAll('#ui button:not([disabled]), #ui select, #ui input'));
    if (!list.length) return;
    var i = list.indexOf(document.activeElement);
    var n = dir === 'up' || dir === 'left' ? i - 1 : i + 1;
    if (i < 0) n = 0;
    n = (n + list.length) % list.length;
    list[n].focus();
  }
  function back() {
    var b = document.querySelector('#ui [data-back]');
    if (app.screen === 'pause') return resume();
    if (app.screen === 'howto' && app.pauseView) { app.pauseView = null; return show('pause'); }
    if (b) b.click();
  }
  function padMenu() {
    var m = YK.Input.padMenu(); if (!m) return;
    if (app.screen === 'play') { if (m.start) pause(); return; }
    if (m.dir) moveFocus(m.dir);
    if (m.ok && document.activeElement && document.activeElement.click) document.activeElement.click();
    if (m.back) back();
    if (m.start && app.screen === 'pause') resume();
  }
  function onKeyDown(e) {
    if (app.screen === 'play') return;
    var tag = (e.target && e.target.tagName) || '';
    if (e.key === 'Escape') { e.preventDefault(); back(); return; }
    if (/input|select/i.test(tag) && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (/select/i.test(tag)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); moveFocus('down'); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); moveFocus('up'); }
  }

  // ----------------------------------------------------------- başlatma
  function start() {
    YK.Render.init($('#game'));
    root.addEventListener('resize', function () { YK.Render.resize(); YK.Input.setOptions({ scale: YK.Render.field.s }); });
    YK.Input.bindTouch($('#game'), { boost: $('#t-boost'), dash: $('#t-dash'), bomb: $('#t-bomb'), pause: $('#t-pause') });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', function () { YK.Audio.unlock(); }, { once: true });
    document.addEventListener('keydown', function () { YK.Audio.unlock(); }, { once: true });
    root.addEventListener('blur', function () { YK.Input.reset(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { YK.Input.reset(); YK.Audio.suspend(); return; }
      if (!app.paused) YK.Audio.resume();
      if (app.race && SDK.rooms.inRoom) { app.race.resync(); updateRaceBar(); }
    });
    SDK.on('pause', function () { YK.Input.reset(); pause(); YK.Audio.suspend(); });
    SDK.on('resume', function () { if (!app.paused) YK.Audio.resume(); if (app.race && SDK.rooms.inRoom) { app.race.resync(); updateRaceBar(); } });
    SDK.on('lang', function () { YK.Render.setOptions({ t: t }); SDK.i18n.apply(); if (app.screen !== 'play') show(app.screen); document.title = t('game.title'); });
    SDK.on('room', function () { if (app.screen === 'online' || app.screen === 'multi' || app.screen === 'title') enterRoom(); });
    var onRoomClosed = function () {
      var wasRace = !!(app.world && app.world.mode === 'race');
      if (app.race) { app.race.phase = 'idle'; }
      if (wasRace || app.screen === 'online') {
        toast(t('online.closed'));
        if (wasRace) { app.world = null; app.run = null; $('#racebar').classList.remove('show'); }
        show('online');
      }
    };
    SDK.on('room-closed', onRoomClosed);
    SDK.on('kicked', onRoomClosed);
    if (root.matchMedia) { var mq = root.matchMedia('(prefers-reduced-motion: reduce)'); if (mq.addEventListener) mq.addEventListener('change', applySettings); }

    SDK.init().then(function () {
      var s = SDK.storage.get('settings', null);
      app.settings = Object.assign({}, DEFAULT_SETTINGS, s && typeof s === 'object' ? s : {});
      YK.Render.setOptions({ t: t });
      applySettings();
      var local = SDK.storage.get('progress', null);
      app.prog = P.normalize(local);
      document.title = t('game.title');
      SDK.i18n.apply();
      show('title');
      SDK.ready();
      // bulut kaydı (girişli oyuncu) gelince birleştir
      return SDK.save.load('default').then(function (res) {
        if (res && res.data) { app.prog = P.merge(app.prog, res.data); persist(); if (app.screen === 'title') show('title'); }
        // yerel başarımları siteyle eşitle
        return SDK.achievements.list().then(function (l) {
          var have = (l && l.unlocked || []).map(function (x) { return x.id; });
          app.prog.ach.forEach(function (a) { if (have.indexOf(a) < 0) SDK.achievements.unlock(a).catch(function () {}); });
        });
      }).catch(function () {});
    }).then(function () {
      // davet bağlantısıyla doğrudan odaya gelindiyse
      if (SDK.rooms.inRoom) enterRoom();
    });
    root.requestAnimationFrame(loop);
  }

  YK.App = { start: start, _app: app, _screens: SCREENS, startRun: startRun, show: show, _loop: loop, _pause: pause, _resume: resume };
})(typeof window !== 'undefined' ? window : globalThis);
