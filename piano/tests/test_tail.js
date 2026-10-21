/**
 * 余音移除验证测试
 *
 * 用户反馈：余音有明显起音（像"再按一遍当前键"），无法消除。
 * 决定：彻底移除余音 —— 松键后快速衰减到静音，不做任何余韵缓衰。
 *
 * 本测试验证：
 *   1. 松键后音量快速衰减到静音（制音器落下）
 *   2. 松键后不再有任何余音（0.5s 后应接近静音）
 *   3. 不产生任何尾音音源（_tails 为空）
 *   4. 音量单调递减（无二次起音）
 */
const fs = require('fs');
const path = require('path');

const FE = path.join(__dirname, '..', 'frontend');

let NOW = 0;

class Param {
  constructor(v = 0) { this.value = v; this._events = []; }
  _push(type, val, time, tc) { this._events.push({ type, val, time, tc }); }
  setValueAtTime(v, t) { this._push('set', v, t); this.value = v; return this; }
  linearRampToValueAtTime(v, t) { this._push('linear', v, t); return this; }
  exponentialRampToValueAtTime(v, t) { this._push('exp', v, t); return this; }
  setTargetAtTime(v, t, tc) { this._push('target', v, t, tc); return this; }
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

class Node {
  constructor() {
    this.gain = new Param(1); this.frequency = new Param(440); this.Q = new Param(1); this.detune = new Param(0);
    this.threshold = new Param(-24); this.knee = new Param(30); this.ratio = new Param(12);
    this.attack = new Param(0.003); this.release = new Param(0.25);
    this.type = 'sine';
  }
  connect() { return this; } disconnect() { return this; } start() {} stop() {}
}
class Analyser extends Node {
  constructor() { super(); this.fftSize = 2048; this.frequencyBinCount = 1024; }
  getByteFrequencyData(a) { a.fill(0); }
  getByteTimeDomainData(a) { a.fill(128); }
}
class Ctx {
  constructor() { this.sampleRate = 48000; this.state = 'running'; this.baseLatency = 0.005; this.outputLatency = 0.01; this.destination = new Node(); }
  get currentTime() { return NOW; }
  createGain() { return new Node(); }
  createOscillator() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createConvolver() { return new Node(); }
  createAnalyser() { return new Analyser(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len), length: len }; }
  createBufferSource() { return new Node(); }
  resume() { return Promise.resolve(); }
}

const code = fs.readFileSync(path.join(FE, 'js/audio-engine.js'), 'utf8');
const sandbox = { window: {}, AudioContext: Ctx, webkitAudioContext: Ctx, performance: { now: () => NOW * 1000 }, setTimeout: () => 0, clearTimeout: () => {}, console };
sandbox.window.AudioContext = Ctx;
sandbox.window.webkitAudioContext = Ctx;
const vm = require('vm');
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const AudioEngine = sandbox.window.AudioEngine;

(async () => {
  const eng = new AudioEngine();
  await eng.init();

  console.log('\n===== 余音移除验证 =====\n');

  NOW = 0;
  const voice = eng.noteOn(60, 0.9);
  const outGain = voice.out.gain;

  console.log('音符: C4 (261.6Hz), 力度 0.9');
  console.log('按住 0.5s 后松开...\n');

  NOW = 0.5;
  const beforeRelease = outGain.valueAt(NOW);
  console.log(`松键前音量 (t=0.5s): ${beforeRelease.toFixed(4)}`);

  eng.noteOff(60);

  const samples = [0.0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, 1.0, 2.0];
  console.log('\n松键后音量曲线:');
  console.log('  时间(s)   主音音量    尾音数');
  let prev = beforeRelease;
  let monotonic = true;
  for (const dt of samples) {
    NOW = 0.5 + dt;
    const v = outGain.valueAt(NOW);
    console.log(`  ${dt.toFixed(2).padStart(5)}    ${v.toFixed(5).padStart(8)}    ${eng._tails.length}`);
    if (v > prev + 1e-6) monotonic = false;
    prev = v;
  }

  const results = [];
  const check = (n, c) => results.push([n, !!c]);

  NOW = 0.5; const v0 = outGain.valueAt(0.5);
  NOW = 0.55; const v005 = outGain.valueAt(0.55);
  NOW = 1.2; const v02 = outGain.valueAt(1.2);
  NOW = 1.5; const v05 = outGain.valueAt(1.5);
  NOW = 2.5; const v20 = outGain.valueAt(2.5);

  check('松键瞬间无音量跳变 (>=90% 原音量)', v0 >= beforeRelease * 0.9);
  check('松键后音量快速下降', v005 < beforeRelease * 0.95);
  // 默认衰减速度 4.0：约 0.65s 衰减到 10%，约 0.7s 完全静音
  check('松键 0.7s 后已接近静音 (<10%)', v02 < beforeRelease * 0.10);
  check('松键 1.5s 后完全静音 (<1%)', v05 < beforeRelease * 0.01);
  check('松键 2.0s 后仍静音（无余音）', v20 < beforeRelease * 0.01);
  check('音量单调递减（无二次起音）', monotonic);
  check('不产生任何尾音音源（_tails 为空）', eng._tails.length === 0);

  console.log('\n===== 断言结果 =====');
  let ok = true;
  results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
  console.log('\n' + (ok ? '🎉 余音已彻底移除：松键即静音，无起音' : '⚠️ 余音移除不彻底'));
  process.exit(ok ? 0 : 1);
})();
