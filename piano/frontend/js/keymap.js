/* ============================================================
   KeyMap — 键位映射管理
   支持：默认映射、自定义、自动分配、持久化到服务器
   ============================================================ */
(function (global) {
  'use strict';

  const { midiToName } = global.PianoUtils;

  // 默认键位：两排键盘覆盖 3 个八度
  // 下排 ZXCVBNM... 对应白键，SDGHJ... 对应黑键
  const DEFAULT_MAP = {
    // 低八度 (C3=48)
    48: 'z', 49: 's', 50: 'x', 51: 'd', 52: 'c', 53: 'v',
    54: 'g', 55: 'b', 56: 'h', 57: 'n', 58: 'j', 59: 'm',
    // 中八度 (C4=60)
    60: 'q', 61: '2', 62: 'w', 63: '3', 64: 'e', 65: 'r',
    66: '5', 67: 't', 68: '6', 69: 'y', 70: '7', 71: 'u',
    // 高八度 (C5=72)
    72: 'i', 73: '9', 74: 'o', 75: '0', 76: 'p', 77: '[',
    78: '=', 79: ']', 80: '\\', 81: '', 82: '', 83: '',
  };

  // 自动分配用的候选键池（按易用性排序）
  const KEY_POOL = [
    'z','x','c','v','b','n','m',',','.','/',
    'q','w','e','r','t','y','u','i','o','p','[',']','\\',
    'a','s','d','f','g','h','j','k','l',';',"'",
    '1','2','3','4','5','6','7','8','9','0','-','=',
  ];

  class KeyMap {
    constructor() {
      this.map = Object.assign({}, DEFAULT_MAP); // midi -> key
      this.reverse = {};                          // key -> midi
      this._rebuild();
    }

    _rebuild() {
      this.reverse = {};
      for (const [midi, key] of Object.entries(this.map)) {
        if (key) this.reverse[key.toLowerCase()] = parseInt(midi, 10);
      }
    }

    getKey(midi) { return this.map[midi] || ''; }
    getMidi(key) { return this.reverse[key.toLowerCase()]; }

    setKey(midi, key) {
      key = (key || '').toLowerCase().slice(0, 1);
      // 若该键已被占用，先解除占用
      if (key && this.reverse[key] != null && this.reverse[key] !== midi) {
        delete this.map[this.reverse[key]];
      }
      if (key) this.map[midi] = key;
      else delete this.map[midi];
      this._rebuild();
    }

    clear() { this.map = {}; this._rebuild(); }

    reset() { this.map = Object.assign({}, DEFAULT_MAP); this._rebuild(); }

    /** 为给定 midi 列表自动分配键位 */
    autoAssign(midiList) {
      this.map = {};
      const pool = KEY_POOL.slice();
      midiList.forEach((m) => {
        const k = pool.shift();
        if (k) this.map[m] = k;
      });
      this._rebuild();
    }

    toJSON() { return Object.assign({}, this.map); }

    load(obj) {
      if (!obj || typeof obj !== 'object') return;
      this.map = {};
      for (const [k, v] of Object.entries(obj)) {
        const m = parseInt(k, 10);
        if (!isNaN(m) && v) this.map[m] = String(v).toLowerCase().slice(0, 1);
      }
      this._rebuild();
    }
  }

  global.KeyMap = KeyMap;
  global.DEFAULT_KEYMAP = DEFAULT_MAP;
})(window);
