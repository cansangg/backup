/**
 * 多键同时按（复音）验证测试
 *
 * 用户反馈：多个键同时按会「爆鸣」并且音符「一直响」。
 *
 * 根因：
 *   1. 每个声部峰值约 0.5，多个声部直接相加会远超 1.0 → 硬削波「爆鸣」；
 *   2. 没有声部上限 / 没有总线增益补偿，声部越多越容易爆音。
 *
 * 本测试验证修复后的行为：
 *   1. 多键同时按会创建多个独立声部；
 *   2. 总线带软限幅器，且增益随声部数自动补偿（1/√n），从源头抑制削波；
 *   3. 释放其中一个键不会影响其他仍在按住的键；
 *   4. 全部释放后无残留声部、所有振荡器都被 stop（不会「一直响」）；
 *   5. 声部数量有上限，超出时抢占最旧声部；
 *   6. panic() 立即停止所有振荡器；
 *   7. init() 并发去重（同时按多个键只初始化一次）。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FE = path.join(__dirname, '..', 'frontend');

/* ---------- 高保真 AudioParam 模拟（支持事件与取值） ---------- */
class Param {
  constructor(v = 1) { this.value = v; this._e = []; }
  _push(t, v, time, tc) { this._e.push({ type: t, val: v, time, tc }); }
  setValueAtTime(v, t) { this._push('set', v, t); this.value = v; return this; }
  linearRampToValueAtTime(v, t) { this._push('linear', v, t); return this; }
  exponentialRampToValueAtTime(v, t) { this._push('exp', v, t); return this; }
  setTargetAtTime(v, t, tc) { this._push('target', v, t, tc); this.value = v; return this; }
  cancelScheduledValues(t) { this._e = this._e.filter((e) => e.time < t); return this; }
  lastTarget() {
    for (let i = this._e.length - 1; i >= 0; i--) if (this._e[i].type === 'target') return this._e[i].val;
    return this.value;
  }
  valueAt(t) {
    const evs = this._e.slice().sort((a, b) => a.time - b.time);
    let cur = this.value, curT = 0;
    for (const e of evs) {
      if (e.time > t) {
        const dt = e.time - curT;
        const k = dt > 0 ? Math.max(0, Math.min(1, (t - curT) / dt)) : 1;
        if (e.type === 'linear') return cur + (e.val - cur) * k;
        if (e.type === 'exp') { const a = Math.max(1e-6, cur), b = Math.max(1e-6, e.val); return a * Math.pow(b / a, k); }
        if (e.type === 'target') { const d = t - e.time; return e.val + (cur - e.val) * Math.exp(-d / e.tc); }
        return cur;
      }
      if (e.type === 'set' || e.type === 'linear' || e.type === 'exp') { cur = e.val; curT = e.time; }
      else if (e.type === 'target') { const d = t - e.time; cur = e.val + (cur - e.val) * Math.exp(-d / e.tc); curT = e.time; }
    }
    return cur;
  }
}

class Node {
  constructor() {
    this.gain = new Param(1); this.frequency = new Param(440); this.Q = new Param(1); this.detune = new Param(0);
    this.threshold = new Param(-24); this.knee = new Param(30); this.ratio = new Param(12);
    this.attack = new Param(0.003); this.release = new Param(0.25);
    this.type = 'sine';
    this.connect = () => this;
    this.disconnect = () => this;
    this.start = () => {};
    this.stop = () => { this.stopped = true; };
    this.stopped = false;
  }
}
class Analyser extends Node {
  constructor() { super(); this.fftSize = 2048; this.frequencyBinCount = 1024; }
  getByteFrequencyData(a) { a.fill(0); }
  getByteTimeDomainData(a) { a.fill(128); }
}

let NOW = 0;
const CtxStats = { count: 0, oscs: [], shapers: 0, lastCurve: null };

class Ctx {
  constructor() {
    CtxStats.count++;
    this.sampleRate = 48000; this.state = 'running';
    this.baseLatency = 0.005; this.outputLatency = 0.01;
    this.destination = new Node();
  }
  get currentTime() { return NOW; }
  createGain() { return new Node(); }
  createOscillator() { const o = new Node(); CtxStats.oscs.push(o); return o; }
  createBiquadFilter() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createConvolver() { return new Node(); }
  createAnalyser() { return new Analyser(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len), length: len }; }
  createBufferSource() { return new Node(); }
  createWaveShaper() { CtxStats.shapers++; return new Node(); }
  resume() { return Promise.resolve(); }
}

