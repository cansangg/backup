/* ============================================================
   页面视图（二）：购物车 / 订单 / 个人中心 / 聊天 / 竞拍 / 秒杀 / 排行榜 / 通知
   ============================================================ */

/* 通用倒计时 */
function startCountdowns(root) {
  if (Views._cdTimer) clearInterval(Views._cdTimer);
  const tick = () => {
    root.querySelectorAll('[data-end]').forEach(el => {
      let end = parseInt(el.dataset.end);
      const left = end - Math.floor(Date.now() / 1000);
      el.textContent = countdownText(left);
      if (left <= 0) el.textContent = '已结束';
    });
  };
  tick();
  Views._cdTimer = setInterval(tick, 1000);
}

function statusPill(s) {
  const map = { pending: '待付款', paid: '待发货', shipped: '已发货', completed: '已完成', cancelled: '已取消', refunded: '已退款' };
  return `<span class="status-pill s-${s}">${map[s] || s}</span>`;
}

/* ---------------- 购物车 ---------------- */
Views.cart = async function (app) {
  if (!Store.requireLogin()) { app.innerHTML = emptyState('🔐', '登录后查看购物车'); return; }
  const render = async () => {
    const r = await API.get('/api/cart');
    if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg); return; }
    const { list, total, count } = r.data;
    app.innerHTML = `
      <div class="page-head"><div><div class="page-title">我的<span>购物车</span></div>
        <div class="page-sub">共 ${count} 件商品</div></div>
        ${count ? '<button class="btn btn-sm" id="c-clear">🗑 清空</button>' : ''}</div>
      ${count ? `<div class="cart-layout">
        <div id="c-list">${list.map(it => `
          <div class="cart-item">
            <a href="#/product/${it.id}"><img src="${esc(it.images[0] || '')}"></a>
            <div class="info">
              <a href="#/product/${it.id}" class="nm">${esc(it.title)}</a>
              <div style="color:var(--muted);font-size:12px;margin-top:5px">${esc(it.seller_name || '')} · ${esc(it.item_condition || '')}</div>
              <div class="price" style="font-size:18px;margin-top:6px">${money(it.price)}</div>
            </div>
            <div class="qty" data-id="${it.cart_id}">
              <button data-d>−</button><span>${it.quantity}</span><button data-i>＋</button>
            </div>
            <button class="icon-btn" data-del="${it.cart_id}" title="移除">✕</button>
          </div>`).join('')}</div>
        <div class="summary">
          <h3 style="margin-bottom:16px">结算</h3>
          <div class="line"><span>商品件数</span><span>${count}</span></div>
          <div class="line"><span>商品金额</span><span>${money(total)}</span></div>
          <div class="line" style="border-top:1px dashed var(--line);padding-top:12px"><span>应付总额</span></div>
          <div class="total">${money(total)}</div>
          <div class="form-row" style="margin-top:16px"><label>收货地址</label>
            <textarea class="input" id="c-addr" style="min-height:70px" placeholder="请填写详细收货地址"></textarea></div>
          <button class="btn btn-grad btn-block" id="c-checkout" style="margin-top:10px">提交订单</button>
        </div>
      </div>` : emptyState('🛒', '购物车还是空的，去市场逛逛吧～', '<a class="btn btn-grad" href="#/market" style="margin-top:16px">去逛逛</a>')}`;

    app.querySelectorAll('.qty').forEach(q => {
      q.querySelector('[data-d]').onclick = async () => {
        const s = q.querySelector('span'); const v = Math.max(1, +s.textContent - 1);
        await API.put('/api/cart/' + q.dataset.id, { quantity: v }); render();
      };
      q.querySelector('[data-i]').onclick = async () => {
        const s = q.querySelector('span'); const v = +s.textContent + 1;
        await API.put('/api/cart/' + q.dataset.id, { quantity: v }); render();
      };
    });
    app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
      await API.del('/api/cart/' + b.dataset.del); render(); Store.refreshCounts();
    });
    const clr = app.querySelector('#c-clear');
    if (clr) clr.onclick = () => UI.confirm('确定清空购物车吗？', async () => {
      await API.del('/api/cart'); render(); Store.refreshCounts();
    });
    const ck = app.querySelector('#c-checkout');
    if (ck) ck.onclick = async () => {
      const address = app.querySelector('#c-addr').value.trim();
      if (!address) return UI.err('请填写收货地址');
      const ids = list.map(it => it.cart_id);
      const res = await API.post('/api/orders', { cart_ids: ids, address });
      if (res.code !== 0) return UI.err(res.msg);
      UI.ok('下单成功，请在订单中付款');
      Store.refreshCounts();
      location.hash = '#/orders';
    };
  };
  render();
};

