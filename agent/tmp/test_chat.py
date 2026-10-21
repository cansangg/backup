# -*- coding: utf-8 -*-
"""测试 chat_room 的 WebSocket 通信：登录/注册 -> 创建房间 -> 发消息 -> 拉历史"""
import socket, json, base64, os, struct, time

HOST, PORT = "127.0.0.1", 8080

def ws_connect():
    s = socket.create_connection((HOST, PORT), timeout=5)
    key = base64.b64encode(os.urandom(16)).decode()
    req = (f"GET / HTTP/1.1\r\nHost: {HOST}:{PORT}\r\n"
           f"Upgrade: websocket\r\nConnection: Upgrade\r\n"
           f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n")
    s.sendall(req.encode())
    resp = s.recv(4096)
    assert b"101" in resp, f"握手失败: {resp[:200]}"
    return s

def ws_send(s, data):
    payload = data.encode()
    frame = bytearray([0x81])
    n = len(payload)
    mask = os.urandom(4)
    if n < 126:
        frame.append(0x80 | n)
    elif n < 65536:
        frame.append(0x80 | 126); frame += struct.pack(">H", n)
    else:
        frame.append(0x80 | 127); frame += struct.pack(">Q", n)
    frame += mask
    frame += bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    s.sendall(frame)

def ws_recv(s):
    hdr = s.recv(2)
    if len(hdr) < 2: return None
    length = hdr[1] & 0x7F
    if length == 126:
        length = struct.unpack(">H", s.recv(2))[0]
    elif length == 127:
        length = struct.unpack(">Q", s.recv(8))[0]
    data = b""
    while len(data) < length:
        data += s.recv(length - len(data))
    return data.decode(errors="ignore")

def rpc(s, action, data=None, wait=0.4):
    ws_send(s, json.dumps({"action": action, "data": data or {}}))
    time.sleep(wait)
    return ws_recv(s)

print("=" * 56)
print("  chat_room WebSocket 功能测试")
print("=" * 56)

# 1. 连接
s = ws_connect()
print("[1] WebSocket 握手成功 ✅")

# 2. 登录/注册（用户不存在则自动注册）
uname = f"tester_{int(time.time())}"
r = rpc(s, "login/register/logout", {"name": uname, "password": "123456"})
print(f"[2] 登录/注册 [{uname}]: {r}")

# 3. 创建房间（成员包含自己）
r = rpc(s, "create_room", {"room_name": f"测试房间_{int(time.time())}", "members": [uname]})
print(f"[3] 创建房间: {r}")

# 4. 获取房间列表
r = rpc(s, "get_rooms")
print(f"[4] 房间列表: {r}")
rooms = json.loads(r).get("data", {}).get("rooms", [])
room_id = rooms[0]["id"] if rooms else 1
print(f"    -> 使用房间 ID: {room_id}")

# 5. 发送消息
r = rpc(s, "send_msg", {"room_id": room_id, "content": "你好，这是自动测试消息！"})
print(f"[5] 发送消息: {r}")

# 6. 拉取历史消息
r = rpc(s, "pull_room_history", {"room_id": room_id})
print(f"[6] 历史消息: {r}")

# 7. ping 心跳
r = rpc(s, "ping")
print(f"[7] 心跳 ping: {r}")

s.close()
print("=" * 56)
print("  测试完成 ✅")
