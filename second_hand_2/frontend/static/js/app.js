/* ============================================================
   应用入口：路由 / 顶栏 / 搜索 / 初始化
   ============================================================ */
const App = {
  routes: [
    [/^\/?$/, 'home'],
    [/^\/market$/, 'market'],
    [/^\/product\/(\d+)$/, 'product', ['id']],
    [/^\/publish$/, 'publish'],
    [/^\/cart$/, 'cart'],
    [/^\/orders$/, 'orders'],
    [/^\/profile$/, 'profile'],
    [/^\/user\/(\d+)$/, 'user', ['id']],
    [/^\/chat$/, 'chat'],
    [/^\/auction$/, 'auction'],
    [/^\/flash$/, 'flash'],
    [/^\/leaderboard$/, 'leaderboard'],
    [/^\/notifications$/, 'notifications'],
    [/^\/admin$/, 'admin'],
  ],
  current: 'home',

  parseHash() {
    const raw = location.hash.replace(/^#/, '') || '/';
    const [path, queryStr] = raw.split('?');
    const query = {};
    new URLSearchParams(queryStr || '').forEach((v, k) => query[k] = v);
    return { path, query };
  },

  async route() {
    const { path, query } = this.parseHash();
    let view = null, params = {}; 
    for (const [re, name, keys] of this.routes) {
      const m = path.match(re);
      if (m) {
        view = name;
        (keys || []).forEach((k, i) => params[k] = m[i + 1]);
        break;
      }
    }
    if (!view) { location.hash = '#/'; return; }
    this.current = view;
    Object.assign(params, query);
    // 切换导航高亮
    document.querySelectorAll('.main-nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === view
      || (view === 'product' && a.dataset.nav === 'market')
      || (view === 'user' && a.dataset.nav === 'leaderboard')));
    const app = document.getElementById('app');
    window.scrollTo({ top: 0 });
    try {
      await Views[view](app, params);
    } catch (e) {
      console.error(e);
      app.innerHTML = `<div class="empty"><span class="ico">💥</span><p>页面加载出错：${esc(e.message)}</p></div>`;
    }
  },

  renderUserArea() {
    const el = document.getElementById('user-area');
    if (!el) return;
    if (!Store.user) {
      el.innerHTML = `<button class="login-btn" id="do-login">登录 / 注册</button>`;
      el.querySelector('#do-login').onclick = () => Auth.open('login');
      return;
    }
    const u = Store.user;
    el.innerHTML = `
      <img class="avatar-sm" src="${esc(avatarOf(u))}" id="avatar-toggle">
      <div class="user-menu" id="user-menu">
        <div class="user-menu-head">
          <img src="${esc(avatarOf(u))}">
          <div><b>${esc(u.nickname)}</b><span>信用 ${u.credit_score} · ${u.role === 'admin' ? '管理员' : '用户'}</span></div>
        </div>
        <a href="#/profile">👤 个人中心</a>
        <a href="#/orders">📦 我的订单</a>
        <a href="#/profile" data-tab="favorites">💖 我的收藏</a>
        <a href="#/chat">💬 我的消息</a>
        <a href="#/notifications">🔔 通知中心</a>
        ${u.role === 'admin' ? '<a href="#/admin">👑 管理后台</a>' : ''}
        <button id="do-logout">🚪 退出登录</button>
      </div>`;
    const menu = el.querySelector('#user-menu');
    el.querySelector('#avatar-toggle').onclick = e => { e.stopPropagation(); menu.classList.toggle('show'); };
    document.addEventListener('click', () => menu.classList.remove('show'));
    el.querySelector('#do-logout').onclick = () => Store.logout(false);
    menu.querySelectorAll('a').forEach(a => a.onclick = () => menu.classList.remove('show'));
  },

  bindHeader() {
    document.getElementById('btn-publish').onclick = () => {
      if (Store.requireLogin()) location.hash = '#/publish';
    };
    document.getElementById('btn-cart').onclick = () => { if (Store.requireLogin()) location.hash = '#/cart'; };
    document.getElementById('btn-chat').onclick = () => { if (Store.requireLogin()) location.hash = '#/chat'; };
    document.getElementById('btn-notif').onclick = () => { if (Store.requireLogin()) location.hash = '#/notifications'; };
    document.getElementById('btn-flash-nav').onclick = () => location.hash = '#/flash';

    const search = document.getElementById('global-search');
    const sug = document.getElementById('search-suggest');
    let timer = null;
    search.addEventListener('input', () => {
      clearTimeout(timer);
      const q = search.value.trim();
      if (!q) { sug.classList.remove('show'); return; }
      timer = setTimeout(async () => {
        const r = await API.get('/api/search/suggest?q=' + encodeURIComponent(q));
        const list = r.code === 0 ? r.data.list : [];
        if (!list.length) { sug.classList.remove('show'); return; }
        sug.innerHTML = list.map(t => `<div>🔍 ${esc(t)}</div>`).join('');
        sug.classList.add('show');
        sug.querySelectorAll('div').forEach(d => d.onclick = () => {
          search.value = d.textContent.replace('🔍 ', '');
          sug.classList.remove('show');
          location.hash = '#/market?keyword=' + encodeURIComponent(search.value);
        });
      }, 220);
    });
    search.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        sug.classList.remove('show');
        location.hash = '#/market?keyword=' + encodeURIComponent(search.value.trim());
      }
    });
    document.addEventListener('click', e => { if (!e.target.closest('.search-box')) sug.classList.remove('show'); });
    search.addEventListener('focus', () => { if (sug.innerHTML) sug.classList.add('show'); });
  },

  async init() {
    initBackground();
    this.bindHeader();
    Bus.on('user', () => this.renderUserArea());
    Bus.on('login', () => { this.renderUserArea(); Store.refreshCounts(); });
    window.addEventListener('hashchange', () => this.route());
    await Store.init();
    this.renderUserArea();
    await this.route();
    const boot = document.getElementById('boot-screen');
    if (boot) { boot.classList.add('hide'); setTimeout(() => boot.remove(), 700); }
    // 定时刷新角标
    setInterval(() => { if (Store.user) Store.refreshCounts(); }, 60000);
  }
};
