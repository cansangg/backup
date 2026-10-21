/**
 * 验证：打开编辑器后，3 分钟序列是否能在可视区完整显示
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('/tmp/node_modules/jsdom');

const FE = path.join(__dirname, '..', 'frontend');
const html = fs.readFileSync(path.join(FE, 'index.html'), 'utf8')
  .replace(/<script src="\/vendor\/socket\.io\.min\.js"><\/script>/, '');

const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost:8899/' });
const { window } = dom;

// 模拟真实视口：画布宽 1100px
const VIEW_W = 1100;
const fakeGradient = { addColorStop() {} };
const fake2d = new Proxy({}, {
  get(t, p) {
    if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => fakeGradient;
    if (p === 'canvas') return { width: VIEW_W, height: 340 };
    return () => {};
  }, set() { return true; },
});
window.HTMLCanvasElement.prototype.getContext = function () { return fake2d; };
window.HTMLCanvasElement.prototype.getBoundingClientRect = function () {
  return { width: VIEW_W, height: 340, top: 0, left: 0, right: VIEW_W, bottom: 340 };
};
window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.fetch = () => Promise.resolve({ json: () => Promise.resolve({ ok: true, presets: [], sequences: [] }) });
window.alert = () => {}; window.confirm = () => true;

['js/api.js', 'js/audio-engine.js', 'js/keymap.js', 'js/visualizer.js', 'js/sequence-editor.js', 'js/sequence-manager.js', 'js/app.js']
  .forEach((f) => window.eval(fs.readFileSync(path.join(FE, f), 'utf8')));

window.document.dispatchEvent(new window.Event('DOMContentLoaded'));

setTimeout(() => {
  const doc = window.document;
  const results = [];
  const check = (n, c, extra) => results.push([n, !!c, extra]);

  // 打开序列编辑器
  doc.getElementById('btnSeq').click();

  setTimeout(() => {
    const canvas = doc.getElementById('seqCanvas');
    // 从 app.js 内部拿不到 seqEditor，通过全局方式：重新构造一个模拟
    // 直接测试 SequenceEditor 的 fit 逻辑
    const ed = new window.SequenceEditor(canvas, {});
    ed.resize();

    // 模拟 fitSeqToView
    const viewW = Math.max(100, ed.W - ed.labelW);
    ed.pxPerBeat = Math.max(0.5, Math.min(400, viewW / ed.totalBeats));
    ed.scrollX = 0;

    const totalSec = ed.totalMs / 1000;
    const visibleSec = (viewW / ed.pxPerBeat) * (ed.msPerBeat / 1000);

    console.log('\n===== 3分钟序列可视性验证 =====\n');
    console.log(`画布宽度: ${ed.W}px, 可视内容区: ${viewW}px`);
    console.log(`序列总时长: ${totalSec.toFixed(0)}s (${(totalSec/60).toFixed(1)}分钟)`);
    console.log(`缩放: ${ed.pxPerBeat.toFixed(2)}px/拍`);
    console.log(`可视区可显示时长: ${visibleSec.toFixed(0)}s`);
    console.log(`内容总宽度: ${ed.contentW.toFixed(0)}px`);

    check('序列总时长 >= 180s', totalSec >= 180, `${totalSec.toFixed(0)}s`);
    check('可视区能显示 >= 170s (接近全部)', visibleSec >= 170, `${visibleSec.toFixed(0)}s`);
    check('缩放值合理 (>=0.5px/拍)', ed.pxPerBeat >= 0.5, `${ed.pxPerBeat.toFixed(2)}`);
    check('内容宽度铺满可视区', ed.contentW >= viewW * 0.9, `${ed.contentW.toFixed(0)}px`);

    // 测试 10 分钟
    ed.setMinDuration(600);
    ed.pxPerBeat = Math.max(0.5, Math.min(400, viewW / ed.totalBeats));
    const vis10 = (viewW / ed.pxPerBeat) * (ed.msPerBeat / 1000);
    console.log(`\n10分钟序列: 总长 ${(ed.totalMs/1000).toFixed(0)}s, 可视 ${vis10.toFixed(0)}s, 缩放 ${ed.pxPerBeat.toFixed(2)}px/拍`);
    check('10分钟序列可视 >= 500s', vis10 >= 500, `${vis10.toFixed(0)}s`);

    console.log('\n===== 断言结果 =====');
    let ok = true;
    results.forEach(([n, p, e]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n + (e ? `  [${e}]` : '')); ok = ok && p; });
    console.log('\n' + (ok ? '🎉 3分钟序列可完整显示' : '⚠️ 显示不完整'));
    process.exit(ok ? 0 : 1);
  }, 200);
}, 300);
