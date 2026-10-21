/* ============================================================
   核心：API 请求 / 状态 / 消息总线 / Socket.IO / UI 组件
   ============================================================ */

const API = {
  token: localStorage.getItem('sh_token') || '',
  base: '',
  setToken(t) {
    this.token = t || '';
    if (t) localStorage.setItem('sh_token', t);
    else localStorage.removeItem('sh_token');
  },
  async req(method, url, body, isForm) {
    const headers = {};
    if (this.token) headers['Authorization'] = 'Bearer ' + this.token;
    let payload;
    if (isForm) { payload = body; }
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    let res, data;
    try {
      res = await fetch(url, { method, headers, body: payload });
      data = await res.json();
    } catch (e) {
      return { code: -1, msg: '网络异常，请检查后端是否启动', data: null };
    }
    if (data && data.code === 401) { Store.logout(true); }
    return data;
  },
  get(u) { return this.req('GET', u); },
  post(u, b) { return this.req('POST', u, b || {}); },
  put(u, b) { return this.req('PUT', u, b || {}); },
  del(u) { return this.req('DELETE', u); },
  upload(file) {
    const fd = new FormData();
    fd.append('file', file);
    return this.req('POST', '/api/upload', fd, true);
  }
};

/* ---------------- 工具 ---------------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function money(n) { return '¥' + Number(n || 0).toFixed(2); }
function fmtTime(s) {
  if (!s) return '';
  const d = new Date(typeof s === 'string' ? s.replace(' ', 'T') : s);
  if (isNaN(d)) return String(s);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
  if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
  if (diff < 604800) return Math.floor(diff / 86400) + ' 天前';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function countdownText(sec) {
  sec = Math.max(0, parseInt(sec || 0));
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600),
    m = Math.floor(sec % 3600 / 60), s = sec % 60;
  if (d > 0) return `${d}天 ${h}时 ${m}分`;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
function stars(n) {
  n = Math.round(Number(n) || 0);
  return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n);
}
function avatarOf(u) { return (u && u.avatar) || '/api/img/default.svg?e=%F0%9F%99%82'; }
function qs(sel) { return document.querySelector(sel); }

/* ---------------- UI：Toast / Modal / Confirm ---------------- */
const UI = {
  toast(msg, type = 'ok', title = '') {
    const icons = { ok: '✅', err: '⛔', info: '💡', warn: '⚠️' };
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = `<span class="ti">${icons[type] || '✅'}</span>
      <div><b>${esc(title || (type === 'err' ? '出错了' : type === 'warn' ? '提示' : '操作成功'))}</b>
      <p>${esc(msg)}</p></div>`;
    qs('#toast-root').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 3200);
  },
  ok(m) { this.toast(m, 'ok'); },
  err(m) { this.toast(m, 'err'); },
  info(m) { this.toast(m, 'info'); },
  modal(title, bodyHtml, opts = {}) {
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML = `<div class="modal ${opts.wide ? 'wide' : ''}">
      <div class="modal-head"><h3>${title}</h3><button class="modal-close">✕</button></div>
      <div class="modal-body">${bodyHtml}</div>
      ${opts.foot ? `<div class="modal-foot">${opts.foot}</div>` : ''}
    </div>`;
    qs('#modal-root').appendChild(mask);
    const close = () => mask.remove();
    mask.querySelector('.modal-close').onclick = close;
    mask.addEventListener('click', e => { if (e.target === mask && !opts.persist) close(); });
    if (opts.onMount) opts.onMount(mask, close);
    return { el: mask, close };
  },
  confirm(msg, onOk, okText = '确定') {
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML = `<div class="modal" style="max-width:400px">
      <div class="modal-head"><h3>请确认</h3><button class="modal-close">✕</button></div>
      <div class="modal-body"><p style="line-height:1.8;color:#cbd5e1">${esc(msg)}</p></div>
      <div class="modal-foot">
        <button class="btn btn-ghost" data-x>取消</button>
        <button class="btn btn-grad" data-ok>${esc(okText)}</button>
      </div></div>`;
    qs('#confirm-root').appendChild(mask);
    const close = () => mask.remove();
    mask.querySelector('.modal-close').onclick = close;
    mask.querySelector('[data-x]').onclick = close;
    mask.querySelector('[data-ok]').onclick = () => { close(); onOk && onOk(); };
  },
  loading(target) {
    target.innerHTML = `<div class="skel skel-card"></div>`.repeat(8);
  }
};

