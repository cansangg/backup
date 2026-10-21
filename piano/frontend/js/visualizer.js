/* ============================================================
   Visualizer — 高帧率音频可视化
   频谱条 + 波形 + 粒子 + 音符光晕
   ============================================================ */
(function (global) {
  'use strict';

  class Visualizer {
    constructor(canvas, engine) {
      this.canvas = canvas;
      this.ctx2d = canvas.getContext('2d');
      this.engine = engine;
      this.particles = [];
      this.ripples = [];
      this.fps = 60;
      this._lastT = performance.now();
      this._frames = 0;
      this._fpsT = performance.now();
      this._raf = null;
      this._dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.resize();
      global.addEventListener('resize', () => this.resize());
    }

    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.canvas.width = Math.max(1, r.width * this._dpr);
      this.canvas.height = Math.max(1, r.height * this._dpr);
      this.W = this.canvas.width;
      this.H = this.canvas.height;
    }

    /** 音符触发时产生光晕涟漪 */
    pulse(midi, velocity) {
      const x = (midi % 12) / 12 * this.W;
      this.ripples.push({
        x, y: this.H * 0.72, r: 6, max: 90 + velocity * 160,
        life: 1, hue: (midi * 7) % 360,
      });
      const n = 6 + Math.floor(velocity * 10);
      for (let i = 0; i < n; i++) {
        this.particles.push({
          x, y: this.H * 0.72,
          vx: (Math.random() - 0.5) * 3.2,
          vy: -Math.random() * 3.4 - 0.6,
          life: 1, size: Math.random() * 2.6 + 0.8,
          hue: (midi * 7 + Math.random() * 40) % 360,
        });
      }
      if (this.particles.length > 900) this.particles.splice(0, this.particles.length - 900);
    }

    start() {
      if (this._raf) return;
      const loop = () => {
        this._raf = requestAnimationFrame(loop);
        this.draw();
      };
      this._raf = requestAnimationFrame(loop);
    }

    stop() { if (this._raf) cancelAnimationFrame(this._raf); this._raf = null; }

    draw() {
      const c = this.ctx2d, W = this.W, H = this.H;
      const now = performance.now();
      this._frames++;
      if (now - this._fpsT > 500) {
        this.fps = Math.round(this._frames * 1000 / (now - this._fpsT));
        this._frames = 0; this._fpsT = now;
      }

      // 背景渐变
      c.clearRect(0, 0, W, H);
      const bg = c.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, 'rgba(10,12,18,0.0)');
      bg.addColorStop(1, 'rgba(20,26,44,0.55)');
      c.fillStyle = bg;
      c.fillRect(0, 0, W, H);

      const analyser = this.engine && this.engine.getAnalyser();
      if (!analyser) { this._drawParticles(c); return; }

      const bins = analyser.frequencyBinCount;
      const freq = new Uint8Array(bins);
      const wave = new Uint8Array(analyser.fftSize);
      analyser.getByteFrequencyData(freq);
      analyser.getByteTimeDomainData(wave);

      // ---- 频谱条（对数分布，视觉更均衡）----
      const bars = 96;
      const gap = 2 * this._dpr;
      const bw = (W - gap * (bars - 1)) / bars;
      for (let i = 0; i < bars; i++) {
        // 对数映射到频段
        const t0 = Math.pow(i / bars, 1.7);
        const t1 = Math.pow((i + 1) / bars, 1.7);
        const i0 = Math.floor(t0 * bins * 0.72);
        const i1 = Math.max(i0 + 1, Math.floor(t1 * bins * 0.72));
        let sum = 0, cnt = 0;
        for (let j = i0; j < i1 && j < bins; j++) { sum += freq[j]; cnt++; }
        const v = cnt ? sum / cnt / 255 : 0;
        const h = Math.pow(v, 1.25) * H * 0.62;
        const x = i * (bw + gap);
        const y = H - h;

        const hue = 210 + (i / bars) * 130;
        const grad = c.createLinearGradient(0, y, 0, H);
        grad.addColorStop(0, `hsla(${hue},100%,72%,0.95)`);
        grad.addColorStop(0.5, `hsla(${hue + 20},95%,58%,0.75)`);
        grad.addColorStop(1, `hsla(${hue + 40},90%,45%,0.18)`);
        c.fillStyle = grad;
        const r = Math.min(bw / 2, 3 * this._dpr);
        this._roundRect(c, x, y, bw, h, r);
        c.fill();

        // 顶部高光
        if (h > 3) {
          c.fillStyle = `hsla(${hue},100%,88%,0.9)`;
          c.fillRect(x, y, bw, 1.6 * this._dpr);
        }
      }

      // ---- 波形叠加 ----
      c.beginPath();
      c.lineWidth = 1.6 * this._dpr;
      const wg = c.createLinearGradient(0, 0, W, 0);
      wg.addColorStop(0, 'rgba(79,140,255,0.85)');
      wg.addColorStop(0.5, 'rgba(124,92,255,0.9)');
      wg.addColorStop(1, 'rgba(232,182,76,0.85)');
      c.strokeStyle = wg;
      c.shadowBlur = 12 * this._dpr;
      c.shadowColor = 'rgba(79,140,255,0.7)';
      const step = Math.max(1, Math.floor(wave.length / W));
      for (let i = 0, x = 0; i < wave.length; i += step, x++) {
        const v = (wave[i] - 128) / 128;
        const y = H * 0.5 + v * H * 0.22;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
      c.shadowBlur = 0;

      this._drawRipples(c);
      this._drawParticles(c);
    }

    _drawRipples(c) {
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.r += (r.max - r.r) * 0.09;
        r.life -= 0.022;
        if (r.life <= 0) { this.ripples.splice(i, 1); continue; }
        c.beginPath();
        c.arc(r.x, r.y, r.r, 0, Math.PI * 2);
        c.strokeStyle = `hsla(${r.hue},100%,70%,${r.life * 0.5})`;
        c.lineWidth = 2 * this._dpr * r.life;
        c.stroke();
      }
    }

    _drawParticles(c) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx; p.y += p.vy;
        p.vy += 0.045; p.vx *= 0.995;
        p.life -= 0.014;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        c.beginPath();
        c.arc(p.x, p.y, p.size * p.life * this._dpr, 0, Math.PI * 2);
        c.fillStyle = `hsla(${p.hue},100%,72%,${p.life * 0.85})`;
        c.shadowBlur = 8 * this._dpr;
        c.shadowColor = `hsla(${p.hue},100%,65%,0.8)`;
        c.fill();
      }
      c.shadowBlur = 0;
    }

    _roundRect(c, x, y, w, h, r) {
      if (h < r * 2) r = h / 2;
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r);
      c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    }
  }

  global.Visualizer = Visualizer;
})(window);
