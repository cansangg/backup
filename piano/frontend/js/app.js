/* ============================================================
   App — 主控制器
   键盘渲染 / 输入处理 / 键位设置 / 录制回放 / 房间协作
   ============================================================ */
(function () {
  'use strict';

  const { midiToName, midiToFreq } = window.PianoUtils;

  const $ = (s) => document.querySelector(s);

  /* ---------- 全局状态 ---------- */
  const state = {
    // 真实钢琴 88 键：A0(21) – C8(108)
    fullStart: 21,
    fullEnd: 108,
    startMidi: 21,      // 键盘最左音（A0）
    keyCount: 88,       // 88 键
    octaveShift: 0,     // 键位映射的八度偏移（相对中央 C）
    whiteW: 24,         // 白键宽度（自适应）
    blackW: 15,         // 黑键宽度
    autoScroll: true,   // 演奏时自动滚动到可视区
    sustain: false,
    recording: false,
    recStart: 0,
    recEvents: [],
    playing: false,
    metroOn: false,
    metroTimer: null,
    bpm: 100,
    room: 'lobby',
    userName: '乐手',
    socket: null,
    heldNotes: new Set(),   // 本机输入正在发声的音符（用于失焦时统一释放）
    keyNotes: {},           // 物理按键 -> midi（keyup 时精确释放，避免"一直响"）
  };

  const engine = new window.AudioEngine();
  window.__engine = engine;   // 暴露实例（调试/测试用）
  const keymap = new window.KeyMap();
  window.__keymap = keymap;   // 暴露实例（调试/测试用）
  let viz = null;
  let keyEls = {}; // midi -> element
  let seqEditor = null;
  let seqMgr = null;
  let currentSeqId = null;

  /* ---------- 初始化 ---------- */
  async function boot() {
    viz = new window.Visualizer($('#viz'), engine);
    viz.start();
    renderKeyboard();
    bindUI();
    bindKeyboardInput();
    initSocket();
    loadPresetList();
    updateStats();
    setInterval(updateStats, 500);

    // 首次交互解锁 AudioContext
    const unlock = async () => {
      await engine.init();
      $('#engineInfo').textContent =
        `AudioContext: ${engine.ctx.sampleRate}Hz · ${engine.latencyMs}ms`;
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  }

  /* ---------- 键盘渲染（88 键真实钢琴） ---------- */
  const BLACK_PCS = [1, 3, 6, 8, 10];

  function renderKeyboard() {
    const kb = $('#keyboard');
    kb.innerHTML = '';
    keyEls = {};

    const start = state.startMidi;
    const end = state.startMidi + state.keyCount;

    // 计算白键数量，自适应白键宽度以铺满容器
    const whites = [];
    for (let m = start; m < end; m++) {
      if (!BLACK_PCS.includes(m % 12)) whites.push(m);
    }
    const wrapW = kb.parentElement.clientWidth - 32 || 1200;
    // 88 键白键数 = 52，最小宽度 18px，保证可点击
    let whiteW = Math.max(18, Math.floor(wrapW / whites.length));
    let blackW = Math.round(whiteW * 0.62);
    state.whiteW = whiteW;
    state.blackW = blackW;

    // 白键
    whites.forEach((m) => {
      const el = document.createElement('div');
      el.className = 'key white';
      el.dataset.midi = m;
      el.style.width = whiteW + 'px';
      // 只在 C 音标注音名，避免拥挤
      if (m % 12 === 0) {
        el.innerHTML = `<span class="klabel">${midiToName(m)}</span>`;
      }
      kb.appendChild(el);
      keyEls[m] = el;
    });

    // 黑键（绝对定位覆盖）
    let wi = 0;
    for (let m = start; m < end; m++) {
      const pc = m % 12;
      if (BLACK_PCS.includes(pc)) {
        const el = document.createElement('div');
        el.className = 'key black';
        el.dataset.midi = m;
        el.style.width = blackW + 'px';
        el.style.height = '62%';
        const left = wi * whiteW - blackW / 2;
        el.style.position = 'absolute';
        el.style.left = left + 'px';
        el.style.top = '0';
        kb.appendChild(el);
        keyEls[m] = el;
      } else {
        wi++;
      }
    }

    kb.style.position = 'relative';
    kb.style.width = (whites.length * whiteW) + 'px';
    kb.style.height = '190px';

    refreshKeyLabels();
    $('#kbRange').textContent = `${midiToName(start)} – ${midiToName(end - 1)} · 88键`;
    // 初始滚动到中央 C 附近
    scrollToMidi(60, false);
  }

  /** 滚动键盘使指定音符进入可视区 */
  function scrollToMidi(midi, smooth) {
    const el = keyEls[midi];
    if (!el) return;
    const wrap = $('#keyboard').parentElement;
    const elLeft = el.offsetLeft;
    const elW = el.offsetWidth;
    const viewW = wrap.clientWidth;
    const target = Math.max(0, elLeft - viewW / 2 + elW / 2);
    if (typeof wrap.scrollTo === 'function') {
      wrap.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' });
    } else {
      wrap.scrollLeft = target;
    }
  }

  function refreshKeyLabels() {
    for (const [midiStr, el] of Object.entries(keyEls)) {
      const midi = parseInt(midiStr, 10);
      const old = el.querySelector('.kbind');
      if (old) old.remove();
      const k = keymap.getKey(midi);
      if (k) {
        const b = document.createElement('span');
        b.className = 'kbind';
        b.textContent = k === ' ' ? 'SPC' : k.toUpperCase();
        el.appendChild(b);
      }
    }
  }

  /* ---------- 演奏核心 ---------- */
  function playNote(midi, velocity, fromRemote) {
    if (midi < 0 || midi > 127) return;
    engine.noteOn(midi, velocity);
    const el = keyEls[midi];
    if (el) el.classList.add('active');
    if (viz) viz.pulse(midi, velocity != null ? velocity : engine.velocity);
    updateNowPlaying();
    // 自动滚动到正在演奏的音符
    if (state.autoScroll && !fromRemote) {
      const el = keyEls[midi];
      if (el) {
        const wrap = $('#keyboard').parentElement;
        const elLeft = el.offsetLeft, elW = el.offsetWidth;
        const viewL = wrap.scrollLeft, viewR = viewL + wrap.clientWidth;
        if (elLeft < viewL + 40 || elLeft + elW > viewR - 40) {
          scrollToMidi(midi, true);
        }
      }
    }

    if (state.recording && !fromRemote) {
      state.recEvents.push({ t: performance.now() - state.recStart, type: 'on', midi, vel: velocity });
    }
    if (!fromRemote && state.socket && state.socket.connected) {
      state.socket.emit('note', { room: state.room, type: 'on', midi, vel: velocity });
    }
  }

  function stopNote(midi, fromRemote) {
    engine.noteOff(midi);
    const el = keyEls[midi];
    if (el && !state.sustain) el.classList.remove('active');
    updateNowPlaying();
    if (state.recording && !fromRemote) {
      state.recEvents.push({ t: performance.now() - state.recStart, type: 'off', midi });
    }
    if (!fromRemote && state.socket && state.socket.connected) {
      state.socket.emit('note', { room: state.room, type: 'off', midi });
    }
  }

  function updateNowPlaying() {
    const names = Array.from(engine.voices.keys()).sort((a, b) => a - b).map(midiToName);
    $('#npNotes').textContent = names.length ? names.join(' · ') : '—';
  }

  /* ---------- 鼠标 / 触摸 ---------- */
  function bindUI() {
    const kb = $('#keyboard');

    const hit = (e) => {
      const t = document.elementFromPoint(e.clientX, e.clientY);
      if (t && t.classList.contains('key')) return parseInt(t.dataset.midi, 10);
      return null;
    };

    // 每个指针（鼠标 / 手指）各自跟踪正在演奏的音符：
    // 支持多键同时按，且松开一个指针不会误停其他手指按住的音符。
    const pointerNotes = new Map();  // pointerId -> midi

    const releasePointer = (pointerId) => {
      if (pointerId == null || !pointerNotes.has(pointerId)) return;
      const m = pointerNotes.get(pointerId);
      pointerNotes.delete(pointerId);
      stopNote(m);
      state.heldNotes.delete(m);
    };

    kb.addEventListener('pointerdown', async (e) => {
      await engine.init();
      const m = hit(e);
      if (m == null) return;
      const vel = e.shiftKey ? 1.0 : engine.velocity;
      if (pointerNotes.get(e.pointerId) === m) return;
      playNote(m, vel);
      state.heldNotes.add(m);
      pointerNotes.set(e.pointerId, m);
      try { e.target && e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    kb.addEventListener('pointermove', (e) => {
      if (!pointerNotes.has(e.pointerId)) return;
      const m = hit(e);
      if (m == null || m === pointerNotes.get(e.pointerId)) return;
      // 滑奏：释放该指针原音符，演奏新音符
      releasePointer(e.pointerId);
      playNote(m, engine.velocity);
      state.heldNotes.add(m);
      pointerNotes.set(e.pointerId, m);
    });

    const up = (e) => releasePointer(e && e.pointerId);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => {
      // 失焦（切窗口 / Alt+Tab 等）时无法再收到 pointerup，统一释放
      Array.from(pointerNotes.keys()).forEach((id) => releasePointer(id));
    });

    // 音色
    $('#timbre').addEventListener('change', (e) => engine.setTimbre(e.target.value));
    // 力度
    $('#velocity').addEventListener('input', (e) => {
      engine.setVelocity(parseFloat(e.target.value));
      $('#velVal').textContent = parseFloat(e.target.value).toFixed(2);
    });
    // 音量
    $('#volume').addEventListener('input', (e) => {
      engine.setVolume(parseFloat(e.target.value));
      $('#volVal').textContent = parseFloat(e.target.value).toFixed(2);
    });
    // 混响
    $('#reverb').addEventListener('input', (e) => {
      engine.setReverb(parseFloat(e.target.value));
      $('#revVal').textContent = parseFloat(e.target.value).toFixed(2);
    });
    // 余音衰减速度（值越大衰减越慢=余音越长）
    $('#tail').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      engine.setTail(v);
      $('#tailVal').textContent = v.toFixed(2);
    });
    // 八度（键位映射偏移：电脑键盘映射到哪个八度）
    $('#octave').addEventListener('input', (e) => {
      state.octaveShift = parseInt(e.target.value, 10);
      $('#octVal').textContent = state.octaveShift > 0 ? '+' + state.octaveShift : state.octaveShift;
      refreshKeyLabels();
      // 滚动到映射起始音
      scrollToMidi(60 + state.octaveShift * 12, true);
    });

    // 延音
    $('#btnSustain').addEventListener('click', toggleSustain);
    // 节拍器
    $('#btnMetro').addEventListener('click', toggleMetro);
    // 录制
    $('#btnRecord').addEventListener('click', toggleRecord);
    // 回放
    $('#btnPlay').addEventListener('click', playRecording);
    // 键位设置
    $('#btnKeymap').addEventListener('click', openKeymap);
    // 序列编辑器
    $('#btnSeq').addEventListener('click', openSequenceEditor);
    // 房间
    $('#btnRoom').addEventListener('click', () => $('#modalRoom').classList.add('show'));

    // 左右滚动（低音区 / 高音区）
    const scrollByX = (dx) => {
      const wrap = $('#keyboard').parentElement;
      if (typeof wrap.scrollBy === 'function') wrap.scrollBy({ left: dx, behavior: 'smooth' });
      else wrap.scrollLeft += dx;
    };
    $('#kbLeft').addEventListener('click', () => scrollByX(-$('#keyboard').parentElement.clientWidth * 0.7));
    $('#kbRight').addEventListener('click', () => scrollByX($('#keyboard').parentElement.clientWidth * 0.7));
    // 中央 C 定位
    const btnCenter = $('#kbCenter');
    if (btnCenter) btnCenter.addEventListener('click', () => scrollToMidi(60, true));
    // 跟随演奏开关
    const asCb = $('#autoScroll');
    if (asCb) asCb.addEventListener('change', (e) => { state.autoScroll = e.target.checked; });

    // 窗口尺寸变化时重绘（自适应白键宽度）
    let _rzT = null;
    window.addEventListener('resize', () => {
      clearTimeout(_rzT);
      _rzT = setTimeout(() => renderKeyboard(), 180);
    });

    // 弹窗关闭
    document.querySelectorAll('[data-close]').forEach((b) =>
      b.addEventListener('click', () => b.closest('.modal').classList.remove('show')));
    document.querySelectorAll('.modal').forEach((m) =>
      m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('show'); }));

    // 键位设置内部
    $('#kmReset').addEventListener('click', () => { keymap.reset(); renderKeymapList(); refreshKeyLabels(); });
    $('#kmClear').addEventListener('click', () => { keymap.clear(); renderKeymapList(); refreshKeyLabels(); });
    $('#kmAuto').addEventListener('click', () => {
      // 自动分配：覆盖当前映射八度起的 3 个八度
      const base = 60 + state.octaveShift * 12;
      const list = [];
      for (let m = base - 12; m < base + 24; m++) list.push(m);
      keymap.autoAssign(list);
      renderKeymapList(); refreshKeyLabels();
    });
    $('#kmSearch').addEventListener('input', renderKeymapList);
    $('#kmSave').addEventListener('click', savePreset);
    $('#kmDelete').addEventListener('click', deletePreset);
    $('#kmPresets').addEventListener('change', (e) => { if (e.target.value) loadPreset(e.target.value); });

    // 房间
    $('#roomJoin').addEventListener('click', joinRoom);
    $('#chatSend').addEventListener('click', sendChat);
    $('#chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
  }

  /* ---------- 电脑键盘输入 ---------- */
  function bindKeyboardInput() {
    const isTyping = () => {
      const a = document.activeElement;
      return !!a && ['INPUT', 'SELECT', 'TEXTAREA'].includes(a.tagName);
    };

    window.addEventListener('keydown', async (e) => {
      // 输入框内不拦截
      if (isTyping()) return;
      if (e.repeat) return;

      if (e.code === 'Space') { e.preventDefault(); toggleSustain(); return; }
      if (e.key === 'Escape') { document.querySelectorAll('.modal').forEach((m) => m.classList.remove('show')); return; }

      const key = e.key.toLowerCase();
      const midi = keymap.getMidi(key);
      if (midi == null) return;
      e.preventDefault();

      const vel = e.shiftKey ? 1.0 : engine.velocity;
      // ★ 先记录 key→midi，再 await 初始化。
      //   这样即使初始化尚未完成、或中途焦点变化，keyup 也能精确释放该音。
      state.keyNotes[key] = midi;
      await engine.init();
      // 初始化期间可能已经松键：此时不能再发声，否则会留下"一直响"的孤儿音
      if (state.keyNotes[key] !== midi) return;
      playNote(midi, vel);
      state.heldNotes.add(midi);
    });

    window.addEventListener('keyup', (e) => {
      // ★ 不再按 activeElement 提前 return：只要 keydown 触发了发声，
      //   无论此刻焦点在琴键、滑块还是输入框，keyup 都必须释放，否则会一直响。
      const key = e.key.toLowerCase();
      const midi = state.keyNotes[key];
      if (midi == null) return;
      delete state.keyNotes[key];
      stopNote(midi);
      state.heldNotes.delete(midi);
    });

    // 窗口失焦 / 页面隐藏时统一释放所有本机按下的音符，避免"一直响"
    const releaseHeldNotes = () => {
      state.keyNotes = {};
      Array.from(state.heldNotes).forEach((m) => stopNote(m));
      state.heldNotes.clear();
    };
    window.addEventListener('blur', releaseHeldNotes);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseHeldNotes();
    });
  }

  /* ---------- 延音 / 节拍器 / 录制 ---------- */
  function toggleSustain() {
    state.sustain = !state.sustain;
    engine.setSustain(state.sustain);
    $('#btnSustain').classList.toggle('active', state.sustain);
    if (!state.sustain) {
      Object.values(keyEls).forEach((el) => el.classList.remove('active'));
    }
  }

  function toggleMetro() {
    state.metroOn = !state.metroOn;
    $('#btnMetro').classList.toggle('active', state.metroOn);
    if (state.metroOn) {
      let beat = 0;
      const tick = () => {
        const strong = beat % 4 === 0;
        playNote(strong ? 84 : 79, strong ? 0.5 : 0.3);
        setTimeout(() => { stopNote(84); stopNote(79); }, 60);
        beat++;
      };
      tick();
      state.metroTimer = setInterval(tick, 60000 / state.bpm);
    } else {
      clearInterval(state.metroTimer);
      state.metroTimer = null;
    }
  }

  function toggleRecord() {
    state.recording = !state.recording;
    const btn = $('#btnRecord');
    if (state.recording) {
      state.recEvents = [];
      state.recStart = performance.now();
      btn.classList.add('rec');
      btn.textContent = '■ 停止';
      $('#btnPlay').disabled = true;
    } else {
      btn.classList.remove('rec');
      btn.textContent = '● 录制';
      $('#btnPlay').disabled = state.recEvents.length === 0;
    }
  }

  function playRecording() {
    if (state.playing || !state.recEvents.length) return;
    state.playing = true;
    $('#btnPlay').disabled = true;
    const t0 = performance.now();
    const timers = [];
    state.recEvents.forEach((ev) => {
      timers.push(setTimeout(() => {
        if (ev.type === 'on') playNote(ev.midi, ev.vel);
        else stopNote(ev.midi);
      }, ev.t));
    });
    const total = state.recEvents[state.recEvents.length - 1].t + 400;
    timers.push(setTimeout(() => {
      state.playing = false;
      $('#btnPlay').disabled = false;
    }, total));
  }

  /* ---------- 键位设置面板 ---------- */
  function openKeymap() {
    renderKeymapList();
    $('#modalKeymap').classList.add('show');
  }

  function renderKeymapList() {
    const list = $('#kmList');
    const q = ($('#kmSearch').value || '').trim().toLowerCase();
    list.innerHTML = '';
    // 键位设置面板：显示当前映射八度起的 3 个八度（36 键）
    const start = 60 + state.octaveShift * 12 - 12;
    for (let m = start; m < start + 36; m++) {
      const name = midiToName(m);
      if (q && !name.toLowerCase().includes(q) && String(m) !== q) continue;
      const item = document.createElement('div');
      item.className = 'km-item';
      const k = keymap.getKey(m);
      item.innerHTML = `
        <span class="note">${name}</span>
        <span class="freq">${midiToFreq(m).toFixed(1)}Hz</span>
        <input readonly value="${k ? (k === ' ' ? 'SPC' : k.toUpperCase()) : '—'}" data-midi="${m}" />
      `;
      const inp = item.querySelector('input');
      inp.addEventListener('click', () => startCapture(inp, m));
      list.appendChild(item);
    }
  }

  let capturing = null;
  function startCapture(inp, midi) {
    if (capturing) capturing.inp.classList.remove('listening');
    capturing = { inp, midi };
    inp.classList.add('listening');
    inp.value = '按键…';
  }

  window.addEventListener('keydown', (e) => {
    if (!capturing) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      capturing.inp.classList.remove('listening');
      capturing = null;
      renderKeymapList();
      return;
    }
    const key = e.key === ' ' ? ' ' : e.key.toLowerCase();
    if (key.length === 1 || key === ' ') {
      keymap.setKey(capturing.midi, key);
      capturing.inp.classList.remove('listening');
      capturing = null;
      renderKeymapList();
      refreshKeyLabels();
    }
  }, true);

  /* ---------- 预设持久化 ---------- */
  async function loadPresetList() {
    try {
      const d = await PianoApi.request('/api/presets');
      const sel = $('#kmPresets');
      sel.innerHTML = '<option value="">— 加载预设 —</option>';
      (d.presets || []).forEach((p) => {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = `${p.name} (${p.keys}键)`;
        sel.appendChild(o);
      });
    } catch (e) { console.warn('加载预设列表失败', e); }
  }

  async function savePreset() {
    const name = ($('#kmName').value || '').trim();
    if (!name) { alert('请输入预设名称'); return; }
    try {
      const d = await PianoApi.request('/api/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          keymap: keymap.toJSON(),
          settings: {
            timbre: engine.timbre,
            volume: engine.volume,
            reverb: engine.reverbAmount,
            velocity: engine.velocity,
          },
        }),
      });
      if (d.ok) { alert('✅ 已保存到服务器'); loadPresetList(); }
      else alert('保存失败: ' + (d.error || '未知错误'));
    } catch (e) { alert('保存失败: ' + e.message); }
  }

  async function loadPreset(id) {
    try {
      const d = await PianoApi.request('/api/presets/' + encodeURIComponent(id));
      if (!d.ok) return;
      keymap.load(d.preset.keymap);
      const s = d.preset.settings || {};
      if (s.timbre) { engine.setTimbre(s.timbre); $('#timbre').value = s.timbre; }
      if (s.volume != null) { engine.setVolume(s.volume); $('#volume').value = s.volume; $('#volVal').textContent = (+s.volume).toFixed(2); }
      if (s.reverb != null) { engine.setReverb(s.reverb); $('#reverb').value = s.reverb; $('#revVal').textContent = (+s.reverb).toFixed(2); }
      if (s.velocity != null) { engine.setVelocity(s.velocity); $('#velocity').value = s.velocity; $('#velVal').textContent = (+s.velocity).toFixed(2); }
      renderKeymapList();
      refreshKeyLabels();
    } catch (e) { alert('加载失败: ' + e.message); }
  }

  async function deletePreset() {
    const id = $('#kmPresets').value;
    if (!id) { alert('请先选择预设'); return; }
    if (!confirm('确定删除该预设？')) return;
    await fetch('/api/presets/' + encodeURIComponent(id), { method: 'DELETE' });
    loadPresetList();
  }

  /* ---------- 房间 / Socket ---------- */
  function initSocket() {
    if (typeof io === 'undefined') {
      console.warn('socket.io 未加载，离线模式');
      return;
    }
    const socket = io({ transports: ['websocket', 'polling'] });
    state.socket = socket;

    socket.on('connect', () => {
      $('#connStatus').textContent = '已连接';
      $('#connStatus').classList.add('online');
      socket.emit('join', { room: state.room, name: state.userName });
    });
    socket.on('disconnect', () => {
      $('#connStatus').textContent = '未连接';
      $('#connStatus').classList.remove('online');
    });
    socket.on('server_info', (d) => console.log('server:', d));
    socket.on('joined', (d) => {
      state.room = d.room;
      $('#roomInfo').textContent = '房间：' + d.room;
    });
    socket.on('room_users', (d) => {
      $('#userCount').textContent = '在线：' + d.users.length;
      const box = $('#roomUsers');
      box.innerHTML = '';
      d.users.forEach((u) => {
        const c = document.createElement('span');
        c.className = 'user-chip';
        c.textContent = u.name;
        box.appendChild(c);
      });
    });
    socket.on('note', (d) => {
      if (d.type === 'on') playNote(d.midi, d.vel, true);
      else stopNote(d.midi, true);
    });
    socket.on('chat', (d) => {
      const box = $('#chatBox');
      const el = document.createElement('div');
      el.className = 'msg';
      el.innerHTML = `<b>${escapeHtml(d.name)}</b> ${escapeHtml(d.text)}<span class="t">${d.time}</span>`;
      box.appendChild(el);
      box.scrollTop = box.scrollHeight;
    });
  }

  function joinRoom() {
    state.room = ($('#roomName').value || 'lobby').trim() || 'lobby';
    state.userName = ($('#userName').value || '乐手').trim() || '乐手';
    if (state.socket && state.socket.connected) {
      state.socket.emit('leave', { room: state.room });
      state.socket.emit('join', { room: state.room, name: state.userName });
    }
    $('#roomInfo').textContent = '房间：' + state.room;
  }

  function sendChat() {
    const inp = $('#chatInput');
    const text = inp.value.trim();
    if (!text) return;
    if (state.socket && state.socket.connected) {
      state.socket.emit('chat', { room: state.room, name: state.userName, text });
    }
    inp.value = '';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- 状态刷新 ---------- */
  function updateStats() {
    if (viz) $('#statFps').textContent = viz.fps + ' FPS';
    $('#statVoices').textContent = engine.activeVoices + ' voices';
    if (engine.ready) $('#statLatency').textContent = 'latency ' + engine.latencyMs + 'ms';
  }

  /* ============================================================
     序列编辑器
     ============================================================ */

  /**
   * 预览音（拖动音符到某行 / 空白点击新建时播放该行音高）。
   *
   * 采用单音（monophonic）策略：
   *  - 新预览开始前，先停止上一个仍在发声的预览音。
   *  这样快速跨行拖动时，每到一个新行只听到该行对应的一个音，
   * 既反馈准确，又不会因多个预览音叠加、或旧的延时 noteOff
   * 提前掐掉新音而出现"一直响"/听不清的情况。
   */
  const previewState = { midi: null, timer: null };
  function previewNote(midi, vel) {
    if (previewState.timer) { clearTimeout(previewState.timer); previewState.timer = null; }
    if (previewState.midi != null) engine.noteOff(previewState.midi);

    previewState.midi = midi;
    engine.noteOn(midi, vel);
    previewState.timer = setTimeout(() => {
      engine.noteOff(midi);
      if (previewState.midi === midi) previewState.midi = null;
      previewState.timer = null;
    }, 180);
  }

  function openSequenceEditor() {
    $('#modalSeq').classList.add('show');
    if (!seqEditor) {
      const canvas = $('#seqCanvas');
      seqEditor = new window.SequenceEditor(canvas, {
        scrollbar: $('#seqScrollbar'),
        scrollThumb: $('#seqScrollThumb'),
        vscrollbar: $('#seqVScrollbar'),
        vscrollThumb: $('#seqVScrollThumb'),
        onChange: () => {},
        onPreview: previewNote,
        // ★ 长度自动扩展时：若处于"适应"模式，保持可读缩放（不压成一点）
        onLengthChange: () => {
          if (seqEditor._fitMode) {
            const viewW = Math.max(100, seqEditor.W - seqEditor.labelW);
            const fit = viewW / seqEditor.totalBeats;
            seqEditor.pxPerBeat = Math.max(24, Math.min(400, fit));
          }
          updateSeqLenInfo();
        },
      });
      window.__seqEditor = seqEditor;   // 暴露实例（调试/测试用）
      seqMgr = new window.SequenceManager(engine, seqEditor);
      seqMgr.onStateChange((playing) => {
        $('#seqPlay').disabled = playing;
        $('#seqStop').disabled = !playing;
      });
      bindSeqUI();
      loadSeqLibrary();
    }
    // 弹窗显示后需要重新计算画布尺寸，并自动缩放到适应整个时长
    setTimeout(() => {
      seqEditor.resize();
      fitSeqToView();
      updateSeqLenInfo();
    }, 60);
    // 再补一次（部分浏览器布局/字体加载较慢，确保 fit 生效）
    setTimeout(() => {
      if (seqEditor._fitMode !== false) {
        seqEditor.resize();
        fitSeqToView();
        updateSeqLenInfo();
      }
    }, 260);
  }

  /** 默认缩放：保证音符清晰可读（不压成一点），超出部分用滚动查看 */
  const MIN_READABLE_PX_PER_BEAT = 24;   // 最小可读缩放（px/拍）

  function fitSeqToView() {
    const viewW = Math.max(100, seqEditor.W - seqEditor.labelW);
    const fit = viewW / seqEditor.totalBeats;
    // ★ 默认用"可读缩放"：若铺满会导致音符过小，则用最小可读值（允许横向滚动）
    seqEditor.pxPerBeat = Math.max(MIN_READABLE_PX_PER_BEAT, Math.min(400, fit));
    seqEditor.scrollX = 0;
    seqEditor._fitMode = true;   // 标记处于"适应"模式
    seqEditor.draw();
    updateSeqZoom();
  }

  /** 真正铺满整个时长（用于"适应"按钮，可能音符很小） */
  function fitAllToView() {
    const viewW = Math.max(100, seqEditor.W - seqEditor.labelW);
    const fit = viewW / seqEditor.totalBeats;
    seqEditor.pxPerBeat = Math.max(0.1, Math.min(400, fit));
    seqEditor.scrollX = 0;
    seqEditor._fitMode = false;
    seqEditor.draw();
    updateSeqZoom();
  }

  function bindSeqUI() {
    $('#seqPlay').addEventListener('click', async () => {
      await engine.init();
      const notes = seqEditor.getNotes();
      if (!notes.length) { alert('序列为空，请先添加音符'); return; }
      engine.setTimbre($('#seqTimbre').value);
      seqMgr.play(notes, parseInt($('#seqBpm').value, 10) || 100);
    });
    $('#seqStop').addEventListener('click', () => seqMgr.stop());
    $('#seqClear').addEventListener('click', () => {
      if (confirm('确定清空当前序列？')) { seqEditor.clear(); currentSeqId = null; }
    });
    $('#seqNew').addEventListener('click', () => {
      seqEditor.clear();
      $('#seqName').value = '';
      currentSeqId = null;
    });
    $('#seqSave').addEventListener('click', saveSequence);
    $('#seqRefresh').addEventListener('click', loadSeqLibrary);
    $('#seqSearch').addEventListener('input', (e) => loadSeqLibrary(e.target.value));
    $('#seqBpm').addEventListener('change', (e) => {
      seqEditor.bpm = parseInt(e.target.value, 10) || 100;
      seqEditor._autoFit();
      seqEditor.draw();
      updateSeqLenInfo();
    });

    // 时长预设
    document.querySelectorAll('[data-dur]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = parseInt(btn.dataset.dur, 10);
        seqEditor.setMinDuration(sec);
        document.querySelectorAll('[data-dur]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        fitSeqToView();
        updateSeqLenInfo();
      });
    });

    // 缩放（手动缩放时退出"适应"模式）
    $('#seqZoomIn').addEventListener('click', () => { seqEditor._fitMode = false; seqEditor.pxPerBeat = Math.min(400, seqEditor.pxPerBeat * 1.3); seqEditor.draw(); updateSeqZoom(); });
    $('#seqZoomOut').addEventListener('click', () => { seqEditor._fitMode = false; seqEditor.pxPerBeat = Math.max(0.1, seqEditor.pxPerBeat / 1.3); seqEditor.draw(); updateSeqZoom(); });
    $('#seqZoomFit').addEventListener('click', fitAllToView);
  }

  function updateSeqZoom() {
    $('#seqZoomVal').textContent = Math.round(seqEditor.pxPerBeat) + 'px/拍';
  }

  function updateSeqLenInfo() {
    const totalSec = seqEditor.totalMs / 1000;
    const m = Math.floor(totalSec / 60);
    const sec = Math.floor(totalSec % 60);
    $('#seqLenInfo').textContent = `${m}:${String(sec).padStart(2, '0')}`;
  }

  async function saveSequence() {
    const name = ($('#seqName').value || '').trim();
    if (!name) { alert('请输入序列名称'); return; }
    const notes = seqEditor.getNotes();
    if (!notes.length) { alert('序列为空，请先添加音符'); return; }
    const payload = {
      name,
      notes,
      bpm: parseInt($('#seqBpm').value, 10) || 100,
      timbre: $('#seqTimbre').value,
      author: state.userName,
    };
    try {
      const seq = await seqMgr.save(payload, currentSeqId);
      currentSeqId = seq.id;
      alert(`✅ 已保存到 MySQL（ID: ${seq.id}，${seq.note_count} 个音符）`);
      loadSeqLibrary();
    } catch (e) {
      alert('保存失败: ' + e.message);
    }
  }

  async function loadSeqLibrary(keyword) {
    const box = $('#seqLibList');
    try {
      const list = await seqMgr.list(keyword);
      if (!list.length) {
        box.innerHTML = '<div class="seq-empty">暂无已保存序列，编辑后点击「保存」</div>';
        return;
      }
      box.innerHTML = '';
      list.forEach((s) => {
        const el = document.createElement('div');
        el.className = 'seq-item';
        const dur = (s.duration_ms / 1000).toFixed(1);
        el.innerHTML = `
          <span class="s-name">${escapeHtml(s.name)}</span>
          <span class="s-meta">${s.note_count} 音符 · ${s.bpm}BPM · ${dur}s · ${s.updated_at}</span>
          <span class="s-actions">
            <button class="mini" data-act="load">加载</button>
            <button class="mini" data-act="play">播放</button>
            <button class="mini danger" data-act="del">删除</button>
          </span>`;
        el.querySelector('[data-act=load]').addEventListener('click', () => loadSeqInto(s.id));
        el.querySelector('[data-act=play]').addEventListener('click', () => loadSeqInto(s.id, true));
        el.querySelector('[data-act=del]').addEventListener('click', () => delSeq(s.id, s.name));
        box.appendChild(el);
      });
    } catch (e) {
      box.innerHTML = `<div class="seq-empty">加载失败：${escapeHtml(e.message)}</div>`;
    }
  }

  async function loadSeqInto(id, autoPlay) {
    try {
      const seq = await seqMgr.get(id);
      currentSeqId = seq.id;
      $('#seqName').value = seq.name;
      $('#seqBpm').value = seq.bpm;
      $('#seqTimbre').value = seq.timbre || 'grand';
      seqEditor.bpm = seq.bpm;
      seqEditor.setNotes(seq.notes);
      fitSeqToView();
      updateSeqLenInfo();
      if (autoPlay) {
        await engine.init();
        engine.setTimbre(seq.timbre || 'grand');
        seqMgr.play(seqEditor.getNotes(), seq.bpm);
      }
    } catch (e) {
      alert('加载失败: ' + e.message);
    }
  }

  async function delSeq(id, name) {
    if (!confirm(`确定删除序列「${name}」？`)) return;
    try {
      await seqMgr.remove(id);
      if (currentSeqId === id) currentSeqId = null;
      loadSeqLibrary();
    } catch (e) {
      alert('删除失败: ' + e.message);
    }
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
