/* ============================================================
   RhythmForge — 游戏主逻辑 (状态机 + 主循环)
   状态: idle -> countdown -> playing -> paused -> result
   ============================================================ */
(function (global) {
  'use strict';

  class Game {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.renderer = new global.Renderer(this.canvas);
      this.audio = new global.AudioEngine();
      this.keymap = new global.KeyMap();

      this.state = 'idle';
      this.beatmap = null;
      this.judge = null;
      this.startTime = 0;
      this.pauseTime = 0;
      this.offset = 0;          // 判定偏移 ms
      this.speed = 5;
      this.rafId = null;
      this.lastFrame = 0;
      this.onFinish = null;
      this.onScoreUpdate = null;
      this._lastScoreEmit = 0;

      this._bindKeys();
      this._bindPointer();
      this._bindUI();
    }

    /* ---------------- 绑定 ---------------- */
    _bindKeys() {
      this.keymap.onDown((lane) => this._onPress(lane));
      this.keymap.onUp((lane) => this._onRelease(lane));
    }

    _bindPointer() {
      this.renderer.onPointerDown = (lane) => this._onPress(lane);
      this.renderer.onPointerUp = (lane) => this._onRelease(lane);
    }

    _bindUI() {
      document.getElementById('btn-pause').onclick = () => this.pause();
      document.getElementById('btn-resume').onclick = () => this.resume();
      document.getElementById('btn-restart').onclick = () => {
        document.getElementById('pause-menu').classList.add('hidden');
        this.start(this.beatmap, { restart: true });
      };
      document.getElementById('btn-quit').onclick = () => {
        document.getElementById('pause-menu').classList.add('hidden');
        this.quit();
      };
    }

    /* ---------------- 生命周期 ---------------- */
    start(beatmap, opts = {}) {
      this.beatmap = beatmap;
      this.judge = new global.Judge(beatmap);
      this.renderer.setSpeed(this.speed);
      this.renderer.particles = [];
      this.state = 'countdown';

      document.getElementById('game-screen').classList.remove('hidden');
      document.getElementById('result-screen').classList.add('hidden');
      document.getElementById('hud-song').textContent = beatmap.title;
      document.getElementById('hud-artist').textContent = beatmap.artist;
      this._updateHUD();

      this.audio.init();
      this.audio.resume();

      // 倒计时
      let count = 3;
      const cdEl = document.getElementById('countdown');
      cdEl.classList.remove('hidden');
      cdEl.textContent = count;
      const tick = () => {
        count--;
        if (count > 0) {
          cdEl.textContent = count;
          cdEl.style.animation = 'none';
          void cdEl.offsetWidth;
          cdEl.style.animation = 'cdPulse .9s ease';
          setTimeout(tick, 900);
        } else {
          cdEl.classList.add('hidden');
          this._beginPlay();
        }
      };
      setTimeout(tick, 900);
    }

    _beginPlay() {
      this.state = 'playing';
      this.startTime = performance.now();
      this.lastFrame = this.startTime;
      this.audio.startMusic(this.beatmap.bpm, this.beatmap.durationMs);
      this._loop();
    }

    _loop() {
      if (this.state !== 'playing') return;
      const now = performance.now();
      const dt = now - this.lastFrame;
      this.lastFrame = now;
      const songMs = now - this.startTime + this.offset;

      // 自动 miss
      const missed = this.judge.checkMisses(songMs);
      for (const n of missed) {
        this.renderer.spawnParticles(n.lane, 'miss');
        this._showJudge('miss');
      }

      // 渲染
      this.renderer.update(dt);
      this.renderer.render(songMs, this.beatmap, this.judge);
      this._updateHUD(songMs);

      // 多人分数广播 (节流)
      if (this.onScoreUpdate && now - this._lastScoreEmit > 500) {
        this._lastScoreEmit = now;
        this.onScoreUpdate(this.judge.finalScore, this.judge.combo);
      }

      // 结束判定
      if (songMs > this.beatmap.durationMs + 500) {
        this._finish();
        return;
      }
      this.rafId = requestAnimationFrame(() => this._loop());
    }

    _onPress(lane) {
      if (this.state !== 'playing') return;
      const songMs = performance.now() - this.startTime + this.offset;
      const res = this.judge.judgePress(lane, songMs);
      this.renderer.setLaneHold(lane, true);
      this.renderer.flashLane(lane, 0.8);
      if (res) {
        this.audio.playHit(lane, res.kind === 'perfect' ? 1 : 0.7);
        this.audio.playJudge(res.kind);
        this.renderer.spawnParticles(lane, res.kind);
        this._showJudge(res.kind);
      } else {
        this.audio.playHit(lane, 0.4);
      }
      this._updateHUD(songMs);
    }

    _onRelease(lane) {
      this.renderer.setLaneHold(lane, false);
      if (this.state !== 'playing') return;
      const songMs = performance.now() - this.startTime + this.offset;
      const res = this.judge.judgeRelease(lane, songMs);
      if (res) {
        this.audio.playJudge(res.kind);
        this.renderer.spawnParticles(lane, res.kind);
        this._showJudge(res.kind);
      }
    }

    _showJudge(kind) {
      const el = document.getElementById('judge-text');
      const map = {
        perfect: ['PERFECT', '#22d3ee'],
        great: ['GREAT', '#22c55e'],
        good: ['GOOD', '#fbbf24'],
        miss: ['MISS', '#ef4444'],
      };
      const [txt, color] = map[kind] || map.good;
      el.textContent = txt;
      el.style.color = color;
      el.style.textShadow = `0 0 24px ${color}`;
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
    }

    _updateHUD(songMs) {
      const j = this.judge;
      document.getElementById('hud-score').textContent = j.finalScore.toLocaleString();
      document.getElementById('hud-acc').textContent = j.accuracy.toFixed(2) + '%';
      document.getElementById('hud-combo').textContent = j.combo;
      if (songMs !== undefined) {
        const p = Math.min(100, (songMs / this.beatmap.durationMs) * 100);
        document.getElementById('hud-progress').style.width = p + '%';
      }
    }

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      this.pauseTime = performance.now();
      cancelAnimationFrame(this.rafId);
      this.audio.stopMusic();
      document.getElementById('pause-menu').classList.remove('hidden');
    }

    resume() {
      if (this.state !== 'paused') return;
      document.getElementById('pause-menu').classList.add('hidden');
      const paused = performance.now() - this.pauseTime;
      this.startTime += paused;
      this.lastFrame = performance.now();
      this.state = 'playing';
      this.audio.startMusic(this.beatmap.bpm, this.beatmap.durationMs);
      this._loop();
    }

    quit() {
      this.state = 'idle';
      cancelAnimationFrame(this.rafId);
      this.audio.stopMusic();
      document.getElementById('game-screen').classList.add('hidden');
      document.getElementById('result-screen').classList.add('hidden');
    }

    _finish() {
      this.state = 'result';
      cancelAnimationFrame(this.rafId);
      this.audio.stopMusic();
      const snap = this.judge.snapshot();
      if (this.onFinish) this.onFinish(snap, this.beatmap);
    }

    setOffset(ms) { this.offset = ms; }
    setSpeed(s) { this.speed = s; this.renderer.setSpeed(s); }
  }

  global.Game = Game;
})(window);
