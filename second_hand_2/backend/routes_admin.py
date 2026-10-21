# -*- coding: utf-8 -*-
"""管理后台：数据看板 / 用户 / 商品 / 订单 / 公告 / 审计"""
import time

from flask import Blueprint, request, g

import db
import utils
from utils import ok, fail, admin_required
from routes_product import serialize

bp = Blueprint("admin", __name__, url_prefix="/api/admin")


@bp.get("/stats")
@admin_required
def stats():
    s = db.query_one(
        "SELECT"
        " (SELECT COUNT(*) FROM users) AS users,"
        " (SELECT COUNT(*) FROM users WHERE status=1) AS active_users,"
        " (SELECT COUNT(*) FROM products) AS products,"
        " (SELECT COUNT(*) FROM products WHERE status='on_sale') AS on_sale,"
        " (SELECT COUNT(*) FROM orders) AS orders,"
        " (SELECT COUNT(*) FROM orders WHERE status IN ('paid','shipped','completed')) AS paid_orders,"
        " (SELECT COALESCE(SUM(total_amount),0) FROM orders WHERE status IN ('paid','shipped','completed')) AS gmv,"
        " (SELECT COUNT(*) FROM reviews) AS reviews,"
        " (SELECT COUNT(*) FROM messages) AS messages,"
        " (SELECT COALESCE(AVG(credit_score),0) FROM users WHERE role='user') AS avg_credit")
    s["gmv"] = float(s["gmv"])
    s["avg_credit"] = round(float(s["avg_credit"]), 1)
    try:
        s["online"] = db.redis_client.scard("online:users") if db.redis_client else 0
    except Exception:
        s["online"] = 0
    return ok(s)


@bp.get("/trend")
@admin_required
def trend():
    days = min(30, max(3, int(request.args.get("days", 7))))
    out = []
    for i in range(days - 1, -1, -1):
        day = time.strftime("%Y-%m-%d", time.localtime(time.time() - i * 86400))
        order = db.query_one(
            "SELECT COUNT(*) AS c, COALESCE(SUM(total_amount),0) AS amt FROM orders"
            " WHERE DATE(created_at)=%s", (day,))
        users = db.query_one("SELECT COUNT(*) AS c FROM users WHERE DATE(created_at)=%s", (day,))
        products = db.query_one("SELECT COUNT(*) AS c FROM products WHERE DATE(created_at)=%s", (day,))
        out.append({"date": day[5:], "orders": order["c"], "gmv": float(order["amt"]),
                    "users": users["c"], "products": products["c"]})
    return ok({"list": out})


@bp.get("/category-stats")
@admin_required
def category_stats():
    rows = db.query(
        "SELECT c.name, COUNT(p.id) AS count, COALESCE(SUM(p.views),0) AS views"
        " FROM categories c LEFT JOIN products p ON p.category_id=c.id"
        " GROUP BY c.id ORDER BY count DESC")
    return ok({"list": rows})


@bp.get("/users")
@admin_required
def users():
    page = max(1, int(request.args.get("page", 1)))
    size = min(50, int(request.args.get("size", 20)))
    kw = request.args.get("keyword", "").strip()
    where, params = "1=1", []
    if kw:
        where = "(username LIKE %s OR nickname LIKE %s)"
        params = [f"%{kw}%", f"%{kw}%"]
    total = db.query_one(f"SELECT COUNT(*) AS c FROM users WHERE {where}", params)["c"]
    rows = db.query(
        f"SELECT user_id,username,nickname,avatar,role,credit_score,balance,status,location,"
        f"created_at,last_login,"
        f" (SELECT COUNT(*) FROM products WHERE seller_id=users.user_id) AS product_count,"
        f" (SELECT COUNT(*) FROM orders WHERE buyer_id=users.user_id) AS buy_count"
        f" FROM users WHERE {where} ORDER BY user_id DESC LIMIT %s OFFSET %s",
        params + [size, (page - 1) * size])
    for r in rows:
        r["balance"] = float(r["balance"])
        r["created_at"] = str(r["created_at"])
        r["last_login"] = str(r["last_login"]) if r["last_login"] else None
    return ok({"list": rows, "total": total, "page": page})


@bp.put("/users/<int:uid>")
@admin_required
def update_user(uid):
    data = request.get_json(silent=True) or {}
    fields, params = [], []
    if "status" in data:
        fields.append("status=%s")
        params.append(int(data["status"]))
    if "role" in data and data["role"] in ("user", "admin"):
        fields.append("role=%s")
        params.append(data["role"])
    if "credit_score" in data:
        fields.append("credit_score=%s")
        params.append(int(data["credit_score"]))
    if not fields:
        return fail("没有可更新的字段")
    params.append(uid)
    db.execute(f"UPDATE users SET {', '.join(fields)} WHERE user_id=%s", params)
    utils.audit(g.user["user_id"], "admin_update_user", f"uid={uid} {data}")
    return ok(msg="用户已更新")


