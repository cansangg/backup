/* ============================================================
   SequenceManager — 序列播放调度 + MySQL 持久化
   ============================================================ */
(function (global) {
  'use strict';

  class SequenceManager {
    constructor(engine, editor) {
      this.engine = engine;
      this.editor = editor;
      this.playing = false;
      this._timers = [];
      this._raf = null;
      this._startT = 0;
      this._onStateChange = null;
    }

    onStateChange(fn) { this._onStateChange = fn; }
    _emit() { if (this._onStateChange) this._onStateChange(this.playing); }

    /* ---------- 播放 ---------- */
    play(notes, bpm) {
      this.stop();
      if (!notes || !notes.length) return;
      this.playing = true;
      this._emit();
      const msPerBeat = 60000 / (bpm || 100);
      const totalMs = Math.max(...notes.map((n) => n.startMs + n.durationMs)) + 300;

      // 调度每个音符
      notes.forEach((n) => {
        const onT = setTimeout(() => {
          this.engine.noteOn(n.midi, n.velocity);
          if (this.editor) this.editor.setPlayhead(n.startMs);
        }, n.startMs);
        const offT = setTimeout(() => {
          this.engine.noteOff(n.midi);
        }, n.startMs + n.durationMs);
        this._timers.push(onT, offT);
      });

      // 播放头动画
      this._startT = performance.now();
      const tick = () => {
        if (!this.playing) return;
        const el = performance.now() - this._startT;
        if (this.editor) this.editor.setPlayhead(el);
        if (el < totalMs) this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);

      // 结束
      this._timers.push(setTimeout(() => this.stop(), totalMs));
    }

    stop() {
      this._timers.forEach((t) => clearTimeout(t));
      this._timers = [];
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = null;
      this.engine.allNotesOff();
      this.playing = false;
      if (this.editor) this.editor.setPlayhead(-1);
      this._emit();
    }

    /* ---------- MySQL API ---------- */
    async list(keyword) {
      const q = keyword ? '?q=' + encodeURIComponent(keyword) : '';
      const d = await global.PianoApi.request('/api/sequences' + q);
      if (!d.ok) throw new Error(d.error || '加载失败');
      return d.sequences;
    }

    async get(id) {
      const d = await global.PianoApi.request('/api/sequences/' + id);
      if (!d.ok) throw new Error(d.error || '加载失败');
      return d.sequence;
    }

    async save(payload, id) {
      const url = id ? '/api/sequences/' + id : '/api/sequences';
      const method = id ? 'PUT' : 'POST';
      // ★ 后端期望下划线字段（start_ms/duration_ms），前端用驼峰，这里做转换
      const body = Object.assign({}, payload);
      if (Array.isArray(body.notes)) {
        body.notes = body.notes.map((n) => ({
          midi: n.midi,
          start_ms: n.start_ms != null ? n.start_ms : n.startMs,
          duration_ms: n.duration_ms != null ? n.duration_ms : n.durationMs,
          velocity: n.velocity != null ? n.velocity : 0.8,
        }));
      }
      const d = await global.PianoApi.request(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!d.ok) throw new Error(d.error || '保存失败');
      if (!d.sequence) throw new Error('服务器返回的数据不完整（缺少 sequence 字段）');
      return d.sequence;
    }

    async remove(id) {
      const d = await global.PianoApi.request('/api/sequences/' + id, { method: 'DELETE' });
      if (!d.ok) throw new Error(d.error || '删除失败');
      return true;
    }
  }

  global.SequenceManager = SequenceManager;
})(window);
