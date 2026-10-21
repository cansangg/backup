# -*- coding: utf-8 -*-
"""私信会话（REST 持久化 + Redis 缓存，实时推送由 socket_events 完成）"""
from flask import Blueprint, request, g

import db
import utils
from utils import ok, fail, login_required

bp = Blueprint("chat", __name__, url_prefix="/api/chat")


def _pair(a, b):
    return (min(a, b), max(a, b))


def _conv_id(uid, peer):
    a, b = _pair(uid, peer)
    row = db.query_one("SELECT id FROM conversations WHERE user_a=%s AND user_b=%s", (a, b))
    if row:
        return row["id"]
    return db.insert("INSERT INTO conversations (user_a,user_b,last_message,last_time)"
                     " VALUES (%s,%s,'',NOW())", (a, b))


@bp.get("/conversations")
@login_required
def conversations():
    uid = g.user["user_id"]
    rows = db.query(
        "SELECT c.*,"
        " CASE WHEN c.user_a=%(u)s THEN c.user_b ELSE c.user_a END AS peer_id"
        " FROM conversations c WHERE c.user_a=%(u)s OR c.user_b=%(u)s"
        " ORDER BY c.last_time DESC LIMIT 50", {"u": uid})
    for r in rows:
        peer = db.query_one(
            "SELECT user_id,nickname,avatar,credit_score FROM users WHERE user_id=%s",
            (r["peer_id"],))
        r["peer"] = peer
        r["unread"] = db.query_one(
            "SELECT COUNT(*) AS c FROM messages WHERE conv_id=%s AND to_user=%s AND is_read=0",
            (r["id"], uid))["c"]
        r["last_time"] = str(r["last_time"])
    return ok({"list": rows})


@bp.get("/history")
@login_required
def history():
    uid = g.user["user_id"]
    peer = int(request.args.get("peer_id") or 0)
    if not peer:
        return fail("缺少 peer_id")
    cid = _conv_id(uid, peer)
    db.execute("UPDATE messages SET is_read=1 WHERE conv_id=%s AND to_user=%s", (cid, uid))
    rows = db.query(
        "SELECT id,from_user,to_user,content,is_read,created_at FROM messages"
        " WHERE conv_id=%s ORDER BY id ASC LIMIT 200", (cid,))
    for r in rows:
        r["created_at"] = str(r["created_at"])
    peer_info = db.query_one(
        "SELECT user_id,nickname,avatar,credit_score,location FROM users WHERE user_id=%s", (peer,))
    return ok({"list": rows, "conv_id": cid, "peer": peer_info})


@bp.post("/send")
@login_required
def send():
    data = request.get_json(silent=True) or {}
    to_user = int(data.get("to_user") or 0)
    content = (data.get("content") or "").strip()[:1000]
    if not to_user or not content:
        return fail("参数不完整")
    if to_user == g.user["user_id"]:
        return fail("不能给自己发消息")
    if not db.query_one("SELECT user_id FROM users WHERE user_id=%s", (to_user,)):
        return fail("对方不存在")
    cid = _conv_id(g.user["user_id"], to_user)
    mid = db.insert(
        "INSERT INTO messages (conv_id,from_user,to_user,content) VALUES (%s,%s,%s,%s)",
        (cid, g.user["user_id"], to_user, content))
    db.execute("UPDATE conversations SET last_message=%s, last_time=NOW() WHERE id=%s",
               (content[:200], cid))
    message = {
        "id": mid, "conv_id": cid, "from_user": g.user["user_id"], "to_user": to_user,
        "content": content, "created_at": utils.now_str(),
        "from_name": g.user["nickname"], "from_avatar": g.user["avatar"],
    }
    try:
        from socket_events import push_message
        push_message(to_user, message)
    except Exception:
        pass
    return ok(message, "发送成功")


@bp.post("/read")
@login_required
def mark_read():
    data = request.get_json(silent=True) or {}
    peer = int(data.get("peer_id") or 0)
    if not peer:
        return fail("缺少 peer_id")
    cid = _conv_id(g.user["user_id"], peer)
    db.execute("UPDATE messages SET is_read=1 WHERE conv_id=%s AND to_user=%s",
               (cid, g.user["user_id"]))
    return ok(msg="已读")


@bp.get("/unread")
@login_required
def unread():
    c = db.query_one("SELECT COUNT(*) AS c FROM messages WHERE to_user=%s AND is_read=0",
                     (g.user["user_id"],))["c"]
    return ok({"unread": c})
