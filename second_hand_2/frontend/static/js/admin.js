/* ============================================================
   管理后台：数据看板 / 用户 / 商品 / 订单 / 公告 / 审计
   ============================================================ */

/* ---------------- 纯 Canvas 图表 ---------------- */
const Chart = {
  _fit(cv) {
    const dpr = window.devicePixelRatio || 1;
    const rect = cv.getBoundingClientRect();
    cv.width = rect.width * dpr; cv.height = (cv.dataset.h ? +cv.dataset.h : 240) * dpr;
    cv.style.height = (cv.dataset.h ? +cv.dataset.h : 240) + 'px';
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: rect.width, h: +(cv.dataset.h || 240) };
  },
  line(cv, labels, series) {
    const { ctx, w, h } = this._fit(cv);
    const pad = { l: 42, r: 14, t: 16, b: 26 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const max = Math.max(1, ...series.flatMap(s => s.data));
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
    ctx.fillStyle = '#6b7794'; ctx.font = '11px system-ui'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + ih * i / 4;
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillText(Math.round(max * (1 - i / 4)), pad.l - 8, y + 4);
    }
    ctx.textAlign = 'center';
    const step = labels.length > 1 ? iw / (labels.length - 1) : iw;
    labels.forEach((lb, i) => { if (labels.length <= 10 || i % 2 === 0) ctx.fillText(lb, pad.l + step * i, h - 8); });
    series.forEach(s => {
      const pts = s.data.map((v, i) => [pad.l + step * i, pad.t + ih * (1 - v / max)]);
      const g = ctx.createLinearGradient(0, pad.t, 0, pad.t + ih);
      g.addColorStop(0, s.color + '55'); g.addColorStop(1, s.color + '00');
      ctx.beginPath(); ctx.moveTo(pts[0][0], pad.t + ih);
      pts.forEach(p => ctx.lineTo(p[0], p[1]));
      ctx.lineTo(pts[pts.length - 1][0], pad.t + ih); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
      ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.strokeStyle = s.color; ctx.lineWidth = 2.5; ctx.stroke();
      pts.forEach(p => { ctx.beginPath(); ctx.arc(p[0], p[1], 3.5, 0, 6.3); ctx.fillStyle = s.color; ctx.fill(); });
    });
  },
  bars(cv, labels, data) {
    const { ctx, w, h } = this._fit(cv);
    const pad = { l: 42, r: 14, t: 16, b: 30 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const max = Math.max(1, ...data);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#6b7794'; ctx.font = '11px system-ui'; ctx.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const y = pad.t + ih * i / 4;
      ctx.strokeStyle = 'rgba(255,255,255,.08)';
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillText(Math.round(max * (1 - i / 4)), pad.l - 8, y + 4);
    }
    const bw = iw / data.length * .55, gap = iw / data.length;
    ctx.textAlign = 'center';
    data.forEach((v, i) => {
      const x = pad.l + gap * i + (gap - bw) / 2;
      const bh = ih * (v / max);
      const g = ctx.createLinearGradient(0, pad.t + ih - bh, 0, pad.t + ih);
      g.addColorStop(0, '#ec4899'); g.addColorStop(1, '#7c3aed');
      ctx.fillStyle = g;
      ctx.beginPath();
      const r = 6, y = pad.t + ih - bh;
      ctx.moveTo(x, pad.t + ih); ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.lineTo(x + bw - r, y); ctx.quadraticCurveTo(x + bw, y, x + bw, y + r);
      ctx.lineTo(x + bw, pad.t + ih); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#9aa6c4'; ctx.fillText(labels[i], x + bw / 2, h - 10);
    });
  },
  donut(cv, items) {
    const { ctx, w, h } = this._fit(cv);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 12, r = R * .6;
    const total = items.reduce((a, b) => a + b.value, 0) || 1;
    let ang = -Math.PI / 2;
    ctx.clearRect(0, 0, w, h);
    items.forEach(it => {
      const a2 = ang + it.value / total * Math.PI * 2;
      ctx.beginPath(); ctx.arc(cx, cy, R, ang, a2); ctx.arc(cx, cy, r, a2, ang, true);
      ctx.closePath(); ctx.fillStyle = it.color; ctx.fill();
      ang = a2;
    });
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.font = '700 22px system-ui'; ctx.fillText(total, cx, cy);
    ctx.font = '11px system-ui'; ctx.fillStyle = '#9aa6c4'; ctx.fillText('商品总数', cx, cy + 18);
  }
};
const PALETTE = ['#7c3aed', '#ec4899', '#06b6d4', '#f59e0b', '#22c55e', '#f43f5e', '#8b5cf6', '#0ea5e9', '#84cc16', '#f97316'];