/* ---------------- 订单 ---------------- */
Views.orders = async function (app, params) {
  if (!Store.requireLogin()) { app.innerHTML = emptyState('🔐', '登录后查看订单'); return; }
  let role = (params && params.role === 'seller') ? 'seller' : 'buyer';
  let status = (params && params.status) || '';

  const render = async () => {
    const r = await API.get(`/api/orders?role=${role}&status=${status}`);
    if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg); return; }
    const { list, counts } = r.data;
    app.innerHTML = `
      <div class="page-head"><div><div class="page-title">我的<span>订单</span></div>
        <div class="page-sub">管理你的买入与卖出记录</div></div></div>
      <div class="tabs">
        <button data-role="buyer" class="${role === 'buyer' ? 'on' : ''}">我买到的 (${counts.pending + counts.paid + counts.shipped + counts.completed})</button>
        <button data-role="seller" class="${role === 'seller' ? 'on' : ''}">我卖出的</button>
      </div>
      <div class="filterbar">
        ${[['', '全部'], ['pending', '待付款'], ['paid', '待发货'], ['shipped', '已发货'], ['completed', '已完成'], ['cancelled', '已取消'], ['refunded', '已退款']]
        .map(([v, t]) => `<button class="btn btn-sm ${status === v ? 'btn-grad' : ''}" data-st="${v}">${t}</button>`).join('')}
      </div>
      <div id="o-list">${list.length ? list.map(o => `
        <div class="order-card">
          <div class="order-head">
            <span>订单号 ${esc(o.order_no)} · ${fmtTime(o.created_at)}</span>
            <span>${role === 'buyer' ? '卖家' : '买家'}：${esc(o.peer_name || '')}</span>
            ${statusPill(o.status)}
          </div>
          <div class="order-body">
            <img src="${esc(o.image || '/api/img/e.svg?e=%F0%9F%93%A6')}">
            <div class="info">
              <b style="font-size:14.5px">${esc(o.title)}</b>
              <div style="color:var(--muted);font-size:12.5px;margin-top:6px">数量 ×${o.quantity}</div>
              <div class="price" style="font-size:20px;margin-top:6px">${money(o.total_amount)}</div>
            </div>
          </div>
          <div class="order-actions">
            <button class="btn btn-sm" data-detail="${o.id}">订单详情</button>
            ${role === 'buyer' && o.status === 'pending' ? `<button class="btn btn-sm btn-grad" data-act="pay" data-id="${o.id}">立即付款</button>` : ''}
            ${role === 'seller' && o.status === 'paid' ? `<button class="btn btn-sm btn-cyan" data-act="ship" data-id="${o.id}">发货</button>` : ''}
            ${role === 'buyer' && o.status === 'shipped' ? `<button class="btn btn-sm btn-ok" data-act="receive" data-id="${o.id}">确认收货</button>` : ''}
            ${role === 'buyer' && o.status === 'completed' && !o.reviewed ? `<button class="btn btn-sm btn-grad" data-review="${o.id}">评价</button>` : ''}
            ${(o.status === 'pending') ? `<button class="btn btn-sm btn-danger" data-act="cancel" data-id="${o.id}">取消订单</button>` : ''}
            ${(o.status === 'paid' || o.status === 'shipped') ? `<button class="btn btn-sm" data-act="refund" data-id="${o.id}">申请退款</button>` : ''}
            ${role === 'buyer' && o.status === 'completed' ? `<button class="btn btn-sm btn-cyan" data-buy-again="${o.product_id}">再逛逛</button>` : ''}
          </div>
        </div>`).join('') : emptyState('📦', '暂无相关订单', '<a class="btn btn-grad" href="#/market" style="margin-top:16px">去购物</a>')}</div>`;

    app.querySelectorAll('[data-role]').forEach(b => b.onclick = () => { role = b.dataset.role; render(); });
    app.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { status = b.dataset.st; render(); });
    app.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const map = { pay: '确认付款吗？', ship: '确认已发货？', receive: '确认收货？交易将完成。', cancel: '确定取消订单吗？', refund: '确定申请退款吗？' };
      UI.confirm(map[b.dataset.act] || '确认操作？', async () => {
        const r2 = await API.put(`/api/orders/${b.dataset.id}/status`, { action: b.dataset.act });
        if (r2.code !== 0) return UI.err(r2.msg);
        UI.ok(r2.msg); render(); Store.refreshCounts();
      });
    });
    app.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => Views.orderDetail(b.dataset.detail));
    app.querySelectorAll('[data-review]').forEach(b => b.onclick = () => Views.reviewModal(b.dataset.review, render));
    app.querySelectorAll('[data-buy-again]').forEach(b => b.onclick = () => location.hash = '#/product/' + b.dataset.buyAgain);
  };
  render();
};

