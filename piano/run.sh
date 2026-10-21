#!/usr/bin/env bash
# ============================================================
#  Grand Piano Studio — 企业级在线钢琴模拟器 启动脚本
#  用法: ./run.sh [端口]   默认端口 8899
# ============================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PORT="${1:-8899}"
export PORT
export PYTHONUNBUFFERED=1

# MySQL 配置（可用环境变量覆盖）
export MYSQL_HOST="${MYSQL_HOST:-127.0.0.1}"
export MYSQL_PORT="${MYSQL_PORT:-3306}"
export MYSQL_USER="${MYSQL_USER:-piano}"
export MYSQL_PASSWORD="${MYSQL_PASSWORD:-piano_pass_2024}"
export MYSQL_DB="${MYSQL_DB:-piano_db}"

# 颜色
G='\033[0;32m'; Y='\033[1;33m'; C='\033[0;36m'; R='\033[0;31m'; N='\033[0m'

echo -e "${C}"
echo "  ╔══════════════════════════════════════════════════════╗"
echo "  ║        🎹  Grand Piano Studio  🎹                    ║"
echo "  ║        Enterprise Online Piano Simulator             ║"
echo "  ╚══════════════════════════════════════════════════════╝"
echo -e "${N}"

# ---------- 1. 选择 Python ----------
PY=""
for cand in python3 python; do
  if command -v "$cand" >/dev/null 2>&1; then PY="$cand"; break; fi
done
if [ -z "$PY" ]; then
  echo -e "${R}[错误] 未找到 Python，请先安装 Python 3.8+${N}"
  exit 1
fi
echo -e "${G}[1/5]${N} Python: $($PY --version 2>&1)"

# ---------- 2. 虚拟环境 ----------
VENV="$SCRIPT_DIR/.venv"
if [ ! -d "$VENV" ]; then
  echo -e "${G}[2/5]${N} 创建虚拟环境 .venv ..."
  "$PY" -m venv "$VENV" 2>/dev/null || {
    echo -e "${Y}[警告]${N} venv 创建失败，使用系统 Python"
    VENV=""
  }
else
  echo -e "${G}[2/5]${N} 复用已有虚拟环境 .venv"
fi

if [ -n "$VENV" ]; then
  # shellcheck disable=SC1091
  source "$VENV/bin/activate"
  PY="$VENV/bin/python"
fi

# ---------- 3. 安装依赖 ----------
echo -e "${G}[3/5]${N} 检查并安装依赖 ..."
if ! "$PY" -c "import flask, flask_socketio, flask_cors, pymysql" >/dev/null 2>&1; then
  echo "      安装 Flask / Flask-SocketIO / Flask-Cors ..."
  "$PY" -m pip install --quiet --upgrade pip 2>/dev/null || true
  "$PY" -m pip install --quiet -r requirements.txt || {
    echo -e "${Y}[警告]${N} 依赖安装失败，尝试使用系统已装包继续 ..."
  }
else
  echo "      依赖已就绪 ✓"
fi

# 校验关键依赖
if ! "$PY" -c "import flask, flask_socketio" >/dev/null 2>&1; then
  echo -e "${R}[错误] Flask / Flask-SocketIO 不可用，请手动执行:${N}"
  echo "        pip install -r requirements.txt"
  exit 1
fi

# ---------- 4. 检查 MySQL ----------
echo -e "${G}[4/5]${N} 检查 MySQL 连接 ..."
if "$PY" -c "
import pymysql, os
try:
    c = pymysql.connect(host=os.environ['MYSQL_HOST'], port=int(os.environ['MYSQL_PORT']),
                        user=os.environ['MYSQL_USER'], password=os.environ['MYSQL_PASSWORD'],
                        database=os.environ['MYSQL_DB'])
    c.close(); print('ok')
except Exception as e:
    print('fail:', e)
" 2>/dev/null | grep -q '^ok'; then
  echo "      MySQL 连接正常 ✓ (${MYSQL_USER}@${MYSQL_HOST}/${MYSQL_DB})"
else
  echo -e "${Y}[警告]${N} MySQL 连接失败，序列功能将不可用"
  echo "        请确认 MySQL 已启动，并已创建数据库与用户："
  echo "        CREATE DATABASE piano_db CHARACTER SET utf8mb4;"
  echo "        CREATE USER 'piano'@'localhost' IDENTIFIED BY 'piano_pass_2024';"
  echo "        GRANT ALL ON piano_db.* TO 'piano'@'localhost';"
fi

# ---------- 5. 启动服务 ----------
echo -e "${G}[5/5]${N} 启动后端服务 ..."
echo ""
echo -e "  ${Y}➜  本地访问:${N}  ${C}http://127.0.0.1:${PORT}${N}"
IP=$(hostname -I 2>/dev/null | awk '{print $1}')
[ -n "${IP:-}" ] && echo -e "  ${Y}➜  局域网:${N}    ${C}http://${IP}:${PORT}${N}"
echo -e "  ${Y}➜  健康检查:${N}  ${C}http://127.0.0.1:${PORT}/api/health${N}"
echo ""
echo -e "  ${Y}提示:${N} 按 Ctrl+C 停止服务"
echo "  ────────────────────────────────────────────────────────"
echo ""

cd "$SCRIPT_DIR/backend"
exec "$PY" app.py
