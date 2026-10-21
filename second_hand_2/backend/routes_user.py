# -*- coding: utf-8 -*-
"""用户中心 / 收藏 / 关注 / 足迹 / 通知 / 钱包"""
from flask import Blueprint, request, g

import db
import utils
from utils import ok, fail, login_required, optional_user
from routes_product import serialize

bp = Blueprint("user", __name__, url_prefix="/api")


@bp.get("/users/<int:uid>")
@optional_user
def user_profile(uid):
    u = db.query_one(
        "SELECT user_id,username,nickname,avatar,bio,location,role,credit_score,created_at"
        " FROM users WHERE user_id=%s", (uid,))
    if not u:
        return fail("用户不存在", code=404)
    u["created_at"] = str(u["created_at"])
    stats = db.query_one(
        "SELECT (SELECT COUNT(*) FROM products WHERE seller_id=%(u)s AND status='on_sale') AS products,"
        " (SELECT COUNT(*) FROM follows WHERE followee_id=%(u)s) AS followers,"
        " (SELECT COUNT(*) FROM follows WHERE follower_id=%(u)s) AS following,"
        " (SELECT COALESCE(AVG(rating),5) FROM reviews WHERE reviewee_id=%(u)s) AS rating,"
        " (SELECT COUNT(*) FROM reviews WHERE reviewee_id=%(u)s) AS review_count,"
        " (SELECT COUNT(*) FROM orders WHERE seller_id=%(u)s AND status='completed') AS sold",
        {"u": uid})
    stats["rating"] = round(float(stats["rating"]), 1)
    is_following = bool(g.user and db.query_one(
        "SELECT 1 FROM follows WHERE follower_id=%s AND followee_id=%s",
        (g.user["user_id"], uid)))
    products = db.query(
        "SELECT p.*, c.icon AS category_icon FROM products p LEFT JOIN categories c ON p.category_id=c.id"
        " WHERE p.seller_id=%s AND p.status='on_sale' ORDER BY p.id DESC LIMIT 20", (uid,))
    return ok({"user": u, "stats": stats, "is_following": is_following,
               "products": [serialize(p) for p in products]})


@bp.put("/users/me")
@login_required
def update_me():
    data = request.get_json(silent=True) or {}
    fields, params = [], []
    for key in ["nickname", "avatar", "bio", "phone", "email", "location"]:
        if key in data:
            fields.append(f"{key}=%s")
            params.append(str(data[key])[:500])
    if not fields:
        return fail("没有需要更新的字段")
    params.append(g.user["user_id"])
    db.execute(f"UPDATE users SET {', '.join(fields)} WHERE user_id=%s", params)
    return ok(msg="资料已更新")


@bp.post("/users/me/recharge")
@login_required
def recharge():
    data = request.get_json(silent=True) or {}
    try:
        amount = round(float(data.get("amount")), 2)
    except Exception:
        return fail("请输入正确金额")
    if amount <= 0 or amount > 100000:
        return fail("金额需在 0.01 ~ 100000 之间")
    with db.Transaction() as cur:
        cur.execute("UPDATE users SET balance=balance+%s WHERE user_id=%s",
                    (amount, g.user["user_id"]))
        cur.execute("SELECT balance FROM users WHERE user_id=%s", (g.user["user_id"],))
        bal = float(cur.fetchone()["balance"])
        cur.execute("INSERT INTO wallet_transactions (user_id,amount,type,balance_after,remark)"
                    " VALUES (%s,%s,'充值',%s,'账户充值')", (g.user["user_id"], amount, bal))
    return ok({"balance": bal}, f"充值 ¥{amount:.2f} 成功")


@bp.get("/users/me/wallet")
@login_required
def wallet():
    rows = db.query(
        "SELECT * FROM wallet_transactions WHERE user_id=%s ORDER BY id DESC LIMIT 100",
        (g.user["user_id"],))
    for r in rows:
        r["amount"] = float(r["amount"])
        r["balance_after"] = float(r["balance_after"])
        r["created_at"] = str(r["created_at"])
    bal = db.query_one("SELECT balance FROM users WHERE user_id=%s", (g.user["user_id"],))
    return ok({"balance": float(bal["balance"]), "list": rows})


# ---------------------------------------------------------------- 收藏
@bp.get("/favorites")
@login_required
def favorites():
    rows = db.query(
        "SELECT p.*, u.nickname AS seller_name, u.avatar AS seller_avatar, f.created_at AS fav_time"
        " FROM favorites f JOIN products p ON f.product_id=p.id"
        " LEFT JOIN users u ON p.seller_id=u.user_id WHERE f.user_id=%s ORDER BY f.id DESC",
        (g.user["user_id"],))
    for r in rows:
        r["created_at"] = str(r["created_at"])
    return ok({"list": [serialize(r) for r in rows]})


