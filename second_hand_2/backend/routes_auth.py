# -*- coding: utf-8 -*-
"""认证：注册 / 登录 / 登出 / 当前用户"""
import re

from flask import Blueprint, request, g

import db
import utils
from utils import ok, fail, login_required, hash_password, check_password, make_token, _extract_token

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


def _user_public(u):
    return {
        "user_id": u["user_id"], "username": u["username"], "nickname": u["nickname"],
        "avatar": u["avatar"], "role": u["role"], "credit_score": u["credit_score"],
        "balance": float(u["balance"]),
    }


@bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""
    nickname = (data.get("nickname") or username).strip()

    if not re.match(r"^[A-Za-z0-9_]{3,20}$", username):
        return fail("用户名需为 3-20 位字母、数字或下划线")
    if len(password) < 6:
        return fail("密码至少 6 位")
    if db.query_one("SELECT user_id FROM users WHERE username=%s", (username,)):
        return fail("用户名已被占用")

    uid = db.insert(
        "INSERT INTO users (username,password_hash,nickname,avatar,bio,role,credit_score,balance,location) "
        "VALUES (%s,%s,%s,%s,%s,'user',100,100.00,%s)",
        (username, hash_password(password), nickname,
         f"/api/img/u{uid if False else username}.svg?e=%F0%9F%99%82&t={nickname}",
         "这个人很低调，什么都没留下～", ""),
    )
    utils.notify(uid, "system", "欢迎加入二手集市 🎉",
                 "完善个人资料并发布第一件闲置，即可开启你的交易之旅！")
    token = make_token(uid, "user")
    user = db.query_one("SELECT * FROM users WHERE user_id=%s", (uid,))
    utils.audit(uid, "register", username)
    return ok({"token": token, "user": _user_public(user)}, "注册成功")


@bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    username = (data.get("username") or "").strip()
    password = data.get("password") or ""

    ip = request.remote_addr or "unknown"
    if not db.rate_limit(f"login:{ip}", 12, 60):
        return fail("登录过于频繁，请稍后再试", code=429)
    if not db.rate_limit(f"login:u:{username}", 8, 60):
        return fail("该账号尝试次数过多，请 1 分钟后再试", code=429)

    user = db.query_one("SELECT * FROM users WHERE username=%s", (username,))
    if not user or not check_password(password, user["password_hash"]):
        return fail("用户名或密码错误")
    if user["status"] != 1:
        return fail("账号已被封禁，请联系管理员", code=403)

    db.execute("UPDATE users SET last_login=NOW() WHERE user_id=%s", (user["user_id"],))
    token = make_token(user["user_id"], user["role"])
    utils.audit(user["user_id"], "login", username)
    return ok({"token": token, "user": _user_public(user)}, "登录成功")


@bp.post("/logout")
@login_required
def logout():
    token = _extract_token()
    try:
        if token and db.redis_client:
            # 加入黑名单，有效期与 JWT 相同
            from config import JWT_EXPIRE_HOURS
            db.redis_client.setex(f"jwt:black:{token}", JWT_EXPIRE_HOURS * 3600, "1")
    except Exception:
        pass
    return ok(msg="已退出登录")


@bp.get("/me")
@login_required
def me():
    u = g.user
    full = db.query_one("SELECT * FROM users WHERE user_id=%s", (u["user_id"],))
    stats = db.query_one(
        "SELECT (SELECT COUNT(*) FROM products WHERE seller_id=%(uid)s) AS products,"
        " (SELECT COUNT(*) FROM favorites WHERE user_id=%(uid)s) AS favorites,"
        " (SELECT COUNT(*) FROM orders WHERE buyer_id=%(uid)s) AS buy_orders,"
        " (SELECT COUNT(*) FROM orders WHERE seller_id=%(uid)s) AS sell_orders,"
        " (SELECT COALESCE(AVG(rating),5) FROM reviews WHERE reviewee_id=%(uid)s) AS avg_rating,"
        " (SELECT COUNT(*) FROM follows WHERE followee_id=%(uid)s) AS followers,"
        " (SELECT COUNT(*) FROM follows WHERE follower_id=%(uid)s) AS following,"
        " (SELECT COUNT(*) FROM notifications WHERE user_id=%(uid)s AND is_read=0) AS unread",
        {"uid": u["user_id"]},
    )
    stats["balance"] = float(full["balance"])
    stats["avg_rating"] = round(float(stats["avg_rating"]), 1)
    full.pop("password_hash", None)
    full["balance"] = float(full["balance"])
    return ok({"user": full, "stats": stats})
