"""
RhythmForge — WebSocket 多人对战测试
运行: python tests/test_ws.py [base_url]
"""
import json
import sys
import time
import urllib.request

try:
    import socketio
except ImportError:
    print("需要 python-socketio: pip install python-socketio[client]")
    sys.exit(1)

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8900"
PASS = 0
FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ✅ {name}")
    else:
        FAIL += 1
        print(f"  ❌ {name} {extra}")


def post(path, body):
    r = urllib.request.Request(BASE + path, data=json.dumps(body).encode(),
                               method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=10) as resp:
        return json.loads(resp.read().decode())


def main():
    print(f"\n=== RhythmForge WebSocket 测试 @ {BASE} ===\n")

    # 创建房间
    room = post("/api/room", {"name": "WSTest", "slug": "neon-drive",
                              "token": "ws-host-token"})["room"]
    code = room["code"]
    print(f"  房间码: {code}")

    events = {"room_update": [], "game_start": [], "score_broadcast": []}

    sio = socketio.Client()

    @sio.on("room_update")
    def on_room(data):
        events["room_update"].append(data)

    @sio.on("game_start")
    def on_start(data):
        events["game_start"].append(data)

    @sio.on("score_broadcast")
    def on_score(data):
        events["score_broadcast"].append(data)

    sio.connect(BASE, transports=["websocket"])
    check("WebSocket 连接成功", sio.connected)

    # 加入房间
    sio.emit("join_room", {"code": code, "token": "ws-host-token", "nickname": "Host"})
    time.sleep(1)
    check("收到 room_update", len(events["room_update"]) > 0, events)
    if events["room_update"]:
        players = events["room_update"][-1].get("players", [])
        check("房间含 1 名玩家", len(players) == 1, players)

    # 准备
    sio.emit("player_ready", {"code": code, "token": "ws-host-token", "ready": True})
    time.sleep(0.8)
    if events["room_update"]:
        players = events["room_update"][-1].get("players", [])
        check("玩家已准备", players and players[0].get("ready"), players)

    # 开始游戏
    sio.emit("start_game", {"code": code})
    time.sleep(1)
    check("收到 game_start", len(events["game_start"]) > 0, events)
    if events["game_start"]:
        check("含谱面 slug", events["game_start"][0].get("beatmap_slug") == "neon-drive",
              events["game_start"][0])

    # 分数广播
    sio.emit("score_update", {"code": code, "token": "ws-host-token",
                              "score": 9999, "combo": 50})
    time.sleep(1)
    check("收到 score_broadcast", len(events["score_broadcast"]) > 0, events)
    if events["score_broadcast"]:
        check("分数正确", events["score_broadcast"][0].get("score") == 9999,
              events["score_broadcast"][0])

    # 聊天
    chat_received = []
    sio.on("chat", lambda d: chat_received.append(d))
    sio.emit("chat", {"code": code, "nickname": "Host", "message": "hello"})
    time.sleep(0.8)
    check("收到聊天消息", len(chat_received) > 0, chat_received)

    # 离开
    sio.emit("leave_room", {"code": code, "token": "ws-host-token"})
    time.sleep(0.8)
    sio.disconnect()
    check("WebSocket 断开成功", not sio.connected)

    print(f"\n=== 结果: {PASS} 通过, {FAIL} 失败 ===\n")
    sys.exit(0 if FAIL == 0 else 1)


if __name__ == "__main__":
    main()