@bp.get("/products")
@admin_required
def products():
    page = max(1, int(request.args.get("page", 1)))
    size = min(50, int(request.args.get("size", 20)))
    kw = request.args.get("keyword", "").strip()
    where, params = "1=1", []
    if kw:
        where = "p.title LIKE %s"
        params = [f"%{kw}%"]
    total = db.query_one(f"SELECT COUNT(*) AS c FROM products p WHERE {where}", params)["c"]
    rows = db.query(
        f"SELECT p.*, u.nickname AS seller_name FROM products p LEFT JOIN users u ON p.seller_id=u.user_id"
        f" WHERE {where} ORDER BY p.id DESC LIMIT %s OFFSET %s",
        params + [size, (page - 1) * size])
    for r in rows:
        r["created_at"] = str(r["created_at"])
    return ok({"list": [serialize(r) for r in rows], "total": total, "page": page})


@bp.put("/products/<int:pid>")
@admin_required
def update_product(pid):
    data = request.get_json(silent=True) or {}
    fields, params = [], []
    if "is_featured" in data:
        fields.append("is_featured=%s")
        params.append(1 if data["is_featured"] else 0)
    if "status" in data and data["status"] in ("on_sale", "sold", "removed"):
        fields.append("status=%s")
        params.append(data["status"])
    if not fields:
        return fail("没有可更新的字段")
    params.append(pid)
    db.execute(f"UPDATE products SET {', '.join(fields)} WHERE id=%s", params)
    return ok(msg="商品已更新")


@bp.get("/orders")
@admin_required
def orders():
    page = max(1, int(request.args.get("page", 1)))
    size = min(50, int(request.args.get("size", 20)))
    status = request.args.get("status", "")
    where, params = "1=1", []
    if status:
        where = "o.status=%s"
        params = [status]
    total = db.query_one(f"SELECT COUNT(*) AS c FROM orders o WHERE {where}", params)["c"]
    rows = db.query(
        f"SELECT o.*, bu.nickname AS buyer_name, su.nickname AS seller_name"
        f" FROM orders o LEFT JOIN users bu ON o.buyer_id=bu.user_id"
        f" LEFT JOIN users su ON o.seller_id=su.user_id"
        f" WHERE {where} ORDER BY o.id DESC LIMIT %s OFFSET %s",
        params + [size, (page - 1) * size])
    for r in rows:
        r["total_amount"] = float(r["total_amount"])
        r["created_at"] = str(r["created_at"])
    return ok({"list": rows, "total": total, "page": page})


@bp.post("/broadcast")
@admin_required
def broadcast():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    content = (data.get("content") or "").strip()
    if not title or not content:
        return fail("标题和内容不能为空")
    user_ids = [r["user_id"] for r in db.query("SELECT user_id FROM users WHERE status=1")]
    for uid in user_ids:
        db.execute("INSERT INTO notifications (user_id,type,title,content) VALUES (%s,'broadcast',%s,%s)",
                   (uid, title, content))
    try:
        from socket_events import socketio
        if socketio:
            socketio.emit("broadcast", {"title": title, "content": content,
                                        "at": utils.now_str()})
    except Exception:
        pass
    utils.audit(g.user["user_id"], "broadcast", title)
    return ok(msg=f"已向 {len(user_ids)} 位用户发送公告")


@bp.get("/audit")
@admin_required
def audit_logs():
    rows = db.query(
        "SELECT a.*, u.nickname FROM audit_logs a LEFT JOIN users u ON a.user_id=u.user_id"
        " ORDER BY a.id DESC LIMIT 100")
    for r in rows:
        r["created_at"] = str(r["created_at"])
    return ok({"list": rows})


@bp.get("/redis-info")
@admin_required
def redis_info():
    """展示 Redis 使用情况，方便演示缓存/排行榜能力。"""
    info = {}
    try:
        r = db.redis_client
        info = {
            "dbsize": r.dbsize(),
            "hot_products": r.zrevrange("hot:products", 0, 4, withscores=True),
            "online_users": r.scard("online:users"),
            "keys": [k for k in r.scan_iter(count=100)][:30],
        }
    except Exception as e:
        info = {"error": str(e)}
    return ok(info)
