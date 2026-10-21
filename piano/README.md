# 🎹 Grand Piano Studio — 企业级在线钢琴模拟器

一个运行在 **8899 端口** 的企业级在线钢琴模拟器，具备一流音质、精美画面、可自定义键位，并支持多人实时协作演奏。

---

## ✨ 核心特性

### 🎵 一流音质（Web Audio 高保真合成引擎）
- **加法合成**：每个音符叠加 10 个谐波，含**非整数泛音**（9.2×、11.1×），真实还原钢琴弦的不谐和性
- **物理建模**：锤击瞬态噪声 + 弦共振 + 音板共鸣滤波
- **ADSR 包络**：钢琴特有的极快起音（4ms）+ 长衰减 + 高次谐波快速衰减
- **余音绕梁（三段衰减模型）**：松键后模拟真实钢琴的制音器 + 音板余振
  - 第 1 段「制音器」：松键瞬间快速衰减到 30%（0.14~0.35s）
  - 第 2 段「余韵中段」：琴弦自由振动，缓慢衰减
  - 第 3 段「余韵尾段」：精确归零，约 **3~4.5 秒**完全消失
  - **低音区余韵更长**（真实钢琴物理特性），高次谐波余韵更短
  - 独立「音板余韵尾音」走混响支路，产生空间延续感
  - **无缝衔接**：尾音从当前主音电平平滑延续，**无"再按一遍"的起音感**
  - 可调「余韵」滑块（0~2 倍强度）
  - 实测衰减曲线：松键 0.5s 后 25% → 1s 后 19% → 2s 后 11% → 3s 后 2% → 4.5s 归零
- **卷积混响**：程序化生成 2.6 秒音乐厅脉冲响应（IR），立体声
- **专业后级**：3 段 EQ（低频温暖 / 中频清晰 / 高频空气感）+ 动态压缩器
- **6 种音色**：三角钢琴、明亮钢琴、电钢琴、八音盒、管风琴、弦乐铺底
- **失谐合唱**：每个谐波轻微失谐，模拟真实琴弦的"合唱"效果

### 🎨 一流画面
- Canvas 高帧率可视化：对数频谱条 + 波形叠加 + 音符光晕涟漪 + 粒子系统
- 玻璃拟态 UI、渐变光效、流畅动画
- 实时显示 FPS / 活跃声部数 / 音频延迟

### 🎹 真实钢琴 88 键
- **完整 88 键**：A0(21) – C8(108)，与真实三角钢琴完全一致（52 白键 + 36 黑键）
- 白键宽度**自适应**容器，横向滚动浏览全键盘
- **跟随演奏自动滚动**：演奏时自动将音符滚入可视区（可开关）
- 快捷定位：低音区 / 中央 C / 高音区 一键跳转

### ⌨️ 可自定义键位
- 电脑键盘映射覆盖中央 C 附近 3 个八度（C3–B5），可通过八度滑块整体平移
- 点击任意音符即可**重新绑定按键**（支持字母、数字、符号）
- **自动分配**、**清空**、**恢复默认**
- 键位预设**保存到服务器**，可跨设备加载
- 支持移调（◀ ▶）与八度切换

### 🎼 可视化序列编辑器（钢琴卷帘）
- **Canvas 钢琴卷帘**：音高 × 时间网格，像 MIDI 编辑器一样直观
- **点击空白**添加音符 · **拖拽**移动音高/时间 · **拖右边缘**改时长 · **右键**删除
- **超长序列支持**：默认 3 分钟，**上不封顶**（可到 30 分钟甚至 1 小时）
  - **打开即完整显示 3 分钟**（自动缩放到适应视口，不再只看到 10 秒）
  - 时长预设：1 / 3 / 5 / 10 / 30 分钟一键切换
  - 拖拽到边缘**自动扩展**总长度，拖到视口边缘**自动滚动**
  - 横向滚动条 + 播放头自动跟随滚动
- **缩放**：Ctrl + 滚轮（以鼠标为锚点）· 缩放按钮 · 一键「适应」（0.5~400 px/拍）
- **一键播放**：告别手残，让钢琴按预定想法自动演奏
- **保存到 MySQL**：序列持久化存储，可命名、搜索、加载、删除
- 支持 BPM、音色、作者等元数据

### 👥 多人实时协作
- WebSocket 房间系统，同房间内实时同步演奏
- 在线用户列表 + 实时聊天
- 低延迟音符广播

### 🎛️ 其他
- 延音踏板（空格键）、节拍器、录制 / 回放
- 力度 / 音量 / 混响 / **余韵** 实时调节
- 鼠标滑奏（glissando）支持

---

## 🚀 快速开始

```bash
# 一键启动（默认 8899 端口）
./run.sh

# 指定端口
./run.sh 9000
```

启动后访问：**http://127.0.0.1:8899**

`run.sh` 会自动完成：Python 检测 → 创建虚拟环境 → 安装依赖 → 启动后端服务。

---

## 🗄️ 数据库初始化

首次使用需创建 MySQL 数据库与用户（`run.sh` 会自动检测连接）：

