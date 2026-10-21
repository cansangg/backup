# -*- coding: utf-8 -*-
"""认证相关路由"""
from flask import Blueprint, request, g

from db import query, execute, get_redis
from utils import (
    hash_password, verify_password, make_token, login_required, ok, err,
)

bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@bp.route("/register", methods=["POST"])
def register():
    d = request.get_json(silent=True) or {}
    username = (d.get("username") or "").strip()
    password = d.get("password") or ""
    nickname = (d.get("nickname") or username).strip()
    if not (3 <= len(username) <= 20):
        return err("用户名长度需 3-20 位")
    if len(password) < 6:
        return err("密码至少 6 位")
    if query("SELECT id FROM users WHERE username=%s", (username,), one=True):
        return err("用户名已被占用")
    uid = execute(
        "INSERT INTO users (username,password,nickname,avatar) VALUES (%s,%s,%s,%s)",
        (username, hash_password(password), nickname,
         f"https://api.dicebear.com/7.x/adventurer/svg?seed={username}"),
    )
    execute("INSERT INTO notifications (user_id,type,title,content) VALUES (%s,%s,%s,%s)",
            (uid, "system", "注册成功 🎉", "欢迎加入二手集市，快去发布你的第一件闲置吧！"))
    token = make_token(uid, username, "user")
    return ok({"token": token,
               "user": {"id": uid, "username": username, "nickname": nickname, "role": "user"}})


@bp.route("/login", methods=["POST"])
def login():
    d = request.get_json(silent=True) or {}
    username = (d.get("username") or "").strip()
    password = d.get("password") or ""
    u = query("SELECT * FROM users WHERE username=%s", (username,), one=True)
    if not u or not verify_password(password, u["password"]):
        return err("用户名或密码错误")
    if u["status"] != 1:
        return err("账号已被禁用")
    execute("UPDATE users SET last_login=NOW() WHERE id=%s", (u["id"],))
    token = make_token(u["id"], u["username"], u["role"])
    try:
        get_redis().setex(f"session:{u['id']}", 7 * 86400, token)
    except Exception:
        pass
    return ok({
        "token": token,
        "user": {"id": u["id"], "username": u["username"], "nickname": u["nickname"],
                 "avatar": u["avatar"], "role": u["role"], "balance": float(u["balance"])},
    })


@bp.route("/logout", methods=["POST"])
@login_required
def logout():
    token = request.headers.get("Authorization", "")[7:]
    try:
        get_redis().setex(f"jwt:blacklist:{token}", 7 * 86400, "1")
        get_redis().delete(f"session:{g.user['id']}")
    except Exception:
        pass
    return ok(msg="已退出登录")


@bp.route("/me")
@login_required
def me():
    return ok(g.user)
