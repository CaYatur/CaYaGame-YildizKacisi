/* Yıldız Kaçışı: uygulama. Menüler, oyun döngüsü, kayıt, skor, başarım ve çevrimiçi yarış akışı. */
(function (root) {
  'use strict';
  var YK = root.YK, D = YK.Data, Sim = YK.Sim, P = YK.Progress, Rng = YK.Rng;
  var SDK = root.CaYaGame;
  var $ = function (s, r) { return (r || document).querySelector(s); };

  var app = {
    screen: 'title', prog: P.fresh(), settings: null, world: null, run: null, paused: false,
    last: 0, acc: 0, race: null, toastT: null, prevScreen: 'title', demo: null,
  };
  // Solda düz yüzey, sağda canlı sahne olan ekranlar
  var SIDE = ['title', 'level', 'daily', 'coop'];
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
  var svg = function (d) { return '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; };
  var ICON_BACK = svg('M10 3 5 8l5 5');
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
    app.screen = name; app.data = data;
    var ui = $('#ui');
    ui.innerHTML = '';
    ui.className = 'ui screen-' + name + (SIDE.indexOf(name) >= 0 ? ' side' : '');
    ui.scrollTop = 0;
    setDemo(name, data || {});
    var fn = SCREENS[name];
    if (fn) { var node = fn(data || {}); if (node) ui.appendChild(node); }
    ui.classList.toggle('hidden', name === 'play');
    layoutScene();
    YK.Input.capture = name === 'play';
    updateTouchVisibility();
    var first = ui.querySelector('[data-focus]') || ui.querySelector('button:not([disabled]), input, select');
    if (first && name !== 'play') try { first.focus({ preventScroll: true }); } catch (e) { /* */ }
    if (name !== 'play' && name !== 'pause' && name !== 'countdown') YK.Audio.music('menu');
  }
  function head(title, back, extra) {
    var b = back === false ? null : h('button', { type: 'button', class: 'icon-btn', 'data-back': '1', 'aria-label': t('ui.back'), onclick: function () { YK.Audio.play('click'); if (typeof back === 'function') back(); else show(back || 'title'); } });
    if (b) b.innerHTML = ICON_BACK;
    return h('header', { class: 'panel-head' }, [b, typeof title === 'string' ? h('h2', { text: title }) : title, extra]);
  }
  function dust() { return h('span', { class: 'dust', text: t('ui.dustN', { n: num(app.prog.dust) }) }); }
  function link(label, onClick) { return btn(label, onClick, 'link'); }

  // ----------------------------------------------------------- canlı sahne
  /** Menülerin arkasında aynı benzetim döner; gemiyi basit bir pilot uçurur. Seviye, günlük görev ve ortak oyun ekranları kendi sahnesini gösterir. */
  function setDemo(name, d) {
    // oyun sürerken (duraklatmadaki yardım dahil) dünyaya dokunulmaz
    if (name === 'play' || name === 'countdown' || name === 'pause' || (name === 'results' && app.world) || (name === 'howto' && app.pauseView && app.world)) { app.demo = null; return; }
    app.world = null;
    var ship = app.prog.ship, o = { mode: 'endless', seed: 'yk-menu', players: [{ ship: ship }] }, warm = 38;
    if (name === 'level') { o = { mode: 'campaign', levelId: d.id, players: [{ ship: ship }] }; warm = D.LEVELS[P.levelIndex(d.id)].boss ? 27 : 24; }
    if (name === 'daily') { var ds = Rng.dailySeed(); o = { mode: 'daily', seed: ds.seed, mutators: dailyMutators(ds.seed), players: [{ ship: ship }] }; }
    if (name === 'coop') o.players.push({ ship: app.prog.ships[1] || 'serce' });
    var key = JSON.stringify(o);
    if (app.demo && (app.demo.key === key || SIDE.indexOf(name) < 0)) return;
    app.demo = { key: key, opts: o, acc: 0, warm: warm };
    newDemo();
  }
  function newDemo() {
    var m = app.demo, w = m.w = Sim.createWorld(m.opts);
    w.players.forEach(function (p) { p.weaponLv = 3; });
    YK.Render.clear();
    YK.Render.setSector(w.level ? w.level.sector : 0);
    for (var i = 0; i < m.warm / Sim.DT && !w.over; i++) { if (i === Math.round((m.warm - 1.5) / Sim.DT)) YK.Render.clear(); demoStep(w); }
  }
  function demoStep(w) {
    var inputs = w.players.map(function (p, n) {
      var target = null, near = 1e9, mx = 0, my = (580 + n * 30 - p.y) / 90;
      w.en.forEach(function (e) { if (e.dead || e.y > p.y - 60 || e.y < 0) return; var q = Math.abs(e.x - p.x) + (w.players.length > 1 && (e.x < w.W / 2) !== (n === 0) ? 400 : 0); if (q < near) { near = q; target = e; } });
      if (w.players.length > 1 && !target) mx = Math.max(-1, Math.min(1, (w.W * (n ? 0.72 : 0.3) - p.x) / 60));
      if (target) mx = Math.max(-1, Math.min(1, (target.x - p.x) / 60));
      w.eb.concat(w.en).forEach(function (q) { var dx = p.x - q.x, dy = p.y - q.y, r = 62 + (q.hp ? 20 : 0); if (!q.dead && Math.abs(dx) < r && Math.abs(dy) < r) { mx += dx >= 0 ? 0.9 : -0.9; my += dy >= 0 ? 0.3 : -0.3; } });
      p.hull = p.hullMax; p.shield = Math.max(p.shield, 20);
      return { mx: Math.max(-1, Math.min(1, mx)), my: Math.max(-1, Math.min(1, my)), fire: true, boost: w.wave > 0.12 && p.energy > 30 };
    });
    Sim.step(w, inputs);
    YK.Render.consume(w, w.ev, {});
  }
  function runDemo(dt) {
    var m = app.demo;
    if (reducedMotion()) return;
    m.acc = Math.min(0.1, m.acc + dt);
    while (m.acc >= Sim.DT) { m.acc -= Sim.DT; demoStep(m.w); }
    if (m.w.over) newDemo();
  }
  /** Sahnenin alanı: geniş ekranda düz yüzeyin sağı, telefonda üst taraf; öteki ekranlarda bütün tuval. */
  function layoutScene() {
    var w = root.innerWidth || 1280, H = root.innerHeight || 720, a = { x: 0, y: 0, w: w, h: H };
    if (SIDE.indexOf(app.screen) >= 0) {
      if (w <= 700 || (w <= 1000 && H > w)) { a.h = Math.min(H, H * 0.27 + w * 0.25); a.y = -36; }
      else { var el = $('#ui').querySelector('.side-wrap'), r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null; a.x = Math.min(w * 0.7, ((r && r.right) || 480) + 60 - H * 0.12); a.w = w - a.x; }
    }
    app.sceneArea = a;
    // duraklatma düğmesi göstergenin üstüne gelmez
    var f = YK.Render.field, free = f.y >= 60 || f.x >= 70;
    document.documentElement.setAttribute('style', '--hudy:' + Math.round(f.y + 66 * Math.max(1, f.s)) + 'px');
    $('#t-pause').style.top = free ? '' : 'var(--hudy)';
  }

  var WORDMARK = '<svg class="wordmark" viewBox="0 0 287.34 36.78" role="img" aria-label="CaYaDev"><g class="wm-red"><polygon points="47.33 0 34.18 8.71 8.62 8.71 8.62 29.55 34.07 29.55 47.33 36.7 0 36.7 0 0 47.33 0"/><polygon points="133.16 .05 115.25 21.85 112.95 36.78 107.85 36.78 104.27 21.85 83.58 .05 90.78 .05 109.93 16.85 125.95 .05 133.16 .05"/><path d="M84.34,18.89l-1.61-4.21L77.14,0h-19.22l-3.9,15.61-1.11,4.43-4.17,16.65h4.94l6.86-13.08,6.16,2.88h4.22l6.17-3.5,9.1,13.7h4.94l-6.79-17.81ZM68.81,20.5l-5.65-1.87,4.87-9.3,5.97,8.99-5.19,2.17Z"/><path d="M165.49,18.89l-1.61-4.21L158.29,0h-19.22l-3.9,15.61-1.11,4.43-4.17,16.65h4.94l6.86-13.08,6.16,2.88h4.22l6.17-3.5,9.1,13.7h4.94l-6.79-17.81ZM149.96,20.5l-5.65-1.87,4.87-9.3,5.97,8.99-5.19,2.17Z"/></g><g class="wm-ink"><path d="M246.93,0l21.5,22.56,13.19-21.51L287.34,0l-17.23,36.69h-3.35L241.21,0h5.72Z"/><path d="M184.93,32.42l15.99-15.72-22.52-12.42L177.15,0l33.84,15.45v2.51l-24.77,18.74-1.3-4.28Z"/><polygon points="174.93 0 166.64 0 178.65 36.78 184.39 36.7 174.93 0"/><polygon points="243.91 36.7 227.66 36.7 221.91 36.78 209.91 0 218.19 0 218.19 .01 239.17 0 237.85 3.22 219.83 6.36 222.09 15.13 237.15 15.13 237.38 19.11 223.73 21.48 226.04 30.41 241.59 33.12 243.91 36.7"/></g></svg>';
  var SCREENS = {};

  SCREENS.title = function () {
    var p = app.prog, name = SDK.player.name, daily = Rng.dailySeed();
    var brand = h('header', { class: 'brand' }, [h('img', { src: 'assets/img/icon-128.png', alt: '', width: 40, height: 40, class: 'brand-mark' }), h('span', { class: 'wm' }), h('div', { class: 'lang-pick' }, [langSelect()])]);
    brand.querySelector('.wm').innerHTML = WORDMARK;
    var mode = function (label, meta, onClick, locked) { return btn(h('span', { class: 'mode' }, [h('b', { text: label }), h('small', { text: meta || '' })]), onClick, 'mode-row', { disabled: locked ? true : null }); };
    var stat = [t('menu.campaignSub', { stars: P.totalStars(p), max: D.LEVELS.length * 3 }), t('ui.dustN', { n: num(p.dust) })].join(' · ');
    return h('div', { class: 'side-wrap' }, [
      brand,
      h('div', { class: 'hero-text' }, [h('h1', { text: t('game.title') }), h('p', { class: 'tagline', text: t('game.tagline') })]),
      h('nav', { class: 'menu-grid' }, [
        btn(t('menu.campaign'), function () { show('campaign'); }, 'primary big', { 'data-focus': '1' }),
        btn(t('multi.online'), function () { show('online'); }, 'big'),
        h('div', { class: 'modes' }, [
          mode(t('menu.endless'), p.best.endless ? t('menu.best', { score: num(p.best.endless) }) : '', function () { startRun({ mode: 'endless' }); }),
          mode(t('menu.daily'), p.best.daily.key === daily.key && p.best.daily.score ? t('menu.best', { score: num(p.best.daily.score) }) : '', function () { show('daily'); }),
          mode(t('menu.bossrush'), !p.stats.bosses.length ? t('menu.bossrushLocked') : p.best.bossrush ? t('menu.bestTime', { time: YK.Render.fmtTime(p.best.bossrush / 1000) }) : '', function () { startRun({ mode: 'bossrush' }); }, !p.stats.bosses.length),
        ]),
        h('div', { class: 'links' }, [
          link(t('multi.coop'), function () { show('coop'); }),
          link(t('menu.hangar'), function () { show('hangar'); }),
          link(t('menu.howto'), function () { show('howto'); }),
          link(t('menu.boards'), function () { show('boards'); }),
          link(t('menu.achievements'), function () { show('achievements'); }),
          link(t('menu.settings'), function () { show('settings'); }),
        ]),
      ]),
      h('div', { class: 'me-card' }, [
        h('div', { class: 'me-info' }, [h('b', { text: name || t('ui.guest') }), h('small', { text: stat })]),
        SDK.env !== 'hub' || SDK.player.signedIn ? null : btn(t('ui.signIn'), function () { SDK.ui.signIn(); }, 'small'),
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
        return btn(h('span', {}, [h('b', { text: l.boss ? t('hud.bossLevel') : String(l.index + 1) }), h('small', { text: open ? stars(rec.stars) : '' })]),
          function () { show('level', { id: l.id }); }, 'node', { disabled: open ? null : true, 'aria-label': t('campaign.levelAria', { id: l.id }) });
      });
      wrap.appendChild(h('section', { class: 'sector' }, [
        h('div', {}, [h('h3', {}, [h('i', { class: 'dot', style: '--c:' + sec.accent }), t('sector.' + s + '.name')]), h('p', { class: 'muted', text: t('sector.' + s + '.desc') })]),
        h('div', { class: 'nodes' }, nodes),
        h('span', { class: 'got', text: got + '/15' }),
      ]));
    }
    return h('div', { class: 'panel wide' }, [head(t('menu.campaign')), wrap]);
  };

  SCREENS.level = function (d) {
    var l = D.LEVELS[P.levelIndex(d.id)], rec = app.prog.levels[l.id] || { stars: 0, best: 0 };
    var coop = { on: false, ship: 'serce' };
    var shipSel = h('select', { class: 'p2ship', onchange: function () { coop.ship = shipSel.value; } }, app.prog.ships.map(function (s) { return h('option', { value: s, text: t('ship.' + s + '.name') }); }));
    var p2 = h('label', { class: 'check' }, [h('input', { type: 'checkbox', onchange: function (e) { coop.on = e.target.checked; shipRow.classList.toggle('hidden', !coop.on); } }), t('level.coop')]);
    var shipRow = h('label', { class: 'field hidden' }, [h('span', { text: t('level.p2ship') }), shipSel]);
    return h('div', { class: 'side-wrap solid' }, [
      head(t('level.title', { id: l.id }), 'campaign'),
      h('div', {}, [
        h('h4', { text: l.boss ? t('boss.' + l.boss + '.name') : t('sector.' + l.sector + '.name') }),
        h('p', { class: 'muted', text: l.boss ? t('boss.' + l.boss + '.desc') : t('level.desc', { dist: num(l.distance) }) }),
      ]),
      h('div', { class: 'stats3' }, [
        h('div', {}, [h('small', { text: t('level.best') }), h('b', { text: num(rec.best) })]),
        h('div', {}, [h('small', { text: t('level.stars') }), h('b', { text: stars(rec.stars) })]),
      ]),
      h('ul', { class: 'goals' }, [h('li', { text: t('level.goal1') }), h('li', { text: t('level.goal2', { score: num(l.target) }) }), h('li', { text: t('level.goal3') })]),
      h('div', {}, [p2, shipRow]),
      h('footer', { class: 'side-foot row' }, [
        btn(t('level.start'), function () { startRun({ mode: 'campaign', levelId: l.id, coop: coop.on, p2ship: coop.ship }); }, 'primary big', { 'data-focus': '1' }),
        link(t('level.ship', { ship: t('ship.' + app.prog.ship + '.name') }), function () { show('hangar'); }),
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
      if (sel) action = h('span', { class: 'state on', text: t('hangar.selected') });
      else if (owned) action = btn(t('hangar.select'), function () { p.ship = id; p.updatedAt = Date.now(); persist(); show('hangar'); }, 'small');
      else if (can.reason === 'locked') action = h('span', { class: 'state', text: t('hangar.lockedUntil', { sector: t('sector.' + sh.unlockSector + '.name') }) });
      else action = btn(t('hangar.buy', { cost: num(sh.cost) }), function () {
        var r = P.buyShip(p, id);
        if (r.ok) { YK.Audio.play('buy'); afterPurchase(); show('hangar'); } else { YK.Audio.play('deny'); toast(t('hangar.noDust')); }
      }, 'small', { disabled: can.ok ? null : true });
      return h('div', { class: 'ship-card' + (sel ? ' sel' : ''), style: '--c:' + sh.color }, [
        cv, h('h3', { text: t('ship.' + id + '.name') }), h('p', { class: 'muted', text: t('ship.' + id + '.desc') }),
        statRow(t('hangar.stat.hull'), sh.hull, 150), statRow(t('hangar.stat.shield'), sh.shield, 90), statRow(t('hangar.stat.speed'), sh.speed, 440), statRow(t('hangar.stat.energy'), sh.energy, 120),
        h('div', { class: 'act' }, [action]),
      ]);
    }));
    var ups = h('div', { class: 'upgrades' }, D.UPGRADES.map(function (u) {
      var lv = p.upgrades[u.id], cost = D.upgradeCost(u.id, lv);
      var pips = h('span', { class: 'pips' }); for (var i = 0; i < D.UPGRADE_MAX; i++) pips.appendChild(h('i', { class: i < lv ? 'on' : '' }));
      return h('div', { class: 'up' }, [
        h('div', {}, [h('b', { text: t('upgrade.' + u.id + '.name') }), h('small', { class: 'muted', text: t('upgrade.' + u.id + '.desc') })]),
        pips,
        cost === null ? h('span', { class: 'state', text: t('hangar.max') }) : btn(t('ui.dustN', { n: num(cost) }), function () {
          var r = P.buyUpgrade(p, u.id);
          if (r.ok) { YK.Audio.play('buy'); afterPurchase(); show('hangar'); } else { YK.Audio.play('deny'); toast(t('hangar.noDust')); }
        }, 'small', { disabled: p.dust >= cost ? null : true }),
      ]);
    }));
    return h('div', { class: 'panel wide' }, [head(t('menu.hangar'), app.prevScreen === 'level' ? 'campaign' : 'title', dust()), ships, h('h3', { text: t('hangar.upgrades') }), ups]);
  };
  function afterPurchase() {
    var news = P.checkStanding(app.prog);
    news.forEach(unlockAch);
    persist(true);
  }

  SCREENS.daily = function () {
    var d = Rng.dailySeed(), muts = dailyMutators(d.seed), best = app.prog.best.daily.key === d.key ? app.prog.best.daily.score : 0;
    return h('div', { class: 'side-wrap solid' }, [
      head(t('menu.daily')),
      h('p', { class: 'muted', text: t('daily.intro') }),
      h('ul', { class: 'mutators' }, muts.map(function (m) { return h('li', {}, [h('b', { text: t('mutator.' + m + '.name') }), h('small', { class: 'muted', text: t('mutator.' + m + '.desc') })]); })),
      h('p', { text: t('daily.date', { date: d.key }) + (best ? ' · ' + t('menu.best', { score: num(best) }) : '') }),
      h('footer', { class: 'side-foot' }, [btn(t('daily.start'), function () { startRun({ mode: 'daily', seed: d.seed, mutators: muts, dailyKey: d.key }); }, 'primary big', { 'data-focus': '1' })]),
    ]);
  };
  function dailyMutators(seed) {
    var r = new Rng.Rng(seed ^ 0x5bd1e995), pool = D.MUTATORS.slice(), out = [];
    while (out.length < 2) out.push(pool.splice(r.int(0, pool.length - 1), 1)[0]);
    return out;
  }

  SCREENS.coop = function () {
    var p2 = { ship: app.prog.ships[1] || 'serce' };
    var sel = h('select', { onchange: function () { p2.ship = sel.value; } }, app.prog.ships.map(function (s) { return h('option', { value: s, selected: s === p2.ship ? true : null, text: t('ship.' + s + '.name') }); }));
    return h('div', { class: 'side-wrap solid' }, [
      head(t('multi.coop')),
      h('p', { class: 'muted', text: t('coop.intro') }),
      h('ul', { class: 'keys' }, [h('li', {}, [h('b', { text: t('coop.p1') }), h('small', { text: t('coop.p1keys') })]), h('li', {}, [h('b', { text: t('coop.p2') }), h('small', { text: t('coop.p2keys') })])]),
      h('label', { class: 'field' }, [h('span', { text: t('level.p2ship') }), sel]),
      h('footer', { class: 'side-foot row' }, [
        btn(t('menu.endless'), function () { startRun({ mode: 'endless', coop: true, p2ship: p2.ship }); }, 'primary big', { 'data-focus': '1' }),
        btn(t('coop.campaign'), function () { app.coopNext = { ship: p2.ship }; toast(t('coop.pickLevel')); show('campaign'); }, ''),
        btn(t('menu.bossrush'), function () { startRun({ mode: 'bossrush', coop: true, p2ship: p2.ship }); }, '', { disabled: app.prog.stats.bosses.length ? null : true }),
      ]),
    ]);
  };

  // ----------------------------------------------------------- çevrimiçi
  function ensureRace() {
    if (app.race) return app.race;
    app.race = YK.Net.createRace(SDK, {
      onLobby: function () { if (app.screen === 'online' || app.screen === 'results') show(app.screen, app.data); },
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
        head(t('multi.online')),
        h('p', { class: 'muted', text: t('online.intro', { s: D.RACE_SECONDS / 60 }) }),
        nameIn ? h('label', { class: 'field' }, [h('span', { text: t('online.name') }), nameIn]) : null,
        h('div', { class: 'field' }, [h('span', { text: t('online.code') }), h('div', { class: 'join' }, [code, btn(t('online.join'), function () { var c = code.value.trim(); if (!c) return; withName(function () { return busy(SDK.rooms.join(c)); }); }, '')])]),
        SDK.env !== 'hub' ? h('p', { class: 'hint', text: t('online.localNote') }) : null,
        h('div', { class: 'panel-foot start' }, [
          btn(t('online.quick'), function () { withName(function () { return busy(SDK.rooms.quickJoin({ mode: 'race' })); }); }, 'primary big', { 'data-focus': '1' }),
          btn(t('online.create'), function () { withName(function () { return busy(SDK.rooms.create({ private: true, maxPlayers: 4, mode: 'race' })); }); }, ''),
          SDK.env === 'hub' ? btn(t('online.lobby'), function () { withName(function () { return SDK.rooms.openLobby().then(function () { if (SDK.rooms.inRoom) enterRoom(); }, roomError); }); }, '') : null,
        ]),
      ]);
    }
    var roster = r.roster();
    var activeCount = roster.filter(function (p) { return p.connected; }).length;
    return h('div', { class: 'panel' }, [
      head(h('h2', {}, [t('online.room') + ' ', h('code', {}, [h('span', { class: 'sr-only', text: t('online.code') }), SDK.rooms.code || '—'])]), false),
      h('ul', { class: 'roster' }, roster.map(function (p) {
        var meta = t('ship.' + p.ship + '.name') + (p.host ? ' · ' + t('online.host') : '') + (!p.connected ? ' · ' + t('online.disconnected') : '');
        var rep = !p.me ? btn(t('online.report'), function () { r.report(p.id); }, 'report-btn', { 'aria-label': t('online.reportAria', { name: p.name }), 'data-report-id': p.id }) : null;
        return h('li', { class: (p.me ? 'me' : '') + (!p.connected ? ' off' : '') }, [h('span', { class: 'dot', style: '--c:' + D.SHIPS[p.ship].color }), h('b', { text: p.name }), h('small', { class: 'muted', text: meta }), rep]);
      })),
      h('div', { class: 'panel-foot' }, [
        h('span', { class: 'hint grow', text: activeCount < 2 ? t('online.waiting') : r.isHost ? t('online.ready', { n: activeCount }) : t('online.waitHost') }),
        btn(t('online.leave'), function () { r.leave().then(function () { show('online'); }); }, ''),
        r.isHost ? btn(t('online.start'), function () { if (!r.start()) toast(t('online.notHost')); }, 'primary big', { disabled: activeCount < 2 ? true : null, 'data-focus': '1' }) : null,
      ]),
    ]);
  };
  function updateRaceBar() {
    var bar = $('#racebar');
    if (!app.race || !app.world || app.world.mode !== 'race') { bar.classList.remove('show'); return; }
    var me = app.world;
    var list = app.race.ghosts().concat([{ name: t('online.you'), score: me.score, me: true, alive: me.players[0].alive }]).sort(function (a, b) { return b.score - a.score; });
    bar.innerHTML = '';
    list.forEach(function (p, i) {
      var rep = !p.me && p.id ? btn(t('online.report'), function () { app.race.report(p.id); }, 'report-btn', { 'aria-label': t('online.reportAria', { name: p.name }), 'data-report-id': p.id }) : null;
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
      head(t('menu.boards')),
      h('div', { class: 'seg' }, D.BOARDS.map(function (b) { return btn(t('board.' + b.id), function () { show('boards', { board: b.id }); }, board === b.id ? 'seg-btn on' : 'seg-btn'); })),
      list,
    ]);
  };
  function localBest(board) {
    var p = app.prog;
    return board === 'endless' ? p.best.endless : board === 'daily' ? p.best.daily.score : board === 'bossrush' ? p.best.bossrush : board === 'stars' ? P.totalStars(p) : p.stats.raceWins;
  }

  SCREENS.achievements = function () {
    return h('div', { class: 'panel wide' }, [
      head(t('menu.achievements'), null, h('span', { class: 'muted', text: app.prog.ach.length + ' / ' + D.ACHIEVEMENTS.length })),
      h('div', { class: 'achs' }, D.ACHIEVEMENTS.map(function (id) {
        var got = app.prog.ach.indexOf(id) >= 0, hidden = !got && D.HIDDEN_ACHIEVEMENTS.indexOf(id) >= 0;
        return h('div', { class: 'ach' + (got ? ' got' : '') }, [h('span', { class: 'medal', text: got ? '★' : '☆' }), h('div', {}, [h('b', { text: hidden ? '???' : t('ach.' + id + '.name') }), h('small', { class: 'muted', text: hidden ? t('ach.hidden') : t('ach.' + id + '.desc') })])]);
      })),
    ]);
  };

  SCREENS.howto = function () {
    var rows = ['move', 'boost', 'dash', 'bomb', 'pause'].map(function (k) { return h('tr', {}, [h('td', { text: t('howto.' + k) }), h('td', { text: t('howto.key.' + k) }), h('td', { text: t('howto.pad.' + k) }), h('td', { text: t('howto.touch.' + k) })]); });
    return h('div', { class: 'panel wide' }, [
      head(t('menu.howto'), app.pauseView ? function () { back(); } : 'title'),
      h('div', { class: 'howto' }, ['wave', 'graze', 'mult', 'dust', 'stars'].map(function (k) { return h('div', { class: 'tip' }, [h('b', { text: t('howto.' + k + '.t') }), h('p', { class: 'muted', text: t('howto.' + k + '.d') })]); })),
      h('div', { class: 'table-wrap' }, [h('table', { class: 'table' }, [h('thead', {}, [h('tr', {}, [h('th', { text: '' }), h('th', { text: t('howto.keyboard') }), h('th', { text: t('howto.gamepad') }), h('th', { text: t('howto.touchT') })])]), h('tbody', {}, rows)])]),
      h('ul', { class: 'pw' }, D.POWERUPS.map(function (k) { return h('li', {}, [h('i', { class: 'dot', style: '--c:' + D.POWER_COLORS[k] }), h('b', { text: t('power.' + k) }), h('small', { class: 'muted', text: t('powerDesc.' + k) })]); })),
    ]);
  };

  SCREENS.settings = function () {
    var s = app.settings;
    var range = function (key, label) {
      var el = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s[key], oninput: function () { s[key] = +el.value; saveSettings(); } });
      return h('label', { class: 'field' }, [h('span', { text: label }), el]);
    };
    var choice = function (key, label, opts) {
      if (opts[0] === true) {
        var c = h('input', { type: 'checkbox', checked: s[key] ? true : null, onchange: function () { s[key] = !!c.checked; saveSettings(); } });
        return h('label', { class: 'field' }, [h('span', { text: label }), c]);
      }
      var row = h('div', { class: 'seg' }, opts.map(function (o) {
        var b = btn(t('settings.opt.' + o), function () { s[key] = o; saveSettings(); row.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); }, 'seg-btn' + (s[key] === o ? ' on' : ''), { 'aria-pressed': String(s[key] === o) });
        return b;
      }));
      return h('div', { class: 'field' }, [h('span', { text: label }), row]);
    };
    var sens = h('input', { type: 'range', min: 0.7, max: 2.2, step: 0.05, value: s.sens, oninput: function () { s.sens = +sens.value; saveSettings(); } });
    return h('div', { class: 'panel' }, [
      head(t('menu.settings')),
      h('label', { class: 'field' }, [h('span', { text: t('settings.language') }), langSelect()]),
      range('music', t('settings.music')), range('sfx', t('settings.sfx')),
      choice('reduced', t('settings.reduced'), ['auto', 'on', 'off']),
      choice('shake', t('settings.shake'), [true, false]),
      choice('autofire', t('settings.autofire'), [true, false]),
      choice('touch', t('settings.touch'), ['auto', 'on', 'off']),
      h('label', { class: 'field' }, [h('span', { text: t('settings.sens') }), sens]),
      h('div', { class: 'panel-foot start' }, [
        SDK.env === 'hub' ? btn(t('settings.fullscreen'), function () { SDK.ui.fullscreen(true); }, '') : null,
        btn(t('settings.reset'), function (e) {
          // site çerçevesinde confirm() kapalı olabilir: iki adımlı onay sayfanın içinde
          var b = e.currentTarget || e.target;
          if (!b.getAttribute('data-armed')) { b.setAttribute('data-armed', '1'); b.textContent = t('settings.resetConfirm'); return; }
          app.prog = P.fresh(); app.prog.updatedAt = Date.now(); persist(true); toast(t('settings.resetDone')); show('title');
        }, 'danger'),
      ]),
    ]);
  };

  SCREENS.pause = function () {
    app.pauseView = null;
    return h('div', { class: 'panel narrow' }, [h('h2', { text: t('pause.title') }), h('div', { class: 'stack' }, [
      btn(t('pause.resume'), resume, 'primary', { 'data-focus': '1' }),
      app.world && app.world.mode !== 'race' ? btn(t('pause.restart'), function () { var r = app.run; startRun(r.opts); }, '') : null,
      btn(t('menu.howto'), function () { app.pauseView = 'howto'; show('howto'); }, ''),
      btn(t('pause.quit'), function () { quitRun(); }, 'danger'),
    ])]);
  };

  SCREENS.results = function (d) {
    var r = d.result, news = d.news || { achievements: [], records: [] };
    var kids = [h('h2', { class: 'res-title', text: d.title })];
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
      h('div', {}, [h('small', { text: r.mode === 'bossrush' ? t('results.time') : t('results.dust') }), h('b', { text: r.mode === 'bossrush' ? YK.Render.fmtTime(r.time) : num(r.dust) })]),
      h('div', {}, [h('small', { text: t('results.kills') }), h('b', { text: num(r.kills) })]),
    ]));
    var lines = [];
    if (r.bonus) lines.push(t('results.bonus', { n: num(r.bonus) }));
    if (r.stats.grazes) lines.push(t('results.grazes', { n: num(r.stats.grazes) }));
    lines.push(t('results.maxMult', { n: r.maxMult }));
    news.records.forEach(function (k) { lines.push(t('results.record.' + k)); });
    kids.push(h('p', { class: 'muted', text: lines.join(' · ') }));
    if (news.achievements.length) kids.push(h('div', { class: 'newach' }, news.achievements.map(function (a) { return h('span', { text: t('ach.' + a + '.name') }); })));
    var buttons = [];
    if (r.mode === 'race') {
      if (app.race && app.race.isHost) buttons.push(btn(t('online.again'), function () { app.race.backToLobby(); show('online'); }, 'primary', { 'data-focus': '1' }));
      else buttons.push(btn(t('online.toRoom'), function () { show('online'); }, 'primary', { 'data-focus': '1' }));
      buttons.push(btn(t('online.leave'), function () { app.race.leave().then(function () { show('title'); }); }, ''));
    } else {
      var next = r.mode === 'campaign' && r.win ? D.LEVELS[P.levelIndex(r.level) + 1] : null;
      if (next) buttons.push(btn(t('results.next'), function () { show('level', { id: next.id }); }, 'primary', { 'data-focus': '1' }));
      buttons.push(btn(t('results.retry'), function () { startRun(app.run.opts); }, next ? '' : 'primary', next ? null : { 'data-focus': '1' }));
      if (r.mode === 'campaign') buttons.push(btn(t('menu.hangar'), function () { show('hangar'); }, ''));
      buttons.push(btn(t('results.menu'), function () { show(r.mode === 'campaign' ? 'campaign' : 'title'); }, ''));
    }
    kids.push(h('div', { class: 'stack row' }, buttons));
    return h('div', { class: 'panel results' }, kids);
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
    app.demo = null;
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
    if (app.demo) { runDemo(dt); YK.Render.frame(app.demo.w, reducedMotion() ? 0 : dt, { num: num, scene: app.sceneArea }); return; }
    YK.Render.frame(app.screen === 'play' || app.screen === 'pause' || app.screen === 'countdown' || (app.screen === 'results' && w) || (app.screen === 'howto' && w) ? w : null, app.paused ? 0 : dt, { num: num, ghosts: app.race && w && w.mode === 'race' ? app.race.ghosts() : null });
  }

  function endRun() {
    var w = app.world, r = w.result;
    if (w.mode === 'race' && app.race) {
      app.pendingRace = { result: r };
      show('countdown', { n: '…' });
      $('#ui').firstChild.textContent = t('online.waitOthers'); $('#ui').firstChild.className = 'countdown long';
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
    if (SDK.env !== 'hub') toast(t('ach.unlocked', { name: t('ach.' + id + '.name') }));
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
    keysMode(true);
    if (m.dir) moveFocus(m.dir);
    if (m.ok && document.activeElement && document.activeElement.click) document.activeElement.click();
    if (m.back) back();
    if (m.start && app.screen === 'pause') resume();
  }
  // Odak rengi yalnız klavye ya da kolla gezilirken gösterilir
  function keysMode(on) { document.documentElement.classList.toggle('keys', on); }
  function onKeyDown(e) {
    keysMode(true);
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
    root.addEventListener('resize', function () { YK.Render.resize(); layoutScene(); YK.Input.setOptions({ scale: YK.Render.field.s }); });
    YK.Input.bindTouch($('#game'), { boost: $('#t-boost'), dash: $('#t-dash'), bomb: $('#t-bomb'), pause: $('#t-pause') });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', function () { keysMode(false); });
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
    SDK.on('lang', function () { YK.Render.setOptions({ t: t }); SDK.i18n.apply(); if (app.screen !== 'play') show(app.screen, app.data); document.title = t('game.title'); });
    SDK.on('room', function () { if (app.screen === 'online' || app.screen === 'title') enterRoom(); });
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