```sql
CREATE DATABASE piano_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'piano'@'localhost' IDENTIFIED BY 'piano_pass_2024';
GRANT ALL PRIVILEGES ON piano_db.* TO 'piano'@'localhost';
FLUSH PRIVILEGES;
```

表结构由后端启动时**自动创建**：
- `sequences` — 序列元数据（名称、BPM、音色、时长、音符数、作者、时间戳）
- `sequence_notes` — 序列音符（midi、起始时间、时长、力度），外键级联删除

可用环境变量覆盖连接配置：`MYSQL_HOST` / `MYSQL_PORT` / `MYSQL_USER` / `MYSQL_PASSWORD` / `MYSQL_DB`

---

## 🧪 测试

```bash
./test.sh          # 完整测试套件（15 项）
```

覆盖：服务健康、静态资源、REST API、Socket.IO 握手、WebSocket 实时协作、前端集成（jsdom）。

---

## 📁 项目结构

```
piano/
├── run.sh                    # 🚀 启动脚本（交付物）
├── test.sh                   # 测试套件
├── requirements.txt          # Python 依赖
├── backend/
│   ├── app.py                # Flask + Flask-SocketIO 后端（8899）
│   └── database.py           # MySQL 数据访问层
├── frontend/
│   ├── index.html            # 主页面
│   ├── css/style.css         # 企业级样式
│   ├── js/
│   │   ├── audio-engine.js   # 高保真音频合成引擎
│   │   ├── keymap.js         # 键位映射管理
│   │   ├── visualizer.js     # Canvas 可视化
│   │   ├── sequence-editor.js  # 钢琴卷帘编辑器
│   │   ├── sequence-manager.js # 序列播放 + MySQL 持久化
│   │   └── app.js            # 主控制器
│   └── vendor/
│       └── socket.io.min.js  # 本地托管的 Socket.IO 客户端
├── data/presets/             # 键位预设持久化目录
└── tests/
    ├── test_ws.py            # WebSocket 端到端测试
    ├── test_sequences.py     # 序列 API 测试（MySQL）
    ├── test_tail.js          # 余音衰减曲线验证
    ├── test_tail_attack.js   # 余音无缝衔接（无起音）验证
    ├── test_longseq.js       # 长序列支持验证
    ├── test_seq_visible.js   # 序列可视性验证（3分钟完整显示）
    └── test_frontend.js      # 前端集成测试
```

---

## 🔌 API 文档

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/health` | 健康检查 |
| GET | `/api/presets` | 列出所有键位预设 |
| GET | `/api/presets/<id>` | 加载指定预设 |
| POST | `/api/presets` | 保存预设 `{name, keymap, settings}` |
| DELETE | `/api/presets/<id>` | 删除预设 |
| GET | `/api/sequences` | 列出序列（支持 `?q=` 搜索） |
| GET | `/api/sequences/<id>` | 获取序列详情（含音符） |
| POST | `/api/sequences` | 创建序列 `{name, notes, bpm, timbre}` |
| PUT | `/api/sequences/<id>` | 更新序列 |
| DELETE | `/api/sequences/<id>` | 删除序列 |
| GET | `/api/db/stats` | 数据库统计 |

### WebSocket 事件

| 事件 | 方向 | 说明 |
|------|------|------|
| `join` | C→S | 加入房间 `{room, name}` |
| `leave` | C→S | 离开房间 |
| `note` | C↔S | 演奏事件 `{room, type:'on'/'off', midi, vel}` |
| `chat` | C↔S | 聊天消息 |
| `room_users` | S→C | 房间用户列表 |
| `joined` | S→C | 加入成功确认 |

---

## ⌨️ 默认键位表（映射中央 C 附近 3 个八度）

| 音符 | 按键 | 音符 | 按键 | 音符 | 按键 |
|------|------|------|------|------|------|
| C3 | Z | C4 | Q | C5 | I |
| D3 | X | D4 | W | D5 | O |
| E3 | C | E4 | E | E5 | P |
| F3 | V | F4 | R | F5 | [ |
| G3 | B | G4 | T | G5 | ] |
| A3 | N | A4 | Y | A5 | \ |
| B3 | M | B4 | U | | |

> 黑键：S/D/G/H/J（低八度）、2/3/5/6/7（中八度）、9/0/=（高八度）

---

## 🛠️ 技术栈

- **后端**：Python 3 · Flask · Flask-SocketIO · Flask-Cors · PyMySQL
- **数据库**：MySQL 8（序列持久化）
- **前端**：原生 JS · Web Audio API · Canvas 2D · Socket.IO
- **音频**：加法合成 + 物理建模 + 卷积混响

---

## 📝 快捷键

| 快捷键 | 功能 |
|--------|------|
| `空格` | 延音踏板开关 |
| `Shift` + 琴键 | 强力度演奏 |
| `Esc` | 关闭弹窗 |

> 88 键全键盘通过鼠标点击 / 触摸演奏；电脑键盘映射当前八度范围内的 36 键。

---

**Grand Piano Studio** · Enterprise Online Piano Simulator · v1.0.0
