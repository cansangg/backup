# -*- coding: utf-8 -*-
"""SocketIO 实时事件"""
from flask import request
from flask_socketio import join_room, leave_room

from db import query, execute
from utils import decode_token


def register_socket_events(socketio, ONLINE):
    @socketio.on("connect")
    def on_connect(auth=None):
        token = None
        if isinstance(auth, dict):
            token = auth.get("token")
        if not token:
            token = request.args.get("token")
        payload = decode_token(token) if token else None
        if payload:
            uid = int(payload["uid"])
            ONLINE[uid] = request.sid
            join_room(f"user_{uid}")
            socketio.emit("online_users", {"count": len(ONLINE)}, broadcast=True)
            print(f"[SocketIO] 用户 {uid} 上线 (sid={request.sid})")
        else:
            print(f"[SocketIO] 匿名连接 (sid={request.sid})")

    @socketio.on("disconnect")
    def on_disconnect():
        for uid, sid in list(ONLINE.items()):
            if sid == request.sid:
                del ONLINE[uid]
                leave_room(f"user_{uid}")
                break
        socketio.emit("online_users", {"count": len(ONLINE)}, broadcast=True)

    @socketio.on("send_message")
    def on_send_message(data):
        """实时聊天：{token, receiver_id, content, product_id}"""
        token = (data or {}).get("token")
        payload = decode_token(token) if token else None
        if not payload:
            return {"code": 401, "msg": "未登录"}
        sender = int(payload["uid"])
        to = int(data.get("receiver_id") or 0)
        content = (data.get("content") or "").strip()
        if not content or not to:
            return {"code": 1, "msg": "参数错误"}
        mid = execute(
            "INSERT INTO messages (sender_id,receiver_id,product_id,content) VALUES (%s,%s,%s,%s)",
            (sender, to, int(data.get("product_id") or 0), content),
        )
        msg = {"id": mid, "sender_id": sender, "receiver_id": to, "content": content}
        # 发给接收者
        socketio.emit("new_message", msg, to=f"user_{to}")
        # 回执给发送者
        socketio.emit("message_sent", msg, to=request.sid)
        return {"code": 0, "data": msg}

    @socketio.on("typing")
    def on_typing(data):
        token = (data or {}).get("token")
        payload = decode_token(token) if token else None
        if not payload:
            return
        to = int(data.get("receiver_id") or 0)
        socketio.emit("typing", {"from": int(payload["uid"])}, to=f"user_{to}")

    @socketio.on("ping_server")
    def on_ping():
        return {"pong": True}
