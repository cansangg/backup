/**
 * 验证两个功能：
 *   1. 鼠标点击琴键后，松开鼠标应正确释放音符（不会一直响）
 *   2. 自定义键位设置功能可用（点击输入框 → 按键 → 绑定）
 *
 * 通过完整加载前端 JS + 模拟 DOM 事件来验证。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FE = path.join(__dirname, '..', 'frontend');

// ---------- 记录 canvas 绘制 ----------
function makeCtx() {
  const noop = () => {};
  return new Proxy({}, {
    get: (t, k) => {
      if (k === 'canvas') return { width: 1200, height: 340 };
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'createLinearGradient') return () => ({ addColorStop: noop });
      return noop;
    },
  });
}

// ---------- 极简 DOM ----------
class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.style = {}; this.children = []; this._ev = {}; this._attrs = {};
    this.clientWidth = 1200; this.clientHeight = 340; this.width = 1200; this.height = 340;
    this._classes = new Set(); this._html = ''; this.value = ''; this.disabled = false;
    this.dataset = {}; this.offsetLeft = 0; this.offsetWidth = 24; this.scrollLeft = 0;
    this._text = '';
  }
  get classList() {
    const self = this;
    return {
      add: (c) => self._classes.add(c),
      remove: (c) => self._classes.delete(c),
      contains: (c) => self._classes.has(c),
      toggle: (c, f) => { const has = self._classes.has(c); const want = f === undefined ? !has : f; want ? self._classes.add(c) : self._classes.delete(c); return want; },
    };
  }
  get className() { return Array.from(this._classes).join(' '); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get innerHTML() { return this._html; }
  set innerHTML(v) {
    this._html = String(v);
    this.children = [];
    // 简化解析：为每个 <input ... data-midi="N" ...> 创建 input 子元素
    const re = /<input[^>]*data-midi="(\d+)"[^>]*>/g;
    let m;
    while ((m = re.exec(this._html)) !== null) {
      const inp = new El('input');
      inp.dataset.midi = m[1];
      inp._parent = this;
      this.children.push(inp);
    }
  }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); }
  getContext() { return makeCtx(); }
  addEventListener(t, f) { (this._ev[t] = this._ev[t] || []).push(f); }
  removeEventListener(t, f) { if (this._ev[t]) this._ev[t] = this._ev[t].filter((x) => x !== f); }
  dispatch(t, e) { (this._ev[t] || []).forEach((f) => f(e)); }
  appendChild(c) { this.children.push(c); c._parent = this; return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; }
  getBoundingClientRect() {
    const left = parseFloat(this.style.left) || 0;
    const width = parseFloat(this.style.width) || this.clientWidth;
    return { left, top: 0, width, height: this.clientHeight, right: left + width, bottom: this.clientHeight };
  }
  setAttribute(k, v) { this._attrs[k] = v; }
  getAttribute(k) { return this._attrs[k] != null ? this._attrs[k] : null; }
  querySelector(sel) { return this._find(sel); }
  querySelectorAll(sel) { return this._findAll(sel); }
  _find(sel) { return this._findAll(sel)[0] || new El('div'); }
  _findAll(sel) {
    const out = [];
    const walk = (n) => n.children.forEach((c) => { if (matchSel(c, sel)) out.push(c); walk(c); });
    walk(this);
    return out;
  }
  setPointerCapture() {}
  get parentElement() { return this._parent || (this._parent = new El('div')); }
  focus() {} blur() {} click() { this.dispatch('click', {}); }
  remove() { if (this._parent) this._parent.removeChild(this); }
  closest(sel) { let n = this; while (n) { if (matchSel(n, sel)) return n; n = n._parent; } return null; }
}

function matchSel(el, sel) {
  sel = sel.trim();
  if (sel.startsWith('#')) return el._attrs.id === sel.slice(1);
  if (sel.startsWith('.')) return el._classes.has(sel.slice(1));
  if (sel.startsWith('[')) {
    const m = sel.match(/\[([\w-]+)(?:=([^\]]+))?\]/);
    if (!m) return false;
    const key = m[1].replace(/^data-/, '');
    if (m[2] != null) return String(el.dataset[key]) === m[2].replace(/['"]/g, '');
    return el.dataset[key] != null;
  }
  return el.tagName === sel.toUpperCase();
}

// ---------- 构建 document ----------
const root = new El('body');
const registry = {};
function reg(id, tag) {
  const el = new El(tag || 'div');
  el._attrs.id = id;
  registry['#' + id] = el;
  root.appendChild(el);
  return el;
}

// 键盘容器 + 琴键
const keyboard = reg('keyboard');
const keyEls = {};
for (let m = 21; m <= 108; m++) {
  const k = new El('div');
  k._classes.add('key');
  k.dataset.midi = String(m);
  k._attrs.id = 'key-' + m;
  keyboard.appendChild(k);
  keyEls[m] = k;
}

// 键位设置弹窗
reg('modalKeymap');
reg('kmList');
reg('kmSearch', 'input');
reg('kmReset', 'button'); reg('kmClear', 'button'); reg('kmAuto', 'button');
reg('kmSave', 'button'); reg('kmDelete', 'button'); reg('kmPresets', 'select');
reg('btnKeymap', 'button');
// 其他必需元素
['timbre', 'velocity', 'volume', 'reverb', 'tail', 'octave', 'btnSustain', 'btnMetro',
 'btnRecord', 'btnPlay', 'btnSeq', 'btnRoom', 'kbLeft', 'kbRight', 'npNotes', 'engineInfo',
 'viz', 'keyboardWrap', 'chatSend', 'chatInput', 'roomJoin', 'roomName', 'userName',
 'seqCanvas', 'seqCanvasWrap', 'seqScrollbar', 'seqScrollThumb', 'seqPlay', 'seqStop',
 'seqClear', 'seqSave', 'seqNew', 'seqName', 'seqBpm', 'seqTimbre', 'seqRefresh',
 'seqSearch', 'seqLibList', 'seqZoomIn', 'seqZoomOut', 'seqZoomFit', 'seqZoomVal',
 'seqLenInfo', 'modalSeq', 'modalRoom', 'chatList', 'roomList', 'presetList'].forEach((id) => reg(id));

const doc = {
  createElement: (t) => new El(t),
  getElementById: (id) => registry['#' + id] || new El('div'),
  querySelector: (sel) => registry[sel] || root._find(sel),
  querySelectorAll: (sel) => root._findAll(sel),
  addEventListener: (t, f) => { (doc._ev = doc._ev || {})[t] = (doc._ev[t] || []).concat(f); },
  removeEventListener: (t, f) => { if (doc._ev && doc._ev[t]) doc._ev[t] = doc._ev[t].filter((x) => x !== f); },
  dispatch: (t, e) => { ((doc._ev || {})[t] || []).forEach((f) => f(e)); },
  body: root, documentElement: root,
  activeElement: { tagName: 'BODY' },
  elementFromPoint: (x, y) => {
    // 简化：返回 y 对应的琴键（用于 hit 测试）
    return doc._pointTarget || null;
  },
};

const win = {
  devicePixelRatio: 1, innerWidth: 1200, innerHeight: 800,
  addEventListener: (t, f) => { (win._ev = win._ev || {})[t] = (win._ev[t] || []).concat(f); },
  removeEventListener: (t, f) => { if (win._ev && win._ev[t]) win._ev[t] = win._ev[t].filter((x) => x !== f); },
  dispatch: (t, e) => { ((win._ev || {})[t] || []).forEach((f) => f(e)); },
  requestAnimationFrame: (f) => 0, cancelAnimationFrame: () => {},
  document: doc, setTimeout: (f) => { try { f(); } catch (e) {} return 0; },
  clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
  console, location: { href: 'http://127.0.0.1:8899/', protocol: 'http:', host: '127.0.0.1:8899' },
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  navigator: { userAgent: 'node' },
  alert: () => {}, confirm: () => true, prompt: () => null,
  fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }),
  io: () => ({ on: () => {}, emit: () => {}, connected: false, disconnect: () => {} }),
  AudioContext: function () {
    const P = () => ({ value: 0, setValueAtTime: () => {}, linearRampToValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, setTargetAtTime: () => {}, cancelScheduledValues: () => {} });
    const N = () => ({ connect: () => {}, disconnect: () => {} });
    return {
      sampleRate: 48000, state: 'running', currentTime: 0, destination: new El('div'),
      createGain: () => Object.assign(N(), { gain: P() }),
      createOscillator: () => Object.assign(N(), { type: 'sine', frequency: P(), detune: P(), start: () => {}, stop: () => {} }),
      createBiquadFilter: () => Object.assign(N(), { type: 'lowpass', frequency: P(), Q: P(), gain: P() }),
      createDynamicsCompressor: () => Object.assign(N(), { threshold: P(), knee: P(), ratio: P(), attack: P(), release: P() }),
      createConvolver: () => Object.assign(N(), { buffer: null }),
      createAnalyser: () => Object.assign(N(), { fftSize: 2048, frequencyBinCount: 1024, getByteFrequencyData: () => {}, getByteTimeDomainData: () => {} }),
      createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len), length: len }),
      createBufferSource: () => Object.assign(N(), { buffer: null, start: () => {}, stop: () => {} }),
      createWaveShaper: () => Object.assign(N(), { curve: null, oversample: 'none' }),
      createStereoPanner: () => Object.assign(N(), { pan: P() }),
      createDelay: () => Object.assign(N(), { delayTime: P() }),
      resume: () => Promise.resolve(),
    };
  },
};
win.window = win; win.globalThis = win;

const sandbox = {
  window: win, document: doc, console, Math, Date, JSON, Object, Array, String, Number, Boolean,
  requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame,
  setTimeout: win.setTimeout, clearTimeout: win.clearTimeout,
  setInterval: win.setInterval, clearInterval: win.clearInterval,
  devicePixelRatio: 1, innerWidth: 1200, addEventListener: win.addEventListener,
  localStorage: win.localStorage, navigator: win.navigator,
  alert: win.alert, confirm: win.confirm, prompt: win.prompt,
  fetch: win.fetch, io: win.io, AudioContext: win.AudioContext, location: win.location,
  performance: { now: () => Date.now() },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  matchMedia: () => ({ matches: false, addListener: () => {}, removeListener: () => {} }),
  Image: function () { return {}; },
  XMLHttpRequest: function () { return { open: () => {}, send: () => {}, setRequestHeader: () => {}, addEventListener: () => {} }; },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

const files = ['js/api.js', 'js/audio-engine.js', 'js/keymap.js', 'js/visualizer.js', 'js/sequence-editor.js', 'js/sequence-manager.js', 'js/app.js'];
for (const f of files) {
  try { vm.runInContext(fs.readFileSync(path.join(FE, f), 'utf8'), sandbox, { filename: f }); }
  catch (e) { console.log(`⚠️ 加载 ${f} 出错: ${e.message}`); }
}

(async () => {
  doc.dispatch('DOMContentLoaded', {});
  await new Promise((r) => setImmediate(r));

  const engine = win.__engine;
  const results = [];
  const check = (n, c) => results.push([n, !!c]);

  console.log('\n===== 鼠标点击琴键 + 键位设置 验证 =====\n');

  // ---------- 问题1：鼠标点击琴键后正确释放 ----------
  await engine.init();
  const midi = 60;
  const keyEl = keyEls[midi];
  doc._pointTarget = keyEl;   // elementFromPoint 返回该琴键

  // 模拟 pointerdown
  keyboard.dispatch('pointerdown', {
    clientX: 100, clientY: 100, pointerId: 1, shiftKey: false,
    target: keyEl,
  });
  await new Promise((r) => setImmediate(r));
  const voicesAfterDown = engine.activeVoices;
  console.log(`pointerdown 后活跃音符数: ${voicesAfterDown}`);
  check('鼠标按下琴键发声', voicesAfterDown >= 1);

  // 模拟 pointerup（在 window 上）
  win.dispatch('pointerup', { pointerId: 1 });
  const voicesAfterUp = engine.activeVoices;
  console.log(`pointerup 后活跃音符数: ${voicesAfterUp}`);
  check('鼠标松开后音符被释放（不会一直响）', voicesAfterUp === 0);

  // ---------- 问题2：键位设置功能 ----------
  // 打开键位设置
  registry['#btnKeymap'].dispatch('click', {});
  check('键位设置弹窗可打开', registry['#modalKeymap']._classes.has('show'));

  // 渲染键位列表
  const kmList = registry['#kmList'];
  console.log(`键位列表项数: ${kmList.children.length}`);
  check('键位列表已渲染', kmList.children.length > 0);

  // 模拟点击某个输入框开始捕获
  const firstItem = kmList.children[0];
  const inp = firstItem.querySelector('input');
  const targetMidi = parseInt(inp.dataset.midi, 10);
  console.log(`捕获目标音符 midi=${targetMidi}`);
  inp.dispatch('click', {});

  // 模拟按下键盘 'k'
  win.dispatch('keydown', { key: 'k', preventDefault: () => {}, stopPropagation: () => {} });

  // 验证绑定生效
  const keymap = win.__keymap;
  const boundKey = keymap ? keymap.getKey(targetMidi) : null;
  console.log(`绑定后 midi=${targetMidi} 的键位: "${boundKey}"`);
  check('自定义键位绑定生效', boundKey === 'k');

  // 验证反向映射
  const backMidi = keymap ? keymap.getMidi('k') : null;
  check('反向映射正确（k → midi）', backMidi === targetMidi);

  console.log('\n===== 断言结果 =====');
  let ok = true;
  results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
  console.log('\n' + (ok ? '🎉 两个功能验证通过' : '⚠️ 存在失败项'));
  process.exit(ok ? 0 : 1);
})();