/* ---------------- 消息总线 ---------------- */
const Bus = {
  map: {},
  on(evt, fn) { (this.map[evt] = this.map[evt] || []).push(fn); },
  emit(evt, data) { (this.map[evt] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }
};

/* ---------------- 全局状态 ---------------- */
const Store = {
  user: null,
  stats: null,
  counts: { cart: 0, notif: 0, chat: 0 },
  socket: null,

  async init() {
    if (API.token) {
      const r = await API.get('/api/auth/me');
      if (r.code === 0) { this.user = r.data.user; this.stats = r.data.stats; this.connectSocket(); }
      else API.setToken('');
    }
    this.refreshCounts();
    Bus.emit('user', this.user);
  },
  async refreshCounts() {
    if (!this.user) { this.counts = { cart: 0, notif: 0, chat: 0 }; this.paintCounts(); return; }
    const [cart, notif, chat] = await Promise.all([
      API.get('/api/cart'), API.get('/api/notifications'), API.get('/api/chat/unread')
    ]);
    if (cart.code === 0) this.counts.cart = cart.data.count;
    if (notif.code === 0) this.counts.notif = notif.data.unread;
    if (chat.code === 0) this.counts.chat = chat.data.unread;
    this.paintCounts();
  },
  paintCounts() {
    const set = (id, n) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = n;
      el.dataset.zero = n ? '0' : '1';
    };
    set('badge-cart', this.counts.cart);
    set('badge-notif', this.counts.notif);
    set('badge-chat', this.counts.chat);
  },
  connectSocket() {
    if (typeof io === 'undefined' || !API.token) return;
    if (this.socket) this.socket.disconnect();
    this.socket = io({ query: { token: API.token }, transports: ['websocket', 'polling'] });
    this.socket.on('notification', n => {
      UI.toast(n.content || n.title, 'info', n.title || '新通知');
      this.counts.notif += 1; this.paintCounts();
      Bus.emit('notification', n);
    });
    this.socket.on('message', m => {
      Bus.emit('chat:message', m);
      if (!(location.hash.startsWith('#/chat') && Bus.chatPeer === m.from_user)) {
        if (m.from_user !== (this.user && this.user.user_id)) {
          this.counts.chat += 1; this.paintCounts();
          UI.toast(m.content, 'info', (m.from_name || '对方') + ' 发来消息');
        }
      }
    });
    this.socket.on('broadcast', b => UI.toast(b.content, 'warn', '📢 ' + b.title));
    this.socket.on('auction_update', a => {
      UI.toast(`「${a.title}」最新出价 ${money(a.current_price)}`, 'warn', '⚡ 竞拍更新');
      Bus.emit('auction_update', a);
    });
    this.socket.on('online_count', d => {
      const el = document.getElementById('online-count'); if (el) el.textContent = d.count;
    });
    this.socket.on('connect_error', () => { });
  },
  setUser(user, stats) { this.user = user; this.stats = stats || null; Bus.emit('user', user); this.paintCounts(); },
  logout(silent) {
    if (!silent && API.token) API.post('/api/auth/logout');
    API.setToken('');
    this.user = null; this.stats = null;
    this.counts = { cart: 0, notif: 0, chat: 0 }; this.paintCounts();
    if (this.socket) { this.socket.disconnect(); this.socket = null; }
    Bus.emit('user', null);
    if (silent) UI.err('登录已过期，请重新登录');
    else { UI.ok('已退出登录'); location.hash = '#/'; }
  },
  requireLogin() {
    if (!this.user) { Auth.open('login'); return false; }
    return true;
  }
};

