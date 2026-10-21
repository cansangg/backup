/* ============================================================
   RhythmForge — Web Audio 音频引擎
   零素材依赖：实时合成打击音、节拍、背景音乐
   ============================================================ */
(function (global) {
  'use strict';

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.volume = 0.7;
      this.hitFxEnabled = true;
      this._musicTimer = null;
      this._musicNodes = [];
    }

    init() {
      if (this.ctx) return;
      const AC = global.AudioContext || global.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }

    resume() {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.master) this.master.gain.value = this.volume;
    }

    setHitFx(on) { this.hitFxEnabled = !!on; }

    /* ---------- 打击音 (短促合成音) ---------- */
    playHit(lane = 0, strength = 1) {
      if (!this.hitFxEnabled) return;
      this.init();
      const ctx = this.ctx, t = ctx.currentTime;
      const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[lane % 4], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[lane % 4] * 1.5, t + 0.06);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35 * strength, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain); gain.connect(this.master);
      osc.start(t); osc.stop(t + 0.2);

      // 噪声瞬态
      const noise = ctx.createBufferSource();
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      noise.buffer = buf;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.12 * strength, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      noise.connect(ng); ng.connect(this.master);
      noise.start(t); noise.stop(t + 0.06);
    }

    /* ---------- 长按持续音 ---------- */
    playHold(lane = 0, duration = 0.5) {
      if (!this.hitFxEnabled) return;
      this.init();
      const ctx = this.ctx, t = ctx.currentTime;
      const freqs = [261.63, 329.63, 392.0, 523.25];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = freqs[lane % 4];
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      gain.gain.setValueAtTime(0.18, t + duration - 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain); gain.connect(this.master);
      osc.start(t); osc.stop(t + duration + 0.02);
    }

    /* ---------- 判定反馈音 ---------- */
    playJudge(kind) {
      this.init();
      const ctx = this.ctx, t = ctx.currentTime;
      const map = {
        perfect: { f: 1200, type: 'sine', g: 0.12 },
        great: { f: 900, type: 'sine', g: 0.1 },
        good: { f: 600, type: 'triangle', g: 0.08 },
        miss: { f: 160, type: 'sawtooth', g: 0.1 },
      };
      const cfg = map[kind] || map.good;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = cfg.type;
      osc.frequency.setValueAtTime(cfg.f, t);
      if (kind === 'miss') osc.frequency.exponentialRampToValueAtTime(80, t + 0.15);
      gain.gain.setValueAtTime(cfg.g, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain); gain.connect(this.master);
      osc.start(t); osc.stop(t + 0.22);
    }

    /* ---------- 背景节拍 (程序化 BGM) ---------- */
    startMusic(bpm, durationMs) {
      this.init();
      this.stopMusic();
      const ctx = this.ctx;
      const beat = 60 / bpm;
      const startAt = ctx.currentTime + 0.1;
      const totalBeats = Math.ceil((durationMs / 1000) / beat);
      const scale = [220, 246.94, 261.63, 293.66, 329.63, 349.23, 392, 440];

      for (let i = 0; i < totalBeats; i++) {
        const t = startAt + i * beat;
        // 底鼓
        if (i % 4 === 0) this._kick(t);
        // 军鼓
        if (i % 4 === 2) this._snare(t);
        // 贝斯
        if (i % 2 === 0) {
          const f = scale[(i / 2) % scale.length] / 2;
          this._bass(t, f, beat * 0.9);
        }
        // 琶音
        if (i % 1 === 0) {
          const f = scale[(i * 3) % scale.length];
          this._arp(t, f, beat * 0.4);
        }
      }
    }

    _kick(t) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.26);
    }

    _snare(t) {
      const ctx = this.ctx;
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
      src.connect(hp); hp.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + 0.16);
    }

    _bass(t, f, dur) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
      osc.connect(lp); lp.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + dur + 0.02);
    }

    _arp(t, f, dur) {
      const ctx = this.ctx;
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + dur + 0.02);
    }

    stopMusic() {
      if (this._musicTimer) { clearTimeout(this._musicTimer); this._musicTimer = null; }
      // 由于音符已调度，简单做法：断开 master 后重建
      if (this.master && this.ctx) {
        try { this.master.disconnect(); } catch (e) {}
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.ctx.destination);
      }
    }
  }

  global.AudioEngine = AudioEngine;
})(window);