Views.orderDetail = async function (id) {
  const r = await API.get('/api/orders/' + id);
  if (r.code !== 0) return UI.err(r.msg);
  const o = r.data;
  const steps = [['pending', '下单'], ['paid', '付款'], ['shipped', '发货'], ['completed', '完成']];
  const orderIdx = { pending: 0, paid: 1, shipped: 2, completed: 3, cancelled: -1, refunded: -1 }[o.status];
  const body = `
    <div style="display:flex;gap:14px;align-items:center;margin-bottom:16px">
      <img src="${esc(o.image || '')}" style="width:84px;height:84px;border-radius:14px;object-fit:cover">
      <div><b>${esc(o.title)}</b><div class="price" style="font-size:22px;margin-top:6px">${money(o.total_amount)}</div></div>
    </div>
    ${orderIdx >= 0 ? `<div class="timeline">${steps.map((s, i) => `<div class="tl-step ${i <= orderIdx ? 'done' : ''}">
      <div class="dot">${i <= orderIdx ? '✓' : ''}</div>${s[1]}</div>`).join('')}</div>`
      : `<div style="text-align:center;padding:14px;color:#fca5a5">订单状态：${statusPill(o.status)}</div>`}
    <div class="glass card" style="margin-top:6px">
      <div class="line" style="display:flex;justify-content:space-between;margin:8px 0"><span style="color:var(--muted)">订单编号</span><span>${esc(o.order_no)}</span></div>
      <div class="line" style="display:flex;justify-content:space-between;margin:8px 0"><span style="color:var(--muted)">买家</span><span>${esc(o.buyer_name || '')}</span></div>
      <div class="line" style="display:flex;justify-content:space-between;margin:8px 0"><span style="color:var(--muted)">卖家</span><span>${esc(o.seller_name || '')}</span></div>
      <div class="line" style="display:flex;justify-content:space-between;margin:8px 0"><span style="color:var(--muted)">收货地址</span><span style="max-width:60%;text-align:right">${esc(o.address)}</span></div>
      <div class="line" style="display:flex;justify-content:space-between;margin:8px 0"><span style="color:var(--muted)">下单时间</span><span>${o.created_at || ''}</span></div>
      ${o.remark ? `<div class="line" style="display:flex;justify-content:space-between;margin:8px 0"><span style="color:var(--muted)">买家留言</span><span>${esc(o.remark)}</span></div>` : ''}
    </div>
    ${o.review ? `<div class="review-item" style="margin-top:14px"><div class="head"><b>我的评价</b><span class="stars">${stars(o.review.rating)}</span></div><p>${esc(o.review.content)}</p></div>` : ''}`;
  UI.modal('订单详情', body, { wide: false });
};

Views.reviewModal = function (orderId, onDone) {
  let rating = 5;
  const body = `<div class="form-row"><label>评分</label>
      <div id="rv-stars" style="font-size:34px;cursor:pointer;letter-spacing:6px">${stars(5)}</div></div>
    <div class="form-row"><label>评价内容</label>
      <textarea class="input" id="rv-content" placeholder="说说这次交易的体验吧～"></textarea></div>
    <button class="btn btn-grad btn-block" id="rv-submit">提交评价</button>`;
  UI.modal('评价本次交易', body, { onMount: (mask, close) => {
    const st = mask.querySelector('#rv-stars');
    st.onclick = e => {
      const rect = st.getBoundingClientRect();
      rating = Math.min(5, Math.max(1, Math.ceil((e.clientX - rect.left) / rect.width * 5)));
      st.textContent = stars(rating);
    };
    mask.querySelector('#rv-submit').onclick = async () => {
      const r = await API.post(`/api/orders/${orderId}/review`, { rating, content: mask.querySelector('#rv-content').value });
      if (r.code !== 0) return UI.err(r.msg);
      UI.ok('评价成功'); close(); onDone && onDone();
    };
  }});
};

/* ---------------- 个人中心 ---------------- */
Views.profile = async function (app) {
  if (!Store.requireLogin()) { app.innerHTML = emptyState('🔐', '请先登录'); return; }
  const r = await API.get('/api/auth/me');
  if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg); return; }
  const { user, stats } = r.data;
  Store.setUser(user, stats);
  let tab = 'products';
  const products = await API.get('/api/my/products');
  const plist = products.code === 0 ? products.data.list : [];

  app.innerHTML = `
    <div class="profile-head">
      <img class="big" src="${esc(avatarOf(user))}">
      <div style="flex:1;position:relative">
        <h2>${esc(user.nickname)} <span class="chip" style="font-size:11px">${user.role === 'admin' ? '👑 管理员' : '普通用户'}</span></h2>
        <div class="bio">${esc(user.bio || '这个人很低调～')}</div>
        <div style="margin-top:10px;font-size:13px;color:rgba(255,255,255,.85)">
          💰 余额 ${money(stats.balance)} · ⭐ 信用 ${user.credit_score} · 📍 ${esc(user.location || '未知')}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <button class="btn btn-sm btn-grad" id="pf-recharge">＋ 充值</button>
        <button class="btn btn-sm" id="pf-edit">✏️ 编辑资料</button>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat-card"><b>${stats.products}</b><span>发布商品</span></div>
      <div class="stat-card"><b>${stats.favorites}</b><span>我的收藏</span></div>
      <div class="stat-card"><b>${stats.buy_orders}</b><span>买入订单</span></div>
      <div class="stat-card"><b>${stats.sell_orders}</b><span>卖出订单</span></div>
      <div class="stat-card"><b>${stats.avg_rating}</b><span>平均评分</span></div>
      <div class="stat-card"><b>${stats.followers}</b><span>粉丝</span></div>
    </div>
    <div class="tabs">
      <button data-t="products" class="on">我的发布</button>
      <button data-t="favorites">我的收藏</button>
      <button data-t="history">浏览足迹</button>
      <button data-t="wallet">我的钱包</button>
    </div>
    <div id="pf-content"></div>`;

  const content = app.querySelector('#pf-content');
  const renderTab = async () => {
    app.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    if (tab === 'products') {
      content.innerHTML = plist.length ? `<div class="grid">${plist.map(p => `
        <div style="position:relative">${productCard(p)}
          <div style="display:flex;gap:6px;margin-top:8px">
            <button class="btn btn-sm btn-cyan" data-edit="${p.id}" style="flex:1">编辑</button>
            <button class="btn btn-sm btn-danger" data-del="${p.id}" style="flex:1">下架</button>
          </div></div>`).join('')}</div>`
        : emptyState('📦', '还没有发布商品', '<a class="btn btn-grad" href="#/publish" style="margin-top:16px">去发布</a>');
      bindProductGrid(content);
      content.querySelectorAll('[data-del]').forEach(b => b.onclick = () => UI.confirm('确定下架该商品吗？', async () => {
        const res = await API.del('/api/products/' + b.dataset.del);
        if (res.code === 0) { UI.ok('已下架'); Views.profile(app); } else UI.err(res.msg);
      }));
      content.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => Views.editProduct(b.dataset.edit, () => Views.profile(app)));
    } else if (tab === 'favorites') {
      const res = await API.get('/api/favorites');
      const list = res.code === 0 ? res.data.list : [];
      content.innerHTML = list.length ? `<div class="grid">${list.map(productCard).join('')}</div>` : emptyState('💖', '还没有收藏任何商品');
      bindProductGrid(content);
    } else if (tab === 'history') {
      const res = await API.get('/api/history');
      const list = res.code === 0 ? res.data.list : [];
      content.innerHTML = list.length ? `<div class="grid">${list.map(productCard).join('')}</div>` : emptyState('👣', '暂无浏览记录');
      bindProductGrid(content);
    } else {
      const res = await API.get('/api/users/me/wallet');
      const d = res.code === 0 ? res.data : { balance: 0, list: [] };
      content.innerHTML = `
        <div class="glass card" style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px">
          <div><div style="color:var(--muted);font-size:13px">账户余额</div>
            <div class="price-big" style="font-size:34px">${money(d.balance)}</div></div>
          <button class="btn btn-grad" id="w-recharge">＋ 立即充值</button>
        </div>
        <div class="tbl-wrap"><table class="table">
          <thead><tr><th>时间</th><th>类型</th><th>金额</th><th>余额</th><th>备注</th></tr></thead>
          <tbody>${d.list.map(t => `<tr><td>${t.created_at}</td><td>${esc(t.type)}</td>
            <td style="color:${t.amount >= 0 ? '#86efac' : '#fca5a5'};font-weight:700">${t.amount >= 0 ? '+' : ''}${money(t.amount)}</td>
            <td>${money(t.balance_after)}</td><td>${esc(t.remark)}</td></tr>`).join('')
          || '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:30px">暂无交易记录</td></tr>'}</tbody>
        </table></div>`;
      const wr = content.querySelector('#w-recharge'); if (wr) wr.onclick = rechargeModal;
    }
  };
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; renderTab(); });
  app.querySelector('#pf-recharge').onclick = rechargeModal;
  app.querySelector('#pf-edit').onclick = () => editProfileModal(user);
  renderTab();
};

