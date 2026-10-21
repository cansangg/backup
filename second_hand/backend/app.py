# -*- coding: utf-8 -*-
"""二手集市 · 后端主程序 (Flask + SocketIO + MySQL + Redis)"""
import os
import logging
from datetime import datetime

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from flask_socketio import SocketIO

from config import (
    HOST, PORT, SECRET_KEY, UPLOAD_DIR, FRONTEND_DIR, LOG_DIR, MAX_CONTENT_LENGTH,
)
from db import query, get_redis
from utils import ok

# ---------------- 日志 ----------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.FileHandler(os.path.join(LOG_DIR, "app.log"), encoding="utf-8"),
        logging.StreamHandler(),
    ],
)
log = logging.getLogger("secondhand")

app = Flask(__name__, static_folder=None)
app.config["SECRET_KEY"] = SECRET_KEY
app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH
CORS(app, resources={r"/*": {"origins": "*"}}, supports_credentials=True)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading",
                    ping_timeout=30, ping_interval=15)

# 在线用户 {uid: sid}
ONLINE = {}


# ============================================================
#  静态资源 / 前端
# ============================================================
@app.route("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/static/<path:path>")
def static_files(path):
    return send_from_directory(os.path.join(FRONTEND_DIR, "static"), path)


@app.route("/uploads/<path:path>")
def uploaded_files(path):
    return send_from_directory(UPLOAD_DIR, path)


@app.route("/health")
def health():
    status = {"mysql": False, "redis": False, "time": datetime.now().isoformat()}
    try:
        query("SELECT 1", one=True)
        status["mysql"] = True
    except Exception as e:
        status["mysql_error"] = str(e)
    try:
        get_redis().ping()
        status["redis"] = True
    except Exception as e:
        status["redis_error"] = str(e)
    status["online_users"] = len(ONLINE)
    return ok(status)


# ---------------- 注册蓝图 ----------------
from routes_auth import bp as auth_bp
from routes_product import bp as product_bp
from routes_trade import bp as trade_bp
from routes_user import bp as user_bp
from routes_chat import bp as chat_bp
from routes_admin import bp as admin_bp

app.register_blueprint(auth_bp)
app.register_blueprint(product_bp)
app.register_blueprint(trade_bp)
app.register_blueprint(user_bp)
app.register_blueprint(chat_bp)
app.register_blueprint(admin_bp)


# ---------------- 全局错误处理 ----------------
@app.errorhandler(404)
def not_found(e):
    if request.path.startswith("/api/"):
        return jsonify({"code": 404, "msg": "接口不存在", "data": None}), 404
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.errorhandler(500)
def server_error(e):
    log.exception("服务器内部错误")
    return jsonify({"code": 500, "msg": "服务器内部错误", "data": None}), 500


@app.errorhandler(413)
def too_large(e):
    return jsonify({"code": 413, "msg": "文件过大（最大 16MB）", "data": None}), 413


# ---------------- SocketIO 事件 ----------------
from socket_events import register_socket_events
register_socket_events(socketio, ONLINE)


if __name__ == "__main__":
    log.info("=" * 60)
    log.info("  二手集市 SecondHand Market 启动中...")
    log.info(f"  监听地址: http://{HOST}:{PORT}")
    log.info("=" * 60)
    socketio.run(app, host=HOST, port=PORT, allow_unsafe_werkzeug=True)
