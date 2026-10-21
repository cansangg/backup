# 🎮 RhythmForge — 企业级网页音游

> Enterprise Web Rhythm Game · 4K 下落式 · 实时多人对战 · 零素材依赖

RhythmForge 是一个功能完整的企业级网页音乐节奏游戏，采用 Flask + Flask-SocketIO + MySQL 后端，
原生 JavaScript + Web Audio API + Canvas 前端，无需任何音频/图片素材即可运行。

---

## ✨ 核心特性

| 特性 | 说明 |
|------|------|
| 🎯 **四级判定** | PERFECT / GREAT / GOOD / MISS，毫秒级时间窗口 |
| 🎹 **Web Audio 合成** | 实时合成打击音、节拍、背景音乐，零素材依赖 |
| 🎨 **Canvas 渲染** | 60FPS 下落式轨道、粒子特效、长按/滑动音符 |
| 👥 **实时对战** | WebSocket 房间系统，多人同曲竞速 |
| 🏆 **排行榜** | 单曲榜 + 全局榜，成绩永久留存 |
| 📊 **数据持久化** | MySQL 存储玩家/谱面/成绩，自动降级内存模式 |
| 🎵 **8 首内置曲目** | 难度 1~10，程序化生成谱面 |
| ⚙️ **可调设置** | 判定偏移、音量、下落速度、按键音 |

---

## 🚀 快速开始

```bash
# 启动服务（默认端口 8900）
./run.sh

# 指定端口
./run.sh 9000
```

访问 http://127.0.0.1:8900

### 运行测试

```bash
./test.sh
```

---

## 🎮 操作说明

| 按键 | 轨道 |
|------|------|
| `D` / `←` / `1` | 轨道 1 |
| `F` / `↓` / `2` | 轨道 2 |
| `J` / `↑` / `3` | 轨道 3 |
| `K` / `→` / `4` | 轨道 4 |
| `ESC` | 暂停 / 继续 |

> 也支持鼠标 / 触屏点击轨道。

---

## 📁 项目结构

```
rhythmforge/
├── backend/
│   ├── app.py            # Flask 主应用 + REST API + WebSocket
│   ├── database.py       # MySQL 数据访问层（含内存降级）
│   └── beatmaps.py       # 内置谱面库（程序化生成）
├── frontend/
│   ├── index.html        # 页面骨架
│   ├── css/style.css     # 企业级样式
│   ├── js/
│   │   ├── api.js            # REST API 客户端
│   │   ├── audio-engine.js   # Web Audio 音频引擎
│   │   ├── keymap.js         # 键位映射
│   │   ├── beatmap.js        # 谱面解析
│   │   ├── judge.js          # 判定系统
│   │   ├── renderer.js       # Canvas 渲染器
│   │   ├── game.js           # 游戏主逻辑
│   │   ├── multiplayer.js    # 多人对战
│   │   └── app.js            # 应用主控制器
│   └── vendor/socket.io.min.js
├── tests/test_api.py     # API 集成测试
├── run.sh                # 启动脚本
├── test.sh               # 测试脚本
└── requirements.txt
```

---

## 🔌 API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/health` | 健康检查 |
| GET | `/api/stats` | 全局统计 |
| GET | `/api/beatmaps` | 谱面列表 |
| GET | `/api/beatmaps/<slug>` | 谱面详情（含音符） |
| POST | `/api/player` | 注册/登录玩家 |
| GET | `/api/player/<token>` | 玩家信息 |
| GET | `/api/player/<token>/history` | 历史成绩 |
| POST | `/api/score` | 提交成绩 |
| GET | `/api/leaderboard/<slug>` | 单曲排行榜 |
| GET | `/api/leaderboard` | 全局排行榜 |
| POST | `/api/room` | 创建房间 |
| GET | `/api/room/<code>` | 房间信息 |

### WebSocket 事件

`join_room` · `leave_room` · `player_ready` · `start_game` · `score_update` · `chat`

---

## 🗄️ 数据库

默认连接 `piano@127.0.0.1/rhythmforge_db`，可通过环境变量覆盖：

```bash
export MYSQL_HOST=127.0.0.1
export MYSQL_PORT=3306
export MYSQL_USER=piano
export MYSQL_PASSWORD=piano_pass_2024
export MYSQL_DB=rhythmforge_db
```

数据库不可用时自动降级为内存存储，服务仍可正常运行。

---

## 🎼 内置曲目

| 曲目 | 难度 | BPM |
|------|:---:|:---:|
| Tutorial Pulse | 1 | 90 |
| Neon Drive | 3 | 128 |
| Cyber Rain | 4 | 140 |
| Starlight Rush | 5 | 150 |
| Gravity Well | 6 | 160 |
| Hyper Circuit | 7 | 172 |
| Quantum Frenzy | 8 | 185 |
| Apocalypse Core | 10 | 200 |

---

## 📄 许可

MIT License · RhythmForge Team
