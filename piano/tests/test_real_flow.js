/**
 * 真实流程验证：完整加载前端 JS，走 openSequenceEditor 流程，
 * 检查序列编辑器实际渲染状态（时长、缩放、滚动条）。
 *
 * 这是最接近真实浏览器的验证（不依赖真实浏览器）。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FE = path.join(__dirname, '..', 'frontend');

// ---------- 记录 canvas 绘制 ----------
let DRAWN_TEXT = [];
let DRAWN_RECTS = [];
let LAST_CTX = null;

function makeCtx(canvas) {
  const noop = () => {};
  const ctx = {
    canvas: canvas || { width: 1200, height: 340 },
    _font: '10px',
    set font(v) { this._font = v; },
    get font() { return this._font; },
    fillText: (t) => { DRAWN_TEXT.push(String(t)); },
    measureText: (t) => ({ width: String(t).length * 6 }),
    fillRect: (x, y, w, h) => { DRAWN_RECTS.push({ x, y, w, h }); },
    clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
    fill: noop, arcTo: noop, closePath: noop, save: noop, restore: noop,
    setTransform: noop, translate: noop, scale: noop, arc: noop, rect: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    fillStyle: '', strokeStyle: '', lineWidth: 1, shadowBlur: 0, shadowColor: '',
    globalAlpha: 1,
  };
  LAST_CTX = ctx;
  return ctx;
}

// ---------- 极简 DOM ----------
class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.style = {}; this.children = []; this._ev = {}; this._attrs = {};
    this.clientWidth = 1200; this.clientHeight = 340; this.width = 1200; this.height = 340;
    this._ctx = null; this._classes = new Set(); this._html = ''; this.value = '';
    this.disabled = false; this.dataset = {};
  }
  get classList() {
    const self = this;
    return {
      add: (c) => self._classes.add(c),
      remove: (c) => self._classes.delete(c),
      contains: (c) => self._classes.has(c),
      toggle: (c) => self._classes.has(c) ? self._classes.delete(c) : self._classes.add(c),
    };
  }
  get className() { return Array.from(this._classes).join(' '); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); }
  get textContent() { return this._text || ''; }
  set textContent(v) { this._text = String(v); }
  getContext() { if (!this._ctx) this._ctx = makeCtx(this); return this._ctx; }
  addEventListener(t, f) { (this._ev[t] = this._ev[t] || []).push(f); }
  removeEventListener() {}
  dispatch(t, e) { (this._ev[t] || []).forEach((f) => f(e)); }
  appendChild(c) { this.children.push(c); c._parent = this; return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; }
  getBoundingClientRect() {
    const left = parseFloat(this.style.left) || 0;
    const width = parseFloat(this.style.width) || this.clientWidth;
    return { left, top: 0, width, height: this.clientHeight, right: left + width, bottom: this.clientHeight };
  }
  get offsetWidth() { return parseFloat(this.style.width) || this._offsetWidth || 40; }
  set offsetWidth(v) { this._offsetWidth = v; }
  setAttribute(k, v) { this._attrs[k] = v; }
  getAttribute(k) { return this._attrs[k] != null ? this._attrs[k] : null; }
  querySelector(sel) { return this._find(sel); }
  querySelectorAll(sel) { return this._findAll(sel); }
  _find(sel) {
    // 支持 #id / .class / [data-x] / tag
    const all = this._findAll(sel);
    return all[0] || new El('div');
  }
  _findAll(sel) {
    const out = [];
    const walk = (node) => {
      node.children.forEach((c) => {
        if (matchSel(c, sel)) out.push(c);
        walk(c);
      });
    };
    walk(this);
    return out;
  }
  setPointerCapture() {}
  get parentElement() { return this._parent || (this._parent = new El('div')); }
  focus() {} blur() {} click() { this.dispatch('click', {}); }
  remove() { const p = this._parent; if (p) p.removeChild(this); }
  insertBefore(c) { this.children.unshift(c); return c; }
  contains() { return false; }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get offsetWidth() { return this.clientWidth; }
  get offsetHeight() { return this.clientHeight; }
  get scrollWidth() { return this.clientWidth; }
  get scrollHeight() { return this.clientHeight; }
  scrollTo() {} scrollIntoView() {}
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

// 构建一个包含所有需要元素的 document
const root = new El('body');
const registry = {};
function reg(id, tag) {
  const el = new El(tag || 'div');
  el._attrs.id = id;
  registry['#' + id] = el;
  root.appendChild(el);
  return el;
}

// 序列编辑器相关元素
reg('modalSeq');
reg('seqCanvas', 'canvas');
reg('seqCanvasWrap');
reg('seqScrollbar'); reg('seqScrollThumb');
reg('seqPlay', 'button'); reg('seqStop', 'button');
reg('seqClear', 'button'); reg('seqSave', 'button'); reg('seqNew', 'button');
reg('seqName', 'input'); reg('seqBpm', 'input'); reg('seqTimbre', 'select');
reg('seqRefresh', 'button'); reg('seqSearch', 'input'); reg('seqLibList');
reg('seqZoomIn', 'button'); reg('seqZoomOut', 'button'); reg('seqZoomFit', 'button');
reg('seqZoomVal'); reg('seqLenInfo');
reg('btnSeq', 'button');
// 时长预设按钮
['60', '180', '300', '600', '1800'].forEach((d) => {
  const b = new El('button');
  b.dataset.dur = d;
  b._classes.add('mini');
  root.appendChild(b);
});

const doc = {
  createElement: (t) => new El(t),
  getElementById: (id) => registry['#' + id] || new El('div'),
  querySelector: (sel) => {
    if (registry[sel]) return registry[sel];
    return root._find(sel);
  },
  querySelectorAll: (sel) => root._findAll(sel),
  addEventListener: (t, f) => { (doc._ev = doc._ev || {})[t] = (doc._ev[t] || []).concat(f); },
  dispatch: (t, e) => { ((doc._ev || {})[t] || []).forEach((f) => f(e)); },
  body: root,
  documentElement: root,
};

const win = {
  devicePixelRatio: 1, innerWidth: 1200, innerHeight: 800,
  addEventListener: () => {}, removeEventListener: () => {},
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
      sampleRate: 48000, state: 'running', currentTime: 0,
      destination: new El('div'),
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
win.window = win;
win.globalThis = win;

const sandbox = {
  window: win, document: doc, console, Math, Date, JSON, Object, Array, String, Number, Boolean,
  requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame,
  setTimeout: win.setTimeout, clearTimeout: win.clearTimeout,
  setInterval: win.setInterval, clearInterval: win.clearInterval,
  devicePixelRatio: 1, innerWidth: 1200, addEventListener: () => {},
  localStorage: win.localStorage, navigator: win.navigator,
  alert: win.alert, confirm: win.confirm, prompt: win.prompt,
  fetch: win.fetch, io: win.io, AudioContext: win.AudioContext,
  location: win.location,
  performance: { now: () => Date.now() },
  getComputedStyle: () => ({ getPropertyValue: () => '' }),
  matchMedia: () => ({ matches: false, addListener: () => {}, removeListener: () => {} }),
  Image: function () { return {}; },
  XMLHttpRequest: function () { return { open: () => {}, send: () => {}, setRequestHeader: () => {}, addEventListener: () => {} }; },
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// 加载所有前端 JS（顺序同 index.html）
const files = ['js/api.js', 'js/audio-engine.js', 'js/keymap.js', 'js/visualizer.js', 'js/sequence-editor.js', 'js/sequence-manager.js', 'js/app.js'];
for (const f of files) {
  const code = fs.readFileSync(path.join(FE, f), 'utf8');
  try {
    vm.runInContext(code, sandbox, { filename: f });
  } catch (e) {
    console.log(`⚠️ 加载 ${f} 出错: ${e.message}`);
  }
}

(async () => {
// 触发 DOMContentLoaded
try { doc.dispatch('DOMContentLoaded', {}); } catch (e) { console.log('boot 出错:', e.message, e.stack); }
// boot 是 async，等待微任务
await new Promise((r) => setImmediate(r));

// 调用 openSequenceEditor（通过点击 btnSeq）
const btnSeq = registry['#btnSeq'];
try { btnSeq.dispatch('click', {}); } catch (e) { console.log('openSequenceEditor 出错:', e.message); }

// 获取编辑器实例
const seqEditor = win.__seqEditor || (win.seqEditor);
console.log('\n===== 真实流程验证 =====\n');

const results = [];
const check = (n, c) => results.push([n, !!c]);

if (!seqEditor) {
  console.log('❌ 无法获取 seqEditor 实例（可能未暴露到 window）');
  // 尝试从 canvas 反查
  console.log('提示：需要在 app.js 暴露 seqEditor 到 window 以便测试');
  process.exit(1);
}

// 1) 总时长
check('总时长 >= 180 秒（3分钟）', seqEditor.totalMs >= 180000);

// 2) 打开后 fit：可视区覆盖完整时长
const visibleSec = (seqEditor.W - seqEditor.labelW) * seqEditor.msPerPx / 1000;
console.log(`  总时长: ${(seqEditor.totalMs / 1000).toFixed(1)}s`);
console.log(`  可视区: ${visibleSec.toFixed(1)}s`);
console.log(`  pxPerBeat: ${seqEditor.pxPerBeat.toFixed(3)}`);
// 默认缩放改为"可读缩放"（>=24px/拍），音符清晰可见，超出部分用滚动查看
check('默认缩放足够大（音符清晰可读，>=24px/拍）', seqEditor.pxPerBeat >= 24);
check('总时长仍为 3 分钟（可滚动查看全部）', seqEditor.totalMs >= 180000);

// 3) 滚动条存在
check('滚动条为独立 DOM 元素（不在画布内）', !!seqEditor.scrollbarEl && !!seqEditor.scrollThumbEl);

// ---------- 问题1：余音起音验证（真实流程）----------
console.log('\n--- 余音起音验证 ---');
const engine = win.__engine || null;
// 通过 app 的 engine 实例（暴露）
const eng = win.__engine;
if (eng) {
  await eng.init();
  // 统计振荡器创建
  let oscCreated = 0;
  const origCreateOsc = eng.ctx.createOscillator.bind(eng.ctx);
  eng.ctx.createOscillator = () => { oscCreated++; return origCreateOsc(); };

  eng.noteOn(60, 0.9);
  const afterOn = oscCreated;
  eng.noteOff(60);
  const afterOff = oscCreated;
  console.log(`  noteOn 后振荡器: ${afterOn}, noteOff 后: ${afterOff}`);
  check('松键后未新建振荡器（无"再按一遍"音源）', afterOff === afterOn);
  check('_spawnTail 已废弃（_tails 为空）', eng._tails.length === 0);
} else {
  console.log('  ⚠️ 未获取到 engine 实例，跳过余音验证');
}

console.log('\n===== 断言结果 =====');
let ok = true;
results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
console.log('\n' + (ok ? '🎉 真实流程验证通过' : '⚠️ 存在失败项'));
process.exit(ok ? 0 : 1);
})();
