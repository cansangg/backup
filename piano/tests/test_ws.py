#!/usr/bin/env python3
"""端到端 WebSocket 测试：两个客户端加入同一房间，验证 note/chat 广播"""
import time
import socketio

URL = "http://127.0.0.1:8899"
results = {"a_joined": False, "b_joined": False, "a_got_note": None, "a_got_chat": None, "users": None}

a = socketio.Client()
b = socketio.Client()


@a.on("joined")
def a_joined(d):
    results["a_joined"] = True
    print("[A] joined:", d)


@a.on("room_users")
def a_users(d):
    results["users"] = d
    print("[A] users:", [u["name"] for u in d["users"]])


@a.on("note")
def a_note(d):
    results["a_got_note"] = d
    print("[A] received note from B:", d)


@a.on("chat")
def a_chat(d):
    results["a_got_chat"] = d
    print("[A] received chat from B:", d)


@b.on("joined")
def b_joined(d):
    results["b_joined"] = True
    print("[B] joined:", d)


a.connect(URL, transports=["websocket"])
a.emit("join", {"room": "testroom", "name": "Alice"})
time.sleep(0.5)

b.connect(URL, transports=["websocket"])
b.emit("join", {"room": "testroom", "name": "Bob"})
time.sleep(0.8)

# B 演奏一个音符，A 应收到
b.emit("note", {"room": "testroom", "type": "on", "midi": 60, "vel": 0.9})
time.sleep(0.5)

# B 发聊天，A 应收到
b.emit("chat", {"room": "testroom", "name": "Bob", "text": "你好钢琴!"})
time.sleep(0.5)

a.disconnect()
b.disconnect()
time.sleep(0.3)

print("\n===== 测试结果 =====")
ok = True
checks = [
    ("A 加入房间", results["a_joined"]),
    ("B 加入房间", results["b_joined"]),
    ("A 收到 B 的音符", results["a_got_note"] is not None and results["a_got_note"].get("midi") == 60),
    ("A 收到 B 的聊天", results["a_got_chat"] is not None and "钢琴" in results["a_got_chat"].get("text", "")),
    ("房间用户列表", results["users"] is not None and len(results["users"]["users"]) >= 2),
]
for name, passed in checks:
    print(("  ✅ " if passed else "  ❌ ") + name)
    ok = ok and passed

print("\n" + ("🎉 全部通过" if ok else "⚠️ 存在失败项"))
raise SystemExit(0 if ok else 1)
