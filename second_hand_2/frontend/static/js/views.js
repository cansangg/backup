/* ============================================================
   页面视图（一）：首页 / 市场 / 商品详情 / 发布
   ============================================================ */

const Views = {};

/* ---------------- 通用组件 ---------------- */
function productCard(p) {
  const imgs = p.images && p.images.length ? p.images : ['/api/img/x.svg?e=%F0%9F%93%A6'];
  const tags = [];
  if (p.is_featured) tags.push('<span class="chip feat">精选</span>');
  if (p.views > 1500) tags.push('<span class="chip hot">🔥 热门</span>');
  (p.tags || []).slice(0, 1).forEach(t => tags.push(`<span class="chip">${esc(t)}</span>`));
  const off = p.original_price > p.price ? Math.round((1 - p.price / p.original_price) * 100) : 0;
  return `<div class="p-card" data-id="${p.id}">
    <div class="p-thumb">
      <img loading="lazy" src="${esc(imgs[0])}" alt="${esc(p.title)}" onerror="this.src='/api/img/e.svg?e=%F0%9F%93%A6'">
      <div class="p-tags">${tags.join('')}${off > 0 ? `<span class="chip hot">-${off}%</span>` : ''}</div>
      <button class="like-btn ${p.is_liked ? 'on' : ''}" data-like="${p.id}" title="点赞">${p.is_liked ? '❤️' : '🤍'}</button>
    </div>
    <div class="p-body">
      <div class="p-title">${esc(p.title)}</div>
      <div class="p-meta">
        <div><span class="price"><small>¥</small>${Number(p.price).toFixed(0)}</span>
          ${off > 0 ? `<span class="origin">¥${Number(p.original_price).toFixed(0)}</span>` : ''}</div>
        <span class="cond">${esc(p.item_condition || '')}</span>
      </div>
      <div class="p-foot">
        <span class="p-seller"><img src="${esc(avatarOf({ avatar: p.seller_avatar }))}">${esc(p.seller_name || '卖家')}</span>
        <span>👁 ${p.views || 0}</span>
      </div>
    </div></div>`;
}

function bindProductGrid(root) {
  root.querySelectorAll('.p-card').forEach(card => {
    card.addEventListener('click', e => {
      if (e.target.closest('[data-like]')) return;
      location.hash = '#/product/' + card.dataset.id;
    });
  });
  root.querySelectorAll('[data-like]').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      if (!Store.requireLogin()) return;
      const r = await API.post('/api/products/' + btn.dataset.like + '/like');
      if (r.code === 0) {
        btn.classList.toggle('on', r.data.liked);
        btn.textContent = r.data.liked ? '❤️' : '🤍';
        if (r.data.liked) UI.ok('已点赞 ' + r.data.likes);
      } else UI.err(r.msg);
    });
  });
}

function emptyState(icon, text, btn) {
  return `<div class="empty"><span class="ico">${icon}</span><p>${esc(text)}</p>${btn || ''}</div>`;
}

