# -*- coding: utf-8 -*-
"""端到端测试：REST + Socket.IO 实时私信 + 管理后台"""
import time, json, sys, random
import requests
import socketio

B = "http://127.0.0.1:8888"

def j(r):
    try: return r.json()
    except Exception: return {"code": -99, "msg": r.text[:200]}

def show(name, cond, extra=""):
    print(("  ✔ " if cond else "  ✘ ") + name + (("  " + str(extra)) if extra else ""))
    if not cond: ERR.append(name)

ERR = []

# 1. 健康
h = j(requests.get(B + "/health", timeout=5))
show("health mysql+redis", h.get("mysql") and h.get("redis"), h)

# 2. 登录两个用户
alice = j(requests.post(B + "/api/auth/login", json={"username": "alice", "password": "123456"}))
bob = j(requests.post(B + "/api/auth/login", json={"username": "bob", "password": "123456"}))
admin = j(requests.post(B + "/api/auth/login", json={"username": "admin", "password": "admin123"}))
show("login alice/bob/admin", alice["code"] == 0 and bob["code"] == 0 and admin["code"] == 0)
HA = {"Authorization": "Bearer " + alice["data"]["token"]}
HB = {"Authorization": "Bearer " + bob["data"]["token"]}
HAD = {"Authorization": "Bearer " + admin["data"]["token"]}
alice_id = alice["data"]["user"]["user_id"]
bob_id = bob["data"]["user"]["user_id"]

# 3. 商品搜索/详情
lst = j(requests.get(B + "/api/products?size=20&sort=hot"))
show("product list", lst["code"] == 0 and len(lst["data"]["list"]) > 0, f"total={lst['data']['total']}")
_cands = [p for p in lst["data"]["list"] if p["stock"] > 0 and p["seller_id"] != bob_id]
pid = _cands[0]["id"] if _cands else lst["data"]["list"][0]["id"]
detail = j(requests.get(B + f"/api/products/{pid}"))
show("product detail", detail["code"] == 0 and detail["data"]["images"], f"views={detail['data']['views']}")

# 4. 收藏 + 点赞 + 购物车
show("favorite toggle", j(requests.post(B + f"/api/favorites/{pid}", headers=HB))["code"] == 0)
show("like", j(requests.post(B + f"/api/products/{pid}/like", headers=HB)).get("data", {}).get("liked") is not None)
show("cart add", j(requests.post(B + "/api/cart", json={"product_id": pid, "quantity": 1}, headers=HB))["code"] == 0)
cart = j(requests.get(B + "/api/cart", headers=HB))
show("cart list", cart["code"] == 0 and cart["data"]["count"] >= 1)

# 5. 余额 + 下单 + 付款 + 发货 + 收货 + 评价
requests.post(B + "/api/users/me/recharge", json={"amount": 50000}, headers=HB)
buy = j(requests.post(B + "/api/orders", json={"product_id": pid, "address": "测试地址 123"}, headers=HB))
show("create order", buy["code"] == 0, buy.get("msg"))
if buy["code"] == 0:
    oid = buy["data"]["order_ids"][0]
    pay = j(requests.put(B + f"/api/orders/{oid}/status", json={"action": "pay"}, headers=HB))
    show("pay order (auto balance)", pay["code"] == 0, pay.get("msg"))
    seller_h = HA if lst["data"]["list"][0]["seller_id"] == alice_id else None
    # 用商品真正卖家的 token 发货
    sd = j(requests.get(B + f"/api/products/{pid}"))
    seller_id = sd["data"]["seller_id"]
    smap = {alice_id: HA, bob_id: HB}
    SH = smap.get(seller_id)
    if SH:
        sh = j(requests.put(B + f"/api/orders/{oid}/status", json={"action": "ship"}, headers=SH))
        show("ship order", sh["code"] == 0, sh.get("msg"))
        rc = j(requests.put(B + f"/api/orders/{oid}/status", json={"action": "receive"}, headers=HB))
        show("receive order", rc["code"] == 0, rc.get("msg"))
        rv = j(requests.post(B + f"/api/orders/{oid}/review", json={"rating": 5, "content": "很好"}, headers=HB))
        show("review order", rv["code"] == 0, rv.get("msg"))