/* ---------------- 管理后台 ---------------- */
Views.admin = async function (app) {
  if (!Store.requireLogin()) { app.innerHTML = emptyState('🔐', '请先登录'); return; }
  if (Store.user.role !== 'admin') { app.innerHTML = emptyState('⛔', '需要管理员权限，请使用 admin / admin123 登录'); return; }
  let tab = 'dashboard';
  app.innerHTML = `
    <div class="page-head"><div><div class="page-title">管理<span>后台</span></div>
      <div class="page-sub">平台运营数据一览与全站管理</div></div>
      <button class="btn btn-sm btn-cyan" id="a-refresh">↻ 刷新数据</button></div>
    <div class="tabs">
      <button data-t="dashboard" class="on">📊 数据看板</button>
      <button data-t="users">👥 用户管理</button>
      <button data-t="products">📦 商品管理</button>
      <button data-t="orders">🧾 订单管理</button>
      <button data-t="broadcast">📢 全站公告</button>
      <button data-t="redis">⚙️ Redis / 审计</button>
    </div>
    <div id="a-content"></div>`;
  const content = app.querySelector('#a-content');
  const render = async () => {
    app.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    if (tab === 'dashboard') await renderDashboard(content);
    else if (tab === 'users') await renderUsers(content);
    else if (tab === 'products') await renderProducts(content);
    else if (tab === 'orders') await renderOrders(content);
    else if (tab === 'broadcast') await renderBroadcast(content);
    else await renderRedis(content);
  };
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; render(); });
  app.querySelector('#a-refresh').onclick = () => { UI.ok('数据已刷新'); render(); };
  render();
};

async function renderDashboard(root) {
  root.innerHTML = '<div class="skel" style="height:300px"></div>';
  const [stats, trend, cats] = await Promise.all([
    API.get('/api/admin/stats'), API.get('/api/admin/trend?days=7'), API.get('/api/admin/category-stats')]);
  const s = stats.data || {}, tr = (trend.data && trend.data.list) || [], ct = (cats.data && cats.data.list) || [];
  root.innerHTML = `
    <div class="admin-grid">
      <div class="kpi"><div class="ico">👥</div><b>${s.users || 0}</b><span>注册用户 · 在线 ${s.online || 0}</span></div>
      <div class="kpi"><div class="ico">📦</div><b>${s.on_sale || 0}</b><span>在售商品 / 共 ${s.products || 0}</span></div>
      <div class="kpi"><div class="ico">🧾</div><b>${s.orders || 0}</b><span>累计订单</span></div>
      <div class="kpi"><div class="ico">💰</div><b>¥${(s.gmv || 0).toFixed(0)}</b><span>平台 GMV</span></div>
      <div class="kpi"><div class="ico">⭐</div><b>${s.avg_credit || 0}</b><span>平均信用分</span></div>
      <div class="kpi"><div class="ico">💬</div><b>${s.messages || 0}</b><span>私信消息</span></div>
    </div>
    <div class="charts">
      <div class="chart-box">
        <h3>📈 近 7 日成交趋势</h3>
        <canvas class="chart" id="ch-trend" data-h="280"></canvas>
        <div class="chart-legend">
          <span><i style="background:#ec4899"></i>订单数</span>
          <span><i style="background:#06b6d4"></i>新增用户</span>
        </div>
      </div>
      <div class="chart-box">
        <h3>🍩 分类商品分布</h3>
        <canvas class="chart" id="ch-donut" data-h="280"></canvas>
        <div class="chart-legend">${ct.slice(0, 6).map((c, i) =>
    `<span><i style="background:${PALETTE[i]}"></i>${esc(c.name)} ${c.count}</span>`).join('')}</div>
      </div>
    </div>
    <div class="charts" style="grid-template-columns:1fr;margin-top:18px">
      <div class="chart-box">
        <h3>💹 每日 GMV</h3>
        <canvas class="chart" id="ch-gmv" data-h="240"></canvas>
      </div>
    </div>`;
  setTimeout(() => {
    Chart.line(qs('#ch-trend'), tr.map(t => t.date), [
      { name: 'orders', color: '#ec4899', data: tr.map(t => t.orders) },
      { name: 'users', color: '#06b6d4', data: tr.map(t => t.users) },
    ]);
    Chart.donut(qs('#ch-donut'), ct.slice(0, 8).map((c, i) => ({ value: c.count, color: PALETTE[i % PALETTE.length] })));
    Chart.bars(qs('#ch-gmv'), tr.map(t => t.date), tr.map(t => Math.round(t.gmv)));
  }, 30);
  const redraw = () => {
    Chart.line(qs('#ch-trend'), tr.map(t => t.date), [
      { name: 'orders', color: '#ec4899', data: tr.map(t => t.orders) },
      { name: 'users', color: '#06b6d4', data: tr.map(t => t.users) }]);
    Chart.donut(qs('#ch-donut'), ct.slice(0, 8).map((c, i) => ({ value: c.count, color: PALETTE[i % PALETTE.length] })));
    Chart.bars(qs('#ch-gmv'), tr.map(t => t.date), tr.map(t => Math.round(t.gmv)));
  };
  window.addEventListener('resize', function h() { if (!document.body.contains(root)) { window.removeEventListener('resize', h); return; } redraw(); });
}

