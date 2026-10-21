#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
企业级在线钢琴模拟器 - 后端服务
Flask + Flask-SocketIO
- 静态资源托管
- REST API: 键位配置持久化 (保存/加载/列表)
- WebSocket: 实时房间协作演奏、在线人数、聊天
"""
import os
import json
import time
import uuid
import logging
from datetime import datetime

from flask import Flask, request, jsonify, send_from_directory
from flask_cors import CORS
from flask_socketio import SocketIO, emit, join_room, leave_room
from werkzeug.exceptions import HTTPException, InternalServerError

from database import db

# ---------------------------------------------------------------------------
# 基础配置
# ---------------------------------------------------------------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.join(os.path.dirname(BASE_DIR), "frontend")
DATA_DIR = os.path.join(os.path.dirname(BASE_DIR), "data")
PRESET_DIR = os.path.join(DATA_DIR, "presets")
os.makedirs(PRESET_DIR, exist_ok=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
log = logging.getLogger("piano")

app = Flask(__name__, static_folder=None)
app.config["SECRET_KEY"] = os.environ.get("PIANO_SECRET", "enterprise-piano-secret-key")
CORS(app, resources={r"/api/*": {"origins": "*"}})

# 允许长轮询 + websocket，兼容各种反代
socketio = SocketIO(
    app,
    cors_allowed_origins="*",
    async_mode="threading",
    ping_timeout=30,
    ping_interval=15,
    max_http_buffer_size=10 * 1024 * 1024,
)

# ---------------------------------------------------------------------------
# 内存态：在线房间信息
# ---------------------------------------------------------------------------
ROOMS = {}  # room_id -> {"users": {sid: {"name":..., "joined":...}}, "created": ts}


def _now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


# ---------------------------------------------------------------------------
# 静态资源
# ---------------------------------------------------------------------------
@app.route("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/<path:path>")
def static_files(path):
    full = os.path.join(FRONTEND_DIR, path)
    if os.path.isfile(full):
        return send_from_directory(FRONTEND_DIR, path)
    # SPA 回退
    return send_from_directory(FRONTEND_DIR, "index.html")


# ---------------------------------------------------------------------------
# REST API
# ---------------------------------------------------------------------------
@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({
        "status": "ok",
        "service": "enterprise-piano",
        "version": "1.1.0",
        "time": _now(),
        "rooms": len(ROOMS),
        "online": sum(len(r["users"]) for r in ROOMS.values()),
        "database": "connected" if db.available else "unavailable",
    })


# ---------------------------------------------------------------------------
# 序列 API（MySQL 持久化）
# ---------------------------------------------------------------------------
@app.route("/api/sequences", methods=["GET"])
def list_sequences():
    if not db.available:
        return jsonify({"ok": False, "error": "数据库不可用: " + str(db.error)}), 503
    try:
        limit = min(500, int(request.args.get("limit", 100)))
        offset = max(0, int(request.args.get("offset", 0)))
        keyword = request.args.get("q")
        items = db.list_sequences(limit=limit, offset=offset, keyword=keyword)
        return jsonify({"ok": True, "sequences": items, "count": len(items)})
    except Exception as e:  # noqa
        log.exception("列出序列失败")
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/sequences/<int:seq_id>", methods=["GET"])
def get_sequence(seq_id):
    if not db.available:
        return jsonify({"ok": False, "error": "数据库不可用"}), 503
    seq = db.get_sequence(seq_id)
    if not seq:
        return jsonify({"ok": False, "error": "not found"}), 404
    return jsonify({"ok": True, "sequence": seq})


@app.route("/api/sequences", methods=["POST"])
def create_sequence():
    if not db.available:
        return jsonify({"ok": False, "error": "数据库不可用"}), 503
    body = request.get_json(silent=True) or {}
    name = (body.get("name") or "").strip()
    notes = body.get("notes")
    if not name:
        return jsonify({"ok": False, "error": "name 必填"}), 400
    if not isinstance(notes, list):
        return jsonify({"ok": False, "error": "notes 必须是数组"}), 400
    try:
        seq = db.create_sequence(
            name=name[:128],
            notes=notes,
            bpm=int(body.get("bpm", 100)),
            timbre=(body.get("timbre") or "grand")[:32],
            description=(body.get("description") or "")[:512],
            author=(body.get("author") or "匿名")[:64],
        )
        log.info("创建序列 #%s '%s' (%d 音符)", seq["id"], name, len(notes))
        return jsonify({"ok": True, "sequence": seq}), 201
    except Exception as e:  # noqa
        log.exception("创建序列失败")
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/sequences/<int:seq_id>", methods=["PUT"])
def update_sequence(seq_id):
    if not db.available:
        return jsonify({"ok": False, "error": "数据库不可用"}), 503
    body = request.get_json(silent=True) or {}
    try:
        seq = db.update_sequence(
            seq_id,
            name=body.get("name"),
            notes=body.get("notes"),
            bpm=body.get("bpm"),
            timbre=body.get("timbre"),
            description=body.get("description"),
        )
        if not seq:
            return jsonify({"ok": False, "error": "not found"}), 404
        log.info("更新序列 #%s", seq_id)
        return jsonify({"ok": True, "sequence": seq})
    except Exception as e:  # noqa
        log.exception("更新序列失败")
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/sequences/<int:seq_id>", methods=["DELETE"])
def delete_sequence(seq_id):
    if not db.available:
        return jsonify({"ok": False, "error": "数据库不可用"}), 503
    try:
        ok = db.delete_sequence(seq_id)
        return jsonify({"ok": ok}) if ok else (jsonify({"ok": False, "error": "not found"}), 404)
    except Exception as e:  # noqa
        log.exception("删除序列失败")
        return jsonify({"ok": False, "error": str(e)}), 500


@app.route("/api/db/stats", methods=["GET"])
def db_stats():
    if not db.available:
        return jsonify({"ok": False, "error": "数据库不可用"}), 503
    return jsonify({"ok": True, "stats": db.stats()})


def _safe_name(name: str) -> str:
    keep = "-_."
    return "".join(c for c in name if c.isalnum() or c in keep)[:64]


@app.route("/api/presets", methods=["GET"])
def list_presets():
    items = []
    for fn in sorted(os.listdir(PRESET_DIR)):
        if not fn.endswith(".json"):
            continue
        try:
            with open(os.path.join(PRESET_DIR, fn), "r", encoding="utf-8") as f:
                data = json.load(f)
            items.append({
                "id": fn[:-5],
                "name": data.get("name", fn[:-5]),
                "updated": data.get("updated", ""),
                "keys": len(data.get("keymap", {})),
            })
        except Exception as e:  # noqa
            log.warning("读取预设失败 %s: %s", fn, e)
    return jsonify({"ok": True, "presets": items})


@app.route("/api/presets/<preset_id>", methods=["GET"])
def get_preset(preset_id):
    pid = _safe_name(preset_id)
    path = os.path.join(PRESET_DIR, pid + ".json")
    if not os.path.isfile(path):
        return jsonify({"ok": False, "error": "not found"}), 404
    with open(path, "r", encoding="utf-8") as f:
        return jsonify({"ok": True, "preset": json.load(f)})


@app.route("/api/presets", methods=["POST"])
def save_preset():
    body = request.get_json(silent=True) or {}
    name = (body.get("name") or "").strip()
    keymap = body.get("keymap")
    if not name or not isinstance(keymap, dict):
        return jsonify({"ok": False, "error": "name 与 keymap 必填"}), 400
    pid = _safe_name(body.get("id") or name) or uuid.uuid4().hex[:8]
    payload = {
        "id": pid,
        "name": name,
        "keymap": keymap,
        "settings": body.get("settings", {}),
        "updated": _now(),
    }
    with open(os.path.join(PRESET_DIR, pid + ".json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    log.info("保存预设 %s (%d 键)", pid, len(keymap))
    return jsonify({"ok": True, "preset": payload})


@app.route("/api/presets/<preset_id>", methods=["DELETE"])
def delete_preset(preset_id):
    pid = _safe_name(preset_id)
    path = os.path.join(PRESET_DIR, pid + ".json")
    if os.path.isfile(path):
        os.remove(path)
        return jsonify({"ok": True})
    return jsonify({"ok": False, "error": "not found"}), 404


# ---------------------------------------------------------------------------
# 错误处理：/api/* 永远返回 JSON
# ---------------------------------------------------------------------------
# 未捕获异常（磁盘写入失败、预设文件损坏等）以及 404/405 默认返回 Flask 的
# HTML 页面，前端 r.json() 解析 HTML 一样会抛错。这里统一成 JSON，
# 保证前端始终能读到可读的 error 字段。
@app.errorhandler(HTTPException)
def _api_http_error(e):
    if request.path.startswith("/api/"):
        return jsonify({"ok": False, "error": e.description or e.name}), e.code
    return e  # 静态资源 / Socket.IO 保持 Flask 默认行为


@app.errorhandler(Exception)
def _api_unexpected_error(e):
    if request.path.startswith("/api/"):
        log.exception("未处理异常: %s %s", request.method, request.path)
        return jsonify({"ok": False, "error": "服务器内部错误: " + e.__class__.__name__}), 500
    # 非 API 路径维持 Flask 默认的 500 页面（debug=False）
    return InternalServerError()


# ---------------------------------------------------------------------------
# WebSocket 事件
# ---------------------------------------------------------------------------
@socketio.on("connect")
def on_connect():
    log.info("客户端连接 sid=%s", request.sid)
    emit("server_info", {"sid": request.sid, "time": _now()})


@socketio.on("disconnect")
def on_disconnect():
    sid = request.sid
    for rid, room in list(ROOMS.items()):
        if sid in room["users"]:
            user = room["users"].pop(sid)
            emit("user_left", {"sid": sid, "name": user["name"]}, to=rid)
            emit("room_users", {"users": list(room["users"].values())}, to=rid)
            if not room["users"]:
                ROOMS.pop(rid, None)
    log.info("客户端断开 sid=%s", sid)


@socketio.on("join")
def on_join(data):
    data = data or {}
    rid = _safe_name(data.get("room") or "lobby") or "lobby"
    name = (data.get("name") or "匿名乐手")[:24]
    room = ROOMS.setdefault(rid, {"users": {}, "created": time.time()})
    room["users"][request.sid] = {"sid": request.sid, "name": name, "joined": _now()}
    join_room(rid)
    emit("room_users", {"users": list(room["users"].values())}, to=rid)
    emit("joined", {"room": rid, "name": name})
    log.info("%s 加入房间 %s", name, rid)


@socketio.on("leave")
def on_leave(data):
    rid = _safe_name((data or {}).get("room") or "lobby")
    leave_room(rid)
    room = ROOMS.get(rid)
    if room and request.sid in room["users"]:
        user = room["users"].pop(request.sid)
        emit("user_left", {"sid": request.sid, "name": user["name"]}, to=rid)
        emit("room_users", {"users": list(room["users"].values())}, to=rid)
        if not room["users"]:
            ROOMS.pop(rid, None)


@socketio.on("note")
def on_note(data):
    """转发演奏事件给同房间其他人（低延迟）"""
    data = data or {}
    rid = _safe_name(data.get("room") or "lobby")
    data["from"] = request.sid
    emit("note", data, to=rid, include_self=False)


@socketio.on("chat")
def on_chat(data):
    data = data or {}
    rid = _safe_name(data.get("room") or "lobby")
    emit("chat", {
        "name": (data.get("name") or "匿名")[:24],
        "text": (data.get("text") or "")[:500],
        "time": _now(),
    }, to=rid)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8899"))
    log.info("=" * 60)
    log.info("企业级在线钢琴模拟器启动中 ...")
    # 初始化 MySQL
    if db.init():
        log.info("数据库状态: 已连接 (%s)", db.stats())
    else:
        log.warning("数据库不可用，序列功能将降级: %s", db.error)
    log.info("前端目录: %s", FRONTEND_DIR)
    log.info("访问地址: http://0.0.0.0:%d", port)
    log.info("=" * 60)
    socketio.run(
        app,
        host="0.0.0.0",
        port=port,
        debug=False,
        allow_unsafe_werkzeug=True,
    )
