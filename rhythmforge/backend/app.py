"""
RhythmForge — 企业级网页音游后端
============================================================
Flask + Flask-SocketIO + MySQL

REST API:
  GET  /api/health                     健康检查
  GET  /api/stats                      全局统计
  GET  /api/beatmaps                   谱面列表
  GET  /api/beatmaps/<slug>            谱面详情 (含音符)
  POST /api/player                     注册/登录玩家 (nickname, token)
  GET  /api/player/<token>             玩家信息
  GET  /api/player/<token>/history     玩家历史成绩
  POST /api/score                      提交成绩
  GET  /api/leaderboard/<slug>         单曲排行榜
  GET  /api/leaderboard                全局排行榜
  POST /api/room                       创建房间
  GET  /api/room/<code>                房间信息

WebSocket (Socket.IO):
  join_room / leave_room / player_ready / score_update / chat / start_game
"""
from __future__ import annotations

import logging
import os
import random
import string
import time
import uuid
from typing import Any, Dict

from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from flask_socketio import SocketIO, emit, join_room as sio_join, leave_room as sio_leave

from database import db
from beatmaps import seed_beatmaps, BUILTIN_BEATMAPS

# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger("rhythmforge")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.join(os.path.dirname(BASE_DIR), "frontend")

app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")
app.config["SECRET_KEY"] = os.environ.get("SECRET_KEY", "rhythmforge-secret-2024")
CORS(app, resources={r"/api/*": {"origins": "*"}})
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading",
                    ping_timeout=30, ping_interval=10)

# 内存中的房间状态 (实时)
ROOMS: Dict[str, Dict[str, Any]] = {}


# ===========================================================================
# 静态前端
# ===========================================================================
@app.route("/")
def index():
    return send_from_directory(FRONTEND_DIR, "index.html")


@app.route("/<path:path>")
def static_files(path: str):
    full = os.path.join(FRONTEND_DIR, path)
    if os.path.isfile(full):
        return send_from_directory(FRONTEND_DIR, path)
    return send_from_directory(FRONTEND_DIR, "index.html")


# ===========================================================================
# REST API
# ===========================================================================
@app.route("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "service": "rhythmforge",
        "version": "1.0.0",
        "database": "connected" if db.available else "memory",
        "rooms": len(ROOMS),
        "time": time.strftime("%Y-%m-%d %H:%M:%S"),
    })


@app.route("/api/stats")
def stats():
    s = db.stats()
    s["online_rooms"] = len(ROOMS)
    s["online_players"] = sum(len(r.get("players", {})) for r in ROOMS.values())
    return jsonify(s)


@app.route("/api/beatmaps")
def list_beatmaps():
    return jsonify({"beatmaps": db.list_beatmaps()})


@app.route("/api/beatmaps/<slug>")
def get_beatmap(slug: str):
    bm = db.get_beatmap(slug)
    if not bm:
        return jsonify({"error": "beatmap not found"}), 404
    return jsonify(bm)


@app.route("/api/player", methods=["POST"])
def create_player():
    body = request.get_json(silent=True) or {}
    nickname = (body.get("nickname") or "").strip()[:32] or "Guest"
    token = (body.get("token") or "").strip() or str(uuid.uuid4())
    p = db.upsert_player(nickname, token)
    return jsonify({"player": p})


@app.route("/api/player/<token>")
def get_player(token: str):
    p = db.get_player(token)
    if not p:
        return jsonify({"error": "player not found"}), 404
    return jsonify({"player": p})


@app.route("/api/player/<token>/history")
def player_history(token: str):
    limit = min(int(request.args.get("limit", 20)), 100)
    return jsonify({"history": db.player_history(token, limit)})


@app.route("/api/score", methods=["POST"])
def submit_score():
    body = request.get_json(silent=True) or {}
    token = body.get("token")
    slug = body.get("slug")
    if not token or not slug:
        return jsonify({"error": "token and slug required"}), 400
    player = db.get_player(token)
    if not player:
        return jsonify({"error": "player not found"}), 404
    bm = db.get_beatmap(slug)
    if not bm:
        return jsonify({"error": "beatmap not found"}), 404

    rec = {
        "player_id": player["id"],
        "beatmap_id": bm["id"],
        "score": int(body.get("score", 0)),
        "max_combo": int(body.get("max_combo", 0)),
        "accuracy": round(float(body.get("accuracy", 0)), 3),
        "perfect": int(body.get("perfect", 0)),
        "great": int(body.get("great", 0)),
        "good": int(body.get("good", 0)),
        "miss": int(body.get("miss", 0)),
        "full_combo": 1 if body.get("full_combo") else 0,
        "grade": str(body.get("grade", "D"))[:2],
    }
    sid = db.submit_score(rec)
    rank = _rank_of(slug, rec["score"])
    return jsonify({"ok": True, "score_id": sid, "rank": rank})


def _rank_of(slug: str, score: int) -> int:
    board = db.leaderboard(slug, 1000)
    for i, row in enumerate(board, 1):
        if row["score"] <= score:
            return i
    return len(board) + 1


@app.route("/api/leaderboard/<slug>")
def leaderboard(slug: str):
    limit = min(int(request.args.get("limit", 20)), 100)
    return jsonify({"slug": slug, "leaderboard": db.leaderboard(slug, limit)})


@app.route("/api/leaderboard")
def global_leaderboard():
    limit = min(int(request.args.get("limit", 20)), 100)
    return jsonify({"leaderboard": db.global_leaderboard(limit)})