async function renderUsers(root) {
  const r = await API.get('/api/admin/users?size=50');
  const list = r.data.list;
  root.innerHTML = `
    <div class="tbl-wrap"><table class="table">
      <thead><tr><th>ID</th><th>用户</th><th>角色</th><th>信用</th><th>余额</th><th>商品/订单</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>${list.map(u => `<tr>
        <td>#${u.user_id}</td>
        <td><div style="display:flex;align-items:center;gap:9px"><img src="${esc(avatarOf(u))}" style="width:32px;height:32px;border-radius:9px">
          <div><b>${esc(u.nickname)}</b><div style="font-size:11px;color:var(--muted)">@${esc(u.username)}</div></div></div></td>
        <td>${u.role === 'admin' ? '👑 管理员' : '普通用户'}</td>
        <td>${u.credit_score}</td>
        <td>${money(u.balance)}</td>
        <td>${u.product_count} / ${u.buy_count}</td>
        <td>${u.status === 1 ? '<span class="status-pill s-completed">正常</span>' : '<span class="status-pill s-cancelled">封禁</span>'}</td>
        <td><div style="display:flex;gap:6px">
          <button class="btn btn-sm" data-toggle="${u.user_id}" data-status="${u.status}">${u.status === 1 ? '封禁' : '解封'}</button>
          <button class="btn btn-sm" data-role="${u.user_id}" data-r="${u.role}">${u.role === 'admin' ? '降为用户' : '升为管理'}</button>
        </div></td></tr>`).join('')}</tbody>
    </table></div>`;
  root.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
    const ns = b.dataset.status === '1' ? 0 : 1;
    const res = await API.put('/api/admin/users/' + b.dataset.toggle, { status: ns });
    if (res.code === 0) { UI.ok('操作成功'); renderUsers(root); } else UI.err(res.msg);
  });
  root.querySelectorAll('[data-role]').forEach(b => b.onclick = async () => {
    const nr = b.dataset.r === 'admin' ? 'user' : 'admin';
    const res = await API.put('/api/admin/users/' + b.dataset.role, { role: nr });
    if (res.code === 0) { UI.ok('操作成功'); renderUsers(root); } else UI.err(res.msg);
  });
}

async function renderProducts(root) {
  const r = await API.get('/api/admin/products?size=50');
  const list = r.data.list;
  root.innerHTML = `
    <div class="tbl-wrap"><table class="table">
      <thead><tr><th>ID</th><th>商品</th><th>卖家</th><th>价格</th><th>浏览/点赞</th><th>状态</th><th>精选</th><th>操作</th></tr></thead>
      <tbody>${list.map(p => `<tr>
        <td>#${p.id}</td>
        <td><div style="display:flex;align-items:center;gap:9px">
          <img src="${esc((p.images && p.images[0]) || '')}" style="width:44px;height:44px;border-radius:9px;object-fit:cover">
          <b style="max-width:220px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.title)}</b></div></td>
        <td>${esc(p.seller_name || '')}</td>
        <td>${money(p.price)}</td>
        <td>${p.views} / ${p.likes}</td>
        <td>${p.status === 'on_sale' ? '<span class="status-pill s-completed">在售</span>' : p.status === 'sold' ? '<span class="status-pill s-paid">已售</span>' : '<span class="status-pill s-cancelled">已下架</span>'}</td>
        <td>${p.is_featured ? '⭐' : '—'}</td>
        <td><div style="display:flex;gap:6px">
          <button class="btn btn-sm" data-feat="${p.id}" data-v="${p.is_featured}">${p.is_featured ? '取消精选' : '设为精选'}</button>
          <button class="btn btn-sm btn-danger" data-rm="${p.id}">下架</button>
        </div></td></tr>`).join('')}</tbody>
    </table></div>`;
  root.querySelectorAll('[data-feat]').forEach(b => b.onclick = async () => {
    const res = await API.put('/api/admin/products/' + b.dataset.feat, { is_featured: b.dataset.v !== '1' });
    if (res.code === 0) { UI.ok('已更新'); renderProducts(root); } else UI.err(res.msg);
  });
  root.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => UI.confirm('确定下架该商品？', async () => {
    const res = await API.put('/api/admin/products/' + b.dataset.rm, { status: 'removed' });
    if (res.code === 0) { UI.ok('已下架'); renderProducts(root); } else UI.err(res.msg);
  }));
}

