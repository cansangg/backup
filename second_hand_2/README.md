# 🛍️ 二手集市 · SecondHand Market

一个**绚丽动效** + **复杂功能**的二手商品交易平台，前后端一体，支持实时私信、竞拍、秒杀、Redis 排行榜与管理后台。
后端监听 **8888** 端口，接入 **MySQL + Redis**（端口与密码取自 `../chat_room`，未修改其中任何文件）。

---

## 🚀 一键启动

```bash
cd unknown2
chmod +x run.sh
./run.sh
```

启动后即可访问：

| 场景 | 地址 |
|---|---|
| 本机 | `http://127.0.0.1:8888` |
| **其他电脑（局域网）** | `http://<本机IP>:8888`（脚本会自动打印，例如 `http://10.1.0.4:8888`） |
| 健康检查 | `http://<本机IP>:8888/health` |

其他命令：

```bash
./run.sh stop      # 停止
./run.sh restart   # 重启
./run.sh status    # 查看状态
SH_PORT=9999 ./run.sh   # 自定义端口
```

脚本会自动：检查 Python 环境 → 自动安装缺失依赖 → 释放端口 → 启动服务 → 初始化数据库 → 健康检查 → 打印访问地址。

---

## 👤 演示账号

| 角色 | 用户名 | 密码 | 说明 |
|---|---|---|---|
| 管理员 | `admin` | `admin123` | 可进入管理后台 |
| 普通用户 | `alice` | `123456` | 已有商品/收藏/订单/私信 |
| 普通用户 | `bob` / `carol` / `david` / `emma` / `frank` | `123456` | 演示卖家 |

> 也可以直接在页面右上角注册新账号。

---

## ✨ 功能总览

### 核心交易
- 🔐 **用户系统**：注册 / 登录（JWT + bcrypt）、登出黑名单、限流防爆破、个人资料、信用分、余额
- 📦 **商品管理**：发布 / 编辑 / 下架、多图（上传或一键生成渐变占位图）、分类、成色、标签、库存、所在地
- 🔍 **智能市场**：关键词搜索 + 输入联想、分类 / 成色 / 价格区间筛选、5 种排序、分页
- 🛒 **购物车**：加购、数量增减、批量结算、单件直购
- 💰 **订单闭环**：下单 → 付款（余额自动结算 + 平台佣金）→ 发货 → 收货 → 完成 / 取消 / 退款
- ❤️ **收藏 / 点赞**：收藏（MySQL）+ 点赞（Redis Set 去重）
- ⭐ **评价系统**：订单评价、卖家信用分自动升降
- 👣 **浏览足迹**：自动记录
- 👥 **社交**：关注 / 粉丝、用户主页

### 进阶玩法
- 🔨 **限时竞拍**：实时出价、价高者得、出价被超越实时提醒、竞拍倒计时
- ⚡ **限时秒杀**：Redis 原子扣减防超卖、每人限购、进度条、倒计时
- 🏆 **风云排行榜**：金牌卖家榜 + 商品热度榜（Redis ZSET）
- 🔔 **通知中心**：订单 / 系统 / 活动 / 关注 / 评价 / 竞拍通知
- 💬 **实时私信**：Socket.IO 双向推送、会话列表、未读角标、正在输入
- 📢 **全站公告**：管理后台一键推送，在线用户实时弹送

### 管理后台
- 📊 **数据看板**：用户 / 商品 / 订单 / GMV / 私信 KPI，7 日趋势折线图、每日 GMV 柱状图、分类分布环形图（**纯 Canvas 手绘，无第三方图表库**）
- 👥 **用户管理**：封禁 / 解封、角色升降
- 📦 **商品管理**：设为精选、下架
- 🧾 **订单管理**：全平台订单总览
- 📢 **公告推送**
- ⚙️ **Redis / 审计**：Key 统计、热点榜、在线用户、键空间采样、操作审计日志

### 视觉体验
- 🌌 动态极光渐变 + 网格 + **Canvas 粒子星链**背景
- 💎 玻璃拟态（Glassmorphism）卡片、霓虹渐变、悬停光晕
- ✨ 启动动画、轮播 Hero、骨架屏、水波纹按钮、Toast、玻璃弹窗
- ⏱ 实时倒计时、状态时间线、星级评分
- 📱 完整响应式布局

---

## 🏗️ 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Python 3 · Flask · Flask-SocketIO（threading + WebSocket） |
| 数据库 | MySQL 8 · PyMySQL · DBUtils 连接池 · 参数化查询 |
| 缓存 | Redis · 点赞去重 / 热度 ZSET 榜 / 登录限流 / 秒杀防超卖 / 在线用户 / 缓存 |
| 认证 | JWT（PyJWT）+ bcrypt |
| 前端 | 原生 JS 单页应用（Hash Router）· Socket.IO Client · 纯 CSS3 · Canvas 图表 |

---

## ⚙️ 配置说明

