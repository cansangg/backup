/* ============================================================
   RhythmForge — 应用主控制器
   ============================================================ */
(function (global) {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const App = {
    beatmaps: [],
    player: null,
    token: null,
    game: null,
    mp: null,
    currentBoard: 'global',
    currentDiff: 'all',
    currentRoom: null,

    /* ---------------- 初始化 ---------------- */
    async init() {
      this._bootProgress(10, '加载玩家档案…');
      this._loadIdentity();

      this._bootProgress(30, '连接服务器…');
      try {
        await API.health();
      } catch (e) {
        this._bootProgress(100, '服务器连接失败');
        toast('无法连接服务器');
        return;
      }

      this._bootProgress(55, '同步谱面库…');
      await this._loadBeatmaps();

      this._bootProgress(75, '初始化游戏引擎…');
      this.game = new global.Game();
      this.mp = new global.Multiplayer();
      this._bindGameCallbacks();
      this._bindMultiplayer();

      this._bootProgress(90, '加载统计数据…');
      await this._loadStats();
      await this._refreshPlayer();

      this._bindUI();
      this._bootProgress(100, '就绪');
      setTimeout(() => $('boot-screen').classList.add('done'), 400);
    },

    _bootProgress(p, msg) {
      $('boot-fill').style.width = p + '%';
      $('boot-status').textContent = msg;
    },

    _loadIdentity() {
      let token = localStorage.getItem('rf_token');
      if (!token) {
        token = this._uuid();
        localStorage.setItem('rf_token', token);
      }
      this.token = token;
      const nick = localStorage.getItem('rf_nick') || 'Guest';
      $('user-name').textContent = nick;
      $('nick-input').value = nick;
    },

    _uuid() {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    },

    async _loadBeatmaps() {
      const data = await API.beatmaps();
      this.beatmaps = data.beatmaps || [];
      this._renderSongGrid();
      this._fillSongSelects();
    },

    async _loadStats() {
      try {
        const s = await API.stats();
        $('stat-beatmaps').textContent = s.beatmaps ?? '-';
        $('stat-players').textContent = s.players ?? '-';
        $('stat-scores').textContent = s.scores ?? '-';
        $('stat-rooms').textContent = s.online_rooms ?? 0;
      } catch (e) {}
    },

    async _refreshPlayer() {
      try {
        const nick = localStorage.getItem('rf_nick') || 'Guest';
        const res = await API.createPlayer(nick, this.token);
        this.player = res.player;
        $('ps-score').textContent = (this.player.total_score || 0).toLocaleString();
        $('ps-plays').textContent = this.player.total_plays || 0;
        $('ps-combo').textContent = this.player.best_combo || 0;
        await this._loadHistory();
      } catch (e) {}
    },

    async _loadHistory() {
      try {
        const res = await API.history(this.token, 20);
        const list = $('history-list');
        if (!res.history || !res.history.length) {
          list.innerHTML = '<div class="empty-hint">暂无记录</div>';
          return;
        }
        list.innerHTML = res.history.map((h) => `
          <div class="history-item">
            <span class="hi-title">${this._esc(h.title)}</span>
            <span class="grade-badge g-${h.grade}">${h.grade}</span>
            <span class="hi-score">${Number(h.score).toLocaleString()}</span>
            <span class="hi-time">${h.created_at || ''}</span>
          </div>`).join('');
      } catch (e) {}
    },

    /* ---------------- 视图切换 ---------------- */
    switchView(name) {
      document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
      const el = $('view-' + name);
      if (el) el.classList.add('active');
      document.querySelectorAll('.nav-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.view === name);
      });
      if (name === 'rank') this._loadLeaderboard();
      if (name === 'profile') this._refreshPlayer();
      if (name === 'multi') this._loadStats();
    },

    /* ---------------- 选曲 ---------------- */
    _renderSongGrid() {
      const grid = $('song-grid');
      const list = this.beatmaps.filter((b) => this._matchDiff(b.difficulty));
      if (!list.length) {
        grid.innerHTML = '<div class="empty-hint">没有符合条件的曲目</div>';
        return;
      }
      grid.innerHTML = list.map((b) => `
        <div class="song-card" data-slug="${b.slug}">
          <div class="song-diff diff-${b.difficulty}">LV.${b.difficulty}</div>
          <div class="song-title">${this._esc(b.title)}</div>
          <div class="song-artist">${this._esc(b.artist)}</div>
          <div class="song-meta">
            <span>BPM <b>${b.bpm}</b></span>
            <span>音符 <b>${b.note_count}</b></span>
            <span>时长 <b>${Math.round(b.duration_ms / 1000)}s</b></span>
          </div>
          <button class="song-play">▶ 开始游戏</button>
        </div>`).join('');
      grid.querySelectorAll('.song-card').forEach((card) => {
        card.onclick = () => this.playSong(card.dataset.slug);
      });
    },

    _matchDiff(d) {
      switch (this.currentDiff) {
        case 'easy': return d <= 3;
        case 'normal': return d >= 4 && d <= 6;
        case 'hard': return d >= 7 && d <= 8;
        case 'expert': return d >= 9;
        default: return true;
      }
    },

    _fillSongSelects() {
      const opts = this.beatmaps.map((b) =>
        `<option value="${b.slug}">${this._esc(b.title)} (LV.${b.difficulty})</option>`).join('');
      $('room-song').innerHTML = opts;
      $('rank-song').innerHTML = opts;
    },

    /* ---------------- 游戏 ---------------- */
    async playSong(slug) {
      try {
        const raw = await API.beatmap(slug);
        const bm = new global.Beatmap(raw);
        this.game.start(bm);
      } catch (e) {
        toast('加载谱面失败: ' + e.message);
      }
    },

    _bindGameCallbacks() {
      this.game.onFinish = async (snap, bm) => {
        this._showResult(snap, bm);
        try {
          const res = await API.submitScore({
            token: this.token, slug: bm.slug, ...snap,
          });
          $('r-rank').textContent = '#' + res.rank;
        } catch (e) {
          $('r-rank').textContent = '-';
        }
        this._refreshPlayer();
        this._loadStats();
      };
      this.game.onScoreUpdate = (score, combo) => {
        if (this.currentRoom) {
          this.mp.sendScore(this.currentRoom.code, score, combo);
        }
      };
    },

    _showResult(snap, bm) {
      $('result-grade').textContent = snap.grade;
      $('result-title').textContent = bm.title;
      $('result-score').textContent = snap.score.toLocaleString();
      $('r-perfect').textContent = snap.perfect;
      $('r-great').textContent = snap.great;
      $('r-good').textContent = snap.good;
      $('r-miss').textContent = snap.miss;
      $('r-combo').textContent = snap.max_combo;
      $('r-acc').textContent = snap.accuracy.toFixed(2) + '%';
      $('result-fc').classList.toggle('hidden', !snap.full_combo);
      $('result-screen').classList.remove('hidden');
      $('game-screen').classList.add('hidden');
    },

    /* ---------------- 多人 ---------------- */
    _bindMultiplayer() {
      this.mp.onStatus = (on) => {
        $('conn-dot').classList.toggle('on', on);
      };
      this.mp.onRoomUpdate = (room) => {
        this.currentRoom = room;
        this._renderRoom(room);
      };
      this.mp.onGameStart = async (data) => {
        toast('对战开始！');
        await this.playSong(data.beatmap_slug);
        $('multi-scores').classList.remove('hidden');
      };
      this.mp.onScoreBroadcast = (data) => {
        this._updateMultiScores(data);
      };
    },

    _renderRoom(room) {
      const panel = $('room-panel');
      const isHost = room.host_token === this.token;
      const players = room.players || [];
      panel.innerHTML = `
        <h3>房间 ${this._esc(room.name)}</h3>
        <div class="room-code-big">${room.code}</div>
        <div style="text-align:center;color:var(--text-dim);font-size:13px">分享房间码邀请好友</div>
        <div class="room-players">
          ${players.map((p) => `
            <div class="room-player">
              <span class="rp-name">${this._esc(p.nickname)}${p.token === room.host_token ? ' 👑' : ''}</span>
              <span class="${p.ready ? 'rp-ready' : 'rp-wait'}">${p.ready ? '已准备' : '等待中'}</span>
            </div>`).join('')}
        </div>
        <div class="room-actions">
          <button class="btn btn-ghost" id="btn-ready">${this._myReady(room) ? '取消准备' : '准备'}</button>
          ${isHost ? '<button class="btn btn-primary" id="btn-start">开始对战</button>' : ''}
          <button class="btn btn-danger" id="btn-leave">离开房间</button>
        </div>`;
      const readyBtn = $('btn-ready');
      if (readyBtn) readyBtn.onclick = () => {
        this.mp.setReady(room.code, !this._myReady(room));
      };
      const startBtn = $('btn-start');
      if (startBtn) startBtn.onclick = () => this.mp.startGame(room.code);
      $('btn-leave').onclick = () => {
        this.mp.leaveRoom(room.code);
        this.currentRoom = null;
        $('room-panel').innerHTML = '<div class="empty-hint">尚未加入房间</div>';
        $('multi-scores').classList.add('hidden');
      };
    },

    _myReady(room) {
      const me = (room.players || []).find((p) => p.token === this.token);
      return me ? me.ready : false;
    },

    _updateMultiScores(data) {
      const box = $('multi-scores');
      let item = box.querySelector(`[data-token="${data.token}"]`);
      if (!item) {
        item = document.createElement('div');
        item.className = 'ms-item';
        item.dataset.token = data.token;
        box.appendChild(item);
      }
      item.innerHTML = `<div class="ms-name">${this._esc(data.nickname)}</div>
        <div class="ms-score">${Number(data.score).toLocaleString()}</div>`;
    },

    /* ---------------- 排行榜 ---------------- */
    async _loadLeaderboard() {
      const tbody = $('rank-table').querySelector('tbody');
      tbody.innerHTML = '<tr><td colspan="6" class="empty-hint">加载中…</td></tr>';
      try {
        if (this.currentBoard === 'global') {
          const res = await API.globalLeaderboard(20);
          tbody.innerHTML = (res.leaderboard || []).map((r, i) => `
            <tr>
              <td class="rank-${i + 1}">${i + 1}</td>
              <td>${this._esc(r.nickname)}</td>
              <td>${Number(r.total_score).toLocaleString()}</td>
              <td>${r.best_combo}</td>
              <td>-</td>
              <td>-</td>
            </tr>`).join('') || '<tr><td colspan="6" class="empty-hint">暂无数据</td></tr>';
        } else {
          const slug = $('rank-song').value;
          const res = await API.leaderboard(slug, 20);
          tbody.innerHTML = (res.leaderboard || []).map((r, i) => `
            <tr>
              <td class="rank-${i + 1}">${i + 1}</td>
              <td>${this._esc(r.nickname)}</td>
              <td>${Number(r.score).toLocaleString()}</td>
              <td>${r.max_combo}</td>
              <td>${Number(r.accuracy).toFixed(2)}%</td>
              <td><span class="grade-badge g-${r.grade}">${r.grade}</span></td>
            </tr>`).join('') || '<tr><td colspan="6" class="empty-hint">暂无数据</td></tr>';
        }
      } catch (e) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-hint">加载失败</td></tr>';
      }
    },

    /* ---------------- UI 绑定 ---------------- */
    _bindUI() {
      document.querySelectorAll('[data-view]').forEach((el) => {
        el.onclick = () => this.switchView(el.dataset.view);
      });

      $('btn-quickplay').onclick = () => {
        const easy = this.beatmaps.find((b) => b.difficulty <= 3) || this.beatmaps[0];
        if (easy) this.playSong(easy.slug);
      };

      document.querySelectorAll('.chip[data-diff]').forEach((c) => {
        c.onclick = () => {
          document.querySelectorAll('.chip[data-diff]').forEach((x) => x.classList.remove('active'));
          c.classList.add('active');
          this.currentDiff = c.dataset.diff;
          this._renderSongGrid();
        };
      });

      document.querySelectorAll('.chip[data-board]').forEach((c) => {
        c.onclick = () => {
          document.querySelectorAll('.chip[data-board]').forEach((x) => x.classList.remove('active'));
          c.classList.add('active');
          this.currentBoard = c.dataset.board;
          this._loadLeaderboard();
        };
      });

      $('rank-song').onchange = () => this._loadLeaderboard();

      $('btn-save-nick').onclick = async () => {
        const nick = $('nick-input').value.trim() || 'Guest';
        localStorage.setItem('rf_nick', nick);
        $('user-name').textContent = nick;
        await this._refreshPlayer();
        toast('昵称已保存');
      };

      $('btn-create-room').onclick = async () => {
        const name = $('room-name').value.trim() || '我的房间';
        const slug = $('room-song').value;
        try {
          const res = await API.createRoom(name, slug, this.token);
          this.mp.connect(this.token, localStorage.getItem('rf_nick') || 'Guest');
          setTimeout(() => this.mp.joinRoom(res.room.code), 300);
          toast('房间已创建: ' + res.room.code);
        } catch (e) {
          toast('创建失败: ' + e.message);
        }
      };

      $('btn-join-room').onclick = () => {
        const code = $('room-code').value.trim().toUpperCase();
        if (!code) return toast('请输入房间码');
        this.mp.connect(this.token, localStorage.getItem('rf_nick') || 'Guest');
        setTimeout(() => this.mp.joinRoom(code), 300);
      };

      $('btn-retry').onclick = () => {
        $('result-screen').classList.add('hidden');
        if (this.game.beatmap) this.game.start(this.game.beatmap);
      };
      $('btn-back').onclick = () => {
        $('result-screen').classList.add('hidden');
        this.switchView('select');
      };

      // 设置
      $('btn-settings').onclick = () => $('settings-modal').classList.remove('hidden');
      $('btn-close-settings').onclick = () => $('settings-modal').classList.add('hidden');
      $('set-offset').oninput = (e) => {
        $('set-offset-val').textContent = e.target.value;
        this.game.setOffset(parseInt(e.target.value, 10));
      };
      $('set-volume').oninput = (e) => {
        $('set-volume-val').textContent = e.target.value;
        this.game.audio.setVolume(e.target.value / 100);
      };
      $('set-speed').oninput = (e) => {
        $('set-speed-val').textContent = e.target.value;
        this.game.setSpeed(parseInt(e.target.value, 10));
      };
      $('set-hitfx').onchange = (e) => this.game.audio.setHitFx(e.target.checked);

      // 键盘快捷键
      document.addEventListener('keydown', (e) => {
        if (e.code === 'Escape') {
          if (this.game.state === 'playing') this.game.pause();
          else if (this.game.state === 'paused') this.game.resume();
        }
      });
    },

    _esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    },
  };

  /* ---------------- Toast ---------------- */
  let toastTimer = null;
  global.toast = function (msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  };

  global.App = App;
  window.addEventListener('DOMContentLoaded', () => App.init());
})(window);