/* ---------------- 首页 ---------------- */
Views.home = async function (app) {
  app.innerHTML = `<div class="skel" style="height:260px;margin-bottom:26px"></div>
    <div class="grid">${'<div class="skel skel-card"></div>'.repeat(8)}</div>`;
  const r = await API.get('/api/overview');
  if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg); return; }
  const d = r.data;
  const slides = d.banners.length ? d.banners : [{ title: '让闲置流动起来', icon: '🛍️', bg: 'linear-gradient(135deg,#6366f1,#ec4899)' }];
  const heroSlides = slides.map(b => `<div class="hero-slide" style="background:${b.bg || 'linear-gradient(135deg,#6366f1,#ec4899)'}">
      <div><h1>${esc(b.title)}</h1>
        <p>真实卖家 · 信用保障 · 让每一件闲置都遇见对的人</p>
        <div class="hero-stats">
          <div><b>${d.stats.products}</b><span>在售好物</span></div>
          <div><b>${d.stats.users}</b><span>注册用户</span></div>
          <div><b>${d.stats.deals}</b><span>成功交易</span></div>
          <div><b>¥${(d.stats.gmv / 1000).toFixed(1)}k</b><span>累计成交</span></div>
        </div></div>
      <div class="hero-emoji">${b.icon || '🛍️'}</div></div>`).join('');

  app.innerHTML = `
    <div class="hero glass">
      <div class="hero-track" id="hero-track">${heroSlides}</div>
      <div class="hero-dots">${slides.map((_, i) => `<i class="${i === 0 ? 'on' : ''}" data-i="${i}"></i>`).join('')}</div>
    </div>

    <div class="section">
      <div class="section-head"><h2><em>🗂️</em>全部分类</h2><a href="#/market">查看全部 →</a></div>
      <div class="cat-row">${d.categories.map(c => `
        <div class="cat-card" data-cat="${c.id}">
          <span class="ico">${c.icon}</span><b>${esc(c.name)}</b><span>${c.count} 件</span></div>`).join('')}</div>
    </div>

    <div class="section">
      <div class="section-head"><h2><em>✨</em>精选推荐</h2><a href="#/market?sort=likes">更多好物 →</a></div>
      <div class="grid" id="feat-grid">${d.featured.map(productCard).join('')}</div>
    </div>

    <div class="section">
      <div class="section-head"><h2><em>🔥</em>热销榜单</h2><a href="#/market?sort=hot">完整榜单 →</a></div>
      <div class="grid" id="hot-grid"></div>
    </div>

    <div class="section">
      <div class="section-head"><h2><em>💬</em>真实评价</h2></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">
        ${d.reviews.map(r => `<div class="review-item">
          <div class="head"><img src="${esc(avatarOf(r))}"><b>${esc(r.nickname)}</b>
            <span class="stars">${stars(r.rating)}</span>
            <span class="time">${fmtTime(r.created_at)}</span></div>
          <p style="font-size:13.5px;color:#cbd5e1;line-height:1.7">${esc(r.content)}</p>
          <div style="font-size:12px;color:var(--muted-2);margin-top:6px">商品：${esc(r.product_title || '')}</div>
        </div>`).join('') || emptyState('💭', '暂无评价')}
      </div>
    </div>`;

  bindProductGrid(app);

  // 热门榜（Redis ZSET）
  const hot = await API.get('/api/products/hot');
  if (hot.code === 0) {
    const g = qs('#hot-grid');
    g.innerHTML = hot.data.list.map(productCard).join('');
    bindProductGrid(g);
  }
  // 分类点击
  app.querySelectorAll('[data-cat]').forEach(c => c.onclick = () => location.hash = '#/market?category=' + c.dataset.cat);

  // 轮播
  const track = qs('#hero-track'), dots = app.querySelectorAll('.hero-dots i');
  let idx = 0;
  const go = i => {
    idx = (i + slides.length) % slides.length;
    track.style.transform = `translateX(-${idx * 100}%)`;
    dots.forEach((dd, k) => dd.classList.toggle('on', k === idx));
  };
  dots.forEach(dd => dd.onclick = () => go(+dd.dataset.i));
  if (Views._heroTimer) clearInterval(Views._heroTimer);
  Views._heroTimer = setInterval(() => go(idx + 1), 5000);
};

