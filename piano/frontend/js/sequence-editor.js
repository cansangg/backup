/* ============================================================
   SequenceEditor — 可视化钢琴卷帘编辑器
   功能：
   - Canvas 绘制音高网格 + 时间网格
   - 点击空白添加音符，拖拽移动，拖右边缘改时长，右键删除
   - 播放头动画、缩放、滚动
   - 保存/加载到 MySQL
   ============================================================ */
(function (global) {
  'use strict';

  const { midiToName } = global.PianoUtils;

  const BLACK_PCS = [1, 3, 6, 8, 10];

  class SequenceEditor {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onChange = (opts && opts.onChange) || function () {};
      this.onPreview = (opts && opts.onPreview) || function () {};
      this.onLengthChange = (opts && opts.onLengthChange) || function () {};

      // ★ 独立 DOM 滚动条（放在画布外，避免与音符编辑事件冲突）
      this.scrollbarEl = (opts && opts.scrollbar) || null;
      this.scrollThumbEl = (opts && opts.scrollThumb) || null;
      this._sbDrag = null;
      // ★ 纵向滚动条
      this.vscrollbarEl = (opts && opts.vscrollbar) || null;
      this.vscrollThumbEl = (opts && opts.vscrollThumb) || null;
      this._vsbDrag = null;

      // 视图参数
      this.bpm = 100;         // ★ 必须先定义（_beatsForSeconds 依赖它）
      this.lowMidi = 36;      // 最低显示音（C2）
      this.highMidi = 96;     // 最高显示音（C7）
      this.pxPerBeat = 60;    // 每拍像素
      this.beatsPerBar = 4;
      // ★ 默认长度：至少 3 分钟（按 BPM 换算），上不封顶
      this.minDurationSec = 180;
      this.totalBeats = this._beatsForSeconds(180);
      this.rowH = 14;         // 每行高度
      this.labelW = 52;       // 左侧音名栏宽度
      this.rulerH = 22;       // 顶部标尺高度
      this.scrollX = 0;       // 横向滚动偏移（像素）
      this.scrollY = 0;       // ★ 纵向滚动偏移（像素，查看所有音高）
      this.viewW = 0;         // 可视区宽度

      this.notes = [];        // {midi, startMs, durationMs, velocity}
      this.selected = null;
      this.playheadMs = -1;
      this.playing = false;

      this._drag = null;
      this._dpr = Math.min(global.devicePixelRatio || 1, 2);
      this._raf = null;

      this._bindEvents();
      this._bindScrollbar();
      this._bindVScrollbar();
      this.resize();
      global.addEventListener('resize', () => this.resize());
    }

    /* ---------- 时间/坐标换算 ---------- */
    get msPerBeat() { return 60000 / this.bpm; }
    get msPerPx() { return this.msPerBeat / this.pxPerBeat; }
    get totalMs() { return this.totalBeats * this.msPerBeat; }
    get contentW() { return this.totalBeats * this.pxPerBeat; }

    /** 按秒数换算拍数 */
    _beatsForSeconds(sec) {
      return Math.ceil(sec * 1000 / this.msPerBeat);
    }

    /** 确保总长度至少覆盖到指定毫秒（上不封顶，自动扩展） */
    ensureLength(ms) {
      const need = Math.ceil(ms / this.msPerBeat) + 8;
      if (need > this.totalBeats) {
        this.totalBeats = need;
        this.onLengthChange(this.totalBeats);
        return true;
      }
      return false;
    }

    /** 设置最小总时长（秒），用于"3分钟"等预设 */
    setMinDuration(sec) {
      this.minDurationSec = sec;
      const need = this._beatsForSeconds(sec);
      if (need > this.totalBeats) {
        this.totalBeats = need;
        this.onLengthChange(this.totalBeats);
      }
      this.draw();
    }

    // 屏幕坐标 <-> 内容坐标（考虑横向滚动）
    xToMs(x) { return (x - this.labelW + this.scrollX) * this.msPerPx; }
    msToX(ms) { return this.labelW + ms / this.msPerPx - this.scrollX; }
    // 内容坐标（不含滚动），用于绘制
    msToContentX(ms) { return this.labelW + ms / this.msPerPx; }
    yToMidi(y) {
      const row = Math.floor((y - this.rulerH + this.scrollY) / this.rowH);
      return this.highMidi - row;
    }
    midiToY(midi) {
      return this.rulerH + (this.highMidi - midi) * this.rowH - this.scrollY;
    }
    /** 音高内容总高度（不含标尺） */
    get contentH() { return (this.highMidi - this.lowMidi + 1) * this.rowH; }
    /** 可视区高度（不含标尺） */
    get viewH() { return Math.max(1, (this.H || 0) - this.rulerH); }
    /** 纵向最大滚动量 */
    get maxScrollY() { return Math.max(0, this.contentH - this.viewH); }

    /* ---------- 尺寸 ---------- */
    resize() {
      const wrap = this.canvas.parentElement;
      // 兜底：容器未布局完成时用窗口宽度估算，避免 W=0
      let w = wrap.clientWidth;
      if (!w || w < 50) w = Math.max(600, (global.innerWidth || 1200) - 80);
      let h = wrap.clientHeight;
      if (!h || h < 50) h = 340;
      this.canvas.width = w * this._dpr;
      this.canvas.height = h * this._dpr;
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.W = w; this.H = h;
      this.ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
      this._clampScrollY();
      this.draw();
    }

    /* ---------- 数据 ---------- */
    setNotes(notes) {
      this.notes = (notes || []).map((n) => ({
        midi: n.midi,
        startMs: n.startMs != null ? n.startMs : n.start_ms,
        durationMs: n.durationMs != null ? n.durationMs : n.duration_ms,
        velocity: n.velocity != null ? n.velocity : 0.8,
      }));
      this._autoFit();
      this.draw();
      this.onChange(this.notes);
    }

    getNotes() { return this.notes.map((n) => ({ ...n })); }

    _autoFit() {
      // 保证至少 minDurationSec 长度，且覆盖所有音符（只增不减）
      const minBeats = this._beatsForSeconds(this.minDurationSec);
      let need = minBeats;
      if (this.notes.length) {
        const maxMs = Math.max(...this.notes.map((n) => n.startMs + n.durationMs));
        need = Math.max(minBeats, Math.ceil(maxMs / this.msPerBeat) + 8);
      }
      this.totalBeats = need;
    }

    addNote(midi, startMs, durationMs, velocity) {
      const n = {
        midi,
        startMs: Math.max(0, Math.round(startMs)),
        durationMs: Math.max(60, Math.round(durationMs || this.msPerBeat / 2)),
        velocity: velocity != null ? velocity : 0.8,
      };
      this.notes.push(n);
      this._sort();
      this.ensureLength(n.startMs + n.durationMs);
      this.onChange(this.notes);
      this.draw();
      return n;
    }

    removeNote(n) {
      const i = this.notes.indexOf(n);
      if (i >= 0) { this.notes.splice(i, 1); this.onChange(this.notes); this.draw(); }
    }

    clear() { this.notes = []; this.selected = null; this.onChange(this.notes); this.draw(); }

    _sort() { this.notes.sort((a, b) => a.startMs - b.startMs || a.midi - b.midi); }

    /* ---------- 命中检测 ---------- */
    _hitTest(x, y) {
      const midi = this.yToMidi(y);
      for (let i = this.notes.length - 1; i >= 0; i--) {
        const n = this.notes[i];
        if (n.midi !== midi) continue;
        const nx = this.msToX(n.startMs);
        const nw = Math.max(4, n.durationMs / this.msPerPx);
        if (x >= nx - 3 && x <= nx + nw + 3) {
          const edge = x > nx + nw - 6;
          return { note: n, edge };
        }
      }
      return null;
    }

    /* ---------- 事件 ---------- */
    _bindEvents() {
      const cv = this.canvas;

      cv.addEventListener('contextmenu', (e) => e.preventDefault());

      cv.addEventListener('pointerdown', (e) => {
        const r = cv.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        if (x < this.labelW || y < this.rulerH) return;

        const hit = this._hitTest(x, y);
        if (e.button === 2) { // 右键删除
          if (hit) this.removeNote(hit.note);
          return;
        }
        if (hit) {
          this.selected = hit.note;
          this._drag = {
            note: hit.note,
            mode: hit.edge ? 'resize' : 'move',
            startX: x, startY: y,
            origStart: hit.note.startMs,
            origDur: hit.note.durationMs,
            origMidi: hit.note.midi,
          };
        } else {
          // 空白处添加音符
          const midi = this.yToMidi(y);
          const startMs = Math.max(0, this.xToMs(x));
          const snapped = Math.round(startMs / (this.msPerBeat / 4)) * (this.msPerBeat / 4);
          const n = this.addNote(midi, snapped, this.msPerBeat / 2, 0.8);
          this.selected = n;
          this.onPreview(midi, 0.8);
          this._drag = {
            note: n, mode: 'resize',
            startX: x, startY: y,
            origStart: n.startMs, origDur: n.durationMs, origMidi: n.midi,
          };
        }
        cv.setPointerCapture(e.pointerId);
        this.draw();
      });

      cv.addEventListener('pointermove', (e) => {
        const r = cv.getBoundingClientRect();
        const x = e.clientX - r.left, y = e.clientY - r.top;
        if (!this._drag) {
          const hit = this._hitTest(x, y);
          cv.style.cursor = hit ? (hit.edge ? 'ew-resize' : 'grab') : 'crosshair';
          return;
        }
        const d = this._drag;
        if (d.mode === 'move') {
          const dxMs = (x - d.startX) * this.msPerPx;
          const dyRows = Math.round((y - d.startY) / this.rowH);
          let newStart = Math.max(0, d.origStart + dxMs);
          const snap = this.msPerBeat / 4;
          newStart = Math.round(newStart / snap) * snap;
          d.note.startMs = newStart;
          d.note.midi = Math.max(this.lowMidi, Math.min(this.highMidi, d.origMidi - dyRows));
          // ★ 拖动到新行时不立即播放，音效延后到松开鼠标时触发（见 endDrag）
        } else if (d.mode === 'resize') {
          const dxMs = (x - d.startX) * this.msPerPx;
          const snap = this.msPerBeat / 4;
          let nd = Math.max(snap, d.origDur + dxMs);
          d.note.durationMs = Math.round(nd / snap) * snap;
        }
        // ★ 拖拽时自动扩展总长度（上不封顶）
        this.ensureLength(d.note.startMs + d.note.durationMs);
        // ★ 拖到视口边缘时自动滚动
        const edge = 40;
        if (x > this.W - edge) { this.scrollX += 12; this._clampScroll(); }
        else if (x < this.labelW + edge) { this.scrollX -= 12; this._clampScroll(); }
        this._sort();
        this.onChange(this.notes);
        this.draw();
      });

      const endDrag = () => {
        if (this._drag) {
          const d = this._drag;
          // ★ 松开鼠标时才播放落点所在行的音效（拖动过程中的 pointermove 不播放）
          if (d.mode === 'move' && d.note.midi !== d.origMidi) {
            this.onPreview(d.note.midi, d.note.velocity);
          }
          this._drag = null;
          this.onChange(this.notes);
          this.draw();
        }
      };
      cv.addEventListener('pointerup', endDrag);
      cv.addEventListener('pointercancel', endDrag);

      // 滚轮：Ctrl 缩放 / Shift 或横向滚动 / 默认横向滚动
      cv.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
          // 缩放：以鼠标位置为锚点
          const r = cv.getBoundingClientRect();
          const mx = e.clientX - r.left;
          const msAtMouse = this.xToMs(mx);
          const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
          this.pxPerBeat = Math.max(0.1, Math.min(400, this.pxPerBeat * factor));
          // 保持鼠标下的时间点不动
          this.scrollX = Math.max(0, msAtMouse / this.msPerPx - (mx - this.labelW));
          this._clampScroll();
        } else if (e.shiftKey) {
          // Shift+滚轮：横向滚动
          this.scrollX += e.deltaY;
          this._clampScroll();
        } else {
          // ★ 默认：纵向滚动（查看所有音高）；触控板横向滑动仍走 deltaX
          if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
            this.scrollX += e.deltaX;
            this._clampScroll();
          } else {
            this.scrollY += e.deltaY;
            this._clampScrollY();
          }
        }
        this.draw();
      }, { passive: false });
    }

    /* ---------- 独立 DOM 滚动条 ---------- */
    _bindScrollbar() {
      const sb = this.scrollbarEl, thumb = this.scrollThumbEl;
      if (!sb || !thumb) return;

      // 创建时间范围气泡
      const tip = document.createElement('div');
      tip.className = 'seq-scrollbar-tip';
      sb.appendChild(tip);
      this._sbTip = tip;

      const updateFromClientX = (clientX) => {
        const rect = sb.getBoundingClientRect();
        const trackW = rect.width;
        const thumbW = thumb.offsetWidth || 40;
        const usable = Math.max(1, trackW - thumbW);
        const contentW = this.contentW;
        const viewW = Math.max(1, (this.W || 0) - this.labelW);
        const maxScroll = Math.max(0, contentW - viewW);
        let thumbX = clientX - rect.left - (this._sbDrag ? this._sbDrag.grab : thumbW / 2);
        thumbX = Math.max(0, Math.min(usable, thumbX));
        this.scrollX = (thumbX / usable) * maxScroll;
        this._clampScroll();
        this._syncScrollbar();
        this.draw();
      };

      sb.addEventListener('pointerdown', (e) => {
        const rect = sb.getBoundingClientRect();
        const thumbRect = thumb.getBoundingClientRect();
        const onThumb = e.clientX >= thumbRect.left && e.clientX <= thumbRect.right;
        this._sbDrag = { grab: onThumb ? (e.clientX - thumbRect.left) : (thumb.offsetWidth || 40) / 2 };
        thumb.classList.add('dragging');
        tip.classList.add('show');
        try { sb.setPointerCapture(e.pointerId); } catch (err) {}
        updateFromClientX(e.clientX);
        e.preventDefault();
      });

      sb.addEventListener('pointermove', (e) => {
        if (!this._sbDrag) return;
        updateFromClientX(e.clientX);
      });

      const endDrag = () => {
        if (!this._sbDrag) return;
        this._sbDrag = null;
        thumb.classList.remove('dragging');
        tip.classList.remove('show');
      };
      sb.addEventListener('pointerup', endDrag);
      sb.addEventListener('pointercancel', endDrag);
      sb.addEventListener('pointerleave', () => { if (!this._sbDrag) tip.classList.remove('show'); });
    }

    /** 同步 DOM 滚动条滑块位置与时间气泡 */
    _syncScrollbar() {
      const sb = this.scrollbarEl, thumb = this.scrollThumbEl;
      if (!sb || !thumb) return;
      const trackW = sb.clientWidth || sb.getBoundingClientRect().width || 0;
      if (trackW <= 0) return;
      const contentW = this.contentW;
      const viewW = Math.max(1, (this.W || 0) - this.labelW);
      const maxScroll = Math.max(0, contentW - viewW);
      const ratio = contentW > 0 ? Math.min(1, viewW / contentW) : 1;
      const thumbW = Math.max(40, trackW * ratio);
      const usable = Math.max(1, trackW - thumbW);
      const thumbX = maxScroll > 0 ? (this.scrollX / maxScroll) * usable : 0;
      thumb.style.width = thumbW + 'px';
      thumb.style.left = thumbX + 'px';
      // 时间气泡
      if (this._sbTip) {
        const fmt = (ms) => {
          const s = Math.max(0, ms / 1000);
          const mm = Math.floor(s / 60), ss = Math.floor(s % 60);
          return `${mm}:${String(ss).padStart(2, '0')}`;
        };
        const startMs = this.scrollX * this.msPerPx;
        const endMs = startMs + viewW * this.msPerPx;
        this._sbTip.textContent = `${fmt(startMs)} – ${fmt(endMs)}`;
        this._sbTip.style.left = Math.max(0, Math.min(trackW - 90, thumbX)) + 'px';
      }
    }

    /** 限制纵向滚动范围 */
    _clampScrollY() {
      this.scrollY = Math.max(0, Math.min(this.maxScrollY, this.scrollY || 0));
      this._syncVScrollbar();
    }

    /* ---------- 纵向滚动条 ---------- */
    _bindVScrollbar() {
      const sb = this.vscrollbarEl, thumb = this.vscrollThumbEl;
      if (!sb || !thumb) return;

      const updateFromClientY = (clientY) => {
        const rect = sb.getBoundingClientRect();
        const trackH = rect.height;
        const thumbH = thumb.offsetHeight || 30;
        const usable = Math.max(1, trackH - thumbH);
        const maxScroll = this.maxScrollY;
        let thumbY = clientY - rect.top - (this._vsbDrag ? this._vsbDrag.grab : thumbH / 2);
        thumbY = Math.max(0, Math.min(usable, thumbY));
        this.scrollY = (thumbY / usable) * maxScroll;
        this._clampScrollY();
        this.draw();
      };

      sb.addEventListener('pointerdown', (e) => {
        const thumbRect = thumb.getBoundingClientRect();
        const onThumb = e.clientY >= thumbRect.top && e.clientY <= thumbRect.bottom;
        this._vsbDrag = { grab: onThumb ? (e.clientY - thumbRect.top) : (thumb.offsetHeight || 30) / 2 };
        thumb.classList.add('dragging');
        try { sb.setPointerCapture(e.pointerId); } catch (err) {}
        updateFromClientY(e.clientY);
        e.preventDefault();
      });
      sb.addEventListener('pointermove', (e) => { if (this._vsbDrag) updateFromClientY(e.clientY); });
      const endDrag = () => {
        if (!this._vsbDrag) return;
        this._vsbDrag = null;
        thumb.classList.remove('dragging');
      };
      sb.addEventListener('pointerup', endDrag);
      sb.addEventListener('pointercancel', endDrag);
    }

    /** 同步纵向滚动条滑块位置 */
    _syncVScrollbar() {
      const sb = this.vscrollbarEl, thumb = this.vscrollThumbEl;
      if (!sb || !thumb) return;
      const trackH = sb.clientHeight || sb.getBoundingClientRect().height || 0;
      if (trackH <= 0) return;
      const contentH = this.contentH;
      const viewH = this.viewH;
      const maxScroll = this.maxScrollY;
      const ratio = contentH > 0 ? Math.min(1, viewH / contentH) : 1;
      const thumbH = Math.max(30, trackH * ratio);
      const usable = Math.max(1, trackH - thumbH);
      const thumbY = maxScroll > 0 ? (this.scrollY / maxScroll) * usable : 0;
      thumb.style.height = thumbH + 'px';
      thumb.style.top = thumbY + 'px';
    }

    /** 限制滚动范围 */
    _clampScroll() {
      const viewW = (this.W || 0) - this.labelW;
      const maxScroll = Math.max(0, this.contentW - Math.max(0, viewW));
      this.scrollX = Math.max(0, Math.min(maxScroll, this.scrollX || 0));
      this._syncScrollbar();
    }

    /* ---------- 播放头 ---------- */
    setPlayhead(ms) {
      this.playheadMs = ms;
      // 播放头超出视口时自动滚动跟随
      if (ms >= 0) {
        const px = this.msToX(ms);
        const viewL = this.labelW, viewR = this.W;
        if (px > viewR - 60) {
          this.scrollX += (px - (viewR - 60));
          this._clampScroll();
        } else if (px < viewL) {
          this.scrollX = Math.max(0, this.scrollX - (viewL - px));
        }
      }
      this.draw();
    }

    /* ---------- 绘制（支持横向滚动） ---------- */
    draw() {
      const c = this.ctx, W = this.W, H = this.H;
      if (!W || !H) return;
      this.viewW = W;
      c.clearRect(0, 0, W, H);

      // 背景
      c.fillStyle = '#0d1017';
      c.fillRect(0, 0, W, H);

      const rowH = this.rowH;
      const top = this.rulerH;
      const sx = this.scrollX; // 滚动偏移

      // ---- 音高行（黑白键底色）----
      for (let m = this.highMidi; m >= this.lowMidi; m--) {
        const y = this.midiToY(m);
        if (y + rowH < top || y > H) continue;
        const isBlack = BLACK_PCS.includes(((m % 12) + 12) % 12);
        c.fillStyle = isBlack ? '#14171f' : '#1a1e28';
        c.fillRect(this.labelW, y, W - this.labelW, rowH);
        c.strokeStyle = 'rgba(255,255,255,0.03)';
        c.beginPath(); c.moveTo(this.labelW, y + rowH); c.lineTo(W, y + rowH); c.stroke();
      }

      // ---- 时间网格（只绘制可视区内的）----
      const beatPx = this.pxPerBeat;
      const firstBeat = Math.max(0, Math.floor(sx / beatPx));
      const lastBeat = Math.min(this.totalBeats, Math.ceil((sx + W) / beatPx) + 1);
      for (let b = firstBeat; b <= lastBeat; b++) {
        const x = this.labelW + b * beatPx - sx;
        if (x < this.labelW || x > W) continue;
        const isBar = b % this.beatsPerBar === 0;
        c.strokeStyle = isBar ? 'rgba(79,140,255,0.35)' : 'rgba(255,255,255,0.06)';
        c.lineWidth = isBar ? 1.4 : 1;
        c.beginPath(); c.moveTo(x, top); c.lineTo(x, H); c.stroke();
        if (isBar) {
          c.fillStyle = 'rgba(139,149,171,0.7)';
          c.font = '9px Inter, sans-serif';
          c.fillText(String(b / this.beatsPerBar + 1), x + 3, top - 6);
        }
      }

      // ---- 左侧音名栏（固定，不滚动）----
      c.fillStyle = '#0a0c12';
      c.fillRect(0, 0, this.labelW, H);
      for (let m = this.highMidi; m >= this.lowMidi; m--) {
        const y = this.midiToY(m);
        if (y + rowH < top || y > H) continue;
        const isBlack = BLACK_PCS.includes(((m % 12) + 12) % 12);
        if (m % 12 === 0) {
          c.fillStyle = '#4f8cff';
          c.font = 'bold 9px Inter, sans-serif';
          c.fillText(midiToName(m), 6, y + rowH - 3);
        } else if (!isBlack) {
          c.fillStyle = 'rgba(139,149,171,0.45)';
          c.font = '8px Inter, sans-serif';
          c.fillText(midiToName(m), 6, y + rowH - 3);
        }
      }
      c.strokeStyle = 'rgba(79,140,255,0.4)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(this.labelW, 0); c.lineTo(this.labelW, H); c.stroke();

      // ---- 顶部标尺（含时间刻度 分:秒）----
      c.fillStyle = '#11141d';
      c.fillRect(0, 0, W, top);
      c.strokeStyle = 'rgba(79,140,255,0.4)';
      c.beginPath(); c.moveTo(0, top); c.lineTo(W, top); c.stroke();

      // ★ 时间刻度：根据缩放自适应间隔（1s / 5s / 10s / 30s / 60s）
      const secPerPx = this.msPerPx / 1000;
      const viewSec = (W - this.labelW) * secPerPx;
      const candidates = [1, 2, 5, 10, 15, 30, 60, 120, 300];
      let stepSec = 60;
      for (const s of candidates) {
        if (viewSec / s <= 12) { stepSec = s; break; }
      }
      const startSec = Math.floor((sx * secPerPx) / stepSec) * stepSec;
      const endSec = (sx + W) * secPerPx;
      c.font = '9px Inter, sans-serif';
      for (let sec = startSec; sec <= endSec; sec += stepSec) {
        const x = this.labelW + (sec * 1000) / this.msPerPx - sx;
        if (x < this.labelW - 1 || x > W) continue;
        c.strokeStyle = 'rgba(255,255,255,0.18)';
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(x, top - 6); c.lineTo(x, top); c.stroke();
        const mm = Math.floor(sec / 60), ss = Math.floor(sec % 60);
        c.fillStyle = 'rgba(180,190,210,0.85)';
        c.fillText(`${mm}:${String(ss).padStart(2, '0')}`, x + 3, top - 8);
      }

      // ---- 音符块（只绘制可视区内的）----
      this.notes.forEach((n) => {
        const x = this.msToX(n.startMs);
        const w = Math.max(3, n.durationMs / this.msPerPx);
        const y = this.midiToY(n.midi);
        if (x + w < this.labelW || x > W || y + rowH < top || y > H) return;

        const isSel = n === this.selected;
        const hue = 210 + (n.midi % 12) * 8;
        const grad = c.createLinearGradient(x, y, x, y + rowH);
        grad.addColorStop(0, `hsla(${hue},95%,68%,0.98)`);
        grad.addColorStop(1, `hsla(${hue + 20},90%,52%,0.92)`);
        c.fillStyle = grad;
        const r = Math.min(3, rowH / 3);
        this._roundRect(c, x, y + 1, w, rowH - 2, r);
        c.fill();
        if (isSel) {
          c.strokeStyle = '#fff'; c.lineWidth = 1.6;
          this._roundRect(c, x, y + 1, w, rowH - 2, r); c.stroke();
        }
        c.fillStyle = `rgba(255,255,255,${0.15 + n.velocity * 0.35})`;
        c.fillRect(x + 1, y + 2, Math.max(1, w - 2), 1.5);
      });

      // ---- 播放头 ----
      if (this.playheadMs >= 0) {
        const px = this.msToX(this.playheadMs);
        if (px >= this.labelW && px <= W) {
          c.strokeStyle = '#ff5c7a'; c.lineWidth = 2;
          c.shadowBlur = 10; c.shadowColor = '#ff5c7a';
          c.beginPath(); c.moveTo(px, top); c.lineTo(px, H); c.stroke();
          c.shadowBlur = 0;
          c.fillStyle = '#ff5c7a';
          c.beginPath();
          c.moveTo(px - 5, top); c.lineTo(px + 5, top); c.lineTo(px, top + 7);
          c.closePath(); c.fill();
        }
      }

      // 底部横向滚动条已改为独立 DOM 元素（见 _syncScrollbar）
      this._syncScrollbar();
      this._syncVScrollbar();
    }

    _roundRect(c, x, y, w, h, r) {
      if (h < r * 2) r = h / 2;
      if (w < r * 2) r = w / 2;
      c.beginPath();
      c.moveTo(x + r, y);
      c.arcTo(x + w, y, x + w, y + h, r);
      c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r);
      c.arcTo(x, y, x + w, y, r);
      c.closePath();
    }
  }

  global.SequenceEditor = SequenceEditor;
})(window);
