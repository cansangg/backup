/* ============================================================
   二手集市 · API 客户端
   ============================================================ */
const API = (() => {
  const BASE = '';
  let token = localStorage.getItem('sh_token') || '';

  function setToken(t) {
    token = t || '';
    if (t) localStorage.setItem('sh_token', t);
    else localStorage.removeItem('sh_token');
  }
  function getToken() { return token; }

  async function request(method, path, body, isForm) {
    const headers = {};
    if (token) headers['Authorization'] = 'Bearer ' + token;
    let payload;
    if (isForm) {
      payload = body;
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    try {
      const res = await fetch(BASE + path, { method, headers, body: payload });
      const data = await res.json().catch(() => ({ code: res.status, msg: '响应解析失败' }));
      if (res.status === 401) {
        setToken('');
        if (window.App) App.onUnauthorized();
      }
      return data;
    } catch (e) {
      return { code: -1, msg: '网络错误: ' + e.message, data: null };
    }
  }

  const get = (p) => request('GET', p);
  const post = (p, b) => request('POST', p, b);
  const put = (p, b) => request('PUT', p, b);
  const del = (p) => request('DELETE', p);

  return {
    setToken, getToken,
    // auth
    login: (u, p) => post('/api/auth/login', { username: u, password: p }),
    register: (u, p, n) => post('/api/auth/register', { username: u, password: p, nickname: n }),
    logout: () => post('/api/auth/logout'),
    me: () => get('/api/auth/me'),
    // products
    categories: () => get('/api/categories'),
    products: (q) => get('/api/products?' + new URLSearchParams(q)),
    product: (id) => get('/api/products/' + id),
    createProduct: (d) => post('/api/products', d),
    updateProduct: (id, d) => put('/api/products/' + id, d),
    deleteProduct: (id) => del('/api/products/' + id),
    likeProduct: (id) => post('/api/products/' + id + '/like'),
    myProducts: () => get('/api/products/mine'),
    // favorites
    favorites: () => get('/api/favorites'),
    toggleFavorite: (id) => post('/api/favorites/' + id),
    // cart
    cart: () => get('/api/cart'),
    addCart: (id, q) => post('/api/cart', { product_id: id, quantity: q || 1 }),
    updateCart: (id, q) => put('/api/cart/' + id, { quantity: q }),
    delCart: (id) => del('/api/cart/' + id),
    // orders
    createOrder: (d) => post('/api/orders', d),
    orders: (role, status) => get('/api/orders?role=' + (role || 'buyer') + (status ? '&status=' + status : '')),
    order: (id) => get('/api/orders/' + id),
    updateOrderStatus: (id, s) => put('/api/orders/' + id + '/status', { status: s }),
    // reviews
    createReview: (d) => post('/api/reviews', d),
    userReviews: (id) => get('/api/users/' + id + '/reviews'),
    // user
    userProfile: (id) => get('/api/users/' + id),
    updateProfile: (d) => put('/api/users/me', d),
    changePassword: (o, n) => put('/api/users/me/password', { old_password: o, new_password: n }),
    recharge: (a) => post('/api/users/me/recharge', { amount: a }),
    history: () => get('/api/users/me/history'),
    myStats: () => get('/api/users/me/stats'),
    // notifications
    notifications: () => get('/api/notifications'),
    readNotifications: (id) => post('/api/notifications/read', id ? { id } : {}),
    // chat
    conversations: () => get('/api/chat/conversations'),
    chatHistory: (peer) => get('/api/chat/history?peer_id=' + peer),
    chatSend: (to, content, pid) => post('/api/chat/send', { receiver_id: to, content, product_id: pid || 0 }),
    chatUnread: () => get('/api/chat/unread'),
    // admin
    adminStats: () => get('/api/admin/stats'),
    adminUsers: (page, kw) => get('/api/admin/users?page=' + (page || 1) + (kw ? '&kw=' + encodeURIComponent(kw) : '')),
    adminToggleUser: (id, s) => put('/api/admin/users/' + id + '/status', { status: s }),
    adminSetRole: (id, r) => put('/api/admin/users/' + id + '/role', { role: r }),
    adminProducts: (page) => get('/api/admin/products?page=' + (page || 1)),
    adminFeature: (id, f) => put('/api/admin/products/' + id + '/feature', { featured: f }),
    adminOrders: (page) => get('/api/admin/orders?page=' + (page || 1)),
    adminBroadcast: (t, c) => post('/api/admin/broadcast', { title: t, content: c }),
    health: () => get('/health'),
  };
})();
