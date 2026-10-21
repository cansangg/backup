/* ============================================================
   二手集市 · 页面视图 (Part 2: 购物车/订单/收藏/我的商品/历史)
   ============================================================ */
(function () {
  const { $, $$, esc, money, timeAgo, fmtTime, avatar, statusText, toast, modal, closeModal } = App;
  const V = Views;

  // ---------------- 购物车 ----------------
  V.cart = async function (app) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const r = await API.cart();
    if (r.code !== 0) { app.innerHTML = `<div class="empty"><p>${esc(r.msg)}</p></div>`; return; }
    const d = r.data;
    app.innerHTML = `
      <div class="page-title">🛒 我的<span class="grad">购物车</span></div>
      <div class="page-sub">共 ${d.count} 件商品，合计 <b style="color:#fbbf24">¥${money(d.total)}</b></div>
      ${!d.list.length ? `<div class="empty"><div class="big">🛒</div><h3>购物车还是空的</h3><p>快去挑选心仪的宝贝吧</p><button class="btn btn-primary" onclick="location.hash='#/'">去逛逛</button></div>` : `
        <div id="cartList">
          ${d.list.map(c => `
            <div class="list-item">
              <img class="thumb" src="${esc(c.cover)}" onclick="location.hash='#/product/${c.id}'" style="cursor:pointer">
              <div class="list-body">
                <h4 onclick="location.hash='#/product/${c.id}'" style="cursor:pointer">${esc(c.title)}</h4>
                <div class="meta"><span>👤 ${esc(c.seller_name || '')}</span><span>${esc(c.condition || '')}</span></div>
                <div class="list-price">¥${money(c.price)}</div>
              </div>
              <div class="list-actions">
                <div style="display:flex;align-items:center;gap:8px">
                  <button class="btn btn-ghost btn-sm" onclick="Views.cartQty(${c.cart_id},${c.quantity - 1})">−</button>
                  <b style="min-width:28px;text-align:center">${c.quantity}</b>
                  <button class="btn btn-ghost btn-sm" onclick="Views.cartQty(${c.cart_id},${c.quantity + 1})">+</button>
                </div>
                <button class="btn btn-primary btn-sm" onclick="Views.buyNow(${c.id})">立即购买</button>
                <button class="btn btn-ghost btn-sm" onclick="Views.cartDel(${c.cart_id})">移除</button>
              </div>
            </div>`).join('')}
        </div>
      `}
    `;
  };

  V.cartQty = async function (cid, q) {
    if (q < 1) return;
    await API.updateCart(cid, q);
    V.cart($('#app'));
    App.refreshBadges();
  };
  V.cartDel = async function (cid) {
    await API.delCart(cid);
    toast('已移除', 'success');
    V.cart($('#app'));
    App.refreshBadges();
  };

  // ---------------- 订单 ----------------
  V.orders = async function (app, args, params) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const role = params.query.role || 'buyer';
    const status = params.query.status || '';
    const r = await API.orders(role, status);
    const list = r.code === 0 ? r.data : [];
    app.innerHTML = `
      <div class="page-title">📦 我的<span class="grad">订单</span></div>
      <div class="page-sub">管理你的购买与销售订单</div>
      <div class="toolbar">
        <div class="sort-tabs">
          <button class="sort-tab ${role === 'buyer' ? 'active' : ''}" onclick="Views.setQuery({role:'buyer',status:''})">🛍️ 我买到的</button>
          <button class="sort-tab ${role === 'seller' ? 'active' : ''}" onclick="Views.setQuery({role:'seller',status:''})">💰 我卖出的</button>
        </div>
        <div class="filter-group">
          <select onchange="Views.setQuery({status:this.value})">
            <option value="">全部状态</option>
            ${Object.entries(statusText).filter(([k]) => ['pending', 'paid', 'shipped', 'completed', 'cancelled'].includes(k))
              .map(([k, v]) => `<option value="${k}" ${status === k ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </div>
      </div>
      ${!list.length ? `<div class="empty"><div class="big">📦</div><h3>暂无订单</h3><p>${role === 'buyer' ? '去挑选心仪的商品吧' : '发布商品开始你的卖家之旅'}</p></div>` : `
        ${list.map(o => `
          <div class="list-item">
            <img class="thumb" src="${esc(o.product_cover)}" onclick="location.hash='#/order/${o.id}'" style="cursor:pointer">
            <div class="list-body">
              <h4 onclick="location.hash='#/order/${o.id}'" style="cursor:pointer">${esc(o.product_title)}</h4>
              <div class="meta">
                <span>订单号 ${esc(o.order_no)}</span>
                <span>${role === 'buyer' ? '卖家' : '买家'}：${esc(role === 'buyer' ? o.seller_name : o.buyer_name)}</span>
                <span>${timeAgo(o.created_at)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:14px">
                <span class="list-price">¥${money(o.amount)}</span>
                <span class="status-pill st-${o.status}">${statusText[o.status] || o.status}</span>
              </div>
            </div>
            <div class="list-actions">
              <button class="btn btn-ghost btn-sm" onclick="location.hash='#/order/${o.id}'">查看详情</button>
              ${role === 'buyer' && o.status === 'pending' ? `<button class="btn btn-primary btn-sm" onclick="Views.orderStatus(${o.id},'paid')">去付款</button>` : ''}
              ${role === 'seller' && o.status === 'paid' ? `<button class="btn btn-primary btn-sm" onclick="Views.orderStatus(${o.id},'shipped')">发货</button>` : ''}
              ${role === 'buyer' && o.status === 'shipped' ? `<button class="btn btn-primary btn-sm" onclick="Views.orderStatus(${o.id},'completed')">确认收货</button>` : ''}
              ${o.status === 'pending' ? `<button class="btn btn-ghost btn-sm" onclick="Views.orderStatus(${o.id},'cancelled')">取消</button>` : ''}
              ${role === 'buyer' && o.status === 'completed' ? `<button class="btn btn-ghost btn-sm" onclick="Views.reviewModal(${o.id})">评价</button>` : ''}
            </div>
          </div>`).join('')}
      `}
    `;
  };

  V.orderStatus = async function (oid, s) {
    const r = await API.updateOrderStatus(oid, s);
    if (r.code === 0) { toast('操作成功', 'success'); App.loadUser(); V.orders($('#app'), [], { query: {} }); }
    else toast(r.msg, 'error');
  };

  V.orderDetail = async function (app, args) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const r = await API.order(args[0]);
    if (r.code !== 0) { app.innerHTML = `<div class="empty"><p>${esc(r.msg)}</p></div>`; return; }
    const o = r.data;
    const isBuyer = o.buyer_id === App.state.user.id;
    app.innerHTML = `
      <div class="page-title">📦 订单详情</div>
      <div class="page-sub">订单号 ${esc(o.order_no)}</div>
      <div class="form-card" style="max-width:820px">
        <div style="display:flex;gap:20px;align-items:center;margin-bottom:24px">
          <img src="${esc(o.product_cover)}" style="width:120px;height:120px;object-fit:cover;border-radius:16px">
          <div style="flex:1">
            <h3 style="font-size:19px;margin-bottom:10px">${esc(o.product_title)}</h3>
            <div style="color:var(--txt-dim);font-size:13px;line-height:1.9">
              <div>数量：${o.quantity} 件</div>
              <div>金额：<b style="color:#fbbf24;font-size:18px">¥${money(o.amount)}</b></div>
            </div>
          </div>
          <span class="status-pill st-${o.status}" style="font-size:14px;padding:8px 18px">${statusText[o.status] || o.status}</span>
        </div>
        <div class="detail-attrs">
          <div class="attr"><label>买家</label><b>${esc(o.buyer_name)}</b></div>
          <div class="attr"><label>卖家</label><b>${esc(o.seller_name)}</b></div>
          <div class="attr"><label>下单时间</label><b>${fmtTime(o.created_at)}</b></div>
          <div class="attr"><label>收货地址</label><b>${esc(o.address || '未填写')}</b></div>
        </div>
        ${o.remark ? `<div class="attr" style="margin-bottom:20px"><label>买家备注</label><b>${esc(o.remark)}</b></div>` : ''}
        <div class="modal-actions">
          <button class="btn btn-ghost" onclick="location.hash='#/orders'">返回列表</button>
          ${isBuyer && o.status === 'pending' ? `<button class="btn btn-primary" onclick="Views.orderStatus(${o.id},'paid')">去付款</button>` : ''}
          ${!isBuyer && o.status === 'paid' ? `<button class="btn btn-primary" onclick="Views.orderStatus(${o.id},'shipped')">确认发货</button>` : ''}
          ${isBuyer && o.status === 'shipped' ? `<button class="btn btn-primary" onclick="Views.orderStatus(${o.id},'completed')">确认收货</button>` : ''}
          ${isBuyer && o.status === 'completed' ? `<button class="btn btn-primary" onclick="Views.reviewModal(${o.id})">评价卖家</button>` : ''}
        </div>
      </div>
    `;
  };

  V.reviewModal = function (oid) {
    modal(`
      <h3>⭐ 评价订单</h3>
      <div class="form-row">
        <label>评分</label>
        <div id="starBox" style="font-size:34px;cursor:pointer;letter-spacing:6px">
          ${[1, 2, 3, 4, 5].map(i => `<span onclick="Views.setStar(${i})" data-s="${i}" style="color:#fbbf24">★</span>`).join('')}
        </div>
      </div>
      <div class="form-row"><label>评价内容</label><textarea id="revContent" placeholder="说说你的交易体验吧~"></textarea></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="App.closeModal()">取消</button>
        <button class="btn btn-primary" onclick="Views.submitReview(${oid})">提交评价</button>
      </div>
    `);
    V._star = 5;
  };
  V.setStar = function (n) {
    V._star = n;
    $$('#starBox span').forEach(s => s.style.color = parseInt(s.dataset.s) <= n ? '#fbbf24' : '#3a4468');
  };
  V.submitReview = async function (oid) {
    const content = $('#revContent').value.trim();
    const r = await API.createReview({ order_id: oid, rating: V._star || 5, content });
    if (r.code === 0) { toast('评价成功，感谢反馈！', 'success'); closeModal(); }
    else toast(r.msg, 'error');
  };

  // ---------------- 收藏 ----------------
  V.favorites = async function (app) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const r = await API.favorites();
    const list = r.code === 0 ? r.data : [];
    app.innerHTML = `
      <div class="page-title">❤️ 我的<span class="grad">收藏</span></div>
      <div class="page-sub">共收藏 ${list.length} 件宝贝</div>
      ${!list.length ? `<div class="empty"><div class="big">💔</div><h3>还没有收藏任何商品</h3><p>点击商品卡片上的爱心即可收藏</p><button class="btn btn-primary" onclick="location.hash='#/'">去逛逛</button></div>`
        : `<div class="grid">${list.map((p, i) => V.productCard(p, i)).join('')}</div>`}
    `;
  };

  // ---------------- 我的商品 ----------------
  V.myProducts = async function (app) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const r = await API.myProducts();
    const list = r.code === 0 ? r.data : [];
    app.innerHTML = `
      <div class="page-title">🏪 我的<span class="grad">商品</span></div>
      <div class="page-sub">共 ${list.length} 件商品</div>
      <div style="margin-bottom:22px"><button class="btn btn-primary" onclick="location.hash='#/publish'">🚀 发布新商品</button></div>
      ${!list.length ? `<div class="empty"><div class="big">📦</div><h3>还没有发布商品</h3><p>把闲置物品发布出来，让它找到新主人</p></div>` : `
        ${list.map(p => `
          <div class="list-item">
            <img class="thumb" src="${esc(p.cover)}" onclick="location.hash='#/product/${p.id}'" style="cursor:pointer">
            <div class="list-body">
              <h4 onclick="location.hash='#/product/${p.id}'" style="cursor:pointer">${esc(p.title)}</h4>
              <div class="meta"><span>${p.category_icon || ''} ${esc(p.category_name || '')}</span><span>👁 ${p.views}</span><span>❤ ${p.likes}</span><span>${timeAgo(p.created_at)}</span></div>
              <div style="display:flex;align-items:center;gap:14px">
                <span class="list-price">¥${money(p.price)}</span>
                <span class="status-pill st-${p.status}">${statusText[p.status] || p.status}</span>
              </div>
            </div>
            <div class="list-actions">
              <button class="btn btn-ghost btn-sm" onclick="location.hash='#/edit/${p.id}'">编辑</button>
              <button class="btn btn-danger btn-sm" onclick="Views.deleteProduct(${p.id})">删除</button>
            </div>
          </div>`).join('')}
      `}
    `;
  };

  // ---------------- 浏览历史 ----------------
  V.history = async function (app) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const r = await API.history();
    const list = r.code === 0 ? r.data : [];
    app.innerHTML = `
      <div class="page-title">🕐 浏览<span class="grad">历史</span></div>
      <div class="page-sub">最近浏览过的商品</div>
      ${!list.length ? `<div class="empty"><div class="big">🕐</div><h3>暂无浏览记录</h3></div>`
        : `<div class="grid">${list.map((p, i) => V.productCard(p, i)).join('')}</div>`}
    `;
  };
})();
