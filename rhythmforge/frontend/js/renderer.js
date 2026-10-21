/* ============================================================
   RhythmForge — Canvas 渲染器
   4K 下落式轨道 + 音符 + 特效
   ============================================================ */
(function (global) {
  'use strict';

  const LANE_COLORS = ['#22d3ee', '#a855f7', '#ff4d9d', '#fbbf24'];

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = Math.min(global.devicePixelRatio || 1, 2);
      this.lanes = 4;
      this.speed = 5;              // 1..10
      this.particles = [];
      this.laneFlash = [0, 0, 0, 0];
      this.laneHold = [false, false, false, false];
      this._resize();
      global.addEventListener('resize', () => this._resize());
      this._bindPointer();
    }

    _resize() {
      const w = this.canvas.clientWidth || global.innerWidth;
      const h = this.canvas.clientHeight || global.innerHeight;
      this.canvas.width = w * this.dpr;
      this.canvas.height = h * this.dpr;
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.w = w; this.h = h;
      this._layout();
    }

    _layout() {
      const w = this.w, h = this.h;
      // 轨道区域：宽度取 min(560, w*0.9)
      this.fieldW = Math.min(560, w * 0.92);
      this.fieldX = (w - this.fieldW) / 2;
      this.laneW = this.fieldW / this.lanes;
      this.judgeY = h * 0.82;          // 判定线
      this.topY = 0;
      // 下落速度：像素/毫秒
      this.pxPerMs = (this.judgeY - this.topY) / (1400 - this.speed * 110);
    }

    setSpeed(s) { this.speed = s; this._layout(); }

    /** 时间 -> Y 坐标 */
    timeToY(t, nowMs) {
      return this.judgeY - (t - nowMs) * this.pxPerMs;
    }

    laneX(lane) { return this.fieldX + lane * this.laneW; }

    /* ---------------- 主渲染 ---------------- */
    render(nowMs, beatmap, judge, opts = {}) {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      this._drawBackground();
      this._drawLanes();
      this._drawNotes(nowMs, beatmap);
      this._drawJudgeLine();
      this._drawParticles();
      this._drawLaneKeys();
    }

    _drawBackground() {
      const ctx = this.ctx;
      const g = ctx.createLinearGradient(0, 0, 0, this.h);
      g.addColorStop(0, '#05060c');
      g.addColorStop(0.5, '#0a0d1c');
      g.addColorStop(1, '#05060c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.w, this.h);

      // 轨道区背景
      const fg = ctx.createLinearGradient(0, 0, 0, this.h);
      fg.addColorStop(0, 'rgba(20,24,44,0)');
      fg.addColorStop(1, 'rgba(20,24,44,0.6)');
      ctx.fillStyle = fg;
      ctx.fillRect(this.fieldX, 0, this.fieldW, this.h);
    }

    _drawLanes() {
      const ctx = this.ctx;
      for (let i = 0; i <= this.lanes; i++) {
        const x = this.fieldX + i * this.laneW;
        ctx.strokeStyle = 'rgba(120,140,255,0.15)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, this.h);
        ctx.stroke();
      }
      // 轨道高亮
      for (let l = 0; l < this.lanes; l++) {
        const flash = this.laneFlash[l];
        if (flash > 0.01) {
          const x = this.laneX(l);
          const g = ctx.createLinearGradient(0, this.judgeY - 300, 0, this.judgeY);
          g.addColorStop(0, 'rgba(0,0,0,0)');
          g.addColorStop(1, this._hexA(LANE_COLORS[l], flash * 0.35));
          ctx.fillStyle = g;
          ctx.fillRect(x, this.judgeY - 300, this.laneW, 300);
        }
      }
    }

    _drawNotes(nowMs, beatmap) {
      const ctx = this.ctx;
      const noteH = 22;
      const visible = beatmap.notesInRange(nowMs - 200, nowMs + 2000);

      for (const n of visible) {
        if (n._judged && n.type !== 'hold') continue;
        const x = this.laneX(n.lane);
        const color = LANE_COLORS[n.lane % 4];

        if (n.type === 'hold') {
          const yHead = this.timeToY(n.t, nowMs);
          const yTail = this.timeToY(n.t + (n.dur || 0), nowMs);
          const top = Math.min(yHead, yTail);
          const bot = Math.max(yHead, yTail);
          if (bot < -50 || top > this.h + 50) continue;
          // 长条
          const g = ctx.createLinearGradient(x, 0, x + this.laneW, 0);
          g.addColorStop(0, this._hexA(color, 0.25));
          g.addColorStop(0.5, this._hexA(color, 0.55));
          g.addColorStop(1, this._hexA(color, 0.25));
          ctx.fillStyle = g;
          ctx.fillRect(x + 6, top, this.laneW - 12, bot - top);
          // 头
          this._drawNoteBody(x, yHead, color, noteH, n._holding);
          // 尾
          ctx.fillStyle = this._hexA(color, 0.8);
          ctx.fillRect(x + 6, yTail - 4, this.laneW - 12, 8);
        } else {
          const y = this.timeToY(n.t, nowMs);
          if (y < -50 || y > this.h + 50) continue;
          this._drawNoteBody(x, y, color, noteH, false, n.type === 'flick');
        }
      }
    }

    _drawNoteBody(x, y, color, h, holding, flick) {
      const ctx = this.ctx;
      const w = this.laneW - 12;
      const px = x + 6;
      const py = y - h / 2;
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = holding ? 24 : 12;
      const g = ctx.createLinearGradient(px, py, px, py + h);
      g.addColorStop(0, this._hexA(color, 0.95));
      g.addColorStop(1, this._hexA(color, 0.6));
      ctx.fillStyle = g;
      this._roundRect(px, py, w, h, 6);
      ctx.fill();
      ctx.restore();
      // 高光
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      this._roundRect(px + 4, py + 3, w - 8, 4, 2);
      ctx.fill();
      if (flick) {
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('↔', px + w / 2, py + h - 5);
      }
    }

    _drawJudgeLine() {
      const ctx = this.ctx;
      const y = this.judgeY;
      const g = ctx.createLinearGradient(this.fieldX, 0, this.fieldX + this.fieldW, 0);
      g.addColorStop(0, 'rgba(34,211,238,0.2)');
      g.addColorStop(0.5, 'rgba(91,140,255,0.9)');
      g.addColorStop(1, 'rgba(168,85,247,0.2)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 3;
      ctx.shadowColor = '#5b8cff';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(this.fieldX, y);
      ctx.lineTo(this.fieldX + this.fieldW, y);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    _drawLaneKeys() {
      const ctx = this.ctx;
      const y = this.judgeY + 14;
      const labels = global.LANE_LABELS || ['D', 'F', 'J', 'K'];
      for (let l = 0; l < this.lanes; l++) {
        const x = this.laneX(l) + this.laneW / 2;
        const active = this.laneHold[l];
        ctx.fillStyle = active ? LANE_COLORS[l] : 'rgba(139,147,184,0.5)';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(labels[l], x, y + 16);
        // 按键底座
        ctx.strokeStyle = active ? LANE_COLORS[l] : 'rgba(120,140,255,0.25)';
        ctx.lineWidth = 2;
        this._roundRect(this.laneX(l) + 8, y, this.laneW - 16, 26, 6);
        ctx.stroke();
      }
    }

    /* ---------------- 特效 ---------------- */
    flashLane(lane, strength = 1) {
      this.laneFlash[lane] = Math.min(1, this.laneFlash[lane] + strength);
    }

    setLaneHold(lane, on) { this.laneHold[lane] = on; }

    spawnParticles(lane, kind) {
      const colors = {
        perfect: '#22d3ee', great: '#22c55e', good: '#fbbf24', miss: '#ef4444',
      };
      const color = colors[kind] || '#fff';
      const x = this.laneX(lane) + this.laneW / 2;
      const y = this.judgeY;
      const count = kind === 'perfect' ? 14 : kind === 'miss' ? 6 : 9;
      for (let i = 0; i < count; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2;
        const spd = 2 + Math.random() * 5;
        this.particles.push({
          x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
          life: 1, color, size: 2 + Math.random() * 3,
        });
      }
    }

    _drawParticles() {
      const ctx = this.ctx;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.life -= 0.025;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    update(dt) {
      for (let l = 0; l < this.lanes; l++) {
        this.laneFlash[l] = Math.max(0, this.laneFlash[l] - dt * 0.004);
      }
    }

    /* ---------------- 工具 ---------------- */
    _roundRect(x, y, w, h, r) {
      const ctx = this.ctx;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    _hexA(hex, a) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r},${g},${b},${a})`;
    }

    /* ---------------- 触屏/鼠标 ---------------- */
    _bindPointer() {
      const hit = (clientX) => {
        const rect = this.canvas.getBoundingClientRect();
        const x = clientX - rect.left;
        if (x < this.fieldX || x > this.fieldX + this.fieldW) return -1;
        return Math.floor((x - this.fieldX) / this.laneW);
      };
      const active = new Map();
      this.canvas.addEventListener('pointerdown', (e) => {
        const lane = hit(e.clientX);
        if (lane < 0) return;
        active.set(e.pointerId, lane);
        if (this.onPointerDown) this.onPointerDown(lane);
      });
      const up = (e) => {
        const lane = active.get(e.pointerId);
        if (lane === undefined) return;
        active.delete(e.pointerId);
        if (this.onPointerUp) this.onPointerUp(lane);
      };
      this.canvas.addEventListener('pointerup', up);
      this.canvas.addEventListener('pointercancel', up);
      this.canvas.addEventListener('pointerleave', up);
    }
  }

  global.Renderer = Renderer;
  global.LANE_COLORS = LANE_COLORS;
})(window);
