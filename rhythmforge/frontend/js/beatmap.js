/* ============================================================
   RhythmForge — 谱面解析与时间轴
   ============================================================ */
(function (global) {
  'use strict';

  class Beatmap {
    constructor(raw) {
      this.slug = raw.slug;
      this.title = raw.title;
      this.artist = raw.artist;
      this.difficulty = raw.difficulty;
      this.bpm = raw.bpm;
      this.durationMs = raw.duration_ms;
      this.noteCount = raw.note_count;
      this.charter = raw.charter || 'system';

      const data = raw.data || {};
      this.lanes = data.lanes || 4;
      this.offset = data.offset || 0;
      // 音符按时间排序
      this.notes = (data.notes || []).slice().sort((a, b) => a.t - b.t);
      this.notes.forEach((n, i) => { n._idx = i; n._judged = false; n._holding = false; });
    }

    /** 返回 [startMs, endMs] 区间内的音符 */
    notesInRange(startMs, endMs) {
      const out = [];
      for (const n of this.notes) {
        const end = n.type === 'hold' ? n.t + (n.dur || 0) : n.t;
        if (end >= startMs && n.t <= endMs) out.push(n);
      }
      return out;
    }

    /** 二分查找第一个 t >= ms 的音符索引 */
    firstIndexAtOrAfter(ms) {
      let lo = 0, hi = this.notes.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (this.notes[mid].t < ms) lo = mid + 1; else hi = mid;
      }
      return lo;
    }
  }

  global.Beatmap = Beatmap;
})(window);