# 6. 竞拍出价
auc = j(requests.get(B + "/api/auctions"))
if auc["data"]["list"]:
    aid = auc["data"]["list"][0]["id"]
    cur = auc["data"]["list"][0]["current_price"]
    bid = j(requests.post(B + f"/api/auctions/{aid}/bid", json={"amount": cur + 100}, headers=HB))
    show("place bid", bid["code"] == 0, bid.get("msg"))

# 7. 秒杀（新用户，避免重复）
uname = "sock" + str(random.randint(1000, 9999))
reg = j(requests.post(B + "/api/auth/register", json={"username": uname, "password": "123456", "nickname": "秒杀侠"}))
HS = {"Authorization": "Bearer " + reg["data"]["token"]}
fl = j(requests.get(B + "/api/flash"))
if fl["data"]["list"]:
    fid = [f for f in fl["data"]["list"] if f["stock"] > 0][0]["id"]
    fb = j(requests.post(B + f"/api/flash/{fid}/buy", headers=HS))
    show("flash buy (redis lock)", fb["code"] == 0, fb.get("msg"))
    fb2 = j(requests.post(B + f"/api/flash/{fid}/buy", headers=HS))
    show("flash duplicate blocked", fb2["code"] != 0, fb2.get("msg"))

# 8. Redis 热度榜
hot = j(requests.get(B + "/api/products/hot"))
show("redis hot ranking", hot["code"] == 0 and len(hot["data"]["list"]) > 0)

# 9. 管理后台
for name, url in [("admin stats", "/api/admin/stats"), ("admin trend", "/api/admin/trend?days=7"),
                  ("admin category-stats", "/api/admin/category-stats"), ("admin users", "/api/admin/users"),
                  ("admin products", "/api/admin/products"), ("admin orders", "/api/admin/orders"),
                  ("admin audit", "/api/admin/audit"), ("admin redis-info", "/api/admin/redis-info")]:
    r = j(requests.get(B + url, headers=HAD))
    show(name, r["code"] == 0)
show("admin permission denied for normal user", j(requests.get(B + "/api/admin/stats", headers=HB))["code"] == 403)

# 10. Socket.IO 实时私信
received = {}
sio_b = socketio.Client()

@sio_b.on("message")
def on_msg(data):
    received["msg"] = data

try:
    sio_b.connect(B, auth={"token": bob["data"]["token"]}, transports=["websocket"], wait_timeout=8)
    time.sleep(0.6)
    send = j(requests.post(B + "/api/chat/send", json={"to_user": bob_id, "content": "你好呀，来自 alice 的实时消息"},
                           headers=HA))
    show("chat REST send", send["code"] == 0, send.get("msg"))
    time.sleep(1.2)
    show("socket realtime receive", "msg" in received, received.get("msg", {}).get("content", "无"))

    @sio_b.on("broadcast")
    def on_notif(d):
        received["notif"] = d

    requests.post(B + "/api/admin/broadcast", json={"title": "测试公告", "content": "这是一条广播"}, headers=HAD)
    time.sleep(1.2)
    show("socket broadcast receive", "notif" in received)
    sio_b.disconnect()
except Exception as e:
    show("socket connect", False, repr(e))

# 11. 静态资源
for path in ["/", "/static/css/style.css", "/static/js/app.js", "/static/vendor/socket.io.min.js"]:
    show("static " + path, requests.get(B + path).status_code == 200)

print()
if ERR:
    print(f"❌ 失败 {len(ERR)} 项: {ERR}")
    sys.exit(1)
print("✅ 全部端到端测试通过！")