function rechargeModal() {
  const body = `<div class="form-row"><label>充值金额 (¥)</label>
      <input class="input" id="rc-amt" type="number" placeholder="请输入金额" value="100"></div>
    <div style="display:flex;gap:8px;margin-bottom:16px">
      ${[50, 100, 500, 1000, 5000].map(v => `<button class="btn btn-sm" data-v="${v}">¥${v}</button>`).join('')}</div>
    <button class="btn btn-grad btn-block" id="rc-go">确认充值</button>`;
  UI.modal('账户充值', body, { onMount: (mask, close) => {
    mask.querySelectorAll('[data-v]').forEach(b => b.onclick = () => mask.querySelector('#rc-amt').value = b.dataset.v);
    mask.querySelector('#rc-go').onclick = async () => {
      const amount = parseFloat(mask.querySelector('#rc-amt').value);
      if (!(amount > 0)) return UI.err('请输入正确金额');
      const r = await API.post('/api/users/me/recharge', { amount });
      if (r.code !== 0) return UI.err(r.msg);
      UI.ok(r.msg); close();
      if (Store.user) Store.user.balance = r.data.balance;
      Bus.emit('login');
      if (location.hash.startsWith('#/profile')) Views.profile(qs('#app'));
    };
  }});
}

function editProfileModal(user) {
  const body = `<div class="form-row"><label>昵称</label><input class="input" id="ep-nick" value="${esc(user.nickname)}"></div>
    <div class="form-row"><label>头像地址</label><input class="input" id="ep-avatar" value="${esc(user.avatar)}"></div>
    <div class="form-row"><label>所在地</label><input class="input" id="ep-loc" value="${esc(user.location || '')}"></div>
    <div class="form-row"><label>个人简介</label><textarea class="input" id="ep-bio">${esc(user.bio || '')}</textarea></div>
    <button class="btn btn-grad btn-block" id="ep-go">保存</button>`;
  UI.modal('编辑资料', body, { onMount: (mask, close) => {
    mask.querySelector('#ep-go').onclick = async () => {
      const r = await API.put('/api/users/me', {
        nickname: mask.querySelector('#ep-nick').value,
        avatar: mask.querySelector('#ep-avatar').value,
        location: mask.querySelector('#ep-loc').value,
        bio: mask.querySelector('#ep-bio').value,
      });
      if (r.code !== 0) return UI.err(r.msg);
      UI.ok('资料已更新'); close();
      Store.init(); Views.profile(qs('#app'));
    };
  }});
}

