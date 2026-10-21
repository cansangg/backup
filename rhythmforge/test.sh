#!/usr/bin/env bash
# ============================================================
#  RhythmForge — 测试脚本
#  用法: ./test.sh [端口]
# ============================================================
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PORT="${1:-8900}"
BASE="http://127.0.0.1:${PORT}"

G='\033[0;32m'; Y='\033[1;33m'; C='\033[0;36m'; R='\033[0;31m'; N='\033[0m'

echo -e "${C}=== RhythmForge 测试套件 ===${N}\n"

# 选择 Python
PY="python3"
[ -d "$SCRIPT_DIR/.venv" ] && PY="$SCRIPT_DIR/.venv/bin/python"

# ---------- 1. 语法检查 ----------
echo -e "${G}[1/4]${N} Python 语法检查 ..."
"$PY" -m py_compile backend/app.py backend/database.py backend/beatmaps.py \
  && echo "      ✅ 语法正确" || { echo -e "${R}      ❌ 语法错误${N}"; exit 1; }

# ---------- 2. 服务可用性 ----------
echo -e "${G}[2/4]${N} 检查服务是否运行 ..."
if curl -s --max-time 3 "${BASE}/api/health" >/dev/null 2>&1; then
  echo "      ✅ 服务在线"
else
  echo -e "${Y}      服务未运行，正在启动 ...${N}"
  nohup ./run.sh "$PORT" > /tmp/rhythmforge-test.log 2>&1 &
  for i in $(seq 1 20); do
    sleep 1
    if curl -s --max-time 2 "${BASE}/api/health" >/dev/null 2>&1; then
      echo "      ✅ 服务已启动"
      break
    fi
    [ "$i" -eq 20 ] && { echo -e "${R}      ❌ 启动超时${N}"; tail -20 /tmp/rhythmforge-test.log; exit 1; }
  done
fi

# ---------- 3. REST API 测试 ----------
echo -e "${G}[3/4]${N} 运行 REST API 集成测试 ...\n"
"$PY" tests/test_api.py "$BASE"
R1=$?

# ---------- 4. WebSocket 测试 ----------
echo -e "${G}[4/4]${N} 运行 WebSocket 多人对战测试 ...\n"
if "$PY" -c "import socketio" 2>/dev/null; then
  "$PY" tests/test_ws.py "$BASE"
  R2=$?
else
  echo -e "${Y}      跳过 (未安装 python-socketio)${N}"
  R2=0
fi

echo ""
if [ "$R1" -eq 0 ] && [ "$R2" -eq 0 ]; then
  echo -e "${G}════════ 全部测试通过 ✅ ════════${N}"
  exit 0
else
  echo -e "${R}════════ 存在失败用例 ❌ ════════${N}"
  exit 1
fi
