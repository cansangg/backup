#!/usr/bin/env bash
# ============================================================
#  二手集市 SecondHand Market · 一键启动脚本
#  监听 0.0.0.0:8888，允许其他电脑访问
# ============================================================
set -e

# ---------- 颜色 ----------
G='\033[0;32m'; Y='\033[1;33m'; R='\033[0;31m'; C='\033[0;36m'; N='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
LOG_DIR="$SCRIPT_DIR/logs"
PID_FILE="$SCRIPT_DIR/.server.pid"
PORT=8888

mkdir -p "$LOG_DIR"

echo -e "${C}"
echo "  ╔══════════════════════════════════════════════════╗"
echo "  ║      🛍️  二手集市 SecondHand Market  🛍️          ║"
echo "  ║         一键启动脚本 (MySQL + Redis)             ║"
echo "  ╚══════════════════════════════════════════════════╝"
echo -e "${N}"

# ---------- 1. 检查 Python ----------
if ! command -v python3 >/dev/null 2>&1; then
  echo -e "${R}✗ 未找到 python3，请先安装 Python 3${N}"; exit 1
fi
echo -e "${G}✓${N} Python: $(python3 --version)"

# ---------- 2. 检查依赖 ----------
echo -e "${Y}→ 检查 Python 依赖...${N}"
MISSING=""
python3 -c "import flask" 2>/dev/null || MISSING="$MISSING flask"
python3 -c "import flask_cors" 2>/dev/null || MISSING="$MISSING flask-cors"
python3 -c "import flask_socketio" 2>/dev/null || MISSING="$MISSING flask-socketio"
python3 -c "import pymysql" 2>/dev/null || MISSING="$MISSING pymysql"
python3 -c "import redis" 2>/dev/null || MISSING="$MISSING redis"
python3 -c "import bcrypt" 2>/dev/null || MISSING="$MISSING bcrypt"
python3 -c "import jwt" 2>/dev/null || MISSING="$MISSING pyjwt"
python3 -c "import simple_websocket" 2>/dev/null || MISSING="$MISSING simple-websocket"

if [ -n "$MISSING" ]; then
  echo -e "${Y}→ 安装缺失依赖:$MISSING${N}"
  pip3 install --break-system-packages $MISSING 2>/dev/null || pip3 install $MISSING
fi
echo -e "${G}✓${N} 依赖检查完成"

# ---------- 3. 检查 MySQL ----------
echo -e "${Y}→ 检查 MySQL 连接...${N}"
MYSQL_HOST="${SH_MYSQL_HOST:-127.0.0.1}"
MYSQL_PORT="${SH_MYSQL_PORT:-3306}"
MYSQL_USER="${SH_MYSQL_USER:-root}"
MYSQL_PASS="${SH_MYSQL_PASSWORD:-Ltm66666@}"
if python3 -c "
import pymysql,sys
try:
    pymysql.connect(host='$MYSQL_HOST',port=$MYSQL_PORT,user='$MYSQL_USER',password='$MYSQL_PASS',connect_timeout=5)
    sys.exit(0)
except Exception as e:
    print(e); sys.exit(1)
" 2>/dev/null; then
  echo -e "${G}✓${N} MySQL 连接正常 ($MYSQL_HOST:$MYSQL_PORT)"
else
  echo -e "${R}✗ MySQL 连接失败！请确认 MySQL 已启动且凭证正确${N}"
  echo -e "${Y}  提示: 可通过环境变量覆盖 SH_MYSQL_HOST/PORT/USER/PASSWORD${N}"
  exit 1
fi

# ---------- 4. 检查 Redis ----------
echo -e "${Y}→ 检查 Redis 连接...${N}"
REDIS_HOST="${SH_REDIS_HOST:-127.0.0.1}"
REDIS_PORT="${SH_REDIS_PORT:-6379}"
if python3 -c "
import redis,sys
try:
    redis.Redis(host='$REDIS_HOST',port=$REDIS_PORT,socket_connect_timeout=5).ping()
    sys.exit(0)
except Exception as e:
    print(e); sys.exit(1)
" 2>/dev/null; then
  echo -e "${G}✓${N} Redis 连接正常 ($REDIS_HOST:$REDIS_PORT)"
else
  echo -e "${R}✗ Redis 连接失败！请确认 Redis 已启动${N}"
  exit 1
fi

# ---------- 5. 停止旧进程 ----------
if [ -f "$PID_FILE" ]; then
  OLD_PID=$(cat "$PID_FILE")
  if kill -0 "$OLD_PID" 2>/dev/null; then
    echo -e "${Y}→ 停止旧进程 (PID $OLD_PID)...${N}"
    kill "$OLD_PID" 2>/dev/null || true
    sleep 2
  fi
  rm -f "$PID_FILE"
fi
# 兜底：清理占用端口的进程
if command -v lsof >/dev/null 2>&1; then
  PIDS=$(lsof -ti:$PORT 2>/dev/null || true)
  [ -n "$PIDS" ] && kill -9 $PIDS 2>/dev/null || true
fi

# ---------- 6. 初始化数据库 ----------
echo -e "${Y}→ 初始化数据库表结构与种子数据...${N}"
cd "$BACKEND_DIR"
python3 init_db.py 2>&1 | sed 's/^/    /'

# ---------- 7. 启动服务 ----------
echo -e "${Y}→ 启动后端服务...${N}"
cd "$BACKEND_DIR"
nohup python3 app.py > "$LOG_DIR/server.out" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" > "$PID_FILE"

# ---------- 8. 等待就绪 ----------
echo -e "${Y}→ 等待服务就绪...${N}"
READY=0
for i in $(seq 1 30); do
  if curl -s "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    READY=1; break
  fi
  sleep 1
done

if [ "$READY" != "1" ]; then
  echo -e "${R}✗ 服务启动失败！日志如下：${N}"
  tail -30 "$LOG_DIR/server.out"
  exit 1
fi

# ---------- 9. 获取本机 IP ----------
LOCAL_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
[ -z "$LOCAL_IP" ] && LOCAL_IP="127.0.0.1"

echo ""
echo -e "${G}╔══════════════════════════════════════════════════╗${N}"
echo -e "${G}║            ✅  服务启动成功！                    ║${N}"
echo -e "${G}╚══════════════════════════════════════════════════╝${N}"
echo ""
echo -e "  ${C}🌐 本机访问:${N}     http://127.0.0.1:$PORT"
echo -e "  ${C}🌐 局域网访问:${N}   http://$LOCAL_IP:$PORT"
echo -e "  ${C}📡 监听地址:${N}     0.0.0.0:$PORT (其他电脑可访问)"
echo ""
echo -e "  ${C}👤 演示账号:${N}"
echo -e "     管理员   admin / admin123"
echo -e "     普通用户 alice / 123456"
echo -e "     普通用户 bob   / 123456"
echo ""
echo -e "  ${C}📋 进程 PID:${N}     $SERVER_PID"
echo -e "  ${C}📄 运行日志:${N}     $LOG_DIR/server.out"
echo -e "  ${C}🛑 停止服务:${N}     kill \$(cat $PID_FILE)"
echo ""
echo -e "  ${Y}提示: 若其他电脑无法访问，请检查防火墙是否放行 $PORT 端口${N}"
echo ""
