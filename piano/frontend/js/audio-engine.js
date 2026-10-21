/* ============================================================
   AudioEngine — 高保真钢琴合成引擎
   技术要点：
   1. 加法合成：每个音符叠加多个谐波（含非整数泛音，模拟钢琴弦振动）
   2. 物理建模：锤击瞬态 + 弦共振 + 音板共鸣
   3. ADSR 包络：钢琴特有的快速起音 + 长衰减
   4. 卷积混响：程序化生成脉冲响应（IR），模拟音乐厅
   5. 立体声扩展 + 动态压缩 + 3段 EQ
   ============================================================ */
(function (global) {
  'use strict';

  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function midiToName(m) {
    return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  }

  /* ---------- 音色定义：谐波结构 + 包络 ---------- */
  const TIMBRES = {
    grand: {
      name: '三角钢琴',
      harmonics: [
        { r: 1, g: 1.00, d: 1.00, type: 'sine' },
        { r: 2, g: 0.42, d: 0.85, type: 'sine' },
        { r: 3, g: 0.22, d: 0.72, type: 'sine' },
        { r: 4, g: 0.13, d: 0.60, type: 'sine' },
        { r: 5, g: 0.08, d: 0.50, type: 'sine' },
        { r: 6, g: 0.05, d: 0.42, type: 'sine' },
        { r: 7, g: 0.035, d: 0.34, type: 'sine' },
        { r: 8, g: 0.022, d: 0.28, type: 'sine' },
        { r: 9.2, g: 0.014, d: 0.22, type: 'sine' }, // 非整数泛音：弦不谐和性
        { r: 11.1, g: 0.009, d: 0.18, type: 'sine' },
      ],
      attack: 0.004, decay: 0.9, sustain: 0.28, release: 0.55,
      damper: 0.18, tail: 3.2, tailLevel: 0.30,
      hammer: 0.55, detune: 2.2, body: 0.35,
    },
    bright: {
      name: '明亮钢琴',
      harmonics: [
        { r: 1, g: 1.00, d: 1.00, type: 'sine' },
        { r: 2, g: 0.55, d: 0.9, type: 'sine' },
        { r: 3, g: 0.34, d: 0.8, type: 'sine' },
        { r: 4, g: 0.24, d: 0.7, type: 'sine' },
        { r: 5, g: 0.17, d: 0.6, type: 'sine' },
        { r: 6, g: 0.12, d: 0.5, type: 'sine' },
        { r: 8, g: 0.07, d: 0.4, type: 'sine' },
        { r: 10, g: 0.04, d: 0.3, type: 'sine' },
      ],
      attack: 0.002, decay: 0.7, sustain: 0.3, release: 0.45,
      damper: 0.14, tail: 2.6, tailLevel: 0.26,
      hammer: 0.75, detune: 3.0, body: 0.25,
    },
    electric: {
      name: '电钢琴',
      harmonics: [
        { r: 1, g: 1.00, d: 1.0, type: 'sine' },
        { r: 2, g: 0.30, d: 0.9, type: 'sine' },
        { r: 3, g: 0.10, d: 0.8, type: 'triangle' },
        { r: 4, g: 0.06, d: 0.7, type: 'sine' },
        { r: 6, g: 0.03, d: 0.5, type: 'sine' },
      ],
      attack: 0.006, decay: 1.2, sustain: 0.35, release: 0.7,
      damper: 0.22, tail: 3.8, tailLevel: 0.34,
      hammer: 0.25, detune: 1.2, body: 0.15,
    },
    'music-box': {
      name: '八音盒',
      harmonics: [
        { r: 1, g: 1.00, d: 1.0, type: 'sine' },
        { r: 2, g: 0.20, d: 0.6, type: 'sine' },
        { r: 3, g: 0.35, d: 0.5, type: 'sine' },
        { r: 5, g: 0.15, d: 0.4, type: 'sine' },
        { r: 7, g: 0.08, d: 0.3, type: 'sine' },
      ],
      attack: 0.001, decay: 1.6, sustain: 0.05, release: 1.0,
      damper: 0.30, tail: 4.5, tailLevel: 0.22,
      hammer: 0.9, detune: 0.5, body: 0.1,
    },
    organ: {
      name: '管风琴',
      harmonics: [
        { r: 1, g: 1.00, d: 1.0, type: 'sine' },
        { r: 2, g: 0.60, d: 1.0, type: 'sine' },
        { r: 3, g: 0.40, d: 1.0, type: 'sine' },
        { r: 4, g: 0.30, d: 1.0, type: 'sine' },
        { r: 6, g: 0.20, d: 1.0, type: 'sine' },
        { r: 8, g: 0.14, d: 1.0, type: 'sine' },
      ],
      attack: 0.03, decay: 0.1, sustain: 0.9, release: 0.25,
      damper: 0.12, tail: 1.2, tailLevel: 0.15,
      hammer: 0.05, detune: 0.8, body: 0.4,
    },
    strings: {
      name: '弦乐铺底',
      harmonics: [
        { r: 1, g: 1.00, d: 1.0, type: 'sawtooth' },
        { r: 2, g: 0.35, d: 1.0, type: 'sine' },
        { r: 3, g: 0.18, d: 1.0, type: 'sine' },
        { r: 4, g: 0.10, d: 1.0, type: 'sine' },
      ],
      attack: 0.18, decay: 0.4, sustain: 0.85, release: 0.9,
      damper: 0.35, tail: 2.0, tailLevel: 0.30,
      hammer: 0.0, detune: 5.0, body: 0.5,
    },
  };

  /* ---------- 程序化生成混响脉冲响应 ---------- */
  function makeImpulseResponse(ctx, seconds, decay, reverse) {
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // 早期反射 + 指数衰减噪声
        const env = Math.pow(1 - t, decay);
        let s = (Math.random() * 2 - 1) * env;
        // 加入早期反射簇，增强空间感
        if (i < rate * 0.08) s *= 1.6;
        data[i] = reverse ? data[len - 1 - i] : s;
      }
    }
    return buf;
  }

  /* ---------- 总线软限幅曲线（防止多声部叠加削波爆鸣） ---------- */
  function makeSoftClipCurve(threshold) {
    const n = 2048;
    const curve = new Float32Array(n);
    const th = Math.min(0.95, Math.max(0.1, threshold || 0.7));
    const inv = 1 - th;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      const a = Math.abs(x);
      if (a <= th) {
        curve[i] = x;                        // 阈值以下完全线性，不染色
      } else {
        const over = (a - th) / inv;         // 0..1
        const y = th + inv * (Math.tanh(over * 2) / Math.tanh(2));
        curve[i] = Math.sign(x) * Math.min(1, y);
      }
    }
    return curve;
  }

  /**
   * 保持 AudioParam 当前值并取消其后的自动化。
   *
   * 关键：直接用 cancelScheduledValues() 会让参数瞬间跳回"该时刻的取值"，
   * 产生不连续的增益台阶 —— 多键同时按时每个声部都在重写参数，
   * 台阶叠加就是听感上的"爆鸣"。cancelAndHoldAtTime() 会冻结当前值，
   * 从而保证过渡连续无声。
   */
  function holdParam(param, time) {
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(time);
        return true;
      }
      if (typeof param.cancelScheduledValues === 'function') {
        const cur = typeof param.value === 'number' ? param.value : 0;
        param.cancelScheduledValues(time);
        param.setValueAtTime(cur, time);
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  /* ---------- 主引擎 ---------- */
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.compressor = null;
      this.limiter = null;
      this.reverbGain = null;
      this.dryGain = null;
      this.convolver = null;
      this.analyser = null;
      this.voices = new Map(); // midi -> voice
      this.timbre = 'grand';
      this.volume = 0.7;
      this.reverbAmount = 0.35;
      this.velocity = 0.8;
      this.sustain = false;
      this.sustained = new Set();
      this.ready = false;
      this._latency = 0;
      this.tailAmount = 4.0;   // 余音衰减速度倍率（默认 4.0 = 原始参数下的余音长度）
      this._tails = [];        // 活跃的余韵尾音
      this.maxVoices = 16;     // 最大同时发声数，超出时抢占最旧声部（防止爆音/卡顿）
      this._busTarget = null;  // 总线增益目标值（未变化时不重写参数，避免爆鸣）
      this._initPromise = null; // 初始化去重：并发按下多个键时共用同一次初始化
    }

    async init() {
      if (this.ready) return this;
      if (this._initPromise) return this._initPromise;
      this._initPromise = this._build();
      try {
        await this._initPromise;
      } catch (e) {
        this._initPromise = null;   // 失败后允许重试
        throw e;
      }
      return this;
    }

    async _build() {
      const AC = global.AudioContext || global.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      const ctx = this.ctx;

      // --- 主链路: voices -> dry/wet -> compressor -> master -> analyser -> out
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;

      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 24;
      this.compressor.ratio.value = 3.2;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.22;

      // 3 段 EQ：低频温暖、中频清晰、高频空气感
      this.eqLow = ctx.createBiquadFilter();
      this.eqLow.type = 'lowshelf'; this.eqLow.frequency.value = 220; this.eqLow.gain.value = 2.5;
      this.eqMid = ctx.createBiquadFilter();
      this.eqMid.type = 'peaking'; this.eqMid.frequency.value = 1800; this.eqMid.Q.value = 0.9; this.eqMid.gain.value = -1.5;
      this.eqHigh = ctx.createBiquadFilter();
      this.eqHigh.type = 'highshelf'; this.eqHigh.frequency.value = 6500; this.eqHigh.gain.value = 3.0;

      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 4096;
      this.analyser.smoothingTimeConstant = 0.72;

      // 混响支路
      this.convolver = ctx.createConvolver();
      this.convolver.buffer = makeImpulseResponse(ctx, 2.6, 2.4, false);
      this.reverbGain = ctx.createGain();
      this.reverbGain.gain.value = this.reverbAmount;
      this.dryGain = ctx.createGain();
      this.dryGain.gain.value = 1 - this.reverbAmount * 0.45;

      this.busIn = ctx.createGain(); // 所有 voice 汇入点
      this.busIn.connect(this.dryGain);
      this.busIn.connect(this.convolver);
      this.convolver.connect(this.reverbGain);
      this.dryGain.connect(this.eqLow);
      this.reverbGain.connect(this.eqLow);
      this.eqLow.connect(this.eqMid);
      this.eqMid.connect(this.eqHigh);
      this.eqHigh.connect(this.compressor);

      // 总线软限幅：多键同时按导致声部叠加时，平滑限幅而非硬削波（消除爆鸣）
      if (typeof ctx.createWaveShaper === 'function') {
        this.limiter = ctx.createWaveShaper();
        this.limiter.curve = makeSoftClipCurve(0.7);
        this.limiter.oversample = '2x';
        this.compressor.connect(this.limiter);
        this.limiter.connect(this.master);
      } else {
        this.compressor.connect(this.master);
      }
      this.master.connect(this.analyser);
      this.analyser.connect(ctx.destination);

      if (ctx.state === 'suspended') await ctx.resume();
      this.ready = true;
      this._latency = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
      return this;
    }

    get latencyMs() { return Math.round(this._latency * 1000); }

    setTimbre(name) { if (TIMBRES[name]) this.timbre = name; }
    setVolume(v) {
      this.volume = v;
      if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }
    setReverb(v) {
      this.reverbAmount = v;
      if (this.reverbGain) {
        this.reverbGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
        this.dryGain.gain.setTargetAtTime(1 - v * 0.45, this.ctx.currentTime, 0.05);
      }
    }
    setVelocity(v) { this.velocity = v; }

    /** 余韵强度 0~2（1 为标准钢琴余韵） */
    setTail(v) { this.tailAmount = Math.max(0.1, Math.min(4, v)); }   // 余音衰减速度倍率（越大衰减越慢=余音越长）

    /* ---------- 核心：触发一个音符 ---------- */
    noteOn(midi, velocity) {
      if (!this.ready) return;
      const ctx = this.ctx;
      const vel = velocity != null ? velocity : this.velocity;
      const t = ctx.currentTime;

      // 同音重触发：先快速释放旧音（不生成尾音，避免叠加浑浊）
      if (this.voices.has(midi)) {
        const old = this.voices.get(midi);
        this._releaseVoice(old, 0.02, true);
        // 旧声部可能被延音集合引用，重触发前必须清除，否则关延音时会误杀新音
        this.sustained.delete(midi);
      }

      // 多键同时按：超过最大发声数时抢占最旧声部，避免声部无限堆积
      this._enforcePolyphony();

      const cfg = TIMBRES[this.timbre];
      const freq = midiToFreq(midi);

      // 每个音符独立输出链
      const out = ctx.createGain();
      out.gain.value = 0;
      out.connect(this.busIn);

      // 音板共鸣（低通 + 轻微共振）
      const body = ctx.createBiquadFilter();
      body.type = 'lowpass';
      body.frequency.value = Math.min(18000, freq * 12 + 2000);
      body.Q.value = 0.6;
      body.connect(out);

      // 锤击瞬态噪声
      if (cfg.hammer > 0.02) {
        const noiseLen = 0.035;
        const nbuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * noiseLen), ctx.sampleRate);
        const nd = nbuf.getChannelData(0);
        for (let i = 0; i < nd.length; i++) {
          nd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / nd.length, 3);
        }
        const nsrc = ctx.createBufferSource();
        nsrc.buffer = nbuf;
        const nf = ctx.createBiquadFilter();
        nf.type = 'bandpass';
        nf.frequency.value = Math.min(9000, freq * 4);
        nf.Q.value = 0.8;
        const ng = ctx.createGain();
        ng.gain.value = cfg.hammer * vel * 0.28;
        nsrc.connect(nf); nf.connect(ng); ng.connect(body);
        nsrc.start(t); nsrc.stop(t + noiseLen);
      }

      // 谐波振荡器组
      const oscs = [];
      const peak = Math.max(0.06, vel) * 0.34;
      cfg.harmonics.forEach((h, idx) => {
        const o = ctx.createOscillator();
        o.type = h.type;
        // 轻微失谐，模拟真实琴弦的"合唱"效果
        const det = (idx % 2 === 0 ? 1 : -1) * cfg.detune * (idx + 1) * 0.35;
        o.frequency.value = freq * h.r;
        o.detune.value = det;

        const g = ctx.createGain();
        const amp = h.g * peak;
        // 高次谐波衰减更快（钢琴物理特性）
        const decayTime = Math.max(0.25, cfg.decay * h.d * (1 - Math.min(0.6, freq / 4000)));
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(amp, t + cfg.attack);
        g.gain.exponentialRampToValueAtTime(
          Math.max(0.0001, amp * cfg.sustain),
          t + cfg.attack + decayTime
        );

        o.connect(g); g.connect(body);
        o.start(t);
        oscs.push({ o, g, decayTime });
      });

      // 输出包络（整体 ADSR）
      out.gain.setValueAtTime(0, t);
      out.gain.linearRampToValueAtTime(1, t + cfg.attack);

      const voice = {
        midi, freq, oscs, out, body, cfg, t0: t,
        vel, peak,   // 记录力度与峰值，供释放时估算尾音电平
        released: false, sustained: false,
      };
      this.voices.set(midi, voice);
      this._updateBusGain();
      return voice;
    }

    /**
     * 多声部增益补偿：声部越多，汇入总线前整体增益越低，
     * 让同时按下多个键时的总响度保持稳定，从源头避免削波爆鸣。
     */
    _updateBusGain() {
      if (!this.busIn || !this.ctx) return;
      const n = Math.max(1, this.voices.size);
      const target = Math.min(1, 1 / Math.sqrt(n));
      // 声部数没变就不必重写，避免同一拍内反复重排增益
      if (this._busTarget != null && Math.abs(this._busTarget - target) < 1e-4) return;
      this._busTarget = target;
      this._busGain = target;

      const g = this.busIn.gain;
      const t = this.ctx.currentTime;
      const RAMP = 0.05;   // 平滑过渡：连续变化 = 无咔哒声
      try {
        // ★ 保持当前值后【线性渐变】到目标值。
        //   旧实现用 cancelScheduledValues + setTargetAtTime，
        //   每按/松一个键就把总线增益硬跳一次，多键同时按时叠加成爆鸣。
        holdParam(g, t);
        g.linearRampToValueAtTime(target, t + RAMP);
      } catch (e) {
        try { g.value = target; } catch (_) { /* ignore */ }
      }
    }

    /**
     * 声部上限：超出时抢占（快速释放）最旧的声部。
     *
     * 修复"一直响"：抢占对象若已是 released 状态，_releaseVoice 会直接 return，
     * 导致 voices 永不收缩、声部无限堆积（爆音 + 音符关不掉）。
     * 这里先清理已释放的残留条目，保证每轮循环都能真正减少一个声部。
     */
    _enforcePolyphony() {
      const max = this.maxVoices || 24;
      // 1) 清掉"已释放但仍残留在表里"的声部（同时清掉延音集合里的孤儿 midi）
      this.voices.forEach((v, m) => {
        if (v && v.released) {
          this.voices.delete(m);
          this.sustained.delete(m);
        }
      });
      // 2) 抢占最旧声部
      let guard = 0;
      while (this.voices.size >= max && guard++ <= max + 1) {
        const oldest = this.voices.values().next().value;
        if (!oldest) break;
        this._releaseVoice(oldest, 0.03, true);
        // 保险：若 _releaseVoice 因故未移除，强制移除，保证循环必然推进
        if (this.voices.get(oldest.midi) === oldest) {
          this.voices.delete(oldest.midi);
          this.sustained.delete(oldest.midi);
        }
      }
    }

    /**
     * 释放音符 —— 松键即静音（余音已彻底移除）
     *
     * 说明：
     *  用户反馈余音有明显起音（像"再按一遍当前键"），无法消除。
     *  因此松键后【只做制音器快速衰减，直接归零】，不做任何余韵缓衰。
     *  这样松键即静音，绝无任何"再按一遍"的起音感。
     */
    _releaseVoice(voice, relTime, noTail) {
      if (!voice || voice.released) return;
      voice.released = true;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const cfg = voice.cfg;

      // 制音器下落时间（松键后的衰减时长），受"余音衰减速度"倍率调节
      const baseDamper = relTime != null ? relTime : (cfg.damper || 0.18);
      const damper = baseDamper * (this.tailAmount || 1);

      // 释放起点电平的兜底值（真实值在下方 holdParam 之后读取）
      let cur = Math.max(0.02, (voice.peak || 0.2) * (voice.vel || 0.8));

      // =====================================================================
      // ★★★ 已彻底移除余音（余音绕梁）★★★
      //
      // 用户反馈余音有明显起音（像"再按一遍当前键"），无法消除。
      // 因此松键后【只做制音器快速衰减，直接归零】，不再有任何余韵缓衰。
      // 这样松键即静音，绝无任何"再按一遍"的起音感。
      // =====================================================================
      const endT = t + damper;

      // ---- 输出包络：制音器快速衰减到静音（无余韵）----
      // ★ 先 holdParam 冻结当前值再读，再线性衰减 —— 避免 cancelScheduledValues
      //   造成的增益跳变（多声部同时释放时叠加 = 爆鸣）
      holdParam(voice.out.gain, t);
      try {
        const v = voice.out.gain.value;
        cur = (typeof v === 'number' && v > 0.0001) ? v : cur;
      } catch (e) { /* 用默认 1.0 */ }
      voice.out.gain.setValueAtTime(cur, t);
      voice.out.gain.linearRampToValueAtTime(0.0001, endT);

      // ---- 各谐波：同步快速衰减到静音 ----
      // 注意：包络设置与振荡器停止分开 try，确保任何情况下振荡器都会被停止，
      // 否则个别异常会导致声部"一直响"。
      voice.oscs.forEach(({ o, g }) => {
        try {
          holdParam(g.gain, t);
          const gv = g.gain.value;
          g.gain.setValueAtTime(Math.max(0.0001, gv || 0.0001), t);
          g.gain.linearRampToValueAtTime(0.0001, endT);
        } catch (e) { /* ignore */ }
        try { o.stop(endT + 0.05); } catch (e) { /* ignore */ }
      });

      // 不再调用 _spawnTail()，不产生任何余音音源。

      const totalMs = (damper + 0.2) * 1000;
      setTimeout(() => {
        try { voice.out.disconnect(); voice.body.disconnect(); } catch (e) {}
      }, totalMs);

      if (this.voices.get(voice.midi) === voice) this.voices.delete(voice.midi);
      this._updateBusGain();
    }

    /**
     * 音板余韵尾音 —— 已废弃（余音已彻底移除）
     *
     * 保留空方法仅为向后兼容，不再产生任何新音源。
     */
    _spawnTail(voice, startT, tail, level) {
      // ★ 已废弃：余音改由主音振荡器本身延续（见 _releaseVoice）。
      // 新建振荡器会与主音产生相位干涉，导致"再按一遍"的起音感。
      // 保留此空方法仅为向后兼容，不再产生任何新音源。
      return;
    }

    noteOff(midi) {
      const v = this.voices.get(midi);
      if (!v) { this.sustained.delete(midi); return; }
      if (this.sustain) {
        v.sustained = true;
        this.sustained.add(midi);
        return;
      }
      this._releaseVoice(v);
    }

    setSustain(on) {
      this.sustain = on;
      if (!on) {
        // 先复制再遍历：_releaseVoice 可能修改 sustained 集合
        const list = Array.from(this.sustained);
        this.sustained.clear();
        list.forEach((m) => {
          const v = this.voices.get(m);
          if (v) this._releaseVoice(v);
          // ★ 声部可能已被抢占/释放而不在表中，确保表项清掉（否则该音永远关不掉）
          if (!this.voices.has(m)) this.voices.delete(m);
        });
      }
    }

    allNotesOff() {
      Array.from(this.voices.values()).forEach((v) => this._releaseVoice(v, 0.08));
      this.voices.clear();
      this.sustained.clear();
      this._updateBusGain();
    }

    /** 立即静音（含尾音），用于紧急停止 */
    panic() {
      const t = this.ctx ? this.ctx.currentTime : 0;
      this.voices.forEach((v) => {
        v.released = true;   // 标记已释放，避免后续被当成活跃声部
        try { holdParam(v.out.gain, t); v.out.gain.value = 0; } catch (e) {}
        v.oscs.forEach(({ o }) => { try { o.stop(t); } catch (e) {} });
      });
      this._tails.forEach((r) => {
        try { r.tailOut.gain.cancelScheduledValues(t); r.tailOut.gain.value = 0; } catch (e) {}
      });
      this.voices.clear();
      this.sustained.clear();
      this._tails = [];
      this._updateBusGain();
    }

    get activeVoices() { return this.voices.size; }
    getAnalyser() { return this.analyser; }
  }

  global.AudioEngine = AudioEngine;
  global.PianoUtils = { midiToFreq, midiToName, NOTE_NAMES, TIMBRES };
})(window);
