/* ============================================================
   二手集市 · 页面视图 (Part 1: 首页/详情/发布/认证)
   ============================================================ */
const Views = (() => {
  const { $, $$, esc, money, timeAgo, fmtTime, avatar, statusText, toast, modal, closeModal } = App;

  function productCard(p, i) {
    const fav = p.is_favorite ? 'on' : '';
    const sold = p.status === 'sold';
    return `
      <div class="card" style="animation-delay:${(i % 12) * 40}ms" onclick="location.hash='#/product/${p.id}'">
        <div class="card-img">
          <img src="${esc(p.cover || (p.images && p.images[0]) || '')}" loading="lazy" onerror="this.src='https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800'">
          <div class="card-badges">
            ${p.is_featured ? '<span class="tag tag-feat">⭐ 精选</span>' : ''}
            <span class="tag tag-cond">${esc(p.condition || '')}</span>
            ${sold ? '<span class="tag tag-sold">已售出</span>' : ''}
          </div>
          <button class="card-fav ${fav}" onclick="event.stopPropagation();Views.toggleFav(${p.id},this)">
            <svg viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 000-7.8z" stroke="currentColor" stroke-width="2" fill="none"/></svg>
          </button>
        </div>
        <div class="card-body">
          <div class="card-title">${esc(p.title)}</div>
          <div class="card-price">
            <span class="price-now">${money(p.price)}</span>
            ${p.original_price > p.price ? `<span class="price-old">¥${money(p.original_price)}</span>` : ''}
          </div>
          <div class="card-meta">
            <div class="card-seller">
              <img src="${avatar({ avatar: p.seller_avatar, username: p.seller_name })}">
              <span>${esc(p.seller_name || '匿名')}</span>
            </div>
            <div class="card-stats">
              <span>👁 ${p.views || 0}</span>
              <span>❤ ${p.likes || 0}</span>
            </div>
          </div>
        </div>
      </div>`;
  }

  async function toggleFav(pid, el) {
    if (!App.state.user) { toast('请先登录', 'error'); location.hash = '#/login'; return; }
    const r = await API.toggleFavorite(pid);
    if (r.code === 0) {
      el.classList.toggle('on', r.data.favorited);
      toast(r.msg, 'success');
    } else toast(r.msg, 'error');
  }

  // ---------------- 首页 ----------------
  async function home(app, args, params) {
    const q = params.query;
    const kw = q.kw || '';
    const cat = q.category || '';
    const sort = q.sort || 'new';
    const cond = q.condition || '';
    const minp = q.min_price || '';
    const maxp = q.max_price || '';
    const page = parseInt(q.page || '1');

    app.innerHTML = `
      ${!kw && !cat ? `
      <section class="hero">
        <div class="hero-content">
          <h1>让闲置<span class="grad">流动</span>起来<br>发现身边的宝藏好物</h1>
          <p>二手集市 · 一个更懂你的闲置交易社区。海量好物、真实卖家、极速交易，让每一件物品都找到新主人。</p>
          <div class="hero-actions">
            <button class="btn btn-primary" onclick="location.hash='#/publish'">🚀 立即发布闲置</button>
            <button class="btn btn-ghost" onclick="document.getElementById('globalSearch').focus()">🔍 逛逛好物</button>
          </div>
          <div class="hero-stats">
            <div class="hero-stat"><b id="statProducts">--</b><span>在售商品</span></div>
            <div class="hero-stat"><b id="statUsers">--</b><span>活跃用户</span></div>
            <div class="hero-stat"><b id="statOnline">--</b><span>当前在线</span></div>
          </div>
        </div>
      </section>` : ''}

      <div class="cat-bar">
        <div class="cat-chip ${!cat ? 'active' : ''}" onclick="location.hash='#/'"><span class="ico">🏠</span>全部</div>
        ${App.state.categories.map(c => `
          <div class="cat-chip ${String(cat) === String(c.id) ? 'active' : ''}" onclick="location.hash='#/?category=${c.id}'">
            <span class="ico">${c.icon}</span>${esc(c.name)}
          </div>`).join('')}
      </div>

      <div class="toolbar">
        <div class="sort-tabs">
          ${[['new', '🆕 最新'], ['hot', '🔥 最热'], ['like', '❤️ 最多赞'], ['price_asc', '💰 价格↑'], ['price_desc', '💎 价格↓']]
            .map(([k, l]) => `<button class="sort-tab ${sort === k ? 'active' : ''}" onclick="Views.setQuery({sort:'${k}',page:1})">${l}</button>`).join('')}
        </div>
        <div class="filter-group">
          <select onchange="Views.setQuery({condition:this.value,page:1})">
            <option value="">全部成色</option>
            ${['全新', '几乎全新', '九成新', '八成新', '七成新'].map(c => `<option ${cond === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
          <input type="number" placeholder="最低价" value="${esc(minp)}" style="width:90px" onchange="Views.setQuery({min_price:this.value,page:1})">
          <input type="number" placeholder="最高价" value="${esc(maxp)}" style="width:90px" onchange="Views.setQuery({max_price:this.value,page:1})">
        </div>
      </div>

      ${kw ? `<div class="page-sub">🔍 搜索「<b style="color:var(--cyan)">${esc(kw)}</b>」的结果</div>` : ''}
      <div id="productGrid" class="grid"></div>
      <div id="pager" class="pager"></div>
    `;

    // 首页统计
    if (!kw && !cat) {
      API.health().then(r => {
        if (r.code === 0) {
          const el = $('#statOnline');
          if (el) el.textContent = r.data.online_users;
        }
      });
      API.products({ size: 1 }).then(r => {
        const el = $('#statProducts');
        if (el && r.code === 0) el.textContent = r.data.total;
      });
      API.adminStats().then(r => {
        const el = $('#statUsers');
        if (el && r.code === 0) el.textContent = r.data.users;
      });
    }

    const r = await API.products({ page, size: 12, kw, category: cat, sort, condition: cond, min_price: minp, max_price: maxp });
    const grid = $('#productGrid');
    if (r.code !== 0) { grid.innerHTML = `<div class="empty"><div class="big">😵</div><p>${esc(r.msg)}</p></div>`; return; }
    if (!r.data.list.length) {
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1"><div class="big">🔍</div><h3>没有找到相关商品</h3><p>换个关键词或筛选条件试试吧</p></div>`;
      return;
    }
    grid.innerHTML = r.data.list.map((p, i) => productCard(p, i)).join('');
    renderPager(r.data, q);
  }

  function renderPager(data, q) {
    const pager = $('#pager');
    if (!pager || data.pages <= 1) { if (pager) pager.innerHTML = ''; return; }
    let html = `<button ${data.page <= 1 ? 'disabled' : ''} onclick="Views.setQuery({page:${data.page - 1}})">‹ 上一页</button>`;
    const start = Math.max(1, data.page - 2), end = Math.min(data.pages, data.page + 2);
    if (start > 1) html += `<button onclick="Views.setQuery({page:1})">1</button>${start > 2 ? '<button disabled>…</button>' : ''}`;
    for (let i = start; i <= end; i++) html += `<button class="${i === data.page ? 'active' : ''}" onclick="Views.setQuery({page:${i}})">${i}</button>`;
    if (end < data.pages) html += `${end < data.pages - 1 ? '<button disabled>…</button>' : ''}<button onclick="Views.setQuery({page:${data.pages}})">${data.pages}</button>`;
    html += `<button ${data.page >= data.pages ? 'disabled' : ''} onclick="Views.setQuery({page:${data.page + 1}})">下一页 ›</button>`;
    pager.innerHTML = html;
  }

  function setQuery(patch) {
    const hash = location.hash.slice(1) || '/';
    const [path, qs] = hash.split('?');
    const q = Object.fromEntries(new URLSearchParams(qs || ''));
    Object.assign(q, patch);
    Object.keys(q).forEach(k => { if (q[k] === '' || q[k] == null) delete q[k]; });
    location.hash = '#' + path + '?' + new URLSearchParams(q).toString();
  }

  // ---------------- 商品详情 ----------------
  async function productDetail(app, args) {
    const id = args[0];
    const r = await API.product(id);
    if (r.code !== 0) { app.innerHTML = `<div class="empty"><div class="big">😢</div><h3>${esc(r.msg)}</h3></div>`; return; }
    const p = r.data;
    const imgs = p.images && p.images.length ? p.images : [p.cover];
    const save = p.original_price > p.price ? Math.round((1 - p.price / p.original_price) * 100) : 0;
    const isOwner = App.state.user && App.state.user.id === p.seller_id;

    app.innerHTML = `
      <div class="detail-wrap">
        <div>
          <div class="gallery">
            <div class="gallery-main"><img id="mainImg" src="${esc(imgs[0])}" onerror="this.src='https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800'"></div>
            ${imgs.length > 1 ? `<div class="gallery-thumbs">${imgs.map((im, i) => `<img src="${esc(im)}" class="${i === 0 ? 'active' : ''}" onclick="Views.switchImg(this,'${esc(im)}')">`).join('')}</div>` : ''}
          </div>
          <div class="desc-box">
            <h3>📝 商品描述</h3>
            <p>${esc(p.description || '卖家很懒，什么都没写~')}</p>
            ${p.tags && p.tags.length ? `<div class="tag-list">${p.tags.map(t => `<span class="tag-item"># ${esc(t)}</span>`).join('')}</div>` : ''}
          </div>
          ${p.reviews && p.reviews.length ? `
          <div class="desc-box">
            <h3>⭐ 买家评价 (${p.reviews.length})</h3>
            ${p.reviews.map(rv => `
              <div style="display:flex;gap:12px;padding:14px 0;border-bottom:1px solid var(--border)">
                <img src="${avatar({ avatar: rv.avatar, username: rv.nickname })}" style="width:40px;height:40px;border-radius:50%">
                <div style="flex:1">
                  <div style="display:flex;justify-content:space-between;margin-bottom:6px">
                    <b>${esc(rv.nickname || '匿名')}</b>
                    <span style="color:#fbbf24">${'★'.repeat(rv.rating)}${'☆'.repeat(5 - rv.rating)}</span>
                  </div>
                  <p style="color:#c3cbe8;font-size:14px">${esc(rv.content)}</p>
                  <span style="font-size:11px;color:var(--txt-dim)">${timeAgo(rv.created_at)}</span>
                </div>
              </div>`).join('')}
          </div>` : ''}
        </div>

        <div class="detail-info">
          <div class="detail-title">${esc(p.title)}</div>
          <div class="detail-price-box">
            <span class="detail-price">${money(p.price)}</span>
            ${p.original_price > p.price ? `<span class="detail-orig">¥${money(p.original_price)}</span><span class="detail-save">省 ${save}%</span>` : ''}
          </div>
          <div class="detail-attrs">
            <div class="attr"><label>成色</label><b>${esc(p.condition || '-')}</b></div>
            <div class="attr"><label>分类</label><b>${p.category_icon || ''} ${esc(p.category_name || '-')}</b></div>
            <div class="attr"><label>所在地</label><b>📍 ${esc(p.location || '未知')}</b></div>
            <div class="attr"><label>库存</label><b>${p.stock} 件</b></div>
            <div class="attr"><label>浏览</label><b>👁 ${p.views}</b></div>
            <div class="attr"><label>点赞</label><b>❤ ${p.likes}</b></div>
          </div>

          <div class="seller-card" onclick="location.hash='#/profile/${p.seller_id}'">
            <img src="${avatar({ avatar: p.seller_avatar, username: p.seller_name })}">
            <div class="seller-info">
              <b>${esc(p.seller_name || '匿名卖家')}</b>
              <span>信用分 ${p.seller_credit || 100} · 加入于 ${p.seller_since ? new Date(p.seller_since).getFullYear() : '2024'}</span>
            </div>
            <span style="color:var(--cyan);font-size:13px;font-weight:700">查看主页 ›</span>
          </div>

          <div class="detail-actions">
            ${isOwner ? `
              <button class="btn btn-ghost" onclick="location.hash='#/edit/${p.id}'">✏️ 编辑</button>
              <button class="btn btn-danger" onclick="Views.deleteProduct(${p.id})">🗑️ 删除</button>
            ` : p.status === 'sold' ? `
              <button class="btn btn-ghost" disabled style="opacity:.5;cursor:not-allowed">已售出</button>
            ` : `
              <button class="btn btn-primary" onclick="Views.buyNow(${p.id})">⚡ 立即购买</button>
              <button class="btn btn-ghost" onclick="Views.addCart(${p.id})">🛒 加入购物车</button>
              <button class="btn btn-ghost" onclick="Views.chatSeller(${p.seller_id},${p.id})">💬 联系卖家</button>
            `}
            <button class="btn btn-ghost" onclick="Views.toggleFav(${p.id},this)" style="flex:0 0 auto;min-width:auto;padding:13px 18px">
              ${p.is_favorite ? '❤️' : '🤍'}
            </button>
          </div>
        </div>
      </div>

      ${p.similar && p.similar.length ? `
        <div class="section-title">🎯 相似推荐</div>
        <div class="grid">${p.similar.map((s, i) => productCard(s, i)).join('')}</div>
      ` : ''}
    `;
  }

  function switchImg(el, src) {
    $('#mainImg').src = src;
    $$('.gallery-thumbs img').forEach(i => i.classList.remove('active'));
    el.classList.add('active');
  }

  async function buyNow(pid) {
    if (!App.state.user) { toast('请先登录', 'error'); location.hash = '#/login'; return; }
    modal(`
      <h3>⚡ 确认购买</h3>
      <div class="form-row"><label>收货地址</label><input id="orderAddr" placeholder="请输入收货地址" value="${esc(App.state.user.phone ? '' : '')}"></div>
      <div class="form-row"><label>备注（可选）</label><input id="orderRemark" placeholder="给卖家留言"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="App.closeModal()">取消</button>
        <button class="btn btn-primary" onclick="Views.submitOrder(${pid})">确认下单</button>
      </div>
    `);
  }

  async function submitOrder(pid) {
    const address = $('#orderAddr').value.trim();
    const remark = $('#orderRemark').value.trim();
    if (!address) return toast('请填写收货地址', 'error');
    const r = await API.createOrder({ product_id: pid, quantity: 1, address, remark });
    if (r.code === 0) {
      toast('下单成功！订单号 ' + r.data.order_no, 'success');
      closeModal();
      App.loadUser();
      App.refreshBadges();
      location.hash = '#/orders';
    } else toast(r.msg, 'error');
  }

  async function addCart(pid) {
    if (!App.state.user) { toast('请先登录', 'error'); location.hash = '#/login'; return; }
    const r = await API.addCart(pid, 1);
    if (r.code === 0) { toast('已加入购物车 🛒', 'success'); App.refreshBadges(); }
    else toast(r.msg, 'error');
  }

  function chatSeller(sid, pid) {
    if (!App.state.user) { toast('请先登录', 'error'); location.hash = '#/login'; return; }
    location.hash = '#/chat?peer=' + sid + (pid ? '&product=' + pid : '');
  }

  async function deleteProduct(pid) {
    modal(`
      <h3>🗑️ 确认删除</h3>
      <p style="color:var(--txt-dim);margin-bottom:10px">删除后不可恢复，确定要删除这件商品吗？</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="App.closeModal()">取消</button>
        <button class="btn btn-danger" onclick="Views.confirmDelete(${pid})">确认删除</button>
      </div>
    `);
  }

  async function confirmDelete(pid) {
    const r = await API.deleteProduct(pid);
    if (r.code === 0) { toast('已删除', 'success'); closeModal(); location.hash = '#/my-products'; }
    else toast(r.msg, 'error');
  }

  // ---------------- 发布 / 编辑 ----------------
  async function publish(app, args) {
    if (!App.state.user) { location.hash = '#/login'; return; }
    const editId = args[0];
    let p = null;
    if (editId) {
      const r = await API.product(editId);
      if (r.code === 0) p = r.data;
    }
    app.innerHTML = `
      <div class="page-title">${editId ? '✏️ 编辑商品' : '🚀 发布闲置'}</div>
      <div class="page-sub">${editId ? '修改商品信息' : '填写商品信息，让更多人看到你的宝贝'}</div>
      <div class="form-card">
        <div class="form-row">
          <label>商品标题 <span class="req">*</span></label>
          <input id="fTitle" placeholder="例如：iPhone 15 Pro Max 256G 原色钛金属" value="${esc(p ? p.title : '')}">
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>售价（元） <span class="req">*</span></label>
            <input id="fPrice" type="number" placeholder="0.00" value="${p ? p.price : ''}">
          </div>
          <div class="form-row">
            <label>原价（元）</label>
            <input id="fOrig" type="number" placeholder="选填" value="${p && p.original_price ? p.original_price : ''}">
          </div>
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>分类</label>
            <select id="fCat">
              ${App.state.categories.map(c => `<option value="${c.id}" ${p && p.category_id === c.id ? 'selected' : ''}>${c.icon} ${esc(c.name)}</option>`).join('')}
            </select>
          </div>
          <div class="form-row">
            <label>成色</label>
            <select id="fCond">
              ${['全新', '几乎全新', '九成新', '八成新', '七成新', '六成新'].map(c => `<option ${p && p.condition === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid">
          <div class="form-row">
            <label>所在地</label>
            <input id="fLoc" placeholder="例如：北京·朝阳" value="${esc(p ? p.location : '')}">
          </div>
          <div class="form-row">
            <label>库存数量</label>
            <input id="fStock" type="number" value="${p ? p.stock : 1}" min="1">
          </div>
        </div>
        <div class="form-row">
          <label>商品描述</label>
          <textarea id="fDesc" placeholder="详细描述商品的成色、使用情况、配件等...">${esc(p ? p.description : '')}</textarea>
        </div>
        <div class="form-row">
          <label>图片链接（多个用逗号分隔）</label>
          <input id="fImgs" placeholder="https://... , https://..." value="${esc(p && p.images ? p.images.join(',') : '')}">
          <div class="img-preview" id="imgPreview"></div>
        </div>
        <div class="form-row">
          <label>标签（多个用逗号分隔）</label>
          <input id="fTags" placeholder="例如：苹果,手机,5G" value="${esc(p && p.tags ? p.tags.join(',') : '')}">
        </div>
        <div class="modal-actions">
          <button class="btn btn-ghost" onclick="history.back()">取消</button>
          <button class="btn btn-primary" onclick="Views.submitProduct(${editId || 0})">${editId ? '保存修改' : '立即发布'}</button>
        </div>
      </div>
    `;
    const imgsInput = $('#fImgs');
    const preview = () => {
      const urls = imgsInput.value.split(',').map(s => s.trim()).filter(Boolean);
      $('#imgPreview').innerHTML = urls.map(u => `<img src="${esc(u)}" onerror="this.style.display='none'">`).join('');
    };
    imgsInput.addEventListener('input', preview);
    preview();
  }

  async function submitProduct(editId) {
    const title = $('#fTitle').value.trim();
    const price = parseFloat($('#fPrice').value);
    if (!title) return toast('请填写标题', 'error');
    if (!price || price <= 0) return toast('请填写有效价格', 'error');
    const imgs = $('#fImgs').value.split(',').map(s => s.trim()).filter(Boolean);
    const tags = $('#fTags').value.split(',').map(s => s.trim()).filter(Boolean);
    const data = {
      title, price,
      original_price: parseFloat($('#fOrig').value) || 0,
      category_id: parseInt($('#fCat').value),
      condition: $('#fCond').value,
      location: $('#fLoc').value.trim(),
      stock: parseInt($('#fStock').value) || 1,
      description: $('#fDesc').value.trim(),
      images: imgs, tags,
      cover: imgs[0] || '',
    };
    const r = editId ? await API.updateProduct(editId, data) : await API.createProduct(data);
    if (r.code === 0) {
      toast(editId ? '修改成功' : '发布成功 🎉', 'success');
      location.hash = editId ? '#/product/' + editId : '#/product/' + r.data.id;
    } else toast(r.msg, 'error');
  }

  // ---------------- 认证页 ----------------
  function login(app) {
    app.innerHTML = `
      <div class="auth-wrap">
        <h2>欢迎回来 👋</h2>
        <div class="sub">登录二手集市，开启你的闲置交易之旅</div>
        <div class="auth-tabs">
          <div class="auth-tab active" id="tabLogin" onclick="Views.switchAuth('login')">登录</div>
          <div class="auth-tab" id="tabReg" onclick="Views.switchAuth('reg')">注册</div>
        </div>
        <div id="authForm"></div>
        <div class="auth-hint">
          <b>演示账号：</b><br>
          管理员 admin / admin123<br>
          普通用户 alice / 123456 · bob / 123456 · carol / 123456
        </div>
      </div>
    `;
    renderAuthForm('login');
  }

  function switchAuth(mode) {
    $('#tabLogin').classList.toggle('active', mode === 'login');
    $('#tabReg').classList.toggle('active', mode === 'reg');
    renderAuthForm(mode);
  }

  function renderAuthForm(mode) {
    const isLogin = mode === 'login';
    $('#authForm').innerHTML = `
      <div class="form-row"><label>用户名</label><input id="aUser" placeholder="请输入用户名"></div>
      ${isLogin ? '' : '<div class="form-row"><label>昵称</label><input id="aNick" placeholder="给自己起个昵称"></div>'}
      <div class="form-row"><label>密码</label><input id="aPass" type="password" placeholder="至少 6 位"></div>
      <button class="btn btn-primary" style="width:100%;justify-content:center;margin-top:8px" onclick="Views.doAuth('${mode}')">
        ${isLogin ? '登 录' : '注 册'}
      </button>
    `;
    $('#aPass').addEventListener('keydown', e => { if (e.key === 'Enter') Views.doAuth(mode); });
  }

  async function doAuth(mode) {
    const u = $('#aUser').value.trim();
    const p = $('#aPass').value;
    if (!u || !p) return toast('请填写完整', 'error');
    let r;
    if (mode === 'login') r = await API.login(u, p);
    else r = await API.register(u, p, ($('#aNick') || {}).value || u);
    if (r.code === 0) {
      API.setToken(r.data.token);
      toast(mode === 'login' ? '登录成功，欢迎回来！' : '注册成功，欢迎加入！', 'success');
      await App.loadUser();
      App.initSocket();
      App.refreshBadges();
      location.hash = '#/';
    } else toast(r.msg, 'error');
  }

  return {
    productCard, toggleFav, home, setQuery, productDetail, switchImg,
    buyNow, submitOrder, addCart, chatSeller, deleteProduct, confirmDelete,
    publish, submitProduct, login, switchAuth, renderAuthForm, doAuth,
    appendMessage: () => {}, // 由 Part2 覆盖
  };
})();