数据库凭证默认取自 `../chat_room`：

- **MySQL**：`127.0.0.1:3306`，用户 `root`，密码 `Ltm66666@`，库 `sh_market_db`
- **Redis**：`127.0.0.1:6379`，无密码，db `2`

均可用环境变量覆盖：

```bash
export SH_MYSQL_HOST=127.0.0.1 SH_MYSQL_PORT=3306
export SH_MYSQL_USER=root SH_MYSQL_PASSWORD='Ltm66666@' SH_MYSQL_DB=sh_market_db
export SH_REDIS_HOST=127.0.0.1 SH_REDIS_PORT=6379 SH_REDIS_DB=2
export SH_PORT=8888 SH_HOST=0.0.0.0
./run.sh
```

> Redis 连接失败时系统会自动降级（不影响主流程），MySQL 为必需。

---

## 📁 目录结构

```
unknown2/
├── run.sh                     # 一键启动脚本 ⭐
├── requirements.txt
├── backend/
│   ├── app.py                 # Flask 主程序 + SocketIO + 首页聚合接口
│   ├── config.py              # MySQL / Redis / 应用配置
│   ├── db.py                  # 连接池 + Redis + 缓存/限流工具
│   ├── init_db.py             # 建库建表 + 丰富种子数据
│   ├── utils.py               # 统一响应 / JWT / 装饰器 / 通知
│   ├── socket_events.py       # 实时事件（私信/通知/广播/竞拍/在线）
│   ├── routes_auth.py         # 认证
│   ├── routes_product.py      # 商品 / 分类 / 点赞 / SVG 占位图
│   ├── routes_trade.py        # 购物车 / 订单 / 支付 / 评价
│   ├── routes_user.py         # 用户中心 / 收藏 / 关注 / 足迹 / 通知 / 钱包
│   ├── routes_chat.py         # 私信
│   ├── routes_admin.py        # 管理后台
│   ├── routes_extra.py        # 竞拍 / 秒杀
│   └── test_e2e.py            # 端到端自动化测试
├── frontend/
│   ├── index.html
│   └── static/
│       ├── css/style.css      # 全套绚丽样式
│       ├── js/api.js          # API / 状态 / Socket / UI 组件 / 粒子背景
│       ├── js/views.js        # 首页 / 市场 / 详情 / 发布
│       ├── js/views2.js       # 购物车 / 订单 / 个人中心 / 聊天 / 竞拍 / 秒杀 / 排行榜
│       ├── js/admin.js        # 管理后台 + Canvas 图表
│       ├── js/app.js          # 路由 + 顶栏 + 初始化
│       └── vendor/socket.io.min.js
├── uploads/                   # 上传图片
└── logs/server.out            # 运行日志
```

---

## 🔌 API 概览

统一返回 `{code, msg, data}`，`code=0` 表示成功。需登录的接口使用 `Authorization: Bearer <token>`。

```
认证    POST /api/auth/register|login|logout      GET /api/auth/me
首页    GET  /api/overview                        GET /health
商品    GET  /api/products  /api/products/hot  /api/products/recommend  /api/products/<id>
        POST|PUT|DELETE /api/products[/<id>]      POST /api/products/<id>/like
        GET  /api/categories  /api/search/suggest  /api/my/products  /api/img/<seed>.svg
购物车  GET|POST /api/cart   PUT|DELETE /api/cart/<id>   DELETE /api/cart
订单    GET|POST /api/orders  GET /api/orders/<id>  PUT /api/orders/<id>/status
        POST /api/orders/<id>/review              GET /api/reviews
用户    GET /api/users/<id>  PUT /api/users/me  POST /api/users/me/recharge
        GET /api/users/me/wallet  POST /api/users/<id>/follow  GET /api/leaderboard
收藏    GET /api/favorites   POST /api/favorites/<id>
足迹    GET /api/history      POST /api/history/<id>
通知    GET /api/notifications  POST /api/notifications/read  DELETE /api/notifications/<id>
私信    GET /api/chat/conversations|history|unread   POST /api/chat/send|read
竞拍    GET /api/auctions  GET /api/auctions/<id>  POST /api/auctions  POST /api/auctions/<id>/bid
秒杀    GET /api/flash      POST /api/flash/<id>/buy
管理    GET /api/admin/stats|trend|category-stats|users|products|orders|audit|redis-info
        PUT /api/admin/users/<id>  /api/admin/products/<id>   POST /api/admin/broadcast
上传    POST /api/upload
```

---

## 🧪 自测

服务启动后执行：

```bash
cd backend && python3 test_e2e.py
```

覆盖：健康检查、登录、商品、收藏点赞、购物车、下单付款、竞拍出价、秒杀防重、Redis 榜单、
管理后台权限、Socket.IO 实时私信与全站广播、静态资源等 30 项断言。

---

## 🛑 停止服务

```bash
./run.sh stop
```
