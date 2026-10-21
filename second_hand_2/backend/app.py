# -*- coding: utf-8 -*-
"""二手集市 · SecondHand Market —— Flask 主程序"""
import os
import time
import uuid

from flask import Flask, send_from_directory, request, jsonify, g
from flask_cors import CORS

from config import (HOST, PORT, SECRET_KEY, FRONTEND_DIR, UPLOAD_DIR, MAX_CONTENT_LENGTH)
import db

app = Flask(__name__, static_folder=os.path.join(FRONTEND_DIR, "static"), static_url_path="/static")
app.config["SECRET_KEY"] = SECRET_KEY
app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH
app.config["JSON_AS_ASCII"] = False
CORS(app, resources={r"/api/*": {"origins": "*"}})


# ---------------------------------------------------------------- 蓝图
def register_blueprints():
    from routes_auth import bp as auth_bp
    from routes_product import bp as product_bp
    from routes_trade import bp as trade_bp
    from routes_user import bp as user_bp
    from routes_chat import bp as chat_bp
    from routes_admin import bp as admin_bp
    from routes_extra import bp as extra_bp
    for bp in (auth_bp, product_bp, trade_bp, user_bp, chat_bp, admin_bp, extra_bp):
        app.register_blueprint(bp)


# ---------------------------------------------------------------- 页面
@app.route("/")
def index():
    resp = send_from_directory(FRONTEND_DIR, "index.html")
    resp.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return resp


@app.route("/favicon.ico")
def favicon():
    return ("", 204)


@app.route("/uploads/<path:filename>")
def uploads(filename):
    return send_from_directory(UPLOAD_DIR, filename)


@app.route("/api/upload", methods=["POST"])
def upload():
    token_user = None
    from utils import current_user
    token_user = current_user()
    if not token_user:
        return jsonify({"code": 401, "msg": "未登录", "data": None}), 401
    f = request.files.get("file")
    if not f or not f.filename:
        return jsonify({"code": 1, "msg": "没有文件", "data": None})
    ext = os.path.splitext(f.filename)[1].lower()
    if ext not in (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"):
        return jsonify({"code": 1, "msg": "仅支持图片文件", "data": None})
    name = f"{int(time.time())}_{uuid.uuid4().hex[:8]}{ext}"
    f.save(os.path.join(UPLOAD_DIR, name))
    return jsonify({"code": 0, "msg": "上传成功", "data": {"url": f"/uploads/{name}"}})


# ---------------------------------------------------------------- 首页聚合
@app.route("/api/overview")
def overview():
    from routes_product import serialize
    banners = db.query("SELECT * FROM banners ORDER BY sort_order")
    categories = db.query("SELECT * FROM categories ORDER BY sort_order")
    for c in categories:
        c["count"] = db.query_one(
            "SELECT COUNT(*) AS c FROM products WHERE category_id=%s AND status='on_sale'",
            (c["id"],))["c"]
    featured = db.query(
        "SELECT p.*, c.icon AS category_icon, u.nickname AS seller_name, u.avatar AS seller_avatar,"
        " u.credit_score AS seller_credit FROM products p"
        " LEFT JOIN categories c ON p.category_id=c.id"
        " LEFT JOIN users u ON p.seller_id=u.user_id"
        " WHERE p.status='on_sale' ORDER BY p.is_featured DESC, p.views DESC LIMIT 8")
    stats = db.query_one(
        "SELECT (SELECT COUNT(*) FROM products WHERE status='on_sale') AS products,"
        " (SELECT COUNT(*) FROM users) AS users,"
        " (SELECT COUNT(*) FROM orders WHERE status='completed') AS deals,"
        " (SELECT COALESCE(SUM(total_amount),0) FROM orders WHERE status='completed') AS gmv")
    stats["gmv"] = float(stats["gmv"])
    reviews = db.query(
        "SELECT r.*, u.nickname, u.avatar, p.title AS product_title FROM reviews r"
        " JOIN users u ON r.reviewer_id=u.user_id LEFT JOIN products p ON r.product_id=p.id"
        " ORDER BY r.id DESC LIMIT 8")
    for r in reviews:
        r["created_at"] = str(r["created_at"])
    return jsonify({"code": 0, "msg": "ok", "data": {
        "banners": banners, "categories": categories,
        "featured": [serialize(p) for p in featured],
        "stats": stats, "reviews": reviews,
        "server_time": int(time.time()),
    }})


@app.route("/health")
def health():
    status = {"status": "ok", "time": int(time.time()), "mysql": False, "redis": False}
    try:
        db.query_one("SELECT 1 AS x")
        status["mysql"] = True
    except Exception as e:
        status["mysql_error"] = str(e)
    try:
        if db.redis_client:
            db.redis_client.ping()
            status["redis"] = True
    except Exception as e:
        status["redis_error"] = str(e)
    status["status"] = "ok" if status["mysql"] else "degraded"
    return jsonify(status)


# ---------------------------------------------------------------- 错误处理
@app.errorhandler(404)
def not_found(e):
    if request.path.startswith("/api/"):
        return jsonify({"code": 404, "msg": "接口不存在", "data": None}), 404
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.errorhandler(ValueError)
def business_error(e):
    """业务校验错误（库存不足、余额不足、竞拍价格过低等）统一返回友好提示。"""
    return jsonify({"code": 1, "msg": str(e), "data": None})


@app.errorhandler(500)
def server_error(e):
    return jsonify({"code": 500, "msg": f"服务器内部错误: {e}", "data": None}), 500


def bootstrap():
    from init_db import init_all
    created = init_all()
    print(f"[启动] 数据库初始化完成，{'写入演示数据' if created else '检测到已有数据'}")
    register_blueprints()
    import socket_events
    socket_events.init_socket(app)
    return created


if __name__ == "__main__":
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    bootstrap()
    from socket_events import socketio
    print(f"\n  🛍️  二手集市已启动  ->  http://0.0.0.0:{PORT}\n")
    socketio.run(app, host=HOST, port=PORT, allow_unsafe_werkzeug=True,
                 debug=False, use_reloader=False)