async function renderOrders(root) {
  const r = await API.get('/api/admin/orders?size=50');
  const list = r.data.list;
  root.innerHTML = `
    <div class="tbl-wrap"><table class="table">
      <thead><tr><th>订单号</th><th>商品</th><th>买家</th><th>卖家</th><th>金额</th><th>状态</th><th>时间</th></tr></thead>
      <tbody>${list.map(o => `<tr>
        <td style="font-size:12px">${esc(o.order_no)}</td>
        <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(o.title)}</td>
        <td>${esc(o.buyer_name || '')}</td><td>${esc(o.seller_name || '')}</td>
        <td><b>${money(o.total_amount)}</b></td>
        <td>${statusPill(o.status)}</td>
        <td style="font-size:12px;color:var(--muted)">${o.created_at}</td></tr>`).join('')}</tbody>
    </table></div>`;
}

async function renderBroadcast(root) {
  root.innerHTML = `
    <div class="glass card" style="max-width:620px">
      <h3 style="margin-bottom:16px">📢 发布全站公告</h3>
      <div class="form-row"><label>公告标题</label><input class="input" id="bc-title" placeholder="例如：双十一大促开启！"></div>
      <div class="form-row"><label>公告内容</label><textarea class="input" id="bc-content" placeholder="输入要推送给全体用户的内容…"></textarea></div>
      <button class="btn btn-grad btn-block" id="bc-go">🚀 立即推送（站内信 + 实时弹送）</button>
      <p class="hint">将通过数据库站内信 + Socket.IO 实时广播给所有在线用户。</p>
    </div>`;
  root.querySelector('#bc-go').onclick = async () => {
    const title = root.querySelector('#bc-title').value.trim();
    const content = root.querySelector('#bc-content').value.trim();
    if (!title || !content) return UI.err('标题和内容不能为空');
    const res = await API.post('/api/admin/broadcast', { title, content });
    if (res.code === 0) { UI.ok(res.msg); root.querySelector('#bc-title').value = ''; root.querySelector('#bc-content').value = ''; }
    else UI.err(res.msg);
  };
}

async function renderRedis(root) {
  const [info, audit] = await Promise.all([API.get('/api/admin/redis-info'), API.get('/api/admin/audit')]);
  const d = info.data || {};
  root.innerHTML = `
    <div class="admin-grid">
      <div class="kpi"><div class="ico">🗄️</div><b>${d.dbsize || 0}</b><span>Redis Key 总数</span></div>
      <div class="kpi"><div class="ico">🟢</div><b>${d.online_users || 0}</b><span>当前在线用户</span></div>
      <div class="kpi"><div class="ico">🔥</div><b>${(d.hot_products || []).length}</b><span>热度榜条目</span></div>
    </div>
    <div class="charts">
      <div class="chart-box">
        <h3>⚙️ Redis 热度排行榜 (ZSET)</h3>
        <div class="tbl-wrap"><table class="table"><thead><tr><th>商品ID</th><th>热度分</th></tr></thead>
          <tbody>${(d.hot_products || []).map(([k, v]) => `<tr><td>#${k}</td><td><b style="color:#fbbf24">${v}</b></td></tr>`).join('')}</tbody></table></div>
      </div>
      <div class="chart-box">
        <h3>🔑 键空间采样</h3>
        <div style="display:flex;flex-wrap:wrap;gap:8px">${(d.keys || []).map(k =>
    `<span class="chip" style="font-size:11px">${esc(k)}</span>`).join('') || '<span style="color:var(--muted)">暂无</span>'}</div>
      </div>
    </div>
    <div class="chart-box" style="margin-top:18px">
      <h3>📝 操作审计日志</h3>
      <div class="tbl-wrap"><table class="table">
        <thead><tr><th>时间</th><th>用户</th><th>操作</th><th>详情</th><th>IP</th></tr></thead>
        <tbody>${(audit.data && audit.data.list || []).map(a => `<tr>
          <td style="font-size:12px;color:var(--muted)">${a.created_at}</td>
          <td>${esc(a.nickname || ('#' + a.user_id))}</td>
          <td><span class="chip">${esc(a.action)}</span></td>
          <td style="font-size:12px;color:var(--muted);max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.detail)}</td>
          <td style="font-size:12px;color:var(--muted)">${esc(a.ip)}</td></tr>`).join('')}
        </tbody></table></div>
    </div>`;
}
