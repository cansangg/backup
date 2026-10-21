/* ============================================================
   二手集市 · 核心应用 (路由 / 状态 / 组件)
   ============================================================ */
const App = (() => {
  const state = {
    user: null,
    categories: [],
    socket: null,
    onlineCount: 0,
    notifUnread: 0,
    chatUnread: 0,
    cartCount: 0,
    currentChatPeer: null,
  };

  // ---------------- 工具 ----------------
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const timeAgo = (t) => {
    if (!t) return '';
    const d = new Date(t.replace(' ', 'T'));
    const s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return '刚刚';
    if (s < 3600) return Math.floor(s / 60) + '分钟前';
    if (s < 86400) return Math.floor(s / 3600) + '小时前';
    if (s < 2592000) return Math.floor(s / 86400) + '天前';
    return d.toLocaleDateString('zh-CN');
  };
  const fmtTime = (t) => {
    if (!t) return '';
    const d = new Date(t.replace(' ', 'T'));
    return d.toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  };
  const avatar = (u) => (u && u.avatar) || `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent((u && u.username) || 'guest')}`;
  const statusText = { pending: '待付款', paid: '已付款', shipped: '已发货', completed: '已完成', cancelled: '已取消', refunded: '已退款', on_sale: '在售', sold: '已售出' };

  // ---------------- Toast ----------------
  function toast(msg, type = 'info') {
    const box = $('#toastBox');
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    el.innerHTML = `<span>${icons[type] || ''}</span><span>${esc(msg)}</span>`;
    box.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(-14px)'; el.style.transition = '.3s'; }, 2400);
    setTimeout(() => el.remove(), 2800);
  }

  // ---------------- 模态框 ----------------
  function modal(html) {
    $('#modalBox').innerHTML = html;
    $('#modalMask').classList.add('show');
  }
  function closeModal() { $('#modalMask').classList.remove('show'); }

  // ---------------- 认证 ----------------
  async function loadUser() {
    if (!API.getToken()) { state.user = null; renderUserArea(); return; }
    const r = await API.me();
    if (r.code === 0) { state.user = r.data; renderUserArea(); }
    else { state.user = null; API.setToken(''); renderUserArea(); }
  }

  function renderUserArea() {
    const area = $('#userArea');
    if (state.user) {
      area.innerHTML = `
        <div class="avatar-btn" onclick="App.userMenu(event)">
          <img src="${avatar(state.user)}" alt="">
          <span>${esc(state.user.nickname || state.user.username)}</span>
        </div>`;
      $$('.admin-only').forEach(e => e.style.display = state.user.role === 'admin' ? '' : 'none');
    } else {
      area.innerHTML = `<button class="btn-login" onclick="location.hash='#/login'">登录 / 注册</button>`;
      $$('.admin-only').forEach(e => e.style.display = 'none');
    }
  }

  function userMenu(e) {
    e.stopPropagation();
    const u = state.user;
    modal(`
      <h3>👤 ${esc(u.nickname || u.username)}</h3>
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:22px">
        <img src="${avatar(u)}" style="width:64px;height:64px;border-radius:50%;border:2px solid var(--p2)">
        <div>
          <div style="font-weight:800;font-size:16px">${esc(u.username)}</div>
          <div style="color:var(--txt-dim);font-size:13px">💰 余额 ¥${money(u.balance)} · 信用 ${u.credit}</div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <button class="btn btn-ghost btn-sm" onclick="App.closeModal();location.hash='#/profile/${u.id}'">我的主页</button>
        <button class="btn btn-ghost btn-sm" onclick="App.closeModal();location.hash='#/orders'">我的订单</button>
        <button class="btn btn-ghost btn-sm" onclick="App.closeModal();location.hash='#/favorites'">我的收藏</button>
        <button class="btn btn-ghost btn-sm" onclick="App.closeModal();location.hash='#/history'">浏览历史</button>
        <button class="btn btn-ghost btn-sm" onclick="App.closeModal();location.hash='#/settings'">账号设置</button>
        <button class="btn btn-primary btn-sm" onclick="App.rechargeModal()">💰 充值</button>
      </div>
      <div class="modal-actions">
        <button class="btn btn-danger" onclick="App.doLogout()">退出登录</button>
      </div>
    `);
  }

  function rechargeModal() {
    modal(`
      <h3>💰 账户充值</h3>
      <div class="form-row">
        <label>充值金额（元）</label>
        <input id="rechargeAmt" type="number" value="1000" min="1" max="100000">
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        ${[100, 500, 1000, 5000, 10000].map(v => `<button class="btn btn-ghost btn-sm" onclick="document.getElementById('rechargeAmt').value=${v}">¥${v}</button>`).join('')}
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="App.closeModal()">取消</button>
        <button class="btn btn-primary" onclick="App.doRecharge()">确认充值</button>
      </div>
    `);
  }

  async function doRecharge() {
    const amt = parseFloat($('#rechargeAmt').value);
    if (!amt || amt <= 0) return toast('请输入有效金额', 'error');
    const r = await API.recharge(amt);
    if (r.code === 0) {
      toast('充值成功！余额 ¥' + money(r.data.balance), 'success');
      state.user.balance = r.data.balance;
      closeModal();
    } else toast(r.msg, 'error');
  }

  async function doLogout() {
    await API.logout();
    API.setToken('');
    state.user = null;
    if (state.socket) { state.socket.disconnect(); state.socket = null; }
    closeModal();
    renderUserArea();
    toast('已退出登录', 'info');
    location.hash = '#/';
  }

  function onUnauthorized() {
    state.user = null;
    renderUserArea();
  }

  // ---------------- 徽标 ----------------
  async function refreshBadges() {
    if (!state.user) {
      $('#cartBadge').style.display = 'none';
      $('#chatBadge').style.display = 'none';
      $('#notifDot').style.display = 'none';
      return;
    }
    const [s, n] = await Promise.all([API.myStats(), API.notifications()]);
    if (s.code === 0) {
      state.cartCount = s.data.my_cart;
      state.chatUnread = s.data.unread_msgs;
      const cb = $('#cartBadge');
      cb.textContent = s.data.my_cart;
      cb.style.display = s.data.my_cart > 0 ? '' : 'none';
      const chb = $('#chatBadge');
      chb.textContent = s.data.unread_msgs;
      chb.style.display = s.data.unread_msgs > 0 ? '' : 'none';
    }
    if (n.code === 0) {
      state.notifUnread = n.data.unread;
      $('#notifDot').style.display = n.data.unread > 0 ? '' : 'none';
    }
  }

  // ---------------- 通知面板 ----------------
  async function toggleNotif(e) {
    if (e) e.stopPropagation();
    const panel = $('#notifPanel');
    if (panel.classList.contains('show')) { panel.classList.remove('show'); return; }
    const r = await API.notifications();
    if (r.code !== 0) return;
    const list = $('#notifList');
    if (!r.data.list.length) {
      list.innerHTML = `<div class="empty" style="padding:40px 20px"><div class="big">🔕</div><p>暂无通知</p></div>`;
    } else {
      list.innerHTML = r.data.list.map(n => `
        <div class="notif-item ${n.is_read ? '' : 'unread'}" onclick="App.readNotif(${n.id},'${esc(n.link || '')}')">
          <b>${esc(n.title)}</b>
          <p>${esc(n.content)}</p>
          <span class="t">${timeAgo(n.created_at)}</span>
        </div>`).join('');
    }
    panel.classList.add('show');
  }

  async function readNotif(id, link) {
    await API.readNotifications(id);
    $('#notifPanel').classList.remove('show');
    refreshBadges();
    if (link) location.hash = '#' + link;
  }

  async function markAllRead() {
    await API.readNotifications();
    toast('已全部标记为已读', 'success');
    refreshBadges();
    toggleNotif();
  }

  // ---------------- SocketIO ----------------
  function initSocket() {
    if (!state.user || state.socket) return;
    try {
      state.socket = io({ auth: { token: API.getToken() }, transports: ['websocket', 'polling'] });
      state.socket.on('connect', () => console.log('[socket] connected'));
      state.socket.on('online_users', (d) => { state.onlineCount = d.count; });
      state.socket.on('new_message', (m) => {
        if (state.currentChatPeer === m.sender_id && location.hash.startsWith('#/chat')) {
          Views.appendMessage(m, false);
          API.chatHistory(m.sender_id);
        } else {
          toast('💬 收到新消息', 'info');
        }
        refreshBadges();
      });
      state.socket.on('message_sent', (m) => {
        if (state.currentChatPeer === m.receiver_id) Views.appendMessage(m, true);
      });
      state.socket.on('notification', (n) => {
        toast('🔔 ' + n.title, 'info');
        refreshBadges();
      });
      state.socket.on('broadcast', (n) => {
        toast('📢 ' + n.title + ': ' + n.content, 'info');
      });
    } catch (e) { console.warn('socket init failed', e); }
  }

  // ---------------- 搜索 ----------------
  function doSearch() {
    const kw = $('#globalSearch').value.trim();
    location.hash = '#/?kw=' + encodeURIComponent(kw);
  }

  // ---------------- 路由 ----------------
  const routes = {};
  function register(name, fn) { routes[name] = fn; }

  async function router() {
    const hash = location.hash.slice(1) || '/';
    const [path, queryStr] = hash.split('?');
    const parts = path.split('/').filter(Boolean);
    const name = parts[0] || 'home';
    const params = { query: Object.fromEntries(new URLSearchParams(queryStr || '')) };

    // 导航高亮
    $$('.nav-link').forEach(l => l.classList.toggle('active', l.dataset.nav === name));

    const app = $('#app');
    app.innerHTML = `<div class="grid">${Array(8).fill('<div class="skeleton"><div class="sk-img"></div><div class="sk-line"></div><div class="sk-line short"></div></div>').join('')}</div>`;

    const fn = routes[name] || routes['home'];
    try {
      await fn(app, parts.slice(1), params);
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="empty"><div class="big">😵</div><h3>页面出错了</h3><p>${esc(e.message)}</p></div>`;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---------------- 初始化 ----------------
  async function init() {
    // 分类
    const c = await API.categories();
    if (c.code === 0) state.categories = c.data;

    await loadUser();
    if (state.user) { initSocket(); refreshBadges(); }

    // 事件绑定
    $('#notifBtn').addEventListener('click', toggleNotif);
    $('#globalSearch').addEventListener('keydown', e => { if (e.key === 'Enter') doSearch(); });
    $('#modalMask').addEventListener('click', e => { if (e.target.id === 'modalMask') closeModal(); });
    document.addEventListener('click', () => $('#notifPanel').classList.remove('show'));
    window.addEventListener('scroll', () => $('#navbar').classList.toggle('scrolled', window.scrollY > 20));
    window.addEventListener('hashchange', router);

    // 定时刷新徽标
    setInterval(() => { if (state.user) refreshBadges(); }, 30000);

    router();
  }

  return {
    state, $, $$, esc, money, timeAgo, fmtTime, avatar, statusText,
    toast, modal, closeModal, register, router, init,
    loadUser, renderUserArea, userMenu, rechargeModal, doRecharge, doLogout,
    onUnauthorized, refreshBadges, toggleNotif, readNotif, markAllRead,
    initSocket, doSearch,
  };
})();
