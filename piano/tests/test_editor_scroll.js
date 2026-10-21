/**
 * 序列编辑器：3分钟时长 + 独立 DOM 滚动条导航 验证
 *
 * 验证点：
 *   1. 默认总时长 >= 180 秒（3分钟）
 *   2. 打开时 fit 后，可视区能覆盖完整时长
 *   3. 独立 DOM 滚动条存在且可拖动（scrollX 随拖动变化）
 *   4. 点击轨道可跳转
 *   5. 滚轮默认纵向滚动，Shift+滚轮横向滚动
 *   6. 时间刻度绘制（分:秒）被调用
 *   7. 拖动时显示时间范围气泡
 *   8. 30分钟时长也能 fit
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FE = path.join(__dirname, '..', 'frontend');

let DRAWN_TEXT = [];

function makeCtx() {
  const noop = () => {};
  return {
    canvas: { width: 1200, height: 340 },
    _font: '10px',
    set font(v) { this._font = v; },
    get font() { return this._font; },
    fillText: (t) => { DRAWN_TEXT.push(String(t)); },
    measureText: (t) => ({ width: String(t).length * 6 }),
    fillRect: noop, clearRect: noop, beginPath: noop, moveTo: noop, lineTo: noop,
    stroke: noop, fill: noop, arcTo: noop, closePath: noop, save: noop, restore: noop,
    setTransform: noop, translate: noop, scale: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    fillStyle: '', strokeStyle: '', lineWidth: 1, shadowBlur: 0, shadowColor: '',
  };
}

class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.style = {}; this.children = []; this._ev = {}; this._attrs = {};
    this.clientWidth = 1200; this.clientHeight = 340; this.width = 1200; this.height = 340;
    this._ctx = makeCtx(); this._classes = new Set(); this.offsetWidth = 40;
  }
  get classList() {
    const self = this;
    return { add: (c) => self._classes.add(c), remove: (c) => self._classes.delete(c), contains: (c) => self._classes.has(c) };
  }
  get className() { return Array.from(this._classes).join(' '); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  getContext() { return this._ctx; }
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
  querySelector() { return new El('div'); }
  setPointerCapture() {}
  get parentElement() { return this._parent || (this._parent = new El('div')); }
  remove() { if (this._parent) this._parent.removeChild(this); }
}

const doc = {
  createElement: (t) => new El(t),
  getElementById: () => new El('div'),
  querySelector: () => new El('div'),
  addEventListener: () => {},
  body: new El('body'),
};
const win = {
  devicePixelRatio: 1, innerWidth: 1200, innerHeight: 800,
  addEventListener: () => {}, requestAnimationFrame: (f) => 0, cancelAnimationFrame: () => {},
  document: doc, setTimeout: () => 0, clearTimeout: () => {}, console,
};
win.window = win;

const sandbox = {
  window: win, document: doc, console, Math, Date, JSON,
  requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame,
  setTimeout: win.setTimeout, clearTimeout: win.clearTimeout,
  devicePixelRatio: 1, innerWidth: 1200, addEventListener: () => {},
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(`window.PianoUtils={midiToName:m=>'C'+m,midiToFreq:m=>440};`, sandbox);
vm.runInContext(fs.readFileSync(path.join(FE, 'js/sequence-editor.js'), 'utf8'), sandbox);

const canvas = new El('canvas');
const scrollbar = new El('div');
scrollbar.clientWidth = 1148;
const thumb = new El('div');
thumb.offsetWidth = 40;
scrollbar.appendChild(thumb);

const ed = new sandbox.window.SequenceEditor(canvas, { scrollbar, scrollThumb: thumb });

const results = [];
const check = (n, c) => results.push([n, !!c]);

// 1) 默认总时长 >= 180 秒
check('默认总时长 >= 180 秒（3分钟）', ed.totalMs >= 180000);

// 2) fit 后可视区覆盖完整时长
const viewW = Math.max(100, ed.W - ed.labelW);
ed.pxPerBeat = Math.max(0.1, Math.min(400, viewW / ed.totalBeats));
ed.scrollX = 0;
const visibleSec = (ed.W - ed.labelW) * ed.msPerPx / 1000;
check('fit 后可视区覆盖完整时长（>=180s）', visibleSec >= 179);

// 3) 独立 DOM 滚动条拖动
ed.pxPerBeat = 60;
ed.scrollX = 0;
ed.draw();
check('滚动条是独立 DOM 元素', ed.scrollbarEl === scrollbar && ed.scrollThumbEl === thumb);
scrollbar.dispatch('pointerdown', { clientX: 100, clientY: 8, pointerId: 1, button: 0, preventDefault: () => {} });
check('滚动条 pointerdown 进入拖动状态', !!ed._sbDrag);
scrollbar.dispatch('pointermove', { clientX: 400, clientY: 8, pointerId: 1 });
check('拖动滚动条改变 scrollX', ed.scrollX > 0);
scrollbar.dispatch('pointerup', { clientX: 400, clientY: 8, pointerId: 1 });
check('松开后退出拖动状态', !ed._sbDrag);

// 4) 点击轨道跳转
ed.scrollX = 0;
scrollbar.dispatch('pointerdown', { clientX: 900, clientY: 8, pointerId: 2, button: 0, preventDefault: () => {} });
check('点击轨道右侧可跳转（scrollX 增大）', ed.scrollX > 0);
scrollbar.dispatch('pointerup', { clientX: 900, clientY: 8, pointerId: 2 });

// 5) 滚轮：默认纵向滚动，Shift+滚轮横向滚动
ed.scrollX = 0; ed.scrollY = 0;
canvas.dispatch('wheel', { deltaX: 0, deltaY: 200, shiftKey: false, ctrlKey: false, metaKey: false, preventDefault: () => {}, clientX: 600, clientY: 100 });
check('滚轮默认纵向滚动', ed.scrollY > 0);
ed.scrollX = 0;
canvas.dispatch('wheel', { deltaX: 0, deltaY: 200, shiftKey: true, ctrlKey: false, metaKey: false, preventDefault: () => {}, clientX: 600, clientY: 100 });
check('Shift+滚轮横向滚动', ed.scrollX > 0);

// 6) 时间刻度绘制（分:秒）
DRAWN_TEXT = [];
ed.scrollX = 0;
ed.pxPerBeat = 60;
ed.draw();
const hasTimeLabel = DRAWN_TEXT.some((t) => /^\d+:\d{2}$/.test(t));
check('顶部标尺绘制时间刻度（分:秒）', hasTimeLabel);

// 7) 拖动时显示时间范围气泡（DOM 元素）
ed.scrollX = 0;
ed._syncScrollbar();
const tipText = ed._sbTip ? ed._sbTip.textContent : '';
console.log(`  时间气泡内容: "${tipText}"`);
check('滚动条时间范围气泡显示（分:秒 – 分:秒）', /^\d+:\d{2} – \d+:\d{2}$/.test(tipText));

// 8) 30分钟时长也能 fit
ed.setMinDuration(1800);
const fit30 = Math.max(0.1, Math.min(400, viewW / ed.totalBeats));
ed.pxPerBeat = fit30;
const vis30 = (ed.W - ed.labelW) * ed.msPerPx / 1000;
check('30分钟时长 fit 后可视区覆盖完整（>=1800s）', vis30 >= 1799);

console.log('\n===== 序列编辑器 3分钟 + 独立滚动条 验证 =====\n');
let ok = true;
results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
console.log('\n' + (ok ? '🎉 全部通过：支持3分钟+，独立滚动条可拖动导航' : '⚠️ 存在失败项'));
process.exit(ok ? 0 : 1);