@app.route("/api/room", methods=["POST"])
def create_room():
    body = request.get_json(silent=True) or {}
    name = (body.get("name") or "Room")[:64]
    slug = body.get("slug") or BUILTIN_BEATMAPS[0]["slug"]
    host_token = body.get("token") or str(uuid.uuid4())
    code = _gen_code()
    room = {"code": code, "name": name, "beatmap_slug": slug,
            "host_token": host_token, "status": "waiting"}
    db.create_room(room)
    ROOMS[code] = {**room, "players": {}, "created": time.time()}
    return jsonify({"room": _room_public(code)})


@app.route("/api/room/<code>")
def get_room(code: str):
    r = _room_public(code)
    if not r:
        return jsonify({"error": "room not found"}), 404
    return jsonify({"room": r})


def _gen_code() -> str:
    while True:
        code = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
        if code not in ROOMS and not db.get_room(code):
            return code


def _room_public(code: str) -> Dict[str, Any] | None:
    r = ROOMS.get(code)
    if not r:
        return None
    return {
        "code": r["code"], "name": r["name"], "beatmap_slug": r["beatmap_slug"],
        "status": r["status"], "host_token": r["host_token"],
        "players": [
            {"token": t, "nickname": p["nickname"], "ready": p["ready"],
             "score": p.get("score", 0)}
            for t, p in r["players"].items()
        ],
    }


# ===========================================================================
# WebSocket 事件
# ===========================================================================
@socketio.on("connect")
def on_connect():
    log.info("WS connect: %s", request.sid)
    emit("connected", {"sid": request.sid, "time": time.time()})


@socketio.on("disconnect")
def on_disconnect():
    log.info("WS disconnect: %s", request.sid)
    for code, room in list(ROOMS.items()):
        for t, p in list(room["players"].items()):
            if p.get("sid") == request.sid:
                del room["players"][t]
                socketio.emit("room_update", _room_public(code), to=code)
                if not room["players"]:
                    del ROOMS[code]
                break


@socketio.on("join_room")
def on_join(data: Dict[str, Any]):
    code = (data or {}).get("code", "").upper()
    token = (data or {}).get("token", "")
    nickname = (data or {}).get("nickname", "Guest")
    room = ROOMS.get(code)
    if not room:
        emit("error_msg", {"message": "房间不存在"})
        return
    sio_join(code)
    room["players"][token] = {"nickname": nickname, "ready": False,
                              "score": 0, "sid": request.sid}
    socketio.emit("room_update", _room_public(code), to=code)
    log.info("join_room %s by %s", code, nickname)


@socketio.on("leave_room")
def on_leave(data: Dict[str, Any]):
    code = (data or {}).get("code", "").upper()
    token = (data or {}).get("token", "")
    room = ROOMS.get(code)
    if room and token in room["players"]:
        del room["players"][token]
        sio_leave(code)
        socketio.emit("room_update", _room_public(code), to=code)
        if not room["players"]:
            del ROOMS[code]


@socketio.on("player_ready")
def on_ready(data: Dict[str, Any]):
    code = (data or {}).get("code", "").upper()
    token = (data or {}).get("token", "")
    ready = bool((data or {}).get("ready", True))
    room = ROOMS.get(code)
    if room and token in room["players"]:
        room["players"][token]["ready"] = ready
        socketio.emit("room_update", _room_public(code), to=code)


@socketio.on("start_game")
def on_start(data: Dict[str, Any]):
    code = (data or {}).get("code", "").upper()
    room = ROOMS.get(code)
    if not room:
        return
    room["status"] = "playing"
    db.update_room_status(code, "playing")
    socketio.emit("game_start", {
        "code": code,
        "beatmap_slug": room["beatmap_slug"],
        "start_at": time.time() + 3.0,   # 3 秒倒计时
    }, to=code)


@socketio.on("score_update")
def on_score(data: Dict[str, Any]):
    code = (data or {}).get("code", "").upper()
    token = (data or {}).get("token", "")
    score = int((data or {}).get("score", 0))
    combo = int((data or {}).get("combo", 0))
    room = ROOMS.get(code)
    if room and token in room["players"]:
        room["players"][token]["score"] = score
        socketio.emit("score_broadcast", {
            "token": token, "score": score, "combo": combo,
            "nickname": room["players"][token]["nickname"],
        }, to=code)


@socketio.on("chat")
def on_chat(data: Dict[str, Any]):
    code = (data or {}).get("code", "").upper()
    nickname = (data or {}).get("nickname", "Guest")
    msg = str((data or {}).get("message", ""))[:200]
    if code in ROOMS and msg:
        socketio.emit("chat", {"nickname": nickname, "message": msg,
                               "time": time.time()}, to=code)


# ===========================================================================
# 启动
# ===========================================================================
def bootstrap():
    n = seed_beatmaps(db)
    log.info("谱面库就绪: %d 首", n)
    log.info("数据库状态: %s", "MySQL" if db.available else "内存降级")
    log.info("前端目录: %s", FRONTEND_DIR)


if __name__ == "__main__":
    bootstrap()
    port = int(os.environ.get("PORT", "8900"))
    log.info("=" * 60)
    log.info("🎮 RhythmForge 企业级网页音游启动中 ...")
    log.info("访问地址: http://0.0.0.0:%d", port)
    log.info("=" * 60)
    socketio.run(app, host="0.0.0.0", port=port, allow_unsafe_werkzeug=True)