/* ---------------- 市场 ---------------- */
Views.market = async function (app, params) {
  const q = params || {};
  const cats = await API.get('/api/categories');
  const catList = cats.code === 0 ? cats.data.list : [];
  const activeCat = q.category ? String(q.category) : '';

  app.innerHTML = `
    <div class="page-head">
      <div><div class="page-title">逛<span>市场</span></div>
        <div class="page-sub">海量闲置好物，总有一件适合你</div></div>
      <div style="font-size:13px;color:var(--muted)" id="res-count"></div>
    </div>
    <div class="filterbar">
      <input id="f-kw" class="input" style="width:180px;min-height:38px" placeholder="关键词" value="${esc(q.keyword || '')}">
      <select id="f-cat"><option value="">全部分类</option>
        ${catList.map(c => `<option value="${c.id}" ${String(c.id) === activeCat ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}</select>
      <select id="f-cond"><option value="">全部成色</option>
        ${['全新', '几乎全新', '轻微使用', '明显使用'].map(c => `<option ${q.condition === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <div class="price-inputs">
        <input id="f-min" type="number" placeholder="最低价" value="${esc(q.min_price || '')}">
        <span style="color:var(--muted)">-</span>
        <input id="f-max" type="number" placeholder="最高价" value="${esc(q.max_price || '')}">
      </div>
      <select id="f-sort">
        ${[['new', '最新发布'], ['price_asc', '价格从低到高'], ['price_desc', '价格从高到低'], ['hot', '最多浏览'], ['likes', '最多点赞']]
      .map(([v, t]) => `<option value="${v}" ${q.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="filter-actions">
        <button class="btn btn-sm btn-grad" id="f-go">筛选</button>
        <button class="btn btn-sm" id="f-reset">重置</button>
      </div>
    </div>
    <div class="grid" id="mkt-grid">${'<div class="skel skel-card"></div>'.repeat(8)}</div>
    <div class="pager" id="mkt-pager"></div>`;

  let page = parseInt(q.page || 1);
  const load = async () => {
    const args = new URLSearchParams({
      page, size: 12,
      keyword: qs('#f-kw').value.trim(),
      category: qs('#f-cat').value,
      condition: qs('#f-cond').value,
      min_price: qs('#f-min').value,
      max_price: qs('#f-max').value,
      sort: qs('#f-sort').value,
    });
    const r = await API.get('/api/products?' + args.toString());
    const grid = qs('#mkt-grid'), pager = qs('#mkt-pager');
    if (r.code !== 0) { grid.innerHTML = emptyState('😵', r.msg); return; }
    const { list, total, pages } = r.data;
    qs('#res-count').textContent = `共 ${total} 件商品`;
    grid.innerHTML = list.length ? list.map(productCard).join('') : emptyState('🔍', '没有找到匹配的商品，换个条件试试？');
    bindProductGrid(grid);
    pager.innerHTML = '';
    if (pages > 1) {
      const mk = (label, p, dis, on) => {
        const b = document.createElement('button'); b.textContent = label;
        b.disabled = dis; if (on) b.className = 'on';
        b.onclick = () => { page = p; load(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
        pager.appendChild(b);
      };
      mk('‹', page - 1, page <= 1);
      for (let i = Math.max(1, page - 2); i <= Math.min(pages, page + 2); i++) mk(i, i, false, i === page);
      mk('›', page + 1, page >= pages);
    }
  };
  qs('#f-go').onclick = () => { page = 1; load(); };
  qs('#f-reset').onclick = () => { location.hash = '#/market'; };
  qs('#f-kw').onkeydown = e => { if (e.key === 'Enter') { page = 1; load(); } };
  load();
};

/* ---------------- 商品详情 ---------------- */
Views.product = async function (app, params) {
  app.innerHTML = `<div class="skel" style="height:420px"></div>`;
  const r = await API.get('/api/products/' + params.id);
  if (r.code !== 0) { app.innerHTML = emptyState('😵', r.msg, '<a class="btn btn-grad" href="#/market" style="margin-top:16px">返回市场</a>'); return; }
  const p = r.data;
  const imgs = p.images.length ? p.images : ['/api/img/e.svg?e=%F0%9F%93%A6'];
  const off = p.original_price > p.price ? Math.round((1 - p.price / p.original_price) * 100) : 0;
  if (Store.user) API.post('/api/history/' + p.id);

  app.innerHTML = `
    <div style="margin-bottom:16px"><a href="#/market" style="color:var(--muted);font-size:13px">← 返回市场</a></div>
    <div class="detail">
      <div>
        <div class="gallery">
          <img class="gallery-main" id="g-main" src="${esc(imgs[0])}" onerror="this.src='/api/img/e.svg?e=%F0%9F%93%A6'">
        </div>
        <div class="thumbs">${imgs.map((im, i) => `<img src="${esc(im)}" data-i="${i}" class="${i === 0 ? 'on' : ''}">`).join('')}</div>
      </div>
      <div class="detail-info">
        <h1>${esc(p.title)}</h1>
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
          <span class="price-big">${money(p.price)}</span>
          ${off > 0 ? `<span class="origin" style="font-size:15px">原价 ${money(p.original_price)}</span>
            <span class="chip hot">省 ${off}%</span>` : ''}
        </div>
        <div class="meta-row">
          <span class="meta-pill">${p.category_icon || ''} ${esc(p.category_name || '未分类')}</span>
          <span class="meta-pill">成色：${esc(p.item_condition || '')}</span>
          <span class="meta-pill">库存 ${p.stock}</span>
          <span class="meta-pill">👁 ${p.views} 次浏览</span>
          <span class="meta-pill">❤️ ${p.likes} 点赞</span>
          ${p.location ? `<span class="meta-pill">📍 ${esc(p.location)}</span>` : ''}
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${p.tags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>

        <div class="buy-row">
          <button class="btn btn-grad" id="d-buy" ${p.status !== 'on_sale' ? 'disabled' : ''}>⚡ 立即购买</button>
          <button class="btn btn-cyan" id="d-cart">🛒 加入购物车</button>
          <button class="btn" id="d-fav">${p.is_favorite ? '💖 已收藏' : '🤍 收藏'}</button>
        </div>

        <div class="seller-card">
          <a href="#/user/${p.seller_id}"><img src="${esc(avatarOf({ avatar: p.seller_avatar }))}"></a>
          <div class="info">
            <div style="display:flex;align-items:center;gap:8px">
              <b>${esc(p.seller_name || '卖家')}</b>
              <span class="chip" style="background:rgba(34,197,94,.2);border-color:rgba(34,197,94,.4)">信用 ${p.seller_credit || 100}</span>
            </div>
            <div class="stars" style="margin-top:4px">${stars(p.seller_rating)} <span style="color:var(--muted);font-size:12px">${p.seller_rating} 分 · ${p.seller_followers} 粉丝 · 在售 ${p.seller_product_count}</span></div>
          </div>
          <button class="btn btn-sm" id="d-follow">${p.is_following ? '已关注' : '＋ 关注'}</button>
          <button class="btn btn-sm btn-cyan" id="d-contact">💬 聊一聊</button>
        </div>

        <div class="desc">${esc(p.description || '卖家很懒，没有写描述～')}</div>
      </div>
    </div>

    <div class="section">
      <div class="section-head"><h2><em>⭐</em>商品评价 (${p.reviews.length})</h2></div>
      <div id="d-reviews">${p.reviews.length ? p.reviews.map(rv => `
        <div class="review-item"><div class="head"><img src="${esc(avatarOf(rv))}"><b>${esc(rv.nickname)}</b>
          <span class="stars">${stars(rv.rating)}</span><span class="time">${fmtTime(rv.created_at)}</span></div>
          <p style="font-size:13.5px;color:#cbd5e1">${esc(rv.content)}</p></div>`).join('')
      : emptyState('💭', '暂无评价，快来做第一个吧')}</div>
    </div>

    <div class="section">
      <div class="section-head"><h2><em>🧭</em>同类好物</h2></div>
      <div class="grid" id="same-grid">${p.same_category.map(productCard).join('')}</div>
    </div>`;

  bindProductGrid(app);

  app.querySelectorAll('.thumbs img').forEach(t => t.onclick = () => {
    qs('#g-main').src = t.src;
    app.querySelectorAll('.thumbs img').forEach(x => x.classList.remove('on'));
    t.classList.add('on');
  });
  qs('#g-main').onclick = e => e.target.classList.toggle('zoom');

  qs('#d-buy').onclick = () => {
    if (!Store.requireLogin()) return;
    Views.buyModal(p);
  };
  qs('#d-cart').onclick = async () => {
    if (!Store.requireLogin()) return;
    const res = await API.post('/api/cart', { product_id: p.id, quantity: 1 });
    if (res.code === 0) { UI.ok('已加入购物车'); Store.refreshCounts(); } else UI.err(res.msg);
  };
  qs('#d-fav').onclick = async () => {
    if (!Store.requireLogin()) return;
    const res = await API.post('/api/favorites/' + p.id);
    if (res.code === 0) { UI.ok(res.msg); qs('#d-fav').textContent = res.data.favorite ? '💖 已收藏' : '🤍 收藏'; }
    else UI.err(res.msg);
  };
  qs('#d-follow').onclick = async () => {
    if (!Store.requireLogin()) return;
    const res = await API.post(`/api/users/${p.seller_id}/follow`);
    if (res.code === 0) { UI.ok(res.msg); qs('#d-follow').textContent = res.data.following ? '已关注' : '＋ 关注'; }
    else UI.err(res.msg);
  };
  qs('#d-contact').onclick = () => {
    if (!Store.requireLogin()) return;
    location.hash = '#/chat?peer=' + p.seller_id;
  };
};

Views.buyModal = function (p, onDone) {
  const body = `
    <div style="display:flex;gap:14px;margin-bottom:18px">
      <img src="${esc((p.images && p.images[0]) || '')}" style="width:80px;height:80px;border-radius:12px;object-fit:cover">
      <div><b>${esc(p.title)}</b><div class="price" style="margin-top:6px">${money(p.price)}</div></div>
    </div>
    <div class="form-row"><label>购买数量</label>
      <div class="qty"><button data-d>-</button><span id="bm-qty">1</span><button data-i>+</button></div></div>
    <div class="form-row"><label>收货地址</label><input class="input" id="bm-addr" placeholder="请输入详细收货地址"></div>
    <div class="form-row"><label>买家留言</label><input class="input" id="bm-remark" placeholder="选填，如希望发货时间等"></div>
    <div class="summary" style="position:static">
      <div class="line"><span>商品单价</span><span>${money(p.price)}</span></div>
      <div class="line"><span>合计</span><span class="total" id="bm-total">${money(p.price)}</span></div>
    </div>`;
  UI.modal('确认下单', body, {
    onMount: (mask, close) => {
      let qty = 1;
      const max = p.stock || 1;
      const sync = () => {
        mask.querySelector('#bm-qty').textContent = qty;
        mask.querySelector('#bm-total').textContent = money(qty * p.price);
      };
      mask.querySelector('[data-d]').onclick = () => { qty = Math.max(1, qty - 1); sync(); };
      mask.querySelector('[data-i]').onclick = () => { qty = Math.min(max, qty + 1); sync(); };
      const foot = document.createElement('div');
      foot.className = 'modal-foot';
      foot.innerHTML = `<button class="btn btn-grad" data-pay>提交订单</button>`;
      mask.querySelector('.modal').appendChild(foot);
      foot.querySelector('[data-pay]').onclick = async () => {
        const address = mask.querySelector('#bm-addr').value.trim();
        if (!address) return UI.err('请填写收货地址');
        const r = await API.post('/api/orders', {
          product_id: p.id, quantity: qty, address, remark: mask.querySelector('#bm-remark').value
        });
        if (r.code !== 0) return UI.err(r.msg);
        UI.ok('下单成功，请前往订单付款');
        close();
        Store.refreshCounts();
        if (onDone) onDone(); else location.hash = '#/orders';
      };
    }
  });
};

/* ---------------- 发布闲置 ---------------- */
Views.publish = async function (app) {
  if (!Store.requireLogin()) { app.innerHTML = emptyState('🔐', '请先登录后再发布闲置'); return; }
  const cats = await API.get('/api/categories');
  const catList = cats.code === 0 ? cats.data.list : [];
  const emojis = ['📱', '💻', '🎧', '👕', '👟', '👜', '📚', '🛋️', '🧹', '⚽', '🚲', '💄', '🧸', '🎸', '🚗', '📷', '⌚', '🎁'];
  let images = [];

  app.innerHTML = `
    <div class="page-head"><div><div class="page-title">发布<span>闲置</span></div>
      <div class="page-sub">拍几张照片，填好信息，让它遇见新主人</div></div></div>
    <div style="display:grid;grid-template-columns:1.4fr 1fr;gap:24px;align-items:start" class="pub-layout">
      <div class="glass card">
        <div class="form-row"><label>商品标题 *</label>
          <input class="input" id="p-title" placeholder="例如：iPhone 14 Pro 256G 深空黑 九成新"></div>
        <div class="form-grid">
          <div class="form-row"><label>出售价格 (¥) *</label><input class="input" id="p-price" type="number" placeholder="0.00"></div>
          <div class="form-row"><label>原价 (¥)</label><input class="input" id="p-origin" type="number" placeholder="选填"></div>
        </div>
        <div class="form-grid">
          <div class="form-row"><label>分类</label><select class="input" id="p-cat">
            ${catList.map(c => `<option value="${c.id}">${c.icon} ${esc(c.name)}</option>`).join('')}</select></div>
          <div class="form-row"><label>成色</label><select class="input" id="p-cond">
            ${['全新', '几乎全新', '轻微使用', '明显使用'].map(c => `<option>${c}</option>`).join('')}</select></div>
        </div>
        <div class="form-grid">
          <div class="form-row"><label>库存数量</label><input class="input" id="p-stock" type="number" value="1" min="1"></div>
          <div class="form-row"><label>所在地</label><input class="input" id="p-loc" placeholder="例如：上海 · 浦东"></div>
        </div>
        <div class="form-row"><label>标签（可多选）</label>
          <div class="tag-pick" id="p-tags">
            ${['包邮', '可小刀', '支持验货', '当面交易', '急出', '全新未拆', '学生优选'].map(t => `<span>${t}</span>`).join('')}
          </div></div>
        <div class="form-row"><label>商品描述</label>
          <textarea class="input" id="p-desc" placeholder="描述一下成色、使用情况、配件、交易方式等…"></textarea></div>
        <div class="form-row"><label>商品图片</label>
          <div class="upload-grid" id="p-upload">
            <div class="upload-box" id="p-add-img">＋<span style="font-size:11px">上传图片</span></div>
          </div>
          <input type="file" id="p-file" accept="image/*" style="display:none" multiple>
          <div class="hint">没有图片？选择下方图标，系统会为你生成漂亮的渐变占位图 👇</div>
          <div class="emoji-pick" id="p-emoji">${emojis.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
        </div>
        <button class="btn btn-grad btn-block" id="p-submit">🚀 立即发布</button>
      </div>
      <div class="glass card" style="position:sticky;top:90px">
        <h3 style="margin-bottom:14px">📸 实时预览</h3>
        <div id="p-preview"></div>
      </div>
    </div>`;

  const tags = new Set();
  app.querySelectorAll('#p-tags span').forEach(s => s.onclick = () => {
    s.classList.toggle('on');
    s.classList.contains('on') ? tags.add(s.textContent) : tags.delete(s.textContent);
  });
  const uploadBox = app.querySelector('#p-upload');
  const renderImages = () => {
    uploadBox.querySelectorAll('.thumb-wrap').forEach(e => e.remove());
    images.forEach((im, i) => {
      const d = document.createElement('div');
      d.className = 'upload-box thumb-wrap';
      d.innerHTML = `<img src="${esc(im)}"><span class="rm" data-i="${i}">✕</span>`;
      d.querySelector('.rm').onclick = () => { images.splice(i, 1); renderImages(); };
      uploadBox.insertBefore(d, app.querySelector('#p-add-img'));
    });
  };
  app.querySelector('#p-add-img').onclick = () => app.querySelector('#p-file').click();
  app.querySelector('#p-file').onchange = async e => {
    for (const f of e.target.files) {
      const r = await API.upload(f);
      if (r.code === 0) images.push(r.data.url); else UI.err(r.msg);
    }
    e.target.value = ''; renderImages(); updatePreview();
  };
  app.querySelectorAll('#p-emoji button').forEach(b => b.onclick = () => {
    const title = app.querySelector('#p-title').value.trim();
    images.push(`/api/img/gen${Date.now()}${Math.floor(Math.random() * 999)}.svg?e=${encodeURIComponent(b.dataset.e)}&t=${encodeURIComponent(title)}`);
    renderImages(); updatePreview();
  });
  const updatePreview = () => {
    const t = app.querySelector('#p-title').value || '商品标题';
    const price = app.querySelector('#p-price').value || '0';
    app.querySelector('#p-preview').innerHTML = productCard({
      id: 0, title: t, price: Number(price), original_price: Number(app.querySelector('#p-origin').value || 0),
      images: images.length ? images : ['/api/img/prev.svg?e=%F0%9F%93%A6'],
      item_condition: app.querySelector('#p-cond').value, tags: [...tags], views: 0, likes: 0,
      seller_name: Store.user.nickname, seller_avatar: Store.user.avatar
    });
  };
  ['#p-title', '#p-price', '#p-origin', '#p-cond'].forEach(s => app.querySelector(s).addEventListener('input', updatePreview));
  updatePreview();

  app.querySelector('#p-submit').onclick = async () => {
    const title = app.querySelector('#p-title').value.trim();
    const price = parseFloat(app.querySelector('#p-price').value);
    if (!title) return UI.err('请填写商品标题');
    if (!(price > 0)) return UI.err('请填写正确的价格');
    if (!images.length) images.push(`/api/img/gen${Date.now()}.svg?e=%F0%9F%93%A6`);
    const btn = app.querySelector('#p-submit'); btn.disabled = true; btn.textContent = '发布中…';
    const r = await API.post('/api/products', {
      title, price,
      original_price: parseFloat(app.querySelector('#p-origin').value || 0),
      description: app.querySelector('#p-desc').value,
      category_id: parseInt(app.querySelector('#p-cat').value),
      item_condition: app.querySelector('#p-cond').value,
      stock: parseInt(app.querySelector('#p-stock').value || 1),
      location: app.querySelector('#p-loc').value,
      tags: [...tags].join(','), images
    });
    btn.disabled = false; btn.textContent = '🚀 立即发布';
    if (r.code !== 0) return UI.err(r.msg);
    UI.ok('发布成功！');
    location.hash = '#/product/' + r.data.id;
  };
};