const code = fs.readFileSync(path.join(FE, 'js', 'audio-engine.js'), 'utf8');
function makeSandbox() {
  const sb = { window: {}, performance: { now: () => NOW * 1000 }, setTimeout: () => 0, clearTimeout: () => {}, console };
  sb.window.AudioContext = Ctx;
  sb.window.webkitAudioContext = Ctx;
  vm.createContext(sb);
  vm.runInContext(code, sb);
  return sb;
}

(async () => {
  const sb = makeSandbox();
  const AudioEngine = sb.window.AudioEngine;
  const results = [];
  const check = (n, c) => { results.push([n, !!c]); };

  console.log('\n===== 多键同时按（复音）验证 =====\n');

  const eng = new AudioEngine();
  await eng.init();

  // 1) 限幅器存在
  check('总线已插入软限幅器（防止多声部削波爆鸣）', !!eng.limiter);
  const curve = CtxStats.lastCurve;
  check('限幅曲线已设置', !!curve && curve.length > 100);
  if (curve) {
    // 曲线整体有界于 [-1, 1]
    let bounded = true;
    for (let i = 0; i < curve.length; i++) if (!(curve[i] >= -1.0001 && curve[i] <= 1.0001)) bounded = false;
    check('限幅曲线输出有界（|y| <= 1）', bounded);
    // 阈值以下保持线性（不明显染色）
    const n = curve.length;
    const idx = Math.round((0.5 + 1) / 2 * (n - 1));
    check('阈值以下保持线性（0.5 → ≈0.5）', Math.abs(curve[idx] - 0.5) < 0.03);
    // 曲线单调不减
    let mono = true;
    for (let i = 1; i < n; i++) if (curve[i] + 1e-6 < curve[i - 1]) mono = false;
    check('限幅曲线单调（无异常抖动）', mono);
  }

  // 2) 多键同时按 → 多个独立声部
  const chord = [60, 62, 64, 65, 67];
  chord.forEach((m) => eng.noteOn(m, 0.9));
  check('5 键同时按创建 5 个独立声部', eng.voices.size === 5);
  const busTarget5 = eng.busIn.gain.lastTarget();
  check('5 声部时总线增益已补偿（< 1）', busTarget5 < 0.999 && busTarget5 > 0);

  // 3) 释放其中一个键不影响其他键（复音正确性）
  eng.noteOff(62);
  check('释放一个键不影响其他按住的键', eng.voices.size === 4 && !eng.voices.has(62));

  // 4) 全部释放 → 无残留 + 所有振荡器被 stop
  [60, 64, 65, 67].forEach((m) => eng.noteOff(m));
  check('全部释放后无残留声部（不会一直响）', eng.voices.size === 0);
  check('全部振荡器均已 stop', CtxStats.oscs.length > 0 && CtxStats.oscs.every((o) => o.stopped));

  // 5) 单声部时总线增益恢复
  eng.noteOn(72, 0.8);
  check('单声部时总线增益恢复为 1', Math.abs(eng.busIn.gain.lastTarget() - 1) < 0.001);
  eng.noteOff(72);

  // 6) 声部上限（抢占最旧声部）
  const cap = eng.maxVoices;
  for (let i = 0; i < cap + 20; i++) eng.noteOn(21 + (i % 60), 0.8);
  check(`声部数量不超过上限（<= ${cap}）`, eng.voices.size <= cap && eng.voices.size > 0);
  const beforePanic = CtxStats.oscs.length;
  eng.panic();
  check('panic() 清空所有声部', eng.voices.size === 0);
  check('panic() 后所有振荡器均 stop', CtxStats.oscs.slice(0, beforePanic).every((o) => o.stopped));

  // 7) init() 并发去重
  const before = CtxStats.count;
  const eng2 = new AudioEngine();
  await Promise.all([eng2.init(), eng2.init(), eng2.init()]);
  check('并发 init() 只创建一次 AudioContext', CtxStats.count - before === 1);
  check('并发 init() 后 ready = true', eng2.ready === true);

  console.log('===== 断言结果 =====');
  let ok = true;
  results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
  console.log('\n' + (ok ? '🎉 复音（多键同时按）验证通过' : '⚠️ 存在失败项'));
  process.exit(ok ? 0 : 1);
})();
