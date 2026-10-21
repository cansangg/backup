/**
 * 修复验证：滚动条已独立为 DOM 元素，放在画布外。
 *
 * 验证点：
 *   1. 滚动条是独立 DOM 元素（不在 canvas 内）
 *   2. 在滚动条上 pointerdown/move/up → 不添加音符，且 scrollX 改变
 *   3. 在画布背景点击 → 正常添加音符（对照）
 *   4. 画布上任意位置点击都不会因滚动条而误添加
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FE = path.join(__dirname, '..', 'frontend');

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

class El {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.style = {}; this.children = []; this._ev = {}; this._attrs = {};
    this.clientWidth = 1200; this.clientHeight = 340; this.width = 1200; this.height = 340;
    this._classes = new Set(); this.offsetWidth = 40; this.offsetLeft = 0;
  }
  get classList() {
    const self = this;
    return {
      add: (c) => self._classes.add(c),
      remove: (c) => self._classes.delete(c),
      contains: (c) => self._classes.has(c),
    };
  }
  get className() { return Array.from(this._classes).join(' '); }
  set className(v) { this._classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  getContext() { return makeCtx(); }
  addEventListener(t, f) { (this._ev[t] = this._ev[t] || []).push(f); }
  removeEventListener() {}
  dispatch(t, e) { (this._ev[t] || []).forEach((f) => f(e)); }
  appendChild(c) { this.children.push(c); c._parent = this; return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight, right: this.clientWidth, bottom: this.clientHeight };
  }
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

// 放大使内容超出视口
ed.pxPerBeat = 60;
ed.scrollX = 0;
ed.draw();

// 1) 滚动条是独立 DOM 元素
check('滚动条是独立 DOM 元素（不在 canvas 内）', ed.scrollbarEl === scrollbar && ed.scrollThumbEl === thumb);

// 2) 在滚动条上拖动 → 不添加音符，scrollX 改变
const notesBefore = ed.notes.length;
scrollbar.dispatch('pointerdown', { clientX: 100, clientY: 8, pointerId: 1, button: 0, preventDefault: () => {} });
scrollbar.dispatch('pointermove', { clientX: 300, clientY: 8, pointerId: 1 });
scrollbar.dispatch('pointerup', { clientX: 300, clientY: 8, pointerId: 1 });
console.log(`滚动条拖动前音符数: ${notesBefore}, 后: ${ed.notes.length}, scrollX: ${ed.scrollX.toFixed(0)}`);
check('滚动条拖动不添加音符', ed.notes.length === notesBefore);
check('滚动条拖动改变 scrollX', ed.scrollX > 0);

// 3) 画布背景点击 → 正常添加音符（对照）
ed.scrollX = 0;
const notesBefore2 = ed.notes.length;
canvas.dispatch('pointerdown', { clientX: 300, clientY: 100, pointerId: 2, button: 0 });
canvas.dispatch('pointerup', { clientX: 300, clientY: 100, pointerId: 2 });
console.log(`画布背景点击前音符数: ${notesBefore2}, 后: ${ed.notes.length}`);
check('画布背景点击正常添加音符（对照）', ed.notes.length === notesBefore2 + 1);

// 4) 画布底部（原滚动条位置）点击 → 现在应正常添加音符（因为滚动条已移出）
ed.scrollX = 0;
const notesBefore3 = ed.notes.length;
const bottomY = ed.H - 5;   // 画布最底部
canvas.dispatch('pointerdown', { clientX: 300, clientY: bottomY, pointerId: 3, button: 0 });
canvas.dispatch('pointerup', { clientX: 300, clientY: bottomY, pointerId: 3 });
console.log(`画布底部点击前音符数: ${notesBefore3}, 后: ${ed.notes.length}`);
check('画布底部点击正常添加音符（滚动条已移出画布）', ed.notes.length === notesBefore3 + 1);

// 5) 滚动条滑块位置同步
ed.scrollX = 0;
ed._syncScrollbar();
const left0 = thumb.style.left;
ed.scrollX = ed.contentW;   // 滚到最右
ed._clampScroll();
ed._syncScrollbar();
const left1 = thumb.style.left;
console.log(`滑块位置: 最左=${left0}, 最右=${left1}`);
check('滚动条滑块位置随 scrollX 同步', left0 !== left1);

console.log('\n===== 独立 DOM 滚动条 修复验证 =====\n');
let ok = true;
results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
console.log('\n' + (ok ? '🎉 修复通过：滚动条独立于画布，不再误添加音符' : '⚠️ 仍存在问题'));
process.exit(ok ? 0 : 1);
