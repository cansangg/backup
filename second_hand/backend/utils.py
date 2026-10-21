# -*- coding: utf-8 -*-
"""认证与通用工具"""
import time
import functools
import bcrypt
import jwt
from flask import request, jsonify, g

from config import SECRET_KEY, JWT_ALGORITHM, JWT_EXPIRE_HOURS
from db import query, get_redis


def hash_password(pwd: str) -> str:
    return bcrypt.hashpw(pwd.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(pwd: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pwd.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def make_token(user_id: int, username: str, role: str) -> str:
    payload = {
        "uid": user_id,
        "username": username,
        "role": role,
        "iat": int(time.time()),
        "exp": int(time.time()) + JWT_EXPIRE_HOURS * 3600,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=JWT_ALGORITHM)


def decode_token(token: str):
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGORITHM])
    except Exception:
        return None


def _extract_token():
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        return auth[7:]
    return request.args.get("token") or (request.json or {}).get("token") if request.is_json else request.args.get("token")


def current_user():
    """从请求中解析当前用户（带 Redis 缓存）"""
    token = _extract_token()
    if not token:
        return None
    payload = decode_token(token)
    if not payload:
        return None
    uid = payload.get("uid")
    # 黑名单检查（登出）
    try:
        if get_redis().get(f"jwt:blacklist:{token}"):
            return None
    except Exception:
        pass
    cache_key = f"user:profile:{uid}"
    try:
        r = get_redis()
        cached = r.hgetall(cache_key)
        if cached:
            cached["id"] = int(cached["id"])
            cached["balance"] = float(cached["balance"])
            cached["credit"] = int(cached["credit"])
            return cached
    except Exception:
        pass
    u = query(
        "SELECT id,username,nickname,avatar,email,phone,bio,balance,credit,role,status,created_at "
        "FROM users WHERE id=%s", (uid,), one=True,
    )
    if u:
        try:
            r = get_redis()
            r.hset(cache_key, mapping={k: str(v) for k, v in u.items()})
            r.expire(cache_key, 600)
        except Exception:
            pass
    return u


def login_required(fn):
    @functools.wraps(fn)
    def wrapper(*a, **kw):
        u = current_user()
        if not u:
            return jsonify({"code": 401, "msg": "请先登录"}), 401
        g.user = u
        return fn(*a, **kw)
    return wrapper


def admin_required(fn):
    @functools.wraps(fn)
    def wrapper(*a, **kw):
        u = current_user()
        if not u:
            return jsonify({"code": 401, "msg": "请先登录"}), 401
        if u.get("role") != "admin":
            return jsonify({"code": 403, "msg": "需要管理员权限"}), 403
        g.user = u
        return fn(*a, **kw)
    return wrapper


def ok(data=None, msg="success"):
    return jsonify({"code": 0, "msg": msg, "data": data})


def err(msg="error", code=1, http=200):
    return jsonify({"code": code, "msg": msg, "data": None}), http


def invalidate_user_cache(uid):
    try:
        get_redis().delete(f"user:profile:{uid}")
    except Exception:
        pass
