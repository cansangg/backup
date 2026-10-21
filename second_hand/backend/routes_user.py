# -*- coding: utf-8 -*-
"""用户中心 / 通知 路由"""
from flask import Blueprint, request, g

from db import query, execute
from utils import login_required, ok, err, invalidate_user_cache, hash_password, verify_password

bp = Blueprint("user", __name__, url_prefix="/api")


def _product_row(p):
    if p.get("images"):
        p["images"] = [x for x in p["images"].split(",") if x]
    else:
        p["images"] = []
    p["price"] = float(p["price"])
    p["original_price"] = float(p.get("original_price") or 0)
    return p


@bp.route("/users/<int:uid>")
def user_profile(uid):
    u = query(
        """SELECT id,username,nickname,avatar,bio,credit,role,created_at,last_login
           FROM users WHERE id=%s""", (uid,), one=True,
    )
    if not u:
        return err("用户不存在", 404)
    stats = query(
        """SELECT
             (SELECT COUNT(*) FROM products WHERE seller_id=%s AND status='on_sale') on_sale,
             (SELECT COUNT(*) FROM products WHERE seller_id=%s) total_products,
             (SELECT COUNT(*) FROM orders WHERE seller_id=%s AND status='completed') sold,
             (SELECT IFNULL(AVG(rating),5) FROM reviews WHERE target_id=%s) avg_rating,
             (SELECT COUNT(*) FROM reviews WHERE target_id=%s) review_count""",
        (uid, uid, uid, uid, uid), one=True,
    )
    u["stats"] = stats
    u["avg_rating"] = round(float(stats["avg_rating"] or 5), 1)
    products = query(
        """SELECT p.*, c.name category_name, c.icon category_icon FROM products p
           LEFT JOIN categories c ON c.id=p.category_id
           WHERE p.seller_id=%s AND p.status='on_sale' ORDER BY p.created_at DESC LIMIT 12""", (uid,),
    )
    for p in products:
        _product_row(p)
    u["products"] = products
    return ok(u)


@bp.route("/users/me", methods=["PUT"])
@login_required
def update_profile():
    d = request.get_json(silent=True) or {}
    fields, args = [], []
    for k in ["nickname", "avatar", "email", "phone", "bio"]:
        if k in d:
            fields.append(f"{k}=%s")
            args.append(d[k])
    if not fields:
        return err("没有可更新的字段")
    args.append(g.user["id"])
    execute(f"UPDATE users SET {','.join(fields)} WHERE id=%s", args)
    invalidate_user_cache(g.user["id"])
    return ok(msg="资料已更新")


@bp.route("/users/me/password", methods=["PUT"])
@login_required
def change_password():
    d = request.get_json(silent=True) or {}
    old, new = d.get("old_password", ""), d.get("new_password", "")
    if len(new) < 6:
        return err("新密码至少 6 位")
    u = query("SELECT password FROM users WHERE id=%s", (g.user["id"],), one=True)
    if not verify_password(old, u["password"]):
        return err("原密码错误")
    execute("UPDATE users SET password=%s WHERE id=%s", (hash_password(new), g.user["id"]))
    return ok(msg="密码修改成功")


@bp.route("/users/me/recharge", methods=["POST"])
@login_required
def recharge():
    d = request.get_json(silent=True) or {}
    amount = float(d.get("amount") or 0)
    if amount <= 0 or amount > 100000:
        return err("充值金额不合法")
    execute("UPDATE users SET balance=balance+%s WHERE id=%s", (amount, g.user["id"]))
    invalidate_user_cache(g.user["id"])
    b = query("SELECT balance FROM users WHERE id=%s", (g.user["id"],), one=True)["balance"]
    return ok({"balance": float(b)}, "充值成功")


@bp.route("/users/me/history")
@login_required
def view_history():
    rows = query(
        """SELECT p.*, v.created_at view_time, c.name category_name, c.icon category_icon
           FROM view_history v JOIN products p ON p.id=v.product_id
           LEFT JOIN categories c ON c.id=p.category_id
           WHERE v.user_id=%s ORDER BY v.created_at DESC LIMIT 30""", (g.user["id"],),
    )
    for r in rows:
        _product_row(r)
    return ok(rows)


@bp.route("/users/me/stats")
@login_required
def my_stats():
    uid = g.user["id"]
    s = query(
        """SELECT
             (SELECT COUNT(*) FROM products WHERE seller_id=%s) my_products,
             (SELECT COUNT(*) FROM orders WHERE buyer_id=%s) my_orders,
             (SELECT COUNT(*) FROM favorites WHERE user_id=%s) my_favorites,
             (SELECT COUNT(*) FROM cart WHERE user_id=%s) my_cart,
             (SELECT COUNT(*) FROM messages WHERE receiver_id=%s AND is_read=0) unread_msgs,
             (SELECT COUNT(*) FROM notifications WHERE user_id=%s AND is_read=0) unread_notifs""",
        (uid, uid, uid, uid, uid, uid), one=True,
    )
    return ok(s)


# ---------------- 通知 ----------------
@bp.route("/notifications")
@login_required
def notifications():
    rows = query(
        "SELECT * FROM notifications WHERE user_id=%s ORDER BY created_at DESC LIMIT 50", (g.user["id"],),
    )
    unread = query(
        "SELECT COUNT(*) c FROM notifications WHERE user_id=%s AND is_read=0", (g.user["id"],), one=True,
    )["c"]
    return ok({"list": rows, "unread": unread})


@bp.route("/notifications/read", methods=["POST"])
@login_required
def read_notifications():
    d = request.get_json(silent=True) or {}
    nid = d.get("id")
    if nid:
        execute("UPDATE notifications SET is_read=1 WHERE id=%s AND user_id=%s", (nid, g.user["id"]))
    else:
        execute("UPDATE notifications SET is_read=1 WHERE user_id=%s", (g.user["id"],))
    return ok(msg="已读")
