# 🛍️ 二手集市 SecondHand Market

一个功能丰富、界面炫酷的二手商品交易平台，前后端一体，支持实时聊天。

## ✨ 功能特性

### 核心交易
- 🔐 **用户系统** — 注册/登录（JWT + bcrypt 加密）、个人资料、信用分
- 📦 **商品管理** — 发布/编辑/删除、多图、分类、成色、标签、库存
- 🔍 **智能搜索** — 关键词搜索、分类筛选、成色筛选、价格区间、多种排序
- 🛒 **购物车** — 加购、数量调整、批量结算
- 💰 **订单系统** — 下单、付款、发货、收货、取消、退款（自动余额结算）
- ❤️ **收藏 & 点赞** — 收藏商品、点赞（Redis Set 去重）
- ⭐ **评价系统** — 订单评价、卖家信用分自动增长
- 🕐 **浏览历史** — 自动记录浏览足迹

### 实时互动
- 💬 **实时聊天** — 基于 SocketIO 的买卖双方即时通讯
- 🔔 **通知中心** — 订单/系统通知实时推送
- 📢 **全站公告** — 管理员一键广播

### 管理后台
- 📊 **数据看板** — 用户/商品/订单/GMV 统计、7天趋势图、分类分布
- 👥 **用户管理** — 禁用/启用、角色调整
- 📦 **商品管理** — 精选推荐、查看
- 🧾 **订单管理** — 全平台订单总览

### 视觉体验
- 🌌 动态渐变光晕背景 + 网格叠加
- 💎 玻璃拟态（Glassmorphism）卡片
- ✨ 流畅的悬停/入场动画
- 📱 完整响应式布局

## 🏗️ 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Python 3 · Flask · Flask-SocketIO |
| 数据库 | MySQL 8（连接池 + 参数化查询） |
| 缓存 | Redis（会话、点赞、缓存、JWT 黑名单） |
| 认证 | JWT + bcrypt |
| 前端 | 原生 JS SPA · Socket.IO Client · 纯 CSS3 |

## 🚀 快速开始

```bash
cd secondhand
chmod +x run.sh
./run.sh
```

启动后访问：
- 本机：`http://127.0.0.1:8888`
- 局域网：`http://<本机IP>:8888`

## 👤 演示账号

| 角色 | 用户名 | 密码 |
|---|---|---|
| 管理员 | admin | admin123 |
| 普通用户 | alice | 123456 |
| 普通用户 | bob | 123456 |
| 普通用户 | carol | 123456 |

## ⚙️ 配置

数据库凭证默认从 `../chat_room` 读取（MySQL: `root/Ltm66666@`，Redis: `127.0.0.1:6379`）。
可通过环境变量覆盖：

```bash
export SH_MYSQL_HOST=127.0.0.1
export SH_MYSQL_PORT=3306
export SH_MYSQL_USER=root
export SH_MYSQL_PASSWORD=yourpass
export SH_MYSQL_DB=secondhand_db
export SH_REDIS_HOST=127.0.0.1
export SH_REDIS_PORT=6379
```

## 📁 目录结构

```
secondhand/
├── run.sh                  # 一键启动脚本
├── requirements.txt
├── backend/
│   ├── app.py              # Flask 主程序 + SocketIO
│   ├── config.py           # 配置
│   ├── db.py               # MySQL 连接池 + Redis 封装
│   ├── init_db.py          # 建表 + 种子数据
│   ├── utils.py            # JWT / 密码 / 装饰器
│   ├── socket_events.py    # 实时事件
│   ├── routes_auth.py      # 认证接口
│   ├── routes_product.py   # 商品/分类/收藏
│   ├── routes_trade.py     # 购物车/订单/评价
│   ├── routes_user.py      # 用户中心/通知
│   ├── routes_chat.py      # 聊天
│   └── routes_admin.py     # 管理后台
├── frontend/
│   ├── index.html
│   └── static/
│       ├── css/            # style.css + style2.css
│       └── js/             # api/app/views/views2/views3/boot
├── uploads/
└── logs/
```

## 🔌 API 概览

所有接口以 `/api` 开头，返回 `{code, msg, data}` 格式。

- `POST /api/auth/register|login|logout` · `GET /api/auth/me`
- `GET /api/products` · `GET|POST|PUT|DELETE /api/products/:id`
- `GET /api/categories`
- `GET|POST /api/favorites` · `POST /api/favorites/:id`
- `GET|POST /api/cart` · `PUT|DELETE /api/cart/:id`
- `GET|POST /api/orders` · `GET /api/orders/:id` · `PUT /api/orders/:id/status`
- `POST /api/reviews` · `GET /api/users/:id/reviews`
- `GET /api/users/:id` · `PUT /api/users/me` · `POST /api/users/me/recharge`
- `GET /api/notifications` · `POST /api/notifications/read`
- `GET /api/chat/conversations|history` · `POST /api/chat/send`
- `GET /api/admin/stats|users|products|orders` · `POST /api/admin/broadcast`
- `GET /health`

## 🛑 停止服务

```bash
kill $(cat secondhand/.server.pid)
```
