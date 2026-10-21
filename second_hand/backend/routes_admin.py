# -*- coding: utf-8 -*-
"""管理员 路由"""
from flask import Blueprint, request, g

from db import query, execute, get_redis
from utils import admin_required, ok, err, invalidate_user_cache

bp = Blueprint("admin", __name__, url_prefix="/api/admin")


@bp.route("/stats")
@admin_required
def stats():
    s = query(
        """SELECT
             (SELECT COUNT(*) FROM users) users,
             (SELECT COUNT(*) FROM products) products,
             (SELECT COUNT(*) FROM products WHERE status='on_sale') on_sale,
             (SELECT COUNT(*) FROM orders) orders,
             (SELECT IFNULL(SUM(amount),0) FROM orders WHERE status<>'cancelled') gmv,
             (SELECT COUNT(*) FROM messages) messages,
             (SELECT COUNT(*) FROM reviews) reviews""", one=True,
    )
    s["gmv"] = float(s["gmv"])
    # 近7天订单趋势
    trend = query(
        """SELECT DATE(created_at) d, COUNT(*) c, IFNULL(SUM(amount),0) amt
           FROM orders WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
           GROUP BY DATE(created_at) ORDER BY d""",
    )
    for t in trend:
        t["amt"] = float(t["amt"])
        t["d"] = str(t["d"])
    s["trend"] = trend
    # 分类分布
    cats = query(
        """SELECT c.name, COUNT(p.id) c FROM categories c
           LEFT JOIN products p ON p.category_id=c.id GROUP BY c.id ORDER BY c DESC""",
    )
    s["categories"] = cats
    try:
        s["redis_keys"] = get_redis().dbsize()
    except Exception:
        s["redis_keys"] = 0
    return ok(s)


@bp.route("/users")
@admin_required
def list_users():
    page = max(1, int(request.args.get("page", 1)))
    size = 20
    kw = (request.args.get("kw") or "").strip()
    where, args = "1=1", []
    if kw:
        where = "(username LIKE %s OR nickname LIKE %s)"
        args = [f"%{kw}%", f"%{kw}%"]
    total = query(f"SELECT COUNT(*) c FROM users WHERE {where}", args, one=True)["c"]
    rows = query(
        f"""SELECT id,username,nickname,avatar,email,phone,balance,credit,role,status,created_at,last_login
            FROM users WHERE {where} ORDER BY id DESC LIMIT %s OFFSET %s""",
        args + [size, (page - 1) * size],
    )
    for r in rows:
        r["balance"] = float(r["balance"])
    return ok({"list": rows, "total": total, "page": page})


@bp.route("/users/<int:uid>/status", methods=["PUT"])
@admin_required
def toggle_user(uid):
    d = request.get_json(silent=True) or {}
    status = 1 if int(d.get("status", 1)) == 1 else 0
    execute("UPDATE users SET status=%s WHERE id=%s", (status, uid))
    invalidate_user_cache(uid)
    return ok(msg="已更新用户状态")


@bp.route("/users/<int:uid>/role", methods=["PUT"])
@admin_required
def set_role(uid):
    d = request.get_json(silent=True) or {}
    role = d.get("role", "user")
    if role not in ("user", "admin"):
        return err("非法角色")
    execute("UPDATE users SET role=%s WHERE id=%s", (role, uid))
    invalidate_user_cache(uid)
    return ok(msg="已更新角色")


@bp.route("/products")
@admin_required
def list_all_products():
    page = max(1, int(request.args.get("page", 1)))
    size = 20
    total = query("SELECT COUNT(*) c FROM products", one=True)["c"]
    rows = query(
        """SELECT p.*, u.nickname seller_name, c.name category_name FROM products p
           LEFT JOIN users u ON u.id=p.seller_id
           LEFT JOIN categories c ON c.id=p.category_id
           ORDER BY p.id DESC LIMIT %s OFFSET %s""", (size, (page - 1) * size),
    )
    for r in rows:
        r["price"] = float(r["price"])
    return ok({"list": rows, "total": total, "page": page})


@bp.route("/products/<int:pid>/feature", methods=["PUT"])
@admin_required
def feature_product(pid):
    d = request.get_json(silent=True) or {}
    v = 1 if int(d.get("featured", 1)) == 1 else 0
    execute("UPDATE products SET is_featured=%s WHERE id=%s", (v, pid))
    return ok(msg="已更新推荐状态")


@bp.route("/orders")
@admin_required
def list_all_orders():
    page = max(1, int(request.args.get("page", 1)))
    size = 20
    total = query("SELECT COUNT(*) c FROM orders", one=True)["c"]
    rows = query(
        """SELECT o.*, p.title product_title, bu.nickname buyer_name, su.nickname seller_name
           FROM orders o LEFT JOIN products p ON p.id=o.product_id
           LEFT JOIN users bu ON bu.id=o.buyer_id
           LEFT JOIN users su ON su.id=o.seller_id
           ORDER BY o.id DESC LIMIT %s OFFSET %s""", (size, (page - 1) * size),
    )
    for r in rows:
        r["amount"] = float(r["amount"])
    return ok({"list": rows, "total": total, "page": page})


@bp.route("/broadcast", methods=["POST"])
@admin_required
def broadcast():
    d = request.get_json(silent=True) or {}
    title = d.get("title", "系统公告")
    content = d.get("content", "")
    if not content:
        return err("内容不能为空")
    uids = [r["id"] for r in query("SELECT id FROM users")]
    for uid in uids:
        execute("INSERT INTO notifications (user_id,type,title,content) VALUES (%s,%s,%s,%s)",
                (uid, "system", title, content))
    try:
        from app import socketio
        socketio.emit("broadcast", {"title": title, "content": content})
    except Exception:
        pass
    return ok({"count": len(uids)}, "公告已发送")
