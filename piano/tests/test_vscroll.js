/**
 * 验证：序列编辑器纵向滚动（查看所有音高 C2~C7）
 *
 * 问题：音高范围 36~96 共 61 个半音，每行 14px 需 876px，画布仅 340px，
 *      导致大部分音高被挡住。
 *
 * 验证点：
 *   1. 音高内容总高度 > 可视区高度（确实需要纵向滚动）
 *   2. 默认 scrollY=0 时，顶部显示最高音（C7）
 *   3. 滚轮可纵向滚动（scrollY 改变）
 *   4. 滚动到底部时，能看到最低音（C2）
 *   5. 纵向滚动条滑块位置随 scrollY 同步
 *   6. 拖动纵向滚动条可改变 scrollY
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
    this._classes = new Set(); this._offsetW = 40; this._offsetH = 30;
  }
  get classList() {
    const self = this;
    return { add: (c) => self._classes.add(c), remove: (c) => self._classes.delete(c), contains: (c) => self._classes.has(c) };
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
    const left = parseFloat(this.style.left) || 0;
    const top = parseFloat(this.style.top) || 0;
    const width = parseFloat(this.style.width) || this.clientWidth;
    const height = parseFloat(this.style.height) || this.clientHeight;
    return { left, top, width, height, right: left + width, bottom: top + height };
  }
  get offsetWidth() { return parseFloat(this.style.width) || this._offsetW; }
  set offsetWidth(v) { this._offsetW = v; }
  get offsetHeight() { return parseFloat(this.style.height) || this._offsetH; }
  set offsetHeight(v) { this._offsetH = v; }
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
const scrollbar = new El('div'); scrollbar.clientWidth = 1148;
const thumb = new El('div'); thumb.offsetWidth = 40;
scrollbar.appendChild(thumb);
const vscrollbar = new El('div'); vscrollbar.clientHeight = 318;
const vthumb = new El('div'); vthumb.offsetHeight = 30;
vscrollbar.appendChild(vthumb);

const ed = new sandbox.window.SequenceEditor(canvas, {
  scrollbar, scrollThumb: thumb, vscrollbar, vscrollThumb: vthumb,
});

const results = [];
const check = (n, c) => results.push([n, !!c]);

console.log('\n===== 序列编辑器 纵向滚动 验证 =====\n');
console.log(`  音高范围: ${ed.lowMidi} ~ ${ed.highMidi}（${ed.highMidi - ed.lowMidi + 1} 个半音）`);
console.log(`  内容总高度: ${ed.contentH}px, 可视区高度: ${ed.viewH}px, 最大滚动: ${ed.maxScrollY}px`);

// 1) 内容高度 > 可视区（确实需要纵向滚动）
check('音高内容高度 > 可视区（需要纵向滚动）', ed.contentH > ed.viewH);

// 2) 默认 scrollY=0 时，顶部显示最高音 C7(96)
ed.scrollY = 0;
const topMidi = ed.yToMidi(ed.rulerH + 1);
console.log(`  顶部显示音高: ${topMidi} (期望 ${ed.highMidi})`);
check('默认顶部显示最高音 C7', topMidi === ed.highMidi);

// 3) 滚轮纵向滚动
ed.scrollY = 0;
canvas.dispatch('wheel', { deltaX: 0, deltaY: 200, shiftKey: false, ctrlKey: false, metaKey: false, preventDefault: () => {}, clientX: 600, clientY: 100 });
console.log(`  滚轮后 scrollY: ${ed.scrollY.toFixed(0)}`);
check('滚轮可纵向滚动', ed.scrollY > 0);

// 4) 滚动到底部能看到最低音 C2(36)
ed.scrollY = ed.maxScrollY;
ed._clampScrollY();
const bottomMidi = ed.yToMidi(ed.H - 1);
console.log(`  底部显示音高: ${bottomMidi} (期望 ${ed.lowMidi})`);
check('滚动到底部显示最低音 C2', bottomMidi === ed.lowMidi);

// 5) 纵向滚动条滑块位置同步
ed.scrollY = 0; ed._syncVScrollbar();
const top0 = vthumb.style.top;
ed.scrollY = ed.maxScrollY; ed._clampScrollY(); ed._syncVScrollbar();
const top1 = vthumb.style.top;
console.log(`  滑块位置: 顶部=${top0}, 底部=${top1}`);
check('纵向滚动条滑块位置随 scrollY 同步', top0 !== top1);

// 6) 拖动纵向滚动条
ed.scrollY = 0;
vscrollbar.dispatch('pointerdown', { clientY: 100, pointerId: 1, button: 0, preventDefault: () => {} });
check('纵向滚动条 pointerdown 进入拖动状态', !!ed._vsbDrag);
vscrollbar.dispatch('pointermove', { clientY: 250, pointerId: 1 });
check('拖动纵向滚动条改变 scrollY', ed.scrollY > 0);
vscrollbar.dispatch('pointerup', { clientY: 250, pointerId: 1 });
check('松开后退出拖动状态', !ed._vsbDrag);

// 7) 音符在滚动后位置正确
ed.scrollY = 0;
const yC7 = ed.midiToY(96);
ed.scrollY = ed.maxScrollY;
const yC2 = ed.midiToY(36);
console.log(`  C7 在 scrollY=0 时 y=${yC7}, C2 在 scrollY=max 时 y=${yC2}`);
check('音符位置随纵向滚动正确偏移', yC7 !== ed.midiToY(96));

console.log('\n===== 断言结果 =====');
let ok = true;
results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
console.log('\n' + (ok ? '🎉 纵向滚动验证通过：可查看所有音高' : '⚠️ 存在失败项'));
process.exit(ok ? 0 : 1);
