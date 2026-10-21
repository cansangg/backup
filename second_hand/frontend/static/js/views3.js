/* ============================================================
   二手集市 · 页面视图 (Part 3: 用户主页/设置/聊天/管理后台)
   ============================================================ */
(function () {
  const { $, $$, esc, money, timeAgo, fmtTime, avatar, statusText, toast, modal, closeModal } = App;
  const V = Views;

  // ---------------- 用户主页 ----------------
  V.profile = async function (app, args) {
    const uid = args[0] || (App.state.user && App.state.user.id);
    if (!uid) { location.hash = '#/login'; return; }
    const r = await API.userProfile(uid);
    if (r.code !== 0) { app.innerHTML = `<div class="empty"><p>${esc(r.msg)}</p></div>`; return; }
    const u = r.data;
    const isMe = App.state.user && App.state.user.id === u.id;
    app.innerHTML = `
      <div class="profile-head">
        <img src="${avatar(u)}">
        <div class="profile-info">
          <h2>${esc(u.nickname || u.username)}${u.role === 'admin' ? '<span class="credit-badge">👑 管理员</span>' : ''}<span class="credit-badge">信用 ${u.credit}</span></h2>
          <div class="bio">${esc(u.bio || '这个人很懒，什么都没写~')}</div>
          <div class="profile-stats">
            <div><b>${u.stats.on_sale}</b><span>在售商品</span></div>
            <div><b>${u.stats.total_products}</b><span>发布总数</span></div>
            <div><b>${u.stats.sold}</b><span>成功交易</span></div>
            <div><b>${u.avg_rating}</b><span>平均评分</span></div>
          </div>
        </div>
        ${isMe ? `<button class="btn btn-ghost" onclick="location.hash='#/settings'">编辑资料</button>`
          : `<button class="btn btn-primary" onclick="Views.chatSeller(${u.id})">💬 私信</button>`}
      </div>
      <div class="section-title">🏪 TA 的在售商品</div>
      ${!u.products.length ? `<div class="empty"><div class="big">📦</div><p>暂无在售商品</p></div>`
        : `<div class="grid">${u.products.map((p, i) => V.productCard(p, i)).join('')}</div>`}
      <div class="section-title">⭐ 收到的评价</div>
      <div id="reviewBox"></div>
    `;
    const rv = await API.userReviews(uid);
    const box = $('#reviewBox');
    if (rv.code === 0 && rv.data.length) {
      box.innerHTML = rv.data.map(r => `
        <div class="list-item">
          <img src="${avatar({ avatar: r.avatar, username: r.nickname })}" style="width:48px;height:48px;border-radius:50%">
          <div class="list-body">
            <h4>${esc(r.nickname || '匿名')} <span style="color:#fbbf24">${'★'.repeat(r.rating)}</span></h4>
            <p style="color:#c3cbe8;font-size:14px;margin:6px 0">${esc(r.content)}</p>
            <div class="meta"><span>商品：${esc(r.product_title || '')}</span><span>${timeAgo(r.created_at)}</span></div>
          </div>
        </div>`).join('');
    } else box.innerHTML = `<div class="empty" style="padding:40px"><p>暂无评价</p></div>`;
  };

  // ---------------- 账号设置 ----------------
  V.settings = async function (app) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const u = App.state.user;
    app.innerHTML = `
      <div class="page-title">⚙️ 账号<span class="grad">设置</span></div>
      <div class="page-sub">管理你的个人资料与安全设置</div>
      <div class="form-card">
        <h3 style="margin-bottom:20px">个人资料</h3>
        <div class="form-row"><label>昵称</label><input id="sNick" value="${esc(u.nickname || '')}"></div>
        <div class="form-row"><label>头像链接</label><input id="sAvatar" value="${esc(u.avatar || '')}" placeholder="https://..."></div>
        <div class="form-grid">
          <div class="form-row"><label>邮箱</label><input id="sEmail" value="${esc(u.email || '')}"></div>
          <div class="form-row"><label>手机号</label><input id="sPhone" value="${esc(u.phone || '')}"></div>
        </div>
        <div class="form-row"><label>个人简介</label><textarea id="sBio" style="min-height:80px">${esc(u.bio || '')}</textarea></div>
        <button class="btn btn-primary" onclick="Views.saveProfile()">保存资料</button>

        <h3 style="margin:34px 0 20px">修改密码</h3>
        <div class="form-grid">
          <div class="form-row"><label>原密码</label><input id="sOld" type="password"></div>
          <div class="form-row"><label>新密码</label><input id="sNew" type="password" placeholder="至少 6 位"></div>
        </div>
        <button class="btn btn-ghost" onclick="Views.savePassword()">修改密码</button>
      </div>
    `;
  };

  V.saveProfile = async function () {
    const d = {
      nickname: $('#sNick').value.trim(),
      avatar: $('#sAvatar').value.trim(),
      email: $('#sEmail').value.trim(),
      phone: $('#sPhone').value.trim(),
      bio: $('#sBio').value.trim(),
    };
    const r = await API.updateProfile(d);
    if (r.code === 0) { toast('资料已更新', 'success'); await App.loadUser(); }
    else toast(r.msg, 'error');
  };

  V.savePassword = async function () {
    const o = $('#sOld').value, n = $('#sNew').value;
    if (!o || !n) return toast('请填写完整', 'error');
    const r = await API.changePassword(o, n);
    if (r.code === 0) { toast('密码修改成功', 'success'); $('#sOld').value = ''; $('#sNew').value = ''; }
    else toast(r.msg, 'error');
  };

  // ---------------- 聊天 ----------------
  V.chat = async function (app, args, params) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const peerParam = params.query.peer ? parseInt(params.query.peer) : null;
    const productParam = params.query.product ? parseInt(params.query.product) : 0;
    app.innerHTML = `
      <div class="page-title">💬 消息<span class="grad">中心</span></div>
      <div class="page-sub">与买家卖家实时沟通</div>
      <div class="chat-layout">
        <div class="chat-side">
          <div class="chat-side-head">💬 会话列表</div>
          <div class="conv-list" id="convList"></div>
        </div>
        <div class="chat-main" id="chatMain">
          <div class="chat-empty"><div class="big">💬</div><p>选择一个会话开始聊天</p></div>
        </div>
      </div>
    `;
    await V.loadConversations();
    if (peerParam) V.openChat(peerParam, productParam);
  };

  V.loadConversations = async function () {
    const r = await API.conversations();
    const list = r.code === 0 ? r.data : [];
    const box = $('#convList');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = `<div class="empty" style="padding:40px 16px"><div class="big" style="font-size:44px">📭</div><p style="font-size:13px">暂无会话</p></div>`;
      return;
    }
    box.innerHTML = list.map(c => `
      <div class="conv-item ${App.state.currentChatPeer === c.peer.id ? 'active' : ''}" onclick="Views.openChat(${c.peer.id})">
        <img src="${avatar(c.peer)}">
        <div class="conv-body">
          <b>${esc(c.peer.nickname || '用户')}</b>
          <p>${esc(c.last_message)}</p>
        </div>
        ${c.unread > 0 ? `<span class="conv-unread">${c.unread}</span>` : ''}
      </div>`).join('');
  };

  V.openChat = async function (peerId, productId) {
    App.state.currentChatPeer = peerId;
    const r = await API.chatHistory(peerId);
    const msgs = r.code === 0 ? r.data : [];
    const peer = await API.userProfile(peerId);
    const pu = peer.code === 0 ? peer.data : { id: peerId, nickname: '用户' };
    const main = $('#chatMain');
    main.innerHTML = `
      <div class="chat-head">
        <img src="${avatar(pu)}">
        <div>
          <b>${esc(pu.nickname || '用户')}</b>
          <div class="online">在线</div>
        </div>
        <button class="btn btn-ghost btn-sm" style="margin-left:auto" onclick="location.hash='#/profile/${peerId}'">查看主页</button>
      </div>
      <div class="chat-msgs" id="chatMsgs"></div>
      <div class="chat-input">
        <input id="chatInput" placeholder="输入消息，回车发送..." onkeydown="if(event.key==='Enter')Views.sendMsg()">
        <button onclick="Views.sendMsg()">发送</button>
      </div>
    `;
    const box = $('#chatMsgs');
    if (!msgs.length) {
      box.innerHTML = `<div class="chat-empty" style="flex:1"><div class="big">👋</div><p>开始你们的对话吧</p></div>`;
    } else {
      box.innerHTML = msgs.map(m => V.msgHtml(m, m.sender_id === App.state.user.id)).join('');
    }
    box.scrollTop = box.scrollHeight;
    V.loadConversations();
    App.refreshBadges();
    if (productId) {
      const p = await API.product(productId);
      if (p.code === 0) {
        $('#chatInput').value = `你好，我对「${p.data.title}」很感兴趣，还在吗？`;
      }
    }
  };

  V.msgHtml = function (m, isMe) {
    return `<div class="msg ${isMe ? 'me' : 'other'}">${esc(m.content)}<span class="msg-time">${fmtTime(m.created_at)}</span></div>`;
  };

  V.appendMessage = function (m, isMe) {
    const box = $('#chatMsgs');
    if (!box) return;
    const empty = box.querySelector('.chat-empty');
    if (empty) empty.remove();
    box.insertAdjacentHTML('beforeend', V.msgHtml(m, isMe));
    box.scrollTop = box.scrollHeight;
  };

  V.sendMsg = async function () {
    const input = $('#chatInput');
    const content = input.value.trim();
    if (!content) return;
    const peer = App.state.currentChatPeer;
    input.value = '';
    if (App.state.socket && App.state.socket.connected) {
      App.state.socket.emit('send_message', { token: API.getToken(), receiver_id: peer, content });
    } else {
      const r = await API.chatSend(peer, content);
      if (r.code === 0) V.appendMessage(r.data, true);
      else toast(r.msg, 'error');
    }
  };

  // ---------------- 管理后台 ----------------
  V.admin = async function (app, args, params) {
    if (!App.state.user || App.state.user.role !== 'admin') {
      app.innerHTML = `<div class="empty"><div class="big">🔒</div><h3>需要管理员权限</h3></div>`;
      return;
    }
    const tab = params.query.tab || 'dashboard';
    app.innerHTML = `
      <div class="page-title">👑 管理<span class="grad">后台</span></div>
      <div class="page-sub">平台数据总览与运营管理</div>
      <div class="admin-tabs">
        ${[['dashboard', '📊 数据看板'], ['users', '👥 用户管理'], ['products', '📦 商品管理'], ['orders', '🧾 订单管理'], ['broadcast', '📢 发布公告']]
          .map(([k, l]) => `<button class="admin-tab ${tab === k ? 'active' : ''}" onclick="Views.setQuery({tab:'${k}'})">${l}</button>`).join('')}
      </div>
      <div id="adminBody"></div>
    `;
    const body = $('#adminBody');
    if (tab === 'dashboard') await V.adminDashboard(body);
    else if (tab === 'users') await V.adminUsers(body);
    else if (tab === 'products') await V.adminProducts(body);
    else if (tab === 'orders') await V.adminOrders(body);
    else if (tab === 'broadcast') V.adminBroadcast(body);
  };

  V.adminDashboard = async function (body) {
    const r = await API.adminStats();
    if (r.code !== 0) { body.innerHTML = `<p>${esc(r.msg)}</p>`; return; }
    const s = r.data;
    const maxAmt = Math.max(1, ...s.trend.map(t => t.amt));
    const totalCat = s.categories.reduce((a, b) => a + b.c, 0) || 1;
    body.innerHTML = `
      <div class="stat-grid">
        <div class="stat-card"><div class="ico">👥</div><div class="val">${s.users}</div><div class="lbl">注册用户</div></div>
        <div class="stat-card"><div class="ico">📦</div><div class="val">${s.products}</div><div class="lbl">商品总数</div></div>
        <div class="stat-card"><div class="ico">🛒</div><div class="val">${s.orders}</div><div class="lbl">订单总数</div></div>
        <div class="stat-card"><div class="ico">💰</div><div class="val">¥${money(s.gmv)}</div><div class="lbl">平台 GMV</div></div>
        <div class="stat-card"><div class="ico">💬</div><div class="val">${s.messages}</div><div class="lbl">聊天消息</div></div>
        <div class="stat-card"><div class="ico">⭐</div><div class="val">${s.reviews}</div><div class="lbl">评价数量</div></div>
        <div class="stat-card"><div class="ico">🔥</div><div class="val">${s.on_sale}</div><div class="lbl">在售商品</div></div>
        <div class="stat-card"><div class="ico">⚡</div><div class="val">${s.redis_keys}</div><div class="lbl">Redis 键数</div></div>
      </div>
      <div class="section-title">📈 近 7 天订单趋势</div>
      <div class="bar-chart">
        ${s.trend.length ? s.trend.map(t => `
          <div class="bar" style="height:${Math.max(6, (t.amt / maxAmt) * 100)}%">
            <b>${t.c}</b><span>${t.d.slice(5)}</span>
          </div>`).join('') : '<div style="margin:auto;color:var(--txt-dim)">暂无数据</div>'}
      </div>
      <div class="section-title">🗂️ 分类商品分布</div>
      <div class="table-wrap">
        <table><thead><tr><th>分类</th><th>商品数</th><th>占比</th></tr></thead><tbody>
          ${s.categories.map(c => {
            const pct = Math.round(c.c / totalCat * 100);
            return `<tr><td>${esc(c.name)}</td><td>${c.c}</td>
              <td><div style="display:flex;align-items:center;gap:10px"><div style="flex:1;height:8px;background:rgba(255,255,255,.08);border-radius:4px;overflow:hidden;max-width:200px"><div style="width:${pct}%;height:100%;background:var(--grad)"></div></div><span>${pct}%</span></div></td></tr>`;
          }).join('')}
        </tbody></table>
      </div>
    `;
  };

  V.adminUsers = async function (body) {
    const r = await API.adminUsers(1);
    if (r.code !== 0) { body.innerHTML = `<p>${esc(r.msg)}</p>`; return; }
    body.innerHTML = `
      <div class="table-wrap">
        <table><thead><tr><th>ID</th><th>用户</th><th>昵称</th><th>余额</th><th>信用</th><th>角色</th><th>状态</th><th>操作</th></tr></thead><tbody>
          ${r.data.list.map(u => `
            <tr>
              <td>${u.id}</td>
              <td><div style="display:flex;align-items:center;gap:8px"><img src="${avatar(u)}" style="width:28px;height:28px;border-radius:50%">${esc(u.username)}</div></td>
              <td>${esc(u.nickname)}</td>
              <td style="color:#fbbf24">¥${money(u.balance)}</td>
              <td>${u.credit}</td>
              <td>${u.role === 'admin' ? '👑 管理员' : '普通用户'}</td>
              <td><span class="status-pill ${u.status ? 'st-completed' : 'st-cancelled'}">${u.status ? '正常' : '禁用'}</span></td>
              <td>
                <button class="btn btn-ghost btn-sm" onclick="Views.adminToggleUser(${u.id},${u.status ? 0 : 1})">${u.status ? '禁用' : '启用'}</button>
                <button class="btn btn-ghost btn-sm" onclick="Views.adminSetRole(${u.id},'${u.role === 'admin' ? 'user' : 'admin'}')">${u.role === 'admin' ? '降为用户' : '设为管理员'}</button>
              </td>
            </tr>`).join('')}
        </tbody></table>
      </div>
    `;
  };

  V.adminToggleUser = async function (id, s) {
    const r = await API.adminToggleUser(id, s);
    if (r.code === 0) { toast('已更新', 'success'); V.adminUsers($('#adminBody')); }
    else toast(r.msg, 'error');
  };
  V.adminSetRole = async function (id, role) {
    const r = await API.adminSetRole(id, role);
    if (r.code === 0) { toast('已更新角色', 'success'); V.adminUsers($('#adminBody')); }
    else toast(r.msg, 'error');
  };

  V.adminProducts = async function (body) {
    const r = await API.adminProducts(1);
    if (r.code !== 0) { body.innerHTML = `<p>${esc(r.msg)}</p>`; return; }
    body.innerHTML = `
      <div class="table-wrap">
        <table><thead><tr><th>ID</th><th>商品</th><th>卖家</th><th>分类</th><th>价格</th><th>状态</th><th>精选</th><th>操作</th></tr></thead><tbody>
          ${r.data.list.map(p => `
            <tr>
              <td>${p.id}</td>
              <td><div style="display:flex;align-items:center;gap:8px"><img src="${esc(p.cover)}" style="width:36px;height:36px;border-radius:8px;object-fit:cover"><span style="max-width:220px;overflow:hidden;text-overflow:ellipsis;display:inline-block">${esc(p.title)}</span></div></td>
              <td>${esc(p.seller_name || '')}</td>
              <td>${esc(p.category_name || '')}</td>
              <td style="color:#fbbf24">¥${money(p.price)}</td>
              <td><span class="status-pill st-${p.status}">${statusText[p.status] || p.status}</span></td>
              <td>${p.is_featured ? '⭐' : '—'}</td>
              <td>
                <button class="btn btn-ghost btn-sm" onclick="Views.adminFeature(${p.id},${p.is_featured ? 0 : 1})">${p.is_featured ? '取消精选' : '设为精选'}</button>
                <button class="btn btn-ghost btn-sm" onclick="location.hash='#/product/${p.id}'">查看</button>
              </td>
            </tr>`).join('')}
        </tbody></table>
      </div>
    `;
  };
  V.adminFeature = async function (id, f) {
    const r = await API.adminFeature(id, f);
    if (r.code === 0) { toast('已更新', 'success'); V.adminProducts($('#adminBody')); }
    else toast(r.msg, 'error');
  };

  V.adminOrders = async function (body) {
    const r = await API.adminOrders(1);
    if (r.code !== 0) { body.innerHTML = `<p>${esc(r.msg)}</p>`; return; }
    body.innerHTML = `
      <div class="table-wrap">
        <table><thead><tr><th>ID</th><th>订单号</th><th>商品</th><th>买家</th><th>卖家</th><th>金额</th><th>状态</th><th>时间</th></tr></thead><tbody>
          ${r.data.list.map(o => `
            <tr>
              <td>${o.id}</td>
              <td style="font-size:12px">${esc(o.order_no)}</td>
              <td style="max-width:200px;overflow:hidden;text-overflow:ellipsis">${esc(o.product_title || '')}</td>
              <td>${esc(o.buyer_name || '')}</td>
              <td>${esc(o.seller_name || '')}</td>
              <td style="color:#fbbf24">¥${money(o.amount)}</td>
              <td><span class="status-pill st-${o.status}">${statusText[o.status] || o.status}</span></td>
              <td style="font-size:12px">${fmtTime(o.created_at)}</td>
            </tr>`).join('')}
        </tbody></table>
      </div>
    `;
  };

  V.adminBroadcast = function (body) {
    body.innerHTML = `
      <div class="form-card">
        <h3 style="margin-bottom:20px">📢 发布全站公告</h3>
        <div class="form-row"><label>公告标题</label><input id="bcTitle" value="系统公告"></div>
        <div class="form-row"><label>公告内容</label><textarea id="bcContent" placeholder="输入要发送给所有用户的内容..."></textarea></div>
        <button class="btn btn-primary" onclick="Views.doBroadcast()">发送公告</button>
      </div>
    `;
  };
  V.doBroadcast = async function () {
    const title = $('#bcTitle').value.trim();
    const content = $('#bcContent').value.trim();
    if (!content) return toast('请输入公告内容', 'error');
    const r = await API.adminBroadcast(title, content);
    if (r.code === 0) { toast(`公告已发送给 ${r.data.count} 位用户`, 'success'); $('#bcContent').value = ''; }
    else toast(r.msg, 'error');
  };
})();