@bp.post("/favorites/<int:pid>")
@login_required
def toggle_favorite(pid):
    uid = g.user["user_id"]
    if db.query_one("SELECT id FROM favorites WHERE user_id=%s AND product_id=%s", (uid, pid)):
        db.execute("DELETE FROM favorites WHERE user_id=%s AND product_id=%s", (uid, pid))
        # 热度榜微调
        db.execute("UPDATE products SET likes=GREATEST(likes-1,0) WHERE id=%s", (pid,))
        return ok({"favorite": False}, "已取消收藏")
    db.insert("INSERT INTO favorites (user_id,product_id) VALUES (%s,%s)", (uid, pid))
    p = db.query_one("SELECT seller_id,title FROM products WHERE id=%s", (pid,))
    if p and p["seller_id"] != uid:
        utils.notify(p["seller_id"], "favorite", "你的商品被收藏 ❤️",
                     f"有人收藏了「{p['title']}」")
    return ok({"favorite": True}, "收藏成功")


# ---------------------------------------------------------------- 关注
@bp.post("/users/<int:uid>/follow")
@login_required
def toggle_follow(uid):
    if uid == g.user["user_id"]:
        return fail("不能关注自己")
    if db.query_one("SELECT id FROM follows WHERE follower_id=%s AND followee_id=%s",
                    (g.user["user_id"], uid)):
        db.execute("DELETE FROM follows WHERE follower_id=%s AND followee_id=%s",
                   (g.user["user_id"], uid))
        return ok({"following": False}, "已取消关注")
    db.insert("INSERT INTO follows (follower_id,followee_id) VALUES (%s,%s)",
              (g.user["user_id"], uid))
    utils.notify(uid, "follow", "有新的粉丝 🎈", "有人关注了你，快去看看吧！")
    return ok({"following": True}, "关注成功")


# ---------------------------------------------------------------- 浏览足迹
@bp.post("/history/<int:pid>")
@login_required
def add_history(pid):
    db.execute(
        "INSERT INTO browse_history (user_id,product_id) VALUES (%s,%s)"
        " ON DUPLICATE KEY UPDATE viewed_at=NOW()", (g.user["user_id"], pid))
    return ok()


@bp.get("/history")
@login_required
def history():
    rows = db.query(
        "SELECT p.*, h.viewed_at FROM browse_history h JOIN products p ON h.product_id=p.id"
        " WHERE h.user_id=%s ORDER BY h.viewed_at DESC LIMIT 24", (g.user["user_id"],))
    for r in rows:
        r["created_at"] = str(r["created_at"])
    return ok({"list": [serialize(r) for r in rows]})


# ---------------------------------------------------------------- 通知
@bp.get("/notifications")
@login_required
def notifications():
    rows = db.query(
        "SELECT * FROM notifications WHERE user_id=%s ORDER BY id DESC LIMIT 100",
        (g.user["user_id"],))
    for r in rows:
        r["created_at"] = str(r["created_at"])
    unread = db.query_one(
        "SELECT COUNT(*) AS c FROM notifications WHERE user_id=%s AND is_read=0",
        (g.user["user_id"],))["c"]
    return ok({"list": rows, "unread": unread})


@bp.post("/notifications/read")
@login_required
def read_notifications():
    data = request.get_json(silent=True) or {}
    if data.get("ids"):
        qs = ",".join(["%s"] * len(data["ids"]))
        db.execute(f"UPDATE notifications SET is_read=1 WHERE user_id=%s AND id IN ({qs})",
                   [g.user["user_id"]] + list(data["ids"]))
    else:
        db.execute("UPDATE notifications SET is_read=1 WHERE user_id=%s", (g.user["user_id"],))
    return ok(msg="已标记已读")


@bp.delete("/notifications/<int:nid>")
@login_required
def delete_notification(nid):
    db.execute("DELETE FROM notifications WHERE id=%s AND user_id=%s", (nid, g.user["user_id"]))
    return ok(msg="已删除")


# ---------------------------------------------------------------- 用户搜索
@bp.get("/users")
def search_users():
    kw = (request.args.get("q") or "").strip()
    if not kw:
        return ok({"list": []})
    rows = db.query(
        "SELECT user_id,username,nickname,avatar,credit_score FROM users"
        " WHERE username LIKE %s OR nickname LIKE %s LIMIT 10",
        (f"%{kw}%", f"%{kw}%"))
    return ok({"list": rows})


@bp.get("/leaderboard")
def leaderboard():
    rows = db.query(
        "SELECT user_id,nickname,avatar,credit_score,"
        " (SELECT COUNT(*) FROM orders WHERE seller_id=users.user_id AND status='completed') AS sold,"
        " (SELECT COALESCE(AVG(rating),5) FROM reviews WHERE reviewee_id=users.user_id) AS rating"
        " FROM users WHERE role='user' ORDER BY sold DESC, credit_score DESC LIMIT 10")
    for r in rows:
        r["rating"] = round(float(r["rating"]), 1)
    return ok({"list": rows})
