/* ============================================================
   RhythmForge — 键位映射
   4K 默认: D F J K  (也支持方向键 / 触屏)
   ============================================================ */
(function (global) {
  'use strict';

  const DEFAULT_MAP = {
    KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3,
    ArrowLeft: 0, ArrowDown: 1, ArrowUp: 2, ArrowRight: 3,
    Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3,
  };

  const LANE_LABELS = ['D', 'F', 'J', 'K'];

  class KeyMap {
    constructor() {
      this.map = { ...DEFAULT_MAP };
      this.pressed = new Set();
      this._listeners = { down: [], up: [] };
      this._bind();
    }

    _bind() {
      global.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        const lane = this.map[e.code];
        if (lane === undefined) return;
        e.preventDefault();
        if (this.pressed.has(lane)) return;
        this.pressed.add(lane);
        this._listeners.down.forEach((fn) => fn(lane, e.code));
      });
      global.addEventListener('keyup', (e) => {
        const lane = this.map[e.code];
        if (lane === undefined) return;
        e.preventDefault();
        this.pressed.delete(lane);
        this._listeners.up.forEach((fn) => fn(lane, e.code));
      });
    }

    onDown(fn) { this._listeners.down.push(fn); }
    onUp(fn) { this._listeners.up.push(fn); }

    /** 触屏/鼠标按下 (由渲染器调用) */
    triggerDown(lane) {
      if (this.pressed.has(lane)) return;
      this.pressed.add(lane);
      this._listeners.down.forEach((fn) => fn(lane, 'touch'));
    }
    triggerUp(lane) {
      this.pressed.delete(lane);
      this._listeners.up.forEach((fn) => fn(lane, 'touch'));
    }

    label(lane) { return LANE_LABELS[lane] || '?'; }
  }

  global.KeyMap = KeyMap;
  global.LANE_LABELS = LANE_LABELS;
})(window);
