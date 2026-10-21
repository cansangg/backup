# -*- coding: utf-8 -*-
"""通用工具：统一响应、JWT、密码、装饰器、Redis 缓存/计数"""
import functools
import time
import hashlib

import bcrypt
import jwt
from flask import request, jsonify, g

from config import SECRET_KEY, JWT_ALGORITHM, JWT_EXPIRE_HOURS
import db


# ---------------------------------------------------------------- 统一响应
def ok(data=None, msg="ok"):
    return jsonify({"code": 0, "msg": msg, "data": data})


def fail(msg="操作失败", code=1, http=200):
    return jsonify({"code": code, "msg": msg, "data": None}), http


# ---------------------------------------------------------------- 密码 / JWT
def hash_password(raw: str) -> str:
    return bcrypt.hashpw(raw.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")


def check_password(raw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(raw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def make_token(user_id: int, role: str = "user"):
    payload = {
        "uid": user_id,
        "role": role,
        "iat": int(time.time()),
        "exp": int(time.time()) + JWT_EXPIRE_HOURS * 3600,
        "jti": hashlib.md5(f"{user_id}-{time.time()}-{SECRET_KEY}".encode()).hexdigest(),
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=JWT_ALGORITHM)


def parse_token(token: str):
    try:
        return jwt.decode(token, SECRET_KEY, algorithms=[JWT_ALGORITHM])
    except Exception:
        return None


def _extract_token():
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        return auth[7:]
    return request.args.get("token") or (request.get_json(silent=True) or {}).get("token")


def current_user():
    """返回当前登录用户 dict 或 None。"""
    token = _extract_token()
    if not token:
        return None
    # 黑名单（登出）校验
    try:
        if db.redis_client and db.redis_client.exists(f"jwt:black:{token}"):
            return None
    except Exception:
        pass
    payload = parse_token(token)
    if not payload:
        return None
    uid = payload.get("uid")
    user = db.query_one(
        "SELECT user_id, username, nickname, avatar, role, status, balance, credit_score "
        "FROM users WHERE user_id=%s", (uid,)
    )
    if not user or user["status"] != 1:
        return None
    return user


def login_required(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user:
            return fail("未登录或登录已过期", code=401, http=401)
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def admin_required(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        user = current_user()
        if not user:
            return fail("未登录或登录已过期", code=401, http=401)
        if user["role"] != "admin":
            return fail("需要管理员权限", code=403, http=403)
        g.user = user
        return fn(*args, **kwargs)
    return wrapper


def optional_user(fn):
    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        g.user = current_user()
        return fn(*args, **kwargs)
    return wrapper


# ---------------------------------------------------------------- 其他
def parse_images(images):
    """images 可能是 list 或 JSON 字符串，统一成 list。"""
    if not images:
        return []
    if isinstance(images, list):
        return images
    try:
        import json
        val = json.loads(images)
        return val if isinstance(val, list) else [images]
    except Exception:
        return [images]


def now_str():
    return time.strftime("%Y-%m-%d %H:%M:%S")


def notify(user_id, ntype, title, content, extra=None):
    """写入通知表，并尝试通过 SocketIO 实时推送。"""
    try:
        db.execute(
            "INSERT INTO notifications (user_id, type, title, content) VALUES (%s,%s,%s,%s)",
            (user_id, ntype, title, content),
        )
    except Exception:
        pass
    try:
        from socket_events import push_notification
        push_notification(user_id, {"type": ntype, "title": title, "content": content,
                                    "created_at": now_str(), **(extra or {})})
    except Exception:
        pass


# 操作审计
def audit(user_id, action, detail=""):
    try:
        db.insert(
            "INSERT INTO audit_logs (user_id, action, detail, ip) VALUES (%s,%s,%s,%s)",
            (user_id, action, detail[:500], request.remote_addr if request else ""),
        )
    except Exception:
        pass
