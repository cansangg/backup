/* ============================================================
   RhythmForge — 判定系统
   四级判定: PERFECT / GREAT / GOOD / MISS
   时间窗口 (ms): perfect ±45, great ±90, good ±140, miss > 180
   ============================================================ */
(function (global) {
  'use strict';

  const WINDOWS = {
    perfect: 45,
    great: 90,
    good: 140,
    miss: 180,
  };

  const SCORE = {
    perfect: 300,
    great: 200,
    good: 100,
    miss: 0,
  };

  const ACC_WEIGHT = {
    perfect: 1.0,
    great: 0.7,
    good: 0.4,
    miss: 0,
  };

  class Judge {
    constructor(beatmap) {
      this.bm = beatmap;
      this.reset();
    }

    reset() {
      this.perfect = 0;
      this.great = 0;
      this.good = 0;
      this.miss = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.score = 0;
      this.totalNotes = this.bm.notes.length;
      this.judgedCount = 0;
      this._accSum = 0;
      this._activeHolds = new Map(); // lane -> note
    }

    /** 判定一次按键。返回 {kind, note} 或 null */
    judgePress(lane, timeMs) {
      const notes = this.bm.notes;
      let best = null, bestDelta = Infinity;
      // 在 miss 窗口内查找该轨道最近的未判定音符
      for (const n of notes) {
        if (n._judged || n.lane !== lane) continue;
        const delta = timeMs - n.t;
        if (delta < -WINDOWS.miss) break;      // 还没到
        if (delta > WINDOWS.miss) continue;    // 已过窗口
        const ad = Math.abs(delta);
        if (ad < bestDelta) { bestDelta = ad; best = n; }
      }
      if (!best) return null;

      let kind;
      if (bestDelta <= WINDOWS.perfect) kind = 'perfect';
      else if (bestDelta <= WINDOWS.great) kind = 'great';
      else if (bestDelta <= WINDOWS.good) kind = 'good';
      else kind = 'miss';

      if (best.type === 'hold' && kind !== 'miss') {
        best._holding = true;
        best._holdStart = timeMs;
        this._activeHolds.set(lane, best);
        // hold 头判成功，尾判在 release 时结算
        this._applyJudge(kind, best, true);
        return { kind, note: best, hold: true };
      }

      best._judged = true;
      this._applyJudge(kind, best, false);
      return { kind, note: best };
    }

    /** 长按释放 */
    judgeRelease(lane, timeMs) {
      const note = this._activeHolds.get(lane);
      if (!note) return null;
      this._activeHolds.delete(lane);
      note._judged = true;
      const endT = note.t + (note.dur || 0);
      const delta = Math.abs(timeMs - endT);
      let kind = 'perfect';
      if (delta > WINDOWS.good) kind = 'good';
      else if (delta > WINDOWS.great) kind = 'great';
      this._applyJudge(kind, note, false);
      return { kind, note, holdEnd: true };
    }

    _applyJudge(kind, note, isHoldHead) {
      if (kind === 'miss') {
        this.miss++;
        this.combo = 0;
      } else {
        if (kind === 'perfect') this.perfect++;
        else if (kind === 'great') this.great++;
        else this.good++;
        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
      }
      this.score += SCORE[kind] * (1 + Math.min(this.combo, 100) / 200);
      this._accSum += ACC_WEIGHT[kind];
      this.judgedCount++;
    }

    /** 自动 miss 检查：返回本帧新 miss 的音符列表 */
    checkMisses(timeMs) {
      const missed = [];
      for (const n of this.bm.notes) {
        if (n._judged) continue;
        if (n.type === 'hold' && n._holding) continue;
        if (timeMs - n.t > WINDOWS.miss) {
          n._judged = true;
          this.miss++;
          this.combo = 0;
          this.judgedCount++;
          missed.push(n);
        }
      }
      return missed;
    }

    get accuracy() {
      if (this.judgedCount === 0) return 100;
      return (this._accSum / this.judgedCount) * 100;
    }

    get isFullCombo() {
      return this.miss === 0 && this.judgedCount === this.totalNotes && this.totalNotes > 0;
    }

    get grade() {
      const acc = this.accuracy;
      if (acc >= 99 && this.miss === 0) return 'SS';
      if (acc >= 95) return 'S';
      if (acc >= 90) return 'A';
      if (acc >= 80) return 'B';
      if (acc >= 70) return 'C';
      return 'D';
    }

    get finalScore() {
      return Math.round(this.score);
    }

    snapshot() {
      return {
        score: this.finalScore,
        max_combo: this.maxCombo,
        accuracy: Math.round(this.accuracy * 1000) / 1000,
        perfect: this.perfect,
        great: this.great,
        good: this.good,
        miss: this.miss,
        full_combo: this.isFullCombo,
        grade: this.grade,
      };
    }
  }

  global.Judge = Judge;
  global.JUDGE_WINDOWS = WINDOWS;
})(window);