/* ---------------- 登录/注册 ---------------- */
const Auth = {
  open(mode = 'login') {
    const body = `
      <div class="auth-tabs">
        <button data-m="login" class="${mode === 'login' ? 'on' : ''}">登录</button>
        <button data-m="register" class="${mode === 'register' ? 'on' : ''}">注册</button>
      </div>
      <div class="form-row"><label>用户名</label><input class="input" id="au-name" placeholder="字母数字下划线，3-20 位"></div>
      <div class="form-row"><label>密码</label><input class="input" id="au-pass" type="password" placeholder="至少 6 位"></div>
      <div class="form-row" id="au-nick-row" style="display:${mode === 'register' ? 'block' : 'none'}">
        <label>昵称</label><input class="input" id="au-nick" placeholder="想让大家怎么称呼你？"></div>
      <button class="btn btn-grad btn-block" id="au-submit">${mode === 'login' ? '登 录' : '注 册 并 登 录'}</button>
      <div class="hint" style="text-align:center;margin-top:14px">演示账号：admin / admin123 · alice / 123456</div>`;
    const m = UI.modal('欢迎来到二手集市 🛍️', body, { onMount: (mask, close) => {
      let cur = mode;
      const sync = () => {
        mask.querySelectorAll('.auth-tabs button').forEach(b => b.classList.toggle('on', b.dataset.m === cur));
        mask.querySelector('#au-nick-row').style.display = cur === 'register' ? 'block' : 'none';
        mask.querySelector('#au-submit').textContent = cur === 'login' ? '登 录' : '注 册 并 登 录';
      };
      mask.querySelectorAll('.auth-tabs button').forEach(b => b.onclick = () => { cur = b.dataset.m; sync(); });
      const submit = async () => {
        const username = mask.querySelector('#au-name').value.trim();
        const password = mask.querySelector('#au-pass').value;
        const nickname = mask.querySelector('#au-nick').value.trim();
        if (!username || !password) return UI.err('请填写用户名和密码');
        const btn = mask.querySelector('#au-submit'); btn.disabled = true; btn.textContent = '处理中…';
        const url = cur === 'login' ? '/api/auth/login' : '/api/auth/register';
        const r = await API.post(url, { username, password, nickname });
        btn.disabled = false; sync();
        if (r.code !== 0) return UI.err(r.msg);
        API.setToken(r.data.token);
        await Store.init();
        Store.connectSocket();
        UI.ok(r.msg || '登录成功');
        close();
        Bus.emit('login');
      };
      mask.querySelector('#au-submit').onclick = submit;
      mask.querySelector('#au-pass').onkeydown = e => { if (e.key === 'Enter') submit(); };
    }});
    return m;
  }
};

/* ---------------- 动态粒子背景 ---------------- */
function initBackground() {
  const cv = document.getElementById('bg-canvas');
  const ctx = cv.getContext('2d');
  let w, h, parts = [];
  const resize = () => {
    w = cv.width = window.innerWidth; h = cv.height = window.innerHeight;
    const n = Math.min(90, Math.floor(w * h / 22000));
    parts = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35,
      r: Math.random() * 1.8 + .6,
      c: ['rgba(124,58,237,', 'rgba(236,72,153,', 'rgba(6,182,212,'][Math.floor(Math.random() * 3)]
    }));
  };
  resize();
  window.addEventListener('resize', resize);
  const tick = () => {
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > w) p.vx *= -1;
      if (p.y < 0 || p.y > h) p.vy *= -1;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.3);
      ctx.fillStyle = p.c + '0.7)'; ctx.fill();
      for (let j = i + 1; j < parts.length; j++) {
        const q = parts[j], dx = p.x - q.x, dy = p.y - q.y, d2 = dx * dx + dy * dy;
        if (d2 < 15000) {
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = p.c + (0.12 * (1 - d2 / 15000)) + ')';
          ctx.lineWidth = .7; ctx.stroke();
        }
      }
    }
    requestAnimationFrame(tick);
  };
  tick();
}

/* ---------------- 按钮水波纹 ---------------- */
document.addEventListener('click', e => {
  const b = e.target.closest('.btn, .icon-btn, .cat-card');
  if (!b) return;
  const r = b.getBoundingClientRect();
  const s = document.createElement('span');
  s.className = 'rip'; s.style.width = s.style.height = Math.max(r.width, r.height) + 'px';
  s.style.left = (e.clientX - r.left - Math.max(r.width, r.height) / 2) + 'px';
  s.style.top = (e.clientY - r.top - Math.max(r.width, r.height) / 2) + 'px';
  if (getComputedStyle(b).position === 'static') b.style.position = 'relative';
  b.appendChild(s);
  setTimeout(() => s.remove(), 600);
});
