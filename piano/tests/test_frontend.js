/**
 * 前端集成测试 (jsdom)
 * 验证：键盘渲染、键位映射、音频引擎 API、可视化器初始化
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('/tmp/node_modules/jsdom');

const FE = path.join(__dirname, '..', 'frontend');
const html = fs.readFileSync(path.join(FE, 'index.html'), 'utf8');

// 移除外部 socket.io 脚本（jsdom 不加载网络）
const cleanHtml = html.replace(/<script src="\/vendor\/socket\.io\.min\.js"><\/script>/, '');

const dom = new JSDOM(cleanHtml, {
  runScripts: 'outside-only',
  pretendToBeVisual: true,
  url: 'http://localhost:8899/',
});
const { window } = dom;

// ---- 模拟 Web Audio API ----
class FakeParam {
  constructor(v = 0) { this.value = v; }
  setValueAtTime() { return this; }
  linearRampToValueAtTime() { return this; }
  exponentialRampToValueAtTime() { return this; }
  setTargetAtTime() { return this; }
  cancelScheduledValues() { return this; }
}
class FakeNode {
  constructor() {
    this.gain = new FakeParam(1);
    this.frequency = new FakeParam(440);
    this.Q = new FakeParam(1);
    this.detune = new FakeParam(0);
    this.threshold = new FakeParam(-24);
    this.knee = new FakeParam(30);
    this.ratio = new FakeParam(12);
    this.attack = new FakeParam(0.003);
    this.release = new FakeParam(0.25);
    this.type = 'sine';
  }
  connect() { return this; }
  disconnect() { return this; }
  start() {} stop() {}
}
class FakeAnalyser extends FakeNode {
  constructor() { super(); this.fftSize = 2048; this.frequencyBinCount = 1024; this.smoothingTimeConstant = 0.8; }
  getByteFrequencyData(a) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 255); }
  getByteTimeDomainData(a) { for (let i = 0; i < a.length; i++) a[i] = 128 + Math.floor(Math.random() * 40 - 20); }
}
class FakeCtx {
  constructor() {
    this.sampleRate = 48000; this.currentTime = 0; this.state = 'running';
    this.baseLatency = 0.005; this.outputLatency = 0.01; this.destination = new FakeNode();
  }
  createGain() { return new FakeNode(); }
  createOscillator() { return new FakeNode(); }
  createBiquadFilter() { return new FakeNode(); }
  createDynamicsCompressor() { return new FakeNode(); }
  createConvolver() { return new FakeNode(); }
  createAnalyser() { return new FakeAnalyser(); }
  createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len), length: len }; }
  createBufferSource() { return new FakeNode(); }
  resume() { return Promise.resolve(); }
}
window.AudioContext = FakeCtx;
window.webkitAudioContext = FakeCtx;
// ---- 模拟 Canvas 2D ----
const fakeGradient = { addColorStop() {} };
const fake2d = new Proxy({}, {
  get(t, prop) {
    if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => fakeGradient;
    if (prop === 'canvas') return { width: 800, height: 300 };
    return () => {};
  },
  set() { return true; },
});
window.HTMLCanvasElement.prototype.getContext = function () { return fake2d; };
window.HTMLCanvasElement.prototype.getBoundingClientRect = function () {
  return { width: 800, height: 300, top: 0, left: 0, right: 800, bottom: 300 };
};

window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.fetch = () => Promise.resolve({ json: () => Promise.resolve({ ok: true, presets: [] }) });
window.alert = () => {};
window.confirm = () => true;

// ---- 加载前端脚本 ----
['js/api.js', 'js/audio-engine.js', 'js/keymap.js', 'js/visualizer.js', 'js/sequence-editor.js', 'js/sequence-manager.js', 'js/app.js'].forEach((f) => {
  const code = fs.readFileSync(path.join(FE, f), 'utf8');
  window.eval(code);
});

// 触发 DOMContentLoaded
window.document.dispatchEvent(new window.Event('DOMContentLoaded'));

setTimeout(() => {
  const doc = window.document;
  const results = [];
  const check = (name, cond) => { results.push([name, !!cond]); };

  // 1. 键盘渲染（真实钢琴 88 键 = 52 白键 + 36 黑键）
  const whites = doc.querySelectorAll('.key.white');
  const blacks = doc.querySelectorAll('.key.black');
  check('白键渲染 (52个)', whites.length === 52);
  check('黑键渲染 (36个)', blacks.length === 36);
  check('琴键总数 88 (真实钢琴)', whites.length + blacks.length === 88);
  // 首尾音校验：A0(21) 与 C8(108)
  const firstMidi = parseInt(whites[0].dataset.midi, 10);
  const lastMidi = parseInt(whites[whites.length - 1].dataset.midi, 10);
  check('起始音 A0 (midi 21)', firstMidi === 21);
  check('结束音 C8 (midi 108)', lastMidi === 108);

  // 2. 键位标签
  const binds = doc.querySelectorAll('.kbind');
  check('键位标签已渲染', binds.length > 0);
  check('键位标签数量合理 (<=36)', binds.length <= 36);

  // 3. 音频引擎
  check('AudioEngine 已定义', typeof window.AudioEngine === 'function');
  check('KeyMap 已定义', typeof window.KeyMap === 'function');
  check('Visualizer 已定义', typeof window.Visualizer === 'function');
  check('SequenceEditor 已定义', typeof window.SequenceEditor === 'function');
  check('SequenceManager 已定义', typeof window.SequenceManager === 'function');

  // 4. 键位映射逻辑
  const km = new window.KeyMap();
  check('默认映射 C4(60)=q', km.getKey(60) === 'q');
  check('反向映射 q->60', km.getMidi('q') === 60);
  km.setKey(60, 'a');
  check('重设键位 C4=a', km.getKey(60) === 'a');
  check('旧键 q 已释放', km.getMidi('q') === undefined);
  km.autoAssign([60, 62, 64]);
  check('自动分配 3 键', Object.keys(km.toJSON()).length === 3);

  // 5. 音频引擎实例化 + 音符触发
  const eng = new window.AudioEngine();
  eng.init().then(() => {
    check('引擎初始化 ready', eng.ready === true);
    eng.noteOn(60, 0.8);
    check('noteOn 产生 voice', eng.activeVoices === 1);
    eng.noteOn(64, 0.8);
    check('多音叠加 voices=2', eng.activeVoices === 2);
    eng.noteOff(60);
    check('noteOff 释放 voice', eng.activeVoices === 1);
    eng.setSustain(true);
    eng.noteOff(64);
    check('延音保持 voice', eng.activeVoices === 1);
    eng.setSustain(false);
    check('松开延音释放', eng.activeVoices === 0);

    // ---- 余音已彻底移除 ----
    // 用户反馈余音有明显起音（像"再按一遍当前键"），无法消除，故彻底移除。
    // 验证点：松键后 voice 释放、无任何尾音对象、无新建振荡器。
    eng.noteOn(60, 0.8);
    const relVoice = eng.voices.get(60);
    eng.noteOff(60);
    check('松键后 voice 已释放', eng.activeVoices === 0);
    check('松键后无任何尾音对象（余音已移除）', eng._tails.length === 0);
    check('松键后 voice 已标记释放', !!relVoice && relVoice.released === true);
    eng.panic();
    check('panic 清空所有尾音', eng._tails.length === 0);

    check('延迟计算', eng.latencyMs >= 0);

    // 6. 可视化器
    const canvas = doc.getElementById('viz');
    const viz = new window.Visualizer(canvas, eng);
    viz.pulse(60, 0.9);
    check('可视化器粒子生成', viz.particles.length > 0);
    viz.draw();
    check('可视化器 draw 无异常', true);

    // 7. 序列编辑器
    const seqCanvas = doc.getElementById('seqCanvas');
    const ed = new window.SequenceEditor(seqCanvas, {});
    ed.setNotes([
      { midi: 60, startMs: 0, durationMs: 400, velocity: 0.8 },
      { midi: 64, startMs: 400, durationMs: 400, velocity: 0.9 },
    ]);
    check('序列编辑器加载音符', ed.getNotes().length === 2);
    const added = ed.addNote(67, 800, 400, 0.85);
    check('序列编辑器添加音符', ed.getNotes().length === 3);
    ed.removeNote(added);
    check('序列编辑器删除音符', ed.getNotes().length === 2);
    check('时间坐标换算', Math.abs(ed.xToMs(ed.msToX(1000)) - 1000) < 1);
    check('音高坐标换算', ed.yToMidi(ed.midiToY(60)) === 60);
    ed.draw();
    check('序列编辑器 draw 无异常', true);

    // 8. 序列管理器
    const mgr = new window.SequenceManager(eng, ed);
    check('序列管理器已实例化', mgr.playing === false);
    mgr.play(ed.getNotes(), 120);
    check('序列管理器开始播放', mgr.playing === true);
    mgr.stop();
    check('序列管理器停止播放', mgr.playing === false);

    // 输出
    console.log('\n===== 前端集成测试 =====');
    let ok = true;
    results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
    console.log('\n' + (ok ? '🎉 全部通过 (' + results.length + ' 项)' : '⚠️ 存在失败项'));
    process.exit(ok ? 0 : 1);
  }).catch((e) => { console.error('引擎测试异常:', e); process.exit(1); });
}, 300);
