/* ============================================================
   二手集市 · 启动引导 (路由注册 + 初始化)
   ============================================================ */
(function () {
  const V = Views;

  // 注册路由
  App.register('home', V.home);
  App.register('product', V.productDetail);
  App.register('publish', V.publish);
  App.register('edit', V.publish);
  App.register('login', V.login);
  App.register('cart', V.cart);
  App.register('orders', V.orders);
  App.register('order', V.orderDetail);
  App.register('favorites', V.favorites);
  App.register('my-products', V.myProducts);
  App.register('history', V.history);
  App.register('profile', V.profile);
  App.register('settings', V.settings);
  App.register('chat', V.chat);
  App.register('admin', V.admin);

  // 启动
  document.addEventListener('DOMContentLoaded', () => {
    App.init();
  });
})();
