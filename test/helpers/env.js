/* Testler için küçük bir tarayıcı benzeri ortam: yalın DOM, sahte canvas bağlamı, fetch, depolar.
   Oyunun tarayıcı dosyaları bu ortamda sırayla çalıştırılır; böylece menüler ve çizim kodu da denenir. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); },
    clear: () => m.clear(),
    key: (i) => Array.from(m.keys())[i] || null,
    get length() { return m.size; },
  };
}

function fakeCtx() {
  const grad = { addColorStop() {} };
  const target = { canvas: null, calls: 0 };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
      return function () { t.calls++; };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

class ClassList {
  constructor(el) { this.el = el; }
  _get() { return (this.el.className || '').split(/\s+/).filter(Boolean); }
  add(...c) { const s = new Set(this._get()); c.forEach((x) => s.add(x)); this.el.className = [...s].join(' '); }
  remove(...c) { this.el.className = this._get().filter((x) => !c.includes(x)).join(' '); }
  toggle(c, force) { const has = this.contains(c); const want = force === undefined ? !has : !!force; if (want) this.add(c); else this.remove(c); return want; }
  contains(c) { return this._get().includes(c); }
}

function parseSimple(sel) {
  const out = { tag: null, id: null, classes: [], attrs: [], notAttrs: [] };
  let s = sel.replace(/:not\(\[([^\]]+)\]\)/g, (_, a) => { out.notAttrs.push(a); return ''; });
  s = s.replace(/\[([^\]=]+)(?:=([^\]]+))?\]/g, (_, a) => { out.attrs.push(a); return ''; });
  const m = s.match(/^[a-zA-Z0-9]+/); if (m) out.tag = m[0].toUpperCase();
  (s.match(/#[\w-]+/g) || []).forEach((x) => { out.id = x.slice(1); });
  (s.match(/\.[\w-]+/g) || []).forEach((x) => out.classes.push(x.slice(1)));
  return out;
}
function matches(el, simple) {
  if (!el || el.nodeType !== 1) return false;
  if (simple.tag && el.tagName !== simple.tag) return false;
  if (simple.id && el.id !== simple.id) return false;
  if (simple.classes.some((c) => !el.classList.contains(c))) return false;
  if (simple.attrs.some((a) => el.getAttribute(a) === null)) return false;
  if (simple.notAttrs.some((a) => el.getAttribute(a) !== null)) return false;
  return true;
}

class El {
  constructor(tag, doc) {
    this.tagName = String(tag).toUpperCase(); this.nodeType = 1; this.ownerDocument = doc;
    this.children = []; this.attrs = {}; this.listeners = {}; this.style = {}; this._text = '';
    this.className = ''; this.classList = new ClassList(this); this.value = ''; this.checked = false; this.disabled = false;
    this.parentNode = null; this.width = 300; this.height = 150; this.clientWidth = 800; this.clientHeight = 600;
  }
  appendChild(c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
  setAttribute(k, v) { v = String(v); this.attrs[k] = v; if (k === 'id') this.id = v; if (k === 'class') this.className = v; if (k === 'value') this.value = v; if (k === 'disabled') this.disabled = true; if (k === 'selected' && this.parentNode) this.parentNode.value = this.attrs.value; }
  getAttribute(k) { if (k === 'class') return this.className || null; return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] || []).filter((x) => x !== f); }
  dispatch(type, extra) { const ev = Object.assign({ type, target: this, preventDefault() {}, stopPropagation() {} }, extra || {}); (this.listeners[type] || []).slice().forEach((f) => f(ev)); }
  click() { if (this.disabled) return; this.dispatch('click'); }
  focus() { this.ownerDocument.activeElement = this; }
  get firstChild() { return this.children[0] || null; }
  set textContent(v) { this.children = []; this._text = String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set innerHTML(v) { this.children = []; this._text = String(v).replace(/<[^>]*>/g, ''); }
  get innerHTML() { return this.textContent; }
  getContext() { if (!this._ctx) { this._ctx = fakeCtx(); this._ctx.canvas = this; } return this._ctx; }
  roundRect() {}
  _walk(fn) { for (const c of this.children) { if (c.nodeType === 1) { fn(c); c._walk(fn); } } }
  querySelectorAll(sel) {
    const out = [];
    sel.split(',').map((s) => s.trim()).forEach((part) => {
      const chain = part.split(/\s+/).map(parseSimple);
      this._walk((el) => {
        if (!matches(el, chain[chain.length - 1])) return;
        let i = chain.length - 2, p = el.parentNode;
        while (i >= 0 && p) { if (matches(p, chain[i])) i--; p = p.parentNode; }
        if (i < 0 && !out.includes(el)) out.push(el);
      });
    });
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}

function makeDocument() {
  const doc = { activeElement: null, listeners: {}, title: '' };
  doc.createElement = (t) => new El(t, doc);
  doc.createTextNode = (t) => { const n = new El('#text', doc); n.nodeType = 3; n._text = String(t); return n; };
  doc.documentElement = new El('html', doc);
  doc.head = new El('head', doc);
  doc.body = new El('body', doc);
  doc.documentElement.appendChild(doc.head); doc.documentElement.appendChild(doc.body);
  doc.querySelector = (s) => doc.documentElement.querySelector(s);
  doc.querySelectorAll = (s) => doc.documentElement.querySelectorAll(s);
  doc.getElementById = (id) => doc.documentElement.querySelector('#' + id);
  doc.addEventListener = (t, f) => { (doc.listeners[t] = doc.listeners[t] || []).push(f); };
  doc.hidden = false;
  // index.html'deki öğeler
  const add = (tag, id, parent) => { const e = new El(tag, doc); e.setAttribute('id', id); (parent || doc.body).appendChild(e); return e; };
  const app = add('div', 'app');
  add('canvas', 'game', app); add('div', 'racebar', app);
  const touch = add('div', 'touch', app);
  ['t-pause', 't-bomb', 't-dash', 't-boost'].forEach((id) => { const b = add('button', id, touch); if (id !== 't-pause') b.setAttribute('data-i18n', 'touch.' + id.slice(2)); });
  add('div', 'ui', app); add('div', 'toast', app);
  return doc;
}

/** Tarayıcı benzeri genel ortamı kurar ve verilen dosyaları sırayla çalıştırır. */
function setupBrowser(opts = {}) {
  const g = globalThis;
  const doc = makeDocument();
  g.document = doc;
  g.window = g;
  g.localStorage = memStorage();
  g.sessionStorage = memStorage();
  g.location = { protocol: 'http:', search: opts.search || '', href: 'http://localhost/' };
  g.devicePixelRatio = 1; g.innerWidth = 800; g.innerHeight = 600;
  g.matchMedia = () => ({ matches: false, addEventListener() {} });
  g.confirm = () => true;
  g.requestAnimationFrame = () => 0;
  g.addEventListener = g.addEventListener || (() => {});
  g.fetch = async (url) => {
    const p = path.join(ROOT, String(url).replace(/^\/+/, '').split('?')[0]);
    if (!fs.existsSync(p)) return { ok: false, status: 404, json: async () => ({}) };
    const text = fs.readFileSync(p, 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(text), text: async () => text };
  };
  for (const f of opts.files || []) vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
  return { doc };
}

/** SDK dosyasını yeni bir örnek olarak yükler (her çağrı ayrı durum). */
function loadSdkInstance(file) {
  const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', code)(mod, mod.exports);
  return mod.exports;
}

const GAME_FILES = ['js/core/rng.js', 'js/core/data.js', 'js/core/sim.js', 'js/core/progress.js', 'js/audio.js', 'js/input.js', 'js/render.js', 'js/net.js', 'js/app.js'];

module.exports = { ROOT, setupBrowser, loadSdkInstance, memStorage, fakeCtx, GAME_FILES };
