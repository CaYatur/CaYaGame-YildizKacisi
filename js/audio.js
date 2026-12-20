/* Yıldız Kaçışı: WebAudio ile üretilen ses efektleri ve müzik (dosya yok, hepsi sentez). */
(function (root) {
  'use strict';
  var YK = root.YK = root.YK || {};
  var ctx = null, master = null, sfxBus = null, musBus = null, noiseBuf = null, comp = null;
  var vol = { music: 0.55, sfx: 0.8 };
  var last = {};

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = 0.9;
    sfxBus = ctx.createGain(); sfxBus.gain.value = vol.sfx;
    musBus = ctx.createGain(); musBus.gain.value = vol.music * 0.5;
    sfxBus.connect(comp); musBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    var d = noiseBuf.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function throttle(k, ms) { var t = performance.now(); if (last[k] && t - last[k] < ms) return false; last[k] = t; return true; }

  function tone(o) {
    if (!ctx) return;
    var t = ctx.currentTime + (o.delay || 0);
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + (o.slide || o.d));
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.v || 0.2, t + (o.a || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    var node = osc;
    if (o.lp) { var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); node = f; }
    node.connect(g); g.connect(o.bus || sfxBus);
    osc.start(t); osc.stop(t + o.d + 0.05);
  }
  function noise(o) {
    if (!ctx) return;
    var t = ctx.currentTime + (o.delay || 0);
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var f = ctx.createBiquadFilter(); f.type = o.ft || 'lowpass';
    f.frequency.setValueAtTime(o.f || 2000, t);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.d);
    f.Q.value = o.q || 0.8;
    var g = ctx.createGain();
    g.gain.setValueAtTime(o.v || 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    src.connect(f); f.connect(g); g.connect(o.bus || sfxBus);
    src.start(t, Math.random() * 0.5); src.stop(t + o.d + 0.05);
  }

  var SFX = {
    shoot: function (k) { if (!throttle('shoot', 70)) return; tone({ f: k === 'lance' ? 520 : k === 'homing' ? 1300 : 900, f2: k === 'lance' ? 180 : 400, d: 0.06, v: 0.035, type: k === 'lance' ? 'sawtooth' : 'square', lp: 3000 }); },
    hit: function () { if (!throttle('hit', 35)) return; noise({ f: 3500, f2: 900, d: 0.05, v: 0.08, ft: 'bandpass', q: 2 }); },
    boom: function (s) { if (!throttle('boom', 40)) return; s = Math.min(3, s || 1); noise({ f: 1800, f2: 120, d: 0.25 + s * 0.18, v: 0.16 + s * 0.08 }); tone({ f: 140, f2: 40, d: 0.25 + s * 0.15, v: 0.15 + s * 0.05, type: 'sine' }); },
    bigboom: function () { noise({ f: 2500, f2: 60, d: 1.6, v: 0.5 }); tone({ f: 90, f2: 25, d: 1.4, v: 0.45 }); tone({ f: 660, f2: 110, d: 0.9, v: 0.08, type: 'sawtooth', lp: 1200, delay: 0.05 }); },
    phit: function () { noise({ f: 900, f2: 200, d: 0.25, v: 0.3 }); tone({ f: 200, f2: 70, d: 0.25, v: 0.2, type: 'square', lp: 800 }); },
    shield: function () { tone({ f: 1400, f2: 700, d: 0.18, v: 0.09, type: 'triangle' }); },
    power: function () { [0, 4, 7, 12].forEach(function (n, i) { tone({ f: 523.25 * Math.pow(2, n / 12), d: 0.16, v: 0.11, type: 'triangle', delay: i * 0.055 }); }); },
    dust: function (n) { if (!throttle('dust', 30)) return; tone({ f: 1500 + Math.min(n || 0, 20) * 40, d: 0.07, v: 0.04, type: 'sine' }); },
    bomb: function () { tone({ f: 70, f2: 30, d: 1.2, v: 0.5 }); noise({ f: 6000, f2: 100, d: 1.0, v: 0.35 }); tone({ f: 300, f2: 1500, d: 0.6, v: 0.08, type: 'sawtooth', lp: 2500 }); },
    dash: function () { noise({ f: 600, f2: 4000, d: 0.18, v: 0.16, ft: 'bandpass', q: 1.5 }); },
    graze: function () { if (!throttle('graze', 45)) return; tone({ f: 2400, d: 0.03, v: 0.025, type: 'square', lp: 6000 }); },
    warn: function () { if (!throttle('warn', 400)) return; tone({ f: 880, d: 0.12, v: 0.08, type: 'square', lp: 2000 }); tone({ f: 660, d: 0.12, v: 0.08, type: 'square', lp: 2000, delay: 0.14 }); },
    bosswarn: function () { for (var i = 0; i < 3; i++) { tone({ f: 220, f2: 330, d: 0.4, v: 0.12, type: 'sawtooth', lp: 900, delay: i * 0.55 }); } },
    boss: function () { tone({ f: 55, d: 2.0, v: 0.3, type: 'sawtooth', lp: 400, a: 0.3 }); tone({ f: 82.4, d: 2.0, v: 0.2, type: 'sawtooth', lp: 500, a: 0.4 }); },
    mult: function (m) { tone({ f: 660 * Math.pow(2, (m - 2) / 12 * 2), d: 0.2, v: 0.08, type: 'triangle' }); },
    snipe: function () { tone({ f: 2200, f2: 300, d: 0.15, v: 0.07, type: 'sawtooth', lp: 4000 }); },
    arm: function () { tone({ f: 1200, d: 0.05, v: 0.05, type: 'square' }); tone({ f: 1200, d: 0.05, v: 0.05, type: 'square', delay: 0.12 }); },
    click: function () { tone({ f: 1100, d: 0.04, v: 0.05, type: 'triangle' }); },
    buy: function () { [0, 7, 12].forEach(function (n, i) { tone({ f: 784 * Math.pow(2, n / 12), d: 0.12, v: 0.08, type: 'triangle', delay: i * 0.05 }); }); },
    deny: function () { tone({ f: 200, d: 0.14, v: 0.1, type: 'square', lp: 900 }); },
    win: function () { [0, 4, 7, 11, 14].forEach(function (n, i) { tone({ f: 392 * Math.pow(2, n / 12), d: 0.5, v: 0.09, type: 'triangle', delay: i * 0.09 }); }); },
    lose: function () { [7, 3, 0, -5].forEach(function (n, i) { tone({ f: 330 * Math.pow(2, n / 12), d: 0.45, v: 0.09, type: 'triangle', delay: i * 0.16 }); }); },
    star: function (i) { tone({ f: 880 * Math.pow(2, (i * 4) / 12), d: 0.3, v: 0.1, type: 'triangle' }); },
    burn: function () { if (!throttle('burn', 120)) return; noise({ f: 500, f2: 200, d: 0.12, v: 0.12 }); },
  };

  // ------------------------------------------------------------- müzik
  // Küçük bir adımlayıcı: bas, arpej, yumuşak ped ve davul. Her sektörün kendi akor dizisi var.
  var THEMES = {
    menu:  { bpm: 84,  root: 50, prog: [[0, 3, 7], [-4, 0, 3], [-2, 2, 5], [-5, -1, 2]], drums: 0, arp: 1 },
    s1:    { bpm: 118, root: 45, prog: [[0, 3, 7], [-4, 0, 3], [-7, -3, 0], [-2, 2, 5]], drums: 1, arp: 2 },
    s2:    { bpm: 122, root: 47, prog: [[0, 4, 7], [-3, 0, 4], [-5, -1, 2], [2, 5, 9]], drums: 1, arp: 2 },
    s3:    { bpm: 126, root: 44, prog: [[0, 3, 7], [1, 5, 8], [-2, 2, 5], [-4, 0, 3]], drums: 1, arp: 2 },
    s4:    { bpm: 128, root: 46, prog: [[0, 3, 7], [-2, 2, 5], [-4, 0, 3], [-5, -2, 2]], drums: 1, arp: 2 },
    s5:    { bpm: 132, root: 43, prog: [[0, 3, 7], [-1, 3, 6], [-4, 0, 3], [-5, -1, 2]], drums: 1, arp: 2 },
    boss:  { bpm: 144, root: 41, prog: [[0, 3, 6], [0, 3, 7], [-1, 3, 6], [1, 4, 8]], drums: 2, arp: 3 },
  };
  var mus = { theme: null, step: 0, next: 0, timer: null, on: false };
  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function schedule() {
    if (!ctx || !mus.theme) return;
    var th = THEMES[mus.theme], spb = 60 / th.bpm / 4;
    while (mus.next < ctx.currentTime + 0.25) {
      var s = mus.step, bar = Math.floor(s / 16) % th.prog.length, chord = th.prog[bar], pos = s % 16, t = mus.next;
      var rel = t - ctx.currentTime;
      if (pos === 0) {
        chord.forEach(function (n) { tone({ f: midi(th.root + 12 + n), d: spb * 16, v: 0.035, type: 'sawtooth', lp: 900, a: 0.4, bus: musBus, delay: rel }); tone({ f: midi(th.root + 12 + n) * 1.005, d: spb * 16, v: 0.03, type: 'sawtooth', lp: 700, a: 0.5, bus: musBus, delay: rel }); });
      }
      if (th.drums && (pos % 4 === 0)) {
        tone({ f: midi(th.root + chord[0]), d: spb * 3, v: 0.12, type: 'sawtooth', lp: 380, bus: musBus, delay: rel });
      }
      if (th.drums >= 1) {
        if (pos === 0 || pos === 8 || (th.drums === 2 && (pos === 10 || pos === 4))) tone({ f: 120, f2: 40, d: 0.22, v: 0.3, bus: musBus, delay: rel });
        if (pos % 4 === 2) noise({ f: 8000, ft: 'highpass', d: 0.04, v: 0.05, bus: musBus, delay: rel });
        if (pos === 4 || pos === 12) noise({ f: 1800, ft: 'bandpass', d: 0.14, v: 0.09, bus: musBus, delay: rel });
      }
      var arpEvery = th.arp === 3 ? 1 : th.arp === 2 ? 2 : 4;
      if (pos % arpEvery === 0) {
        var n = chord[(pos / arpEvery) % chord.length] + (Math.floor(pos / (arpEvery * 3)) % 2 ? 24 : 12);
        tone({ f: midi(th.root + 12 + n), d: spb * arpEvery * 0.9, v: th.arp === 1 ? 0.03 : 0.028, type: th.arp === 1 ? 'triangle' : 'square', lp: 2200, bus: musBus, delay: rel });
      }
      mus.step++; mus.next += spb;
    }
  }
  function music(theme) {
    if (!ensure()) return;
    if (mus.theme === theme) return;
    mus.theme = theme;
    if (!theme) { clearInterval(mus.timer); mus.timer = null; return; }
    mus.step = 0; mus.next = ctx.currentTime + 0.1;
    if (!mus.timer) mus.timer = setInterval(schedule, 60);
  }

  YK.Audio = {
    unlock: function () { ensure(); },
    play: function (name, a) { if (!ctx || vol.sfx <= 0) return; var f = SFX[name]; if (f) try { f(a); } catch (e) { /* */ } },
    music: function (theme) { try { music(theme); } catch (e) { /* */ } },
    setVolume: function (kind, v) {
      vol[kind] = Math.max(0, Math.min(1, v));
      if (ctx) { if (kind === 'sfx') sfxBus.gain.value = vol.sfx; else musBus.gain.value = vol.music * 0.5; }
    },
    suspend: function () { if (ctx && ctx.state === 'running') ctx.suspend(); },
    resume: function () { if (ctx && ctx.state === 'suspended') ctx.resume(); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
