import socketio, time, requests

B = "http://127.0.0.1:8888"

def login(u, p):
    r = requests.post(B + "/api/auth/login", json={"username": u, "password": p}).json()
    return r["data"]["token"], r["data"]["user"]["id"]

t_alice, id_alice = login("alice", "123456")
t_bob, id_bob = login("bob", "123456")
print(f"alice id={id_alice}, bob id={id_bob}")

received = []

# Bob 连接
bob = socketio.Client()
@bob.on("new_message")
def on_msg(data):
    received.append(data)
    print("  [BOB 收到]", data["content"])

bob.connect(B, auth={"token": t_bob}, transports=["websocket"])
print("bob connected:", bob.connected)
time.sleep(1)

# Alice 连接
alice = socketio.Client()
@alice.on("message_sent")
def on_sent(data):
    print("  [ALICE 回执]", data["content"])

alice.connect(B, auth={"token": t_alice}, transports=["websocket"])
print("alice connected:", alice.connected)
time.sleep(1)

# Alice 发消息给 Bob
alice.emit("send_message", {"token": t_alice, "receiver_id": id_bob, "content": "你好 Bob，这个商品还在吗？"})
time.sleep(2)

# Bob 回复
bob.emit("send_message", {"token": t_bob, "receiver_id": id_alice, "content": "在的，随时可以交易！"})
time.sleep(2)

print("\n结果: Bob 收到", len(received), "条消息")
assert len(received) >= 1, "实时消息推送失败！"
print("✅ SocketIO 实时聊天测试通过")

alice.disconnect()
bob.disconnect()
