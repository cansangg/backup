#!/usr/bin/env bash
# ============================================================
#  二手集市 SecondHand Market · 一键启动脚本
#  用法： ./run.sh            启动后端（默认 8888 端口）
#         ./run.sh stop       停止后端
#         ./run.sh restart    重启后端
#         ./run.sh status     查看状态
#         SH_PORT=9999 ./run.sh   自定义端口
# ============================================================
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$DIR/backend"
LOG_DIR="$DIR/logs"
PID_FILE="$DIR/.server.pid"
LOG_FILE="$LOG_DIR/server.out"

PORT="${SH_PORT:-8888}"
HOST="${SH_HOST:-0.0.0.0}"

GREEN='\033[0;32m'; CYAN='\033[0;36m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info(){ echo -e "${CYAN}[信息]${NC} $*"; }
ok(){   echo -e "${GREEN}[成功]${NC} $*"; }
warn(){ echo -e "${YELLOW}[警告]${NC} $*"; }
err(){  echo -e "${RED}[错误]${NC} $*"; }

mkdir -p "$LOG_DIR"

port_pids(){
  # 找出监听指定端口的进程号
  if command -v lsof >/dev/null 2>&1; then
    lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null
  else
    ss -lntp 2>/dev/null | awk -v p=":$PORT" '$4 ~ p {print $NF}' | grep -oE '[0-9]+' | sort -u
  fi
}

stop_server(){
  if [[ -f "$PID_FILE" ]]; then
    local pid; pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null; sleep 1; kill -9 "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
  fi
  # 清理仍占用端口的残留进程
  local pids; pids="$(port_pids || true)"
  if [[ -n "$pids" ]]; then
    for p in $pids; do kill "$p" 2>/dev/null || true; done
    sleep 1
    pids="$(port_pids || true)"
    [[ -n "$pids" ]] && for p in $pids; do kill -9 "$p" 2>/dev/null || true; done
  fi
}

check_python(){
  if ! command -v python3 >/dev/null 2>&1; then
    err "未找到 python3，请先安装 Python 3.10+"; exit 1
  fi
  info "Python 版本：$(python3 --version 2>&1)"
}

install_deps(){
  local need=0
  python3 - <<'PY' >/dev/null 2>&1 || need=1
import flask, flask_cors, flask_socketio, pymysql, dbutils, redis, jwt, bcrypt
PY
  if [[ "$need" == "1" ]]; then
    warn "检测到缺少 Python 依赖，正在自动安装…"
    python3 -m pip install -r "$DIR/requirements.txt" --quiet --disable-pip-version-check \
      || pip3 install -r "$DIR/requirements.txt" --quiet || {
        err "依赖安装失败，请手动执行： pip3 install -r requirements.txt"; exit 1; }
    ok "依赖安装完成"
  else
    info "Python 依赖检查通过"
  fi
}

check_services(){
  # MySQL 探测（在 backend 目录下读取 config.py）
  if (cd "$BACKEND_DIR" && python3 - <<'PY' >/dev/null 2>&1
from config import MYSQL
import pymysql
pymysql.connect(host=MYSQL["host"], port=MYSQL["port"], user=MYSQL["user"],
                password=MYSQL["password"], connect_timeout=4).close()
PY
  ); then info "MySQL 连接正常 (${SH_MYSQL_HOST:-127.0.0.1}:${SH_MYSQL_PORT:-3306})"
  else warn "MySQL 连接失败，请确认 MySQL 已启动（端口/密码取自 ../chat_room）"; fi

  if command -v redis-cli >/dev/null 2>&1; then
    if redis-cli -h "${SH_REDIS_HOST:-127.0.0.1}" -p "${SH_REDIS_PORT:-6379}" ping >/dev/null 2>&1; then
      info "Redis 连接正常 (${SH_REDIS_HOST:-127.0.0.1}:${SH_REDIS_PORT:-6379})"
    else
      warn "Redis 连接失败，缓存功能将自动降级"
    fi
  fi
}

start_server(){
  stop_server
  check_python
  install_deps

  cd "$BACKEND_DIR"
  info "正在启动后端服务（端口 $PORT）…"
  SH_PORT="$PORT" SH_HOST="$HOST" nohup python3 app.py > "$LOG_FILE" 2>&1 &
  local pid=$!
  echo "$pid" > "$PID_FILE"

  # 等待健康检查
  local i
  for i in $(seq 1 30); do
    if curl -s -m 2 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
      break
    fi
    if ! kill -0 "$pid" 2>/dev/null; then
      err "服务启动失败，日志如下："; tail -n 30 "$LOG_FILE"; exit 1
    fi
    sleep 1
  done

  if ! curl -s -m 2 "http://127.0.0.1:$PORT/health" >/dev/null 2>&1; then
    err "健康检查超时，日志如下："; tail -n 30 "$LOG_FILE"; exit 1
  fi

  cd "$DIR"
  check_services

  local ip; ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  [[ -z "$ip" ]] && ip="<本机IP>"
  echo
  echo -e "${GREEN}============================================================${NC}"
  echo -e "${GREEN}   🛍️  二手集市 已成功启动！${NC}"
  echo -e "${GREEN}============================================================${NC}"
  echo -e "   本机访问 ： ${CYAN}http://127.0.0.1:$PORT${NC}"
  echo -e "   局域网访问： ${CYAN}http://$ip:$PORT${NC}   (其他电脑用这个)"
  echo -e "   健康检查 ： ${CYAN}http://$ip:$PORT/health${NC}"
  echo -e "   管理员账号： ${YELLOW}admin / admin123${NC}"
  echo -e "   进程 PID  ： $pid   （日志：logs/server.out）"
  echo -e "   停止服务 ： ${CYAN}./run.sh stop${NC}"
  echo -e "${GREEN}============================================================${NC}"
  echo
}

case "${1:-start}" in
  start)   start_server ;;
  stop)    stop_server; ok "后端已停止" ;;
  restart) start_server ;;
  status)
    if [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
      ok "运行中，PID=$(cat "$PID_FILE")，端口=$PORT"
    else
      warn "未在运行"
    fi ;;
  *) echo "用法： $0 {start|stop|restart|status}" ;;
esac
