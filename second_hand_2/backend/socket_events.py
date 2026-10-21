# -*- coding: utf-8 -*-
"""SocketIO 实时事件：私信推送、在线状态、通知、全站广播"""
import time

from flask import request
from flask_socketio import SocketIO, emit, join_room, leave_room

import db
import utils

socketio = None
_online = {}  # sid -> user info


def init_socket(app):
    global socketio
    socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading",
                        ping_timeout=30, ping_interval=15)
    register_handlers()
    return socketio


def _room(uid):
    return f"user_{uid}"


def push_notification(user_id, payload):
    if socketio:
        socketio.emit("notification", payload, to=_room(user_id))


def push_message(to_user, message):
    if socketio:
        socketio.emit("message", message, to=_room(to_user))


def push_book_update(payload):
    if socketio:
        socketio.emit("book_update", payload)


def push_online_count():
    if socketio:
        try:
            count = db.redis_client.scard("online:users") if db.redis_client else 0
        except Exception:
            count = len(_online)
        socketio.emit("online_count", {"count": int(count)})


def register_handlers():
    @socketio.on("connect")
    def on_connect(auth=None):
        token = request.args.get("token") or (auth or {}).get("token") if isinstance(auth, dict) else auth
        payload = utils.parse_token(token) if token else None
        if not payload:
            # 允许匿名连接（用于行情/公告），但不允许收发私信
            return
        uid = payload.get("uid")
        if not uid:
            return
        _online[request.sid] = {"user_id": uid, "at": time.time()}
        join_room(_room(uid))
        try:
            if db.redis_client:
                db.redis_client.sadd("online:users", uid)
        except Exception:
            pass
        emit("connected", {"user_id": uid, "online": len(_online)})
        push_online_count()

    @socketio.on("disconnect")
    def on_disconnect():
        info = _online.pop(request.sid, None)
        if info:
            leave_room(_room(info["user_id"]))
            # 该用户可能还有其他连接
            still = any(v["user_id"] == info["user_id"] for v in _online.values())
            if not still:
                try:
                    if db.redis_client:
                        db.redis_client.srem("online:users", info["user_id"])
                except Exception:
                    pass
            push_online_count()

    @socketio.on("send_message")
    def on_send_message(data):
        info = _online.get(request.sid)
        if not info:
            emit("error", {"msg": "未登录"})
            return
        data = data or {}
        to_user = int(data.get("to_user") or 0)
        content = (data.get("content") or "").strip()[:1000]
        if not to_user or not content:
            emit("error", {"msg": "参数不完整"})
            return
        uid = info["user_id"]
        a, b = min(uid, to_user), max(uid, to_user)
        conv = db.query_one("SELECT id FROM conversations WHERE user_a=%s AND user_b=%s", (a, b))
        cid = conv["id"] if conv else db.insert(
            "INSERT INTO conversations (user_a,user_b,last_message,last_time) VALUES (%s,%s,'',NOW())",
            (a, b))
        mid = db.insert(
            "INSERT INTO messages (conv_id,from_user,to_user,content) VALUES (%s,%s,%s,%s)",
            (cid, uid, to_user, content))
        db.execute("UPDATE conversations SET last_message=%s,last_time=NOW() WHERE id=%s",
                   (content[:200], cid))
        u = db.query_one("SELECT nickname,avatar FROM users WHERE user_id=%s", (uid,))
        message = {"id": mid, "conv_id": cid, "from_user": uid, "to_user": to_user,
                   "content": content, "created_at": utils.now_str(),
                   "from_name": u["nickname"] if u else "", "from_avatar": u["avatar"] if u else ""}
        emit("message", message)          # 回显给自己
        push_message(to_user, message)    # 推给对方

    @socketio.on("typing")
    def on_typing(data):
        info = _online.get(request.sid)
        if not info:
            return
        to_user = int((data or {}).get("to_user") or 0)
        if to_user:
            socketio.emit("typing", {"from_user": info["user_id"],
                                     "nickname": (data or {}).get("nickname", "")},
                          to=_room(to_user))

    @socketio.on("ping_server")
    def on_ping(data):
        emit("pong_server", {"t": time.time()})