Views.editProduct = async function (id, onDone) {
  const r = await API.get('/api/products/' + id);
  if (r.code !== 0) return UI.err(r.msg);
  const p = r.data;
  const cats = await API.get('/api/categories');
  const body = `<div class="form-row"><label>标题</label><input class="input" id="ep2-title" value="${esc(p.title)}"></div>
    <div class="form-grid">
      <div class="form-row"><label>价格</label><input class="input" id="ep2-price" type="number" value="${p.price}"></div>
      <div class="form-row"><label>库存</label><input class="input" id="ep2-stock" type="number" value="${p.stock}"></div>
    </div>
    <div class="form-grid">
      <div class="form-row"><label>分类</label><select class="input" id="ep2-cat">
        ${cats.data.list.map(c => `<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}</select></div>
      <div class="form-row"><label>成色</label><select class="input" id="ep2-cond">
        ${['全新', '几乎全新', '轻微使用', '明显使用'].map(c => `<option ${c === p.item_condition ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    </div>
    <div class="form-row"><label>描述</label><textarea class="input" id="ep2-desc">${esc(p.description)}</textarea></div>
    <button class="btn btn-grad btn-block" id="ep2-go">保存修改</button>`;
  UI.modal('编辑商品', body, { onMount: (mask, close) => {
    mask.querySelector('#ep2-go').onclick = async () => {
      const res = await API.put('/api/products/' + id, {
        title: mask.querySelector('#ep2-title').value,
        price: parseFloat(mask.querySelector('#ep2-price').value),
        stock: parseInt(mask.querySelector('#ep2-stock').value),
        category_id: parseInt(mask.querySelector('#ep2-cat').value),
        item_condition: mask.querySelector('#ep2-cond').value,
        description: mask.querySelector('#ep2-desc').value,
      });
      if (res.code !== 0) return UI.err(res.msg);
      UI.ok('已保存'); close(); onDone && onDone();
    };
  }});
};

/* ---------------- 公开用户主页 ---------------- */
Views.user = async function (app, params) {
  const r = await API.get('/api/users/' + params.id);
  if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg); return; }
  const { user, stats, is_following, products } = r.data;
  app.innerHTML = `
    <div class="profile-head">
      <img class="big" src="${esc(avatarOf(user))}">
      <div style="flex:1;position:relative">
        <h2>${esc(user.nickname)} <span class="chip" style="font-size:11px">信用 ${user.credit_score}</span></h2>
        <div class="bio">${esc(user.bio || '这个人很低调～')}</div>
        <div style="margin-top:10px;font-size:13px;color:rgba(255,255,255,.85)">📍 ${esc(user.location || '未知')} · 加入于 ${fmtTime(user.created_at)}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <button class="btn btn-sm ${is_following ? '' : 'btn-grad'}" id="u-follow">${is_following ? '已关注' : '＋ 关注'}</button>
        <button class="btn btn-sm btn-cyan" id="u-chat">💬 聊一聊</button>
      </div>
    </div>
    <div class="stat-grid">
      <div class="stat-card"><b>${stats.products}</b><span>在售商品</span></div>
      <div class="stat-card"><b>${stats.sold}</b><span>成功售出</span></div>
      <div class="stat-card"><b>${stats.rating}</b><span>平均评分</span></div>
      <div class="stat-card"><b>${stats.followers}</b><span>粉丝</span></div>
      <div class="stat-card"><b>${stats.following}</b><span>关注</span></div>
      <div class="stat-card"><b>${stats.review_count}</b><span>收到评价</span></div>
    </div>
    <div class="section-head"><h2><em>🏪</em>TA 的在售商品</h2></div>
    <div class="grid" id="u-grid">${products.length ? products.map(productCard).join('') : emptyState('📦', '暂无在售商品')}</div>`;
  bindProductGrid(app);
  app.querySelector('#u-follow').onclick = async () => {
    if (!Store.requireLogin()) return;
    const res = await API.post(`/api/users/${user.user_id}/follow`);
    if (res.code === 0) { UI.ok(res.msg); Views.user(app, params); } else UI.err(res.msg);
  };
  app.querySelector('#u-chat').onclick = () => {
    if (!Store.requireLogin()) return;
    location.hash = '#/chat?peer=' + user.user_id;
  };
};

