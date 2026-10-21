# backup

`/home/ubuntu` 下非 `.` 开头文件夹的备份仓库（私有）。

## 内容

| 目录 | 说明 |
| --- | --- |
| `agent/` | agent.py 及相关研究资料（含 `tmp/` 下的报告/论文/图表） |
| `chat_room/` | C++ 聊天室（源码，不含构建产物 server.exe） |
| `piano/` | 钢琴前端 + FastAPI 后端 |
| `rhythmforge/` | 节奏游戏（前端 + 后端） |
| `second_hand/` | 二手交易平台（v1） |
| `second_hand_2/` | 二手交易平台（v2） |

## 备份规则

已通过 `.gitignore` 排除：`.venv/`、`__pycache__/`、`node_modules/`、`logs/`、`*.log`、`*.pid`、`.server.pid`、`*.exe` 等运行时/构建产物。

> 注意：`second_hand/backend/config.py` 与 `second_hand_2/backend/config.py`
> 内含硬编码的数据库密码与 SECRET_KEY，建议轮换后再公开或妥善保管本仓库。
