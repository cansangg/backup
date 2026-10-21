/**
 * 余音移除验证（v3）
 *
 * 用户反馈：余音有明显起音（像"再按一遍当前键"），无法消除。
 * 决定：彻底移除余音 —— 松键后快速衰减到静音。
 *
 * 本测试验证：
 *   1. 松键后不新建任何振荡器（无"再按一遍"音源）
 *   2. _spawnTail 已废弃（_tails 为空）
 *   3. 松键后音量快速衰减到静音
 *   4. 松键后无任何余音（长时间后仍静音）
 *   5. 音量单调递减（无二次起音）
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FE = path.join(__dirname, '..', 'frontend');
let NOW = 0;

class Param {
  constructor(v = 0) { this.value = v; this._events = []; }
  setValueAtTime(v, t) { this._events.push({ type: 'set', val: v, time: t }); this.value = v; return this; }
  linearRampToValueAtTime(v, t) { this._events.push({ type: 'linear', val: v, time: t }); return this; }
  exponentialRampToValueAtTime(v, t) { this._events.push({ type: 'exp', val: v, time: t }); return this; }
  setTargetAtTime(v, t, tc) { this._events.push({ type: 'target', val: v, time: t, tc }); return this; }
  cancelScheduledValues(t) { this._events = this._events.filter(e => e.time < t); return this; }
  valueAt(t) {
    const evs = this._events.slice().sort((a, b) => a.time - b.time);
    if (!evs.length) return this.value;
    let cur = this.value, curT = 0;
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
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

let OSC_CREATED = 0;
let OSC_STOPPED = [];

class Node {
  constructor() {
    this.gain = new Param(1); this.frequency = new Param(440); this.Q = new Param(1); this.detune = new Param(0);
    this.threshold = new Param(-24); this.knee = new Param(30); this.ratio = new Param(12);
    this.attack = new Param(0.003); this.release = new Param(0.25); this.type = 'sine';
  }
  connect() { return this; } disconnect() { return this; } start() {} stop(t) { OSC_STOPPED.push(t); }
}
class Osc extends Node { constructor() { super(); OSC_CREATED++; } }
class Analyser extends Node {
  constructor() { super(); this.fftSize = 2048; this.frequencyBinCount = 1024; }
  getByteFrequencyData(a) { a.fill(0); } getByteTimeDomainData(a) { a.fill(128); }
}
class Ctx {
  constructor() { this.sampleRate = 48000; this.state = 'running'; this.baseLatency = 0.005; this.outputLatency = 0.01; this.destination = new Node(); }
  get currentTime() { return NOW; }
  createGain() { return new Node(); } createOscillator() { return new Osc(); }
  createBiquadFilter() { return new Node(); } createDynamicsCompressor() { return new Node(); }
  createConvolver() { return new Node(); } createAnalyser() { return new Analyser(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len), length: len }; }
  createBufferSource() { return new Node(); } resume() { return Promise.resolve(); }
}

const code = fs.readFileSync(path.join(FE, 'js/audio-engine.js'), 'utf8');
const sandbox = { window: {}, AudioContext: Ctx, webkitAudioContext: Ctx, performance: { now: () => NOW * 1000 }, setTimeout: () => 0, clearTimeout: () => {}, console };
sandbox.window.AudioContext = Ctx; sandbox.window.webkitAudioContext = Ctx;
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const AudioEngine = sandbox.window.AudioEngine;

(async () => {
  const eng = new AudioEngine();
  await eng.init();
  console.log('\n===== 余音移除验证 (v3) =====\n');

  NOW = 0;
  const voice = eng.noteOn(60, 0.9);
  const oscCountAfterNoteOn = OSC_CREATED;
  console.log(`noteOn 后振荡器数量: ${oscCountAfterNoteOn}`);

  NOW = 0.5;
  const beforeRelease = voice.out.gain.valueAt(0.5);
  console.log(`松键前主音音量: ${beforeRelease.toFixed(4)}`);

  OSC_STOPPED = [];
  eng.noteOff(60);

  const results = [];
  const check = (n, c) => results.push([n, !!c]);

  // 1) 松键后不新建振荡器
  const oscCountAfterRelease = OSC_CREATED;
  console.log(`松键后振荡器数量: ${oscCountAfterRelease}`);
  check('松键后未新建振荡器（无"再按一遍"音源）', oscCountAfterRelease === oscCountAfterNoteOn);

  // 2) _spawnTail 已废弃
  check('_spawnTail 已废弃（_tails 为空）', eng._tails.length === 0);

  // 3) 松键后音量快速衰减到静音
  const g0 = voice.out.gain.valueAt(0.5);
  const g02 = voice.out.gain.valueAt(1.2);
  const g05 = voice.out.gain.valueAt(1.5);
  console.log(`包络 0.50s→1.20s→1.50s: ${g0.toFixed(4)} → ${g02.toFixed(4)} → ${g05.toFixed(4)}`);
  check('松键后音量衰减到静音', g02 < beforeRelease * 0.10 && g05 < beforeRelease * 0.01);

  // 4) 松键后无任何余音（长时间后仍静音）
  const g20 = voice.out.gain.valueAt(2.5);
  check('松键 2.0s 后仍静音（无余音）', g20 < beforeRelease * 0.01);

  // 5) 音量单调递减
  let mono = true, prev = Infinity;
  for (let tt = 0.5; tt <= 2.0; tt += 0.02) {
    const v = voice.out.gain.valueAt(tt);
    if (v > prev + 1e-6) { mono = false; break; }
    prev = v;
  }
  check('音量单调递减（无二次起音）', mono);

  console.log('\n===== 断言结果 =====');
  let ok = true;
  results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
  console.log('\n' + (ok ? '🎉 余音已彻底移除：松键即静音，无起音' : '⚠️ 余音移除不彻底'));
  process.exit(ok ? 0 : 1);
})();