/* ---------------- 聊天 ---------------- */
Views.chat = async function (app, params) {
  if (!Store.requireLogin()) { app.innerHTML = emptyState('🔐', '登录后使用私信功能'); return; }
  const peerParam = params && params.peer ? parseInt(params.peer) : null;
  Bus.chatPeer = peerParam;

  let currentPeer = null;
  const renderConvs = async () => {
    const r = await API.get('/api/chat/conversations');
    const list = r.code === 0 ? r.data.list : [];
    qs('#chat-side').innerHTML = list.length ? list.map(c => `
      <div class="conv ${c.peer_id === currentPeer ? 'on' : ''}" data-peer="${c.peer_id}">
        <img src="${esc(avatarOf(c.peer))}">
        <div class="txt"><div class="nm"><span>${esc(c.peer ? c.peer.nickname : '用户')}</span>
          <span style="color:var(--muted-2);font-size:11px">${fmtTime(c.last_time)}</span></div>
          <div class="lm">${esc(c.last_message || '暂无消息')} ${c.unread ? `<b style="color:#f87171">(${c.unread})</b>` : ''}</div>
        </div></div>`).join('') : emptyState('💬', '暂无会话，去商品页找卖家聊聊吧');
    qs('#chat-side').querySelectorAll('.conv').forEach(el => el.onclick = () => openPeer(+el.dataset.peer));
  };

  app.innerHTML = `
    <div class="page-head"><div><div class="page-title">消息<span>中心</span></div>
      <div class="page-sub">与买卖双方实时沟通</div></div></div>
    <div class="chat-layout">
      <div class="chat-side" id="chat-side"></div>
      <div class="chat-main">
        <div class="chat-head" id="chat-head"><span style="color:var(--muted)">选择左侧会话开始聊天</span></div>
        <div class="chat-body" id="chat-body"><div class="empty" style="margin:auto"><span class="ico">💬</span><p>还没有选择聊天对象</p></div></div>
        <div class="typing-tip" id="typing-tip"></div>
        <div class="chat-input">
          <input id="chat-text" placeholder="输入消息，按 Enter 发送…" ${currentPeer ? '' : 'disabled'}>
          <button class="btn btn-grad" id="chat-send" ${currentPeer ? '' : 'disabled'}>发送</button>
        </div>
      </div>
    </div>`;

  const openPeer = async (peer) => {
    currentPeer = peer; Bus.chatPeer = peer;
    const r = await API.get('/api/chat/history?peer_id=' + peer);
    if (r.code !== 0) return UI.err(r.msg);
    const p = r.data.peer || { nickname: '用户' };
    qs('#chat-head').innerHTML = `<img src="${esc(avatarOf(p))}"><div><b>${esc(p.nickname)}</b>
      <div style="font-size:12px;color:var(--muted)">信用 ${p.credit_score || 100} · ${esc(p.location || '')}</div></div>`;
    const myId = Store.user.user_id;
    const body = qs('#chat-body');
    body.innerHTML = r.data.list.map(m => {
      const me = m.from_user === myId;
      return `<div class="msg ${me ? 'me' : ''}">
        <img src="${esc(avatarOf(me ? Store.user : p))}">
        <div class="bubble">${esc(m.content)}</div>
        <span class="time">${fmtTime(m.created_at)}</span></div>`;
    }).join('') || `<div class="empty" style="margin:auto"><span class="ico">👋</span><p>打个招呼开始聊天吧</p></div>`;
    body.scrollTop = body.scrollHeight;
    qs('#chat-text').disabled = false; qs('#chat-send').disabled = false;
    renderConvs();
    Store.refreshCounts();
  };

  const send = () => {
    const input = qs('#chat-text');
    const content = input.value.trim();
    if (!content || !currentPeer) return;
    input.value = '';
    if (Store.socket && Store.socket.connected) {
      Store.socket.emit('send_message', { to_user: currentPeer, content });
    } else {
      API.post('/api/chat/send', { to_user: currentPeer, content }).then(r => {
        if (r.code === 0) appendMessage(r.data, false);
      });
    }
  };
  function appendMessage(m, isPeer) {
    const body = qs('#chat-body');
    if (body.querySelector('.empty')) body.innerHTML = '';
    const me = !isPeer;
    const p = { avatar: m.from_avatar };
    const div = document.createElement('div');
    div.className = 'msg ' + (me ? 'me' : '');
    div.innerHTML = `<img src="${esc(avatarOf(me ? Store.user : p))}">
      <div class="bubble">${esc(m.content)}</div><span class="time">刚刚</span>`;
    body.appendChild(div);
    body.scrollTop = body.scrollHeight;
  }
  qs('#chat-send').onclick = send;
  qs('#chat-text').onkeydown = e => { if (e.key === 'Enter') send(); };

  Bus.on('chat:message', m => {
    const peer = m.from_user === Store.user.user_id ? m.to_user : m.from_user;
    if (peer === currentPeer) appendMessage(m, m.from_user !== Store.user.user_id);
    renderConvs();
  });

  renderConvs();
  if (peerParam) openPeer(peerParam);
};

/* ---------------- 竞拍 ---------------- */
Views.auction = async function (app) {
  app.innerHTML = `<div class="auction-grid">${'<div class="skel" style="height:300px"></div>'.repeat(4)}</div>`;
  const r = await API.get('/api/auctions');
  if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg); return; }
  const list = r.data.list;
  const now = Math.floor(Date.now() / 1000);
  app.innerHTML = `
    <div class="page-head"><div><div class="page-title">限时<span>竞拍</span></div>
      <div class="page-sub">出价即可能拿下心头好，价高者得</div></div>
      <span class="chip hot" style="font-size:13px;padding:8px 16px">🔴 ${list.filter(a => a.status === 'running' && a.remain > 0).length} 场进行中</span></div>
    <div class="auction-grid">${list.length ? list.map(a => `
      <div class="a-card" data-id="${a.id}">
        <div class="thumb"><img src="${esc(a.images[0] || '')}">
          ${a.status === 'running' && a.remain > 0 ? '<span class="live">● LIVE</span>' : '<span class="live" style="background:linear-gradient(135deg,#64748b,#334155)">已结束</span>'}
        </div>
        <div class="body">
          <b style="font-size:14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;height:40px">${esc(a.title)}</b>
          <div style="display:flex;align-items:flex-end;justify-content:space-between;margin-top:10px">
            <div><div style="font-size:11px;color:var(--muted)">当前价</div>
              <div class="cur">${money(a.current_price)}</div></div>
            <div style="text-align:right"><div style="font-size:11px;color:var(--muted)">出价 ${a.bid_count} 次</div>
              <div style="font-size:11px;color:var(--muted);margin-top:4px">起拍 ${money(a.start_price)}</div></div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12px;color:var(--muted)">
            剩余 <b class="cd" data-end="${now + a.remain}" style="color:#fbbf24">--</b></div>
          <button class="btn btn-sm btn-grad btn-block" style="margin-top:12px" data-bid="${a.id}">🔨 我要出价</button>
        </div>
      </div>`).join('') : emptyState('🔨', '暂无竞拍活动')}</div>`;
  startCountdowns(app);
  app.querySelectorAll('[data-bid]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    if (!Store.requireLogin()) return;
    Views.bidModal(+b.dataset.bid, () => Views.auction(app));
  });
  app.querySelectorAll('.a-card').forEach(c => c.onclick = () => Views.auctionDetail(+c.dataset.id));
};

