# -*- coding: utf-8 -*-
"""全局配置：MySQL / Redis 连接信息（凭证取自 ../chat_room，未修改其任何文件）"""
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(BASE_DIR)

# ---------------- MySQL ----------------
# 来自 chat_room/server.cpp: db.connect("127.0.0.1", "root", "Ltm66666@", "chat_db")
MYSQL = {
    "host": os.environ.get("SH_MYSQL_HOST", "127.0.0.1"),
    "port": int(os.environ.get("SH_MYSQL_PORT", 3306)),
    "user": os.environ.get("SH_MYSQL_USER", "root"),
    "password": os.environ.get("SH_MYSQL_PASSWORD", "Ltm66666@"),
    "database": os.environ.get("SH_MYSQL_DB", "sh_market_db"),
    "charset": "utf8mb4",
}

# ---------------- Redis ----------------
# 来自 chat_room/server.cpp: redis.connect("127.0.0.1", 6379)  （无密码）
REDIS = {
    "host": os.environ.get("SH_REDIS_HOST", "127.0.0.1"),
    "port": int(os.environ.get("SH_REDIS_PORT", 6379)),
    "db": int(os.environ.get("SH_REDIS_DB", 2)),
    "password": os.environ.get("SH_REDIS_PASSWORD") or None,
    "decode_responses": True,
}

# ---------------- App ----------------
HOST = os.environ.get("SH_HOST", "0.0.0.0")
PORT = int(os.environ.get("SH_PORT", 8888))
SECRET_KEY = os.environ.get("SH_SECRET_KEY", "sh-market-super-secret-2026-@#!$")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_HOURS = int(os.environ.get("SH_JWT_HOURS", 24 * 7))

UPLOAD_DIR = os.path.join(PROJECT_DIR, "uploads")
FRONTEND_DIR = os.path.join(PROJECT_DIR, "frontend")
LOG_DIR = os.path.join(PROJECT_DIR, "logs")
MAX_CONTENT_LENGTH = 16 * 1024 * 1024  # 16MB

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(LOG_DIR, exist_ok=True)
