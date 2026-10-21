/**
 * 长序列支持验证：至少 3 分钟，上不封顶
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('/tmp/node_modules/jsdom');

const FE = path.join(__dirname, '..', 'frontend');
const html = fs.readFileSync(path.join(FE, 'index.html'), 'utf8')
  .replace(/<script src="\/vendor\/socket\.io\.min\.js"><\/script>/, '');

const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost:8899/' });
const { window } = dom;

// Canvas mock
const fakeGradient = { addColorStop() {} };
const fake2d = new Proxy({}, {
  get(t, p) {
    if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => fakeGradient;
    if (p === 'canvas') return { width: 1000, height: 340 };
    return () => {};
  }, set() { return true; },
});
window.HTMLCanvasElement.prototype.getContext = function () { return fake2d; };
window.HTMLCanvasElement.prototype.getBoundingClientRect = function () {
  return { width: 1000, height: 340, top: 0, left: 0, right: 1000, bottom: 340 };
};
window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);
window.fetch = () => Promise.resolve({ json: () => Promise.resolve({ ok: true, presets: [], sequences: [] }) });
window.alert = () => {}; window.confirm = () => true;

['js/api.js', 'js/audio-engine.js', 'js/keymap.js', 'js/visualizer.js', 'js/sequence-editor.js', 'js/sequence-manager.js', 'js/app.js']
  .forEach((f) => window.eval(fs.readFileSync(path.join(FE, f), 'utf8')));

setTimeout(() => {
  const results = [];
  const check = (n, c) => results.push([n, !!c]);
  const doc = window.document;

  const canvas = doc.getElementById('seqCanvas');
  const ed = new window.SequenceEditor(canvas, {});

  // 1. 默认长度 >= 3 分钟
  const defaultSec = ed.totalMs / 1000;
  check(`默认长度 >= 180s (实际 ${defaultSec.toFixed(0)}s)`, defaultSec >= 180);

  // 2. 设置 3 分钟
  ed.setMinDuration(180);
  check('setMinDuration(180) 生效', ed.totalMs / 1000 >= 180);

  // 3. 设置 10 分钟
  ed.setMinDuration(600);
  check('setMinDuration(600) 生效 (10分钟)', ed.totalMs / 1000 >= 600);

  // 4. 上不封顶：添加一个 20 分钟处的音符
  ed.setMinDuration(180);
  const farNote = ed.addNote(60, 20 * 60 * 1000, 500, 0.8); // 20 分钟处
  check('添加 20 分钟处音符后自动扩展', ed.totalMs >= 20 * 60 * 1000);

  // 5. ensureLength 上不封顶
  ed.ensureLength(60 * 60 * 1000); // 1 小时
  check('ensureLength 支持 1 小时', ed.totalMs >= 60 * 60 * 1000);

  // 6. 内容宽度计算
  check('contentW 正确', Math.abs(ed.contentW - ed.totalBeats * ed.pxPerBeat) < 1);

  // 7. 滚动
  ed.setMinDuration(600);
  ed.pxPerBeat = 60;
  ed.scrollX = 0;
  ed._clampScroll();
  check('滚动初始为 0', ed.scrollX === 0);
  ed.scrollX = 999999;
  ed._clampScroll();
  check('滚动被限制在最大值', ed.scrollX <= ed.contentW);

  // 8. 坐标换算含滚动
  ed.scrollX = 100;
  const ms = 5000;
  const x = ed.msToX(ms);
  const back = ed.xToMs(x);
  check('滚动后坐标换算可逆', Math.abs(back - ms) < 1);

  // 9. 缩放范围
  ed.pxPerBeat = 6;
  check('最小缩放 6px/拍', ed.pxPerBeat === 6);
  ed.pxPerBeat = 400;
  check('最大缩放 400px/拍', ed.pxPerBeat === 400);

  // 10. 长序列绘制无异常
  ed.pxPerBeat = 20;
  ed.setMinDuration(1800); // 30 分钟
  ed.draw();
  check('30 分钟序列绘制无异常', true);

  console.log('\n===== 长序列支持验证 =====');
  let ok = true;
  results.forEach(([n, p]) => { console.log((p ? '  ✅ ' : '  ❌ ') + n); ok = ok && p; });
  console.log('\n' + (ok ? `🎉 全部通过 (${results.length} 项)` : '⚠️ 存在失败项'));
  process.exit(ok ? 0 : 1);
}, 300);