Views.auctionDetail = async function (id) {
  const r = await API.get('/api/auctions/' + id);
  if (r.code !== 0) return UI.err(r.msg);
  const a = r.data;
  const now = Math.floor(Date.now() / 1000);
  const body = `
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px">
      <div><img src="${esc(a.images[0] || '')}" style="width:100%;border-radius:16px"></div>
      <div>
        <h3 style="margin-bottom:12px">${esc(a.title)}</h3>
        <div style="font-size:12px;color:var(--muted)">当前价</div>
        <div class="cur" style="font-size:38px">${money(a.current_price)}</div>
        <div style="display:flex;gap:14px;margin:12px 0;color:var(--muted);font-size:13px">
          <span>起拍 ${money(a.start_price)}</span><span>出价 ${a.bid_count} 次</span></div>
        <div style="font-size:13px;color:var(--muted)">剩余时间：<b class="cd" data-end="${now + a.remain}" style="color:#fbbf24">--</b></div>
        <div style="margin-top:14px;font-size:13px;color:var(--muted)">卖家：${esc(a.seller_name || '')} · 成色 ${esc(a.item_condition || '')}</div>
        <div class="form-row" style="margin-top:16px"><label>你的出价 (¥)</label>
          <input class="input" id="bd-amt" type="number" placeholder="需高于 ${money(a.current_price)}"></div>
        <button class="btn btn-grad btn-block" id="bd-go">🔨 确认出价</button>
      </div>
    </div>
    <div class="section-head" style="margin-top:22px"><h2 style="font-size:16px"><em>📜</em>出价记录</h2></div>
    <div style="max-height:220px;overflow-y:auto">${a.bids.length ? a.bids.map(b => `
      <div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.06)">
        <img src="${esc(avatarOf(b))}" style="width:30px;height:30px;border-radius:9px">
        <b style="font-size:13px">${esc(b.nickname)}</b>
        <span style="color:#fbbf24;font-weight:800;margin-left:auto">${money(b.amount)}</span>
        <span style="font-size:11px;color:var(--muted-2)">${fmtTime(b.created_at)}</span></div>`).join('')
      : '<p style="color:var(--muted);text-align:center;padding:20px">还没有人出价，机会来啦！</p>'}</div>`;
  UI.modal('竞拍详情', body, { wide: true, onMount: (mask, close) => {
    startCountdowns(mask);
    mask.querySelector('#bd-go').onclick = async () => {
      if (!Store.requireLogin()) { close(); Auth.open('login'); return; }
      const amount = parseFloat(mask.querySelector('#bd-amt').value);
      if (!(amount > 0)) return UI.err('请输入出价');
      const res = await API.post(`/api/auctions/${id}/bid`, { amount });
      if (res.code !== 0) return UI.err(res.msg);
      UI.ok('出价成功！'); close();
    };
  }});
};

Views.bidModal = async function (id, onDone) {
  const r = await API.get('/api/auctions/' + id);
  if (r.code !== 0) return UI.err(r.msg);
  const a = r.data;
  const body = `<div style="display:flex;gap:14px;margin-bottom:16px">
      <img src="${esc(a.images[0] || '')}" style="width:90px;height:90px;border-radius:14px;object-fit:cover">
      <div><b>${esc(a.title)}</b><div class="cur" style="font-size:26px">${money(a.current_price)}</div>
        <div style="font-size:12px;color:var(--muted)">起拍 ${money(a.start_price)} · ${a.bid_count} 次出价</div></div></div>
    <div class="form-row"><label>你的出价 (¥)</label>
      <input class="input" id="bdm-amt" type="number" placeholder="需高于 ${money(a.current_price)}"></div>
    <button class="btn btn-grad btn-block" id="bdm-go">🔨 确认出价</button>`;
  UI.modal('出价竞拍', body, { onMount: (mask, close) => {
    mask.querySelector('#bdm-go').onclick = async () => {
      const amount = parseFloat(mask.querySelector('#bdm-amt').value);
      if (!(amount > 0)) return UI.err('请输入出价');
      const res = await API.post(`/api/auctions/${id}/bid`, { amount });
      if (res.code !== 0) return UI.err(res.msg);
      UI.ok('出价成功！'); close(); onDone && onDone();
    };
  }});
};

