# -*- coding: utf-8 -*-
"""聊天 路由"""
from flask import Blueprint, request, g

from db import query, execute
from utils import login_required, ok, err

bp = Blueprint("chat", __name__, url_prefix="/api/chat")


@bp.route("/conversations")
@login_required
def conversations():
    uid = g.user["id"]
    rows = query(
        """SELECT m.*, IF(m.sender_id=%s, m.receiver_id, m.sender_id) peer_id
           FROM messages m
           WHERE m.id IN (
               SELECT MAX(id) FROM messages
               WHERE sender_id=%s OR receiver_id=%s
               GROUP BY LEAST(sender_id,receiver_id), GREATEST(sender_id,receiver_id)
           )
           ORDER BY m.created_at DESC""", (uid, uid, uid),
    )
    result = []
    for r in rows:
        peer = query("SELECT id,nickname,avatar FROM users WHERE id=%s", (r["peer_id"],), one=True)
        if not peer:
            continue
        unread = query(
            "SELECT COUNT(*) c FROM messages WHERE sender_id=%s AND receiver_id=%s AND is_read=0",
            (r["peer_id"], uid), one=True,
        )["c"]
        result.append({
            "peer": peer,
            "last_message": r["content"],
            "last_time": r["created_at"],
            "unread": unread,
        })
    return ok(result)


@bp.route("/history")
@login_required
def chat_history():
    peer = int(request.args.get("peer_id") or 0)
    uid = g.user["id"]
    rows = query(
        """SELECT * FROM messages
           WHERE (sender_id=%s AND receiver_id=%s) OR (sender_id=%s AND receiver_id=%s)
           ORDER BY created_at ASC LIMIT 200""", (uid, peer, peer, uid),
    )
    execute("UPDATE messages SET is_read=1 WHERE sender_id=%s AND receiver_id=%s", (peer, uid))
    return ok(rows)


@bp.route("/send", methods=["POST"])
@login_required
def chat_send():
    d = request.get_json(silent=True) or {}
    to = int(d.get("receiver_id") or 0)
    content = (d.get("content") or "").strip()
    if not content:
        return err("消息不能为空")
    if not query("SELECT id FROM users WHERE id=%s", (to,), one=True):
        return err("对方不存在")
    mid = execute(
        "INSERT INTO messages (sender_id,receiver_id,product_id,content) VALUES (%s,%s,%s,%s)",
        (g.user["id"], to, int(d.get("product_id") or 0), content),
    )
    msg = {"id": mid, "sender_id": g.user["id"], "receiver_id": to,
           "content": content, "created_at": None}
    # 实时推送
    try:
        from app import socketio, ONLINE
        sid = ONLINE.get(to)
        if sid:
            socketio.emit("new_message", msg, to=sid)
    except Exception:
        pass
    return ok(msg, "已发送")


@bp.route("/unread")
@login_required
def unread_count():
    c = query("SELECT COUNT(*) c FROM messages WHERE receiver_id=%s AND is_read=0",
              (g.user["id"],), one=True)["c"]
    return ok({"unread": c})