/* ---------------- 秒杀 ---------------- */
Views.flash = async function (app) {
  app.innerHTML = `<div class="grid">${'<div class="skel skel-card"></div>'.repeat(6)}</div>`;
  const r = await API.get('/api/flash');
  if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg); return; }
  const list = r.data.list;
  const now = Math.floor(Date.now() / 1000);
  app.innerHTML = `
    <div class="page-head"><div><div class="page-title">限时<span>秒杀</span></div>
      <div class="page-sub">⚡ 超低价好物，先到先得，每人限购 1 件</div></div></div>
    <div class="grid">${list.length ? list.map(f => `
      <div class="flash-card">
        <div class="p-thumb" style="aspect-ratio:16/11"><img src="${esc(f.images[0] || '')}">
          <div class="p-tags"><span class="chip hot">⚡ 秒杀</span></div></div>
        <div style="padding:14px">
          <b style="font-size:14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;height:40px">${esc(f.title)}</b>
          <div style="display:flex;align-items:flex-end;justify-content:space-between;margin-top:10px">
            <div><span class="flash-price">${money(f.flash_price)}</span>
              <span class="origin">${money(f.origin_price)}</span></div>
            <div style="text-align:right;font-size:11px;color:var(--muted)">剩余 <b class="cd" data-end="${now + f.remain}" style="color:#fbbf24">--</b></div>
          </div>
          <div class="progress"><i style="width:${f.progress}%"></i></div>
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted);margin-top:6px">
            <span>已抢 ${f.sold} 件</span><span>仅剩 ${f.stock} 件</span></div>
          <button class="btn btn-sm btn-grad btn-block" style="margin-top:12px" data-flash="${f.id}"
            ${f.stock <= 0 ? 'disabled' : ''}>${f.stock <= 0 ? '已抢光' : '⚡ 立即抢购'}</button>
        </div></div>`).join('') : emptyState('⚡', '暂无秒杀活动')}</div>`;
  startCountdowns(app);
  app.querySelectorAll('[data-flash]').forEach(b => b.onclick = () => {
    if (!Store.requireLogin()) return;
    UI.confirm('确认抢购该商品吗？抢购成功将生成订单。', async () => {
      const res = await API.post(`/api/flash/${b.dataset.flash}/buy`);
      if (res.code !== 0) return UI.err(res.msg);
      UI.ok(res.msg);
      Store.refreshCounts();
      location.hash = '#/orders';
    });
  });
};

/* ---------------- 排行榜 ---------------- */
Views.leaderboard = async function (app) {
  const [lb, hot] = await Promise.all([API.get('/api/leaderboard'), API.get('/api/products/hot')]);
  const list = lb.code === 0 ? lb.data.list : [];
  const hotList = hot.code === 0 ? hot.data.list : [];
  app.innerHTML = `
    <div class="page-head"><div><div class="page-title">风云<span>排行榜</span></div>
      <div class="page-sub">看看谁是本周最靓的卖家</div></div></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px" class="lb-layout">
      <div>
        <div class="section-head"><h2><em>🏆</em>金牌卖家榜</h2></div>
        ${list.length ? list.map((u, i) => `
          <div class="rank-row ${i < 3 ? 'top' + (i + 1) : ''}">
            <div class="rank-no">${i + 1}</div>
            <a href="#/user/${u.user_id}"><img src="${esc(avatarOf(u))}"></a>
            <div style="flex:1"><b>${esc(u.nickname)}</b>
              <div style="font-size:12px;color:var(--muted)">信用 ${u.credit_score} · ${stars(u.rating)}</div></div>
            <div style="text-align:right"><b style="color:#fbbf24;font-size:18px">${u.sold}</b>
              <div style="font-size:11px;color:var(--muted)">成交</div></div>
          </div>`).join('') : emptyState('🏆', '暂无数据')}
      </div>
      <div>
        <div class="section-head"><h2><em>🔥</em>商品热度榜</h2></div>
        <div class="grid" style="grid-template-columns:1fr 1fr">${hotList.map(productCard).join('')}</div>
      </div>
    </div>`;
  bindProductGrid(app);
};

/* ---------------- 通知中心 ---------------- */
Views.notifications = async function (app) {
  if (!Store.requireLogin()) { app.innerHTML = emptyState('🔐', '登录后查看通知'); return; }
  const render = async () => {
    const r = await API.get('/api/notifications');
    const { list, unread } = r.data;
    app.innerHTML = `
      <div class="page-head"><div><div class="page-title">通知<span>中心</span></div>
        <div class="page-sub">${unread} 条未读消息</div></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-sm" id="n-read">全部已读</button></div></div>
      ${list.length ? list.map(n => `
        <div class="order-card" style="${n.is_read ? 'opacity:.6' : ''}">
          <div class="order-head"><span>${n.type === 'order' ? '📦 订单' : n.type === 'system' ? '⚙️ 系统' : n.type === 'promo' ? '🎁 活动' : n.type === 'follow' ? '🎈 关注' : n.type === 'review' ? '⭐ 评价' : n.type === 'auction' ? '🔨 竞拍' : '🔔 通知'}</span>
            <span style="margin-left:auto">${fmtTime(n.created_at)}</span>
            <button class="icon-btn" style="height:26px;min-width:26px" data-dn="${n.id}">✕</button></div>
          <b style="font-size:14.5px">${esc(n.title)}</b>
          <p style="color:var(--muted);font-size:13px;margin-top:6px">${esc(n.content)}</p>
        </div>`).join('') : emptyState('🔔', '暂无通知')}`;
    app.querySelector('#n-read').onclick = async () => { await API.post('/api/notifications/read'); render(); Store.refreshCounts(); };
    app.querySelectorAll('[data-dn]').forEach(b => b.onclick = async () => {
      await API.del('/api/notifications/' + b.dataset.dn); render(); Store.refreshCounts();
    });
  };
  render();
};
